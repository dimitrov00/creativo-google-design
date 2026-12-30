import { Actor, type Role, Roles } from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import {
  type PermissionsCall,
  StaffPolicy,
  StaffPermissions,
} from '@creativo/domains/team/components';
import {
  WriteOp,
  WriteProvenance,
} from '@creativo/domains/contracts/components';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import {
  type OperationId,
  Result,
  Tag,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import {
  GovernanceError,
  GovernanceErrorCode,
  type SetStaffPermissionsError,
} from '@creativo/domains/governance/errors';
import {
  Collections,
  STAFF_PERMISSIONS_DOC,
} from '@creativo/domains/contracts/entities';
import type { StaffPermissionsSettings } from '@creativo/domains/team/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  LogPorts,
} from '@creativo/domains/contracts/ports';
import { AuditSystem } from '@creativo/domains/governance/audit';
import {
  StaffPermissionsEditSystem,
  StaffPolicySystem,
} from '@creativo/domains/team/systems';

/**
 * `setStaffPermissions` — «Права» → «Запази»: the owner's save of what a
 * staff level may do (`docs/designs/staff-permissions.md`, P4, P6, P11).
 * The caller gate first, on the VERIFIED token (`admitPermissionsCaller`:
 * a `Roles.ASSIGN` role — the list that guards `setRoles`; editing
 * permissions is no capability and cannot be granted). Then ONE commit
 * (Law 4: the transaction is the sandwich) that reads `users/{caller}` and
 * `settings/staffPermissions` and asks:
 *
 * - `StaffPermissionsEditSystem.admit` — the STORED account is an active
 *   admin, whatever the token still claims;
 * - `StaffPermissionsEditSystem.plan` — the cells after the save, and
 *   which of them really changed; a cell that is not on offer, or one
 *   named twice, refuses the whole save.
 *
 * The document is SET whole — every cell, each one that equals its default
 * stored as `null`, stamped with the act (`writeOperationId`) — beside its
 * ONE `TEAM_PERMISSIONS_CHANGED` row, credited to the caller over their
 * stored roles and keyed by the operation id; the row lands with the
 * document or not at all, and the settings trigger plans none for a write
 * that stamped its operation. A save that changes no cell — and so the
 * replay of one that landed — writes no document and no row. The document
 * is never deleted.
 *
 * A changed cell applies to the next call of every converted callable: each
 * reads the document inside its own transaction. Nobody is signed out.
 *
 * The answer: `{ changes }` — the cells that changed, each with its scope
 * before and after.
 */

/** The call as the wire decoded it, with the verified caller. */
export type SetStaffPermissionsCommand = PermissionsCall & {
  /** The verified session's uid; `null` without one. */
  readonly adminUserId: UserId | null;
  /** The verified token's roles — the wire's gate read them. */
  readonly adminRoles: readonly Role[];
  /** The act's name (WS-4.1) — REQUIRED: it stamps the document and keys the row. */
  readonly operationId: OperationId;
};

export type SetStaffPermissionsPorts = CommitPorts &
  ClockPorts &
  HashPorts &
  LogPorts;

/** The stored body: the entity minus its id (Law 5). */
type PermissionsBody = Omit<StaffPermissionsSettings, 'id'>;

/** The transaction's decision: the answer and its plan. */
type PermissionsDecision = PermissionsCall.Saved & {
  readonly writes: readonly WriteOp[];
};

/**
 * The caller of a permissions save — a uid whose claims hold a
 * `Roles.ASSIGN` role, or the refusal
 * (`GOVERNANCE_PERMISSIONS_UNAUTHENTICATED`, `_FORBIDDEN`). The wire asks
 * it before the payload is read; the pipeline asks it again.
 */
export function admitPermissionsCaller(
  adminUserId: UserId | null,
  adminRoles: readonly Role[],
): Result<UserId, GovernanceError> {
  if (adminUserId === null) {
    return Result.err(GovernanceError.permissionsUnauthenticated());
  }
  return Roles.assignsRoles(adminRoles)
    ? Result.ok(adminUserId)
    : Result.err(GovernanceError.permissionsForbidden(adminUserId));
}

export const setStaffPermissions =
  (ports: SetStaffPermissionsPorts) =>
  async (
    cmd: SetStaffPermissionsCommand,
  ): Promise<Result<PermissionsCall.Saved, SetStaffPermissionsError>> => {
    const admitted = admitPermissionsCaller(cmd.adminUserId, cmd.adminRoles);
    if (!admitted.ok) {
      ports.log('info', LogEvent.PermissionsChangeRefused, {
        errorCode: admitted.error.errorCode,
      });
      return admitted;
    }
    const callerUserId = admitted.value;
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    if ('staffPolicy' in cmd) {
      const proposed = StaffPolicy.read(cmd.staffPolicy);
      if (!proposed || cmd.changes.length)
        return Result.err(GovernanceError.permissionsInvalid('staffPolicy'));
      const members = StaffPolicySystem.members(proposed);
      const root = [Collections.Settings, STAFF_PERMISSIONS_DOC];
      const directory = [...root, Collections.StaffPolicy, 'current'];
      const committed = await ports.commit(
        async (tx) => {
          const [caller, current, accounts] = await Promise.all([
            tx.get<User>([Collections.Users, callerUserId]),
            tx.get<StaffPolicy>(directory),
            members.length
              ? tx.getAll<User>(members.map((id) => [Collections.Users, id]))
              : [],
          ]);
          return { caller, current, accounts };
        },
        ({
          caller,
          current,
          accounts,
        }): Result<PermissionsDecision, GovernanceError> => {
          const owner = StaffPermissionsEditSystem.admit(
            callerUserId,
            caller,
            nowUtcMs,
          );
          if (!owner.ok) return owner;
          const previous =
            current === null ? StaffPolicy.empty : StaffPolicy.read(current);
          if (!previous)
            return Result.err(
              GovernanceError.permissionsInvalid('staffPolicy'),
            );
          if (
            previous.policyRevision === cmd.operationId &&
            JSON.stringify(previous.policies) ===
              JSON.stringify(proposed.policies)
          )
            return Result.ok({ changes: [], writes: [] });
          if (
            previous.policyRevision !== proposed.policyRevision ||
            cmd.operationId === previous.policyRevision
          )
            return Result.err(
              GovernanceError.permissionsInvalid('policyRevision'),
            );
          const writes: WriteOp[] = [
            WriteOp.set(directory, {
              ...proposed,
              policyRevision: cmd.operationId,
            }),
          ];
          for (const [i, id] of members.entries()) {
            const account = accounts[i];
            const scopes = StaffPolicySystem.overlay(
              proposed,
              account ?? null,
              nowUtcMs,
            );
            if (!scopes || account?.id !== id)
              return Result.err(
                GovernanceError.permissionsInvalid('memberUserIds'),
              );
            writes.push(
              WriteOp.set([...root, Collections.MemberScopes, id], scopes),
            );
          }
          for (const id of StaffPolicySystem.members(previous)) {
            if (!members.includes(id))
              writes.push(
                WriteOp.remove([...root, Collections.MemberScopes, id]),
              );
          }
          writes.push(
            ...AuditSystem.createsOf(
              [
                AuditSystem.planPermissionsChanged(
                  [],
                  Actor.forCaller(callerUserId, owner.value.roles),
                  nowUtcMs,
                  cmd.operationId,
                  members.length,
                ),
              ],
              ports.hash,
            ),
          );
          return Result.ok({ writes, changes: [] });
        },
      );
      if (!committed.ok) return committed;
      ports.log('info', LogEvent.PermissionsChanged, {
        policyMembers: members.length,
      });
      return Result.ok({ changes: [] });
    }
    const committed = await ports.commit(
      async (tx) => {
        // The global level editor always reads the base. Never promote
        // a caller's old individual settings to the whole shop.
        const [caller, base] = await Promise.all([
          tx.get<User>([Collections.Users, callerUserId]),
          tx.get<StaffPermissionsSettings>([
            Collections.Settings,
            STAFF_PERMISSIONS_DOC,
          ]),
        ]);
        return { caller, permissions: StaffPermissions.read(base) };
      },
      ({
        caller,
        permissions,
      }): Result<PermissionsDecision, GovernanceError> => {
        const owner = StaffPermissionsEditSystem.admit(
          callerUserId,
          caller,
          nowUtcMs,
        );
        if (!owner.ok) return owner;
        const edit = StaffPermissionsEditSystem.plan(permissions, cmd.changes);
        if (!edit.ok) return edit;
        const { changes } = edit.value;
        // Nothing changed — and so the replay of a save that landed.
        if (changes.length === 0) return Result.ok({ changes, writes: [] });
        const body: PermissionsBody = {
          ...edit.value.permissions,
          ...WriteProvenance.of(cmd.operationId),
        };
        return Result.ok({
          changes,
          writes: [
            WriteOp.set([Collections.Settings, STAFF_PERMISSIONS_DOC], body),
            ...AuditSystem.createsOf(
              [
                AuditSystem.planPermissionsChanged(
                  changes,
                  Actor.forCaller(callerUserId, owner.value.roles),
                  nowUtcMs,
                  cmd.operationId,
                ),
              ],
              ports.hash,
            ),
          ],
        });
      },
    );
    if (!committed.ok) {
      if (Tag.has(GovernanceErrorCode, committed.error.errorCode)) {
        ports.log('info', LogEvent.PermissionsChangeRefused, {
          errorCode: committed.error.errorCode,
        });
      }
      return committed;
    }
    const { changes } = committed.value;
    if (changes.length > 0) {
      ports.log('info', LogEvent.PermissionsChanged, {
        changedCount: changes.length,
      });
    }
    return Result.ok({ changes });
  };
