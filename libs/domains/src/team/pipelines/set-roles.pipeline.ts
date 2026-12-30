import { Actor, type Role, Roles } from '@creativo/domains/identity/components';
import {
  BarberLinkChange,
  type RolesCall,
  StaffLink,
  type StaffPolicy,
} from '@creativo/domains/team/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import {
  OperationId,
  OtpId,
  Result,
  Tag,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import {
  GovernanceError,
  GovernanceErrorCode,
  type SetRolesError,
} from '@creativo/domains/governance/errors';
import type { Barber, BarberLink } from '@creativo/domains/team/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { ContactLock, User } from '@creativo/domains/identity/entities';
import type { AuthSessionRevokePorts } from '@creativo/domains/identity/ports';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  TelemetryPorts,
} from '@creativo/domains/contracts/ports';
import { AuditSystem } from '@creativo/domains/governance/audit';
import {
  type BarberLinkFacts,
  type RoleAssignment,
  RoleAssignmentSystem,
} from '@creativo/domains/team/systems';
import {
  reconcileBarberPhoto,
  type ReconcileBarberPhotoPorts,
} from './reconcile-barber-photo.pipeline';
import { readRolePolicy } from './read-role-policy.pipeline';

/**
 * `setRoles` — an admin changes one account's roles (security hardening
 * S-WS-E; S-RU-9 … S-RU-14, S-L-15 … S-L-17, S-L-26). The caller gate
 * first, on the VERIFIED token (the wire asks it too, before the payload
 * is read): no session → `GOVERNANCE_ROLES_UNAUTHENTICATED`, claims holding
 * no `Roles.ASSIGN` role → `GOVERNANCE_ROLES_FORBIDDEN`. Then ONE commit
 * (Law 4: the transaction is the sandwich) that reads `users/{caller}` and
 * `users/{target}` — and, for a link `SET`, `barbers/{id}` (does the
 * record exist) and its lock `barbers/{id}/restricted/link`, then the lock
 * of the record the target is linked to today (staff analytics, "Which
 * barber the caller is": two accounts can never hold one record, because
 * both locks are in the transaction's conflict set) — and asks
 * `RoleAssignmentSystem.decide` — the caller's STORED roles and block
 * judged at the instant read once before the transaction, the target's
 * four guards, the requested set, the caller's own account (a set that
 * keeps `admin`, staff permissions P9), then the link — and, when the
 * set or the link changes, plans the `users` update (`roles` and/or
 * `linkedBarberId`, and `profileEditedAtUtcMs` — the marker the profile
 * trigger reads as "audited by a callable", S-RU-12), the lock writes (the
 * old record's lock deleted, the new one's set naming the account) and its
 * ONE `PROFILE_ROLES_CHANGED` row (`AuditSystem.planRolesChanged`,
 * credited through `Actor.forCaller` over the STORED roles, never the
 * token's) under `hash(idBasis)` — the row lands with the change or not at
 * all. An unchanged set and link commits nothing.
 *
 * A link just written is followed by its photo (`reconcileBarberPhoto`,
 * one photo per barber): the account takes the record's, or the record
 * takes the account's avatar when it has none. It refuses nothing.
 *
 * After the commit — a link-only change and the unchanged call too, so a
 * retry finishes a revoke
 * that failed (S-L-15) — the target's refresh tokens are revoked
 * (S-RU-10): their next session is minted from the written roles. The
 * caller's own change revokes nothing
 * (`RoleAssignmentSystem.revokesSessions`): the owner is not signed out
 * of the account they just linked. Every
 * successful revoke logs `roles.sessions_revoked` (a forced sign-out is
 * never silent, S-L-26); a failed one logs `roles.sessions_not_revoked`
 * (alerted on any occurrence) and answers
 * `GOVERNANCE_ROLES_SESSIONS_NOT_REVOKED` — the roles stay committed. A
 * refusal commits nothing, never revokes and logs `roles.change_refused`
 * with its code; a store failure answers as the commit answers it.
 */

export type SetRolesPorts = CommitPorts &
  ClockPorts &
  HashPorts &
  AuthSessionRevokePorts &
  TelemetryPorts &
  ReconcileBarberPhotoPorts;

/** The call (`RolesCall`) & the verified caller — never the payload's. */
export type SetRolesCommand = RolesCall & {
  /** The verified session's uid; `null` without one. */
  readonly adminUserId: UserId | null;
  /** The verified token's roles — the wire's gate read them. */
  readonly adminRoles: readonly Role[];
  /**
   * The call's transport operation id (RU-21) — optional on the wire:
   * absent or malformed is `null`, never refused.
   */
  readonly operationId: OperationId | null;
};

/** The transaction's decision: the admitted change, who made it, and its plan. */
type RolesDecision = {
  readonly assignment: RoleAssignment;
  /** The caller, over their stored roles — `null` when nothing changed. */
  readonly actor: Actor | null;
  /** The photo of the record a `SET` names, as read; `null` for none. */
  readonly recordPhotoPath: string | null;
  readonly writes: readonly WriteOp[];
};

/** What the transaction read: both accounts and the link's facts. */
type Snapshot = {
  readonly staffPolicy: StaffPolicy | null;
  readonly hasMemberScopes: boolean;
  readonly sessionRevision: OtpId | null;
  readonly transferRevisionMatches: boolean;
  readonly caller: User | null;
  readonly target: User | null;
  /** The photo of the record a `SET` names; `null` for none, and with no `SET`. */
  readonly recordPhotoPath: string | null;
  readonly linkFacts: BarberLinkFacts;
};

/**
 * The caller as `setRoles` gates them on the verified token — a uid whose
 * claims hold a `Roles.ASSIGN` role, or the refusal. The wire asks it
 * before reading the payload; the pipeline asks it again before its read.
 */
export function admitRolesCaller(
  adminUserId: UserId | null,
  adminRoles: readonly Role[],
): Result<UserId, GovernanceError> {
  if (adminUserId === null) {
    return Result.err(GovernanceError.rolesUnauthenticated());
  }
  return Roles.assignsRoles(adminRoles)
    ? Result.ok(adminUserId)
    : Result.err(GovernanceError.rolesForbidden(adminUserId));
}

export const setRoles =
  (ports: SetRolesPorts) =>
  async (
    cmd: SetRolesCommand,
  ): Promise<Result<RolesCall.Changed, SetRolesError>> => {
    const admitted = admitRolesCaller(cmd.adminUserId, cmd.adminRoles);
    if (!admitted.ok) {
      ports.log('info', LogEvent.RolesChangeRefused, {
        errorCode: admitted.error.errorCode,
      });
      return admitted;
    }
    const callerUserId = admitted.value;
    const targetPath = [Collections.Users, cmd.targetUserId];
    // The caller's own account is ONE document: read once, both sides.
    const own = cmd.targetUserId === callerUserId;
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    // Server-generated once outside the retryable callback. The existing
    // session gate checks this revision on rules, uploads and callables.
    const changeId = ports.nextId();
    const revision = OtpId.of('roles-' + changeId);
    const policyRevision = OperationId.of('policy-' + changeId);
    // The barber record a `SET` names — `null` for `KEEP` and `CLEAR`.
    const requested =
      cmd.barberLinkChange === BarberLinkChange.Set ? cmd.linkedBarberId : null;
    const committed = await ports.commit(
      async (tx): Promise<Snapshot> => {
        // One round trip: both accounts, and a SET's record and its lock.
        const [accounts, barber, requestedLock] = await Promise.all([
          tx.getAll<User>(
            own
              ? [targetPath]
              : [[Collections.Users, callerUserId], targetPath],
          ),
          requested === null
            ? null
            : tx.get<Barber>([Collections.Barbers, requested]),
          requested === null
            ? null
            : tx.get<BarberLink>(RoleAssignmentSystem.lockPathOf(requested)),
        ]);
        const caller = accounts[0] ?? null;
        const target = own ? caller : (accounts[1] ?? null);
        const withdraw = RoleAssignmentSystem.withdrawsStaffAccess(
          callerUserId,
          target,
          cmd.roles,
        );
        const clearPolicy = RoleAssignmentSystem.leavesPolicy(
          target,
          cmd.roles,
        );
        const [transfer, policy] = await Promise.all([
          withdraw
            ? tx.get<ContactLock>([
                Collections.ContactTransfers,
                cmd.targetUserId,
              ])
            : null,
          readRolePolicy(tx, clearPolicy ? cmd.targetUserId : null),
        ]);
        // The lock of the record the account is linked to today — the
        // requested one already read when the two are one record.
        const current =
          target === null ? null : StaffLink.of(target).linkedBarberId;
        const currentLock =
          current === null
            ? null
            : current === requested
              ? requestedLock
              : await tx.get<BarberLink>(
                  RoleAssignmentSystem.lockPathOf(current),
                );
        return {
          ...policy,
          caller,
          target,
          sessionRevision: withdraw ? revision : null,
          transferRevisionMatches: RoleAssignmentSystem.transferMatches(
            target,
            transfer,
          ),
          recordPhotoPath: barber === null ? null : barber.avatarMediaPath,
          linkFacts: {
            requestedBarberExists: barber !== null,
            requestedLock,
            currentLock,
          },
        };
      },
      ({
        caller,
        target,
        sessionRevision,
        transferRevisionMatches,
        staffPolicy,
        hasMemberScopes,
        recordPhotoPath,
        linkFacts,
      }): Result<RolesDecision, GovernanceError> => {
        const decided = RoleAssignmentSystem.decide(
          {
            callerUserId,
            caller,
            target,
            targetUserId: cmd.targetUserId,
            requestedRoles: cmd.roles,
            linkRequest: cmd,
            linkFacts,
            nowUtcMs,
          },
          cmd,
        );
        if (!decided.ok) return decided;
        const assignment = decided.value;
        if (!assignment.rolesChanged && !assignment.linkChanged)
          return Result.ok({
            assignment,
            actor: null,
            recordPhotoPath,
            writes: [],
          });
        // `decide` admits only a stored caller holding `Roles.ASSIGN`.
        const actor = Actor.forCaller(callerUserId, caller?.roles ?? []);
        return Result.ok({
          assignment,
          actor,
          recordPhotoPath,
          writes: [
            ...RoleAssignmentSystem.writesOf(
              cmd.targetUserId,
              assignment,
              nowUtcMs,
              sessionRevision,
              transferRevisionMatches,
            ),
            ...RoleAssignmentSystem.clearPolicy(
              cmd.targetUserId,
              staffPolicy,
              hasMemberScopes,
              policyRevision,
            ),
            ...AuditSystem.createsOf(
              [
                AuditSystem.planRolesChanged(
                  cmd.targetUserId,
                  assignment,
                  actor,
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
        ports.log('info', LogEvent.RolesChangeRefused, {
          errorCode: committed.error.errorCode,
        });
      }
      return committed;
    }
    const { rolesTo, rolesChanged, linkedBarberIdTo, linkChanged } =
      committed.value.assignment;
    if (rolesChanged || linkChanged) {
      ports.log('info', LogEvent.RolesChanged, {
        targetUserId: cmd.targetUserId,
        rolesCount: rolesTo.length,
        rolesChanged,
        linkChanged,
      });
    }
    // ONE PHOTO (decision F6): an account just linked to a barber record
    // takes the record's photo, or gives the record its avatar when the
    // record has none. On its own, after the link landed: it cannot refuse
    // the change, and a photo that could not follow is logged.
    const linker = committed.value.actor;
    if (linkChanged && linkedBarberIdTo !== null && linker !== null) {
      await reconcileBarberPhoto(ports)({
        barberId: linkedBarberIdTo,
        linkedUserId: cmd.targetUserId,
        recordPhotoPath: committed.value.recordPhotoPath,
        actor: linker,
        nowUtcMs,
      });
    }
    const changed: RolesCall.Changed = {
      targetUserId: cmd.targetUserId,
      roles: rolesTo,
      rolesChanged,
      linkedBarberId: linkedBarberIdTo,
      linkChanged,
    };
    if (!RoleAssignmentSystem.revokesSessions(callerUserId, cmd.targetUserId)) {
      return Result.ok(changed);
    }
    const revoked = await ports.revokeRefreshTokens(cmd.targetUserId);
    if (!revoked.ok) {
      ports.log('error', LogEvent.RolesSessionsNotRevoked, {
        targetUserId: cmd.targetUserId,
        errorCode: revoked.error.errorCode,
      });
      return Result.err(
        GovernanceError.rolesSessionsNotRevoked(cmd.targetUserId),
      );
    }
    ports.log('info', LogEvent.RolesSessionsRevoked, {
      targetUserId: cmd.targetUserId,
      rolesChanged,
      linkChanged,
    });
    return Result.ok(changed);
  };
