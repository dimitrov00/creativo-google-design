import type {
  IdentityCall,
  ProfileEdits,
} from '@creativo/domains/identity/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  CustomerId,
  type OperationId,
  Result,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import type {
  AccountsError,
  UpdateProfileError,
} from '@creativo/domains/identity/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type { User } from '@creativo/domains/identity/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  TelemetryPorts,
} from '@creativo/domains/contracts/ports';
import {
  AgeSystem,
  ProfileEditSystem,
} from '@creativo/domains/identity/systems';
import { AuditSystem } from '@creativo/domains/governance/audit';
import { CustomerRecordSystem } from '@creativo/domains/customers/records';
import { customerPath } from '@creativo/domains/customers/pipelines';

/**
 * `updateProfile` — the owner's edit of their names and birth date, as a
 * callable (blueprint §4.1; identity flip (2), F2-5, F2-6) — since Phase 4a
 * the ONLY way an owner's profile changes (`users/{uid}` refuses every
 * client update, 4A-3 (2)). One transaction reads `users/{callerUserId}`
 * and `ProfileEditSystem.decide` — the ONE profile-edit rule — answers the
 * five owner keys (`firstName`, `lastName`, `birthDate`, `searchName`,
 * `searchPrefixes`, the search keys from the STORED contact channels), a
 * refusal (`ACCOUNTS_UPDATE_PROFILE_NOT_FOUND` for an absent or provisioned
 * account, `ACCOUNTS_UPDATE_PROFILE_VALIDATION_FAILED` for a refused name or
 * birth date), or nothing when the edit changes nothing.
 *
 * Owner ruling flip-2 §10.15 (4A-16): when an audited field changed, the
 * SAME transaction stamps the user's `profileEditedAtUtcMs` and `Create`s
 * the edit's ONE audit row (`AuditSystem.planOwnProfileEdit`:
 * `PROFILE_UPDATED`, credited to the caller, the changed field names), its
 * id `hash(basis)` — so the row and the edit land together or not at all,
 * and the `auditProfileChanges` trigger, seeing the stamp move, plans
 * nothing for the event (`AuditSystem.auditedByCallable`). The same edits
 * twice write once: the second call writes nothing and leaves no row.
 *
 * The client RECORD follows (owner ruling 2026-12-25): the same transaction
 * reads `customers/{CustomerId.forUser(uid, hash)}` and plans
 * `CustomerRecordSystem.accountSync` over the account as this edit leaves it,
 * so the desk's list and search never show a name the client has changed. A
 * record that had drifted is put right even when the edit itself changes
 * nothing (`changed` answers for the profile alone).
 *
 * The age window is judged on the UTC civil date (`AgeSystem.judgedOn`),
 * derived once from the clock (F2-7); the stamp is that same instant.
 */

export type UpdateProfilePorts = CommitPorts &
  ClockPorts &
  HashPorts &
  TelemetryPorts;

export type UpdateProfileCommand = {
  /** The VERIFIED session's uid — an owner edits only their own account. */
  readonly callerUserId: UserId;
  readonly edits: ProfileEdits;
  /**
   * The call's transport operation id (WS-4.1, RU-21) — optional on the
   * wire: absent or malformed is `null`, never refused.
   */
  readonly operationId: OperationId | null;
};

/** What the transaction reads: the account, and the client record it has. */
type ProfileRead = {
  readonly stored: User | null;
  readonly customer: Customer | null;
};

/** The transaction's decision: whether it writes, and its plan. */
type ProfileDecision = {
  readonly changed: boolean;
  readonly writes: readonly WriteOp[];
};

/**
 * The plan of one decided edit: the owner keys alone — or, when an audited
 * field changed, the keys with the marker stamped and the edit's row
 * (naming the call's transport operation id, WS-4.4).
 */
function editWrites(
  stored: User,
  keys: Readonly<Record<string, unknown>>,
  cmd: UpdateProfileCommand,
  nowUtcMs: UtcEpochMs,
  hash: (input: string) => string,
): readonly WriteOp[] {
  const path = [Collections.Users, cmd.callerUserId];
  const audit = AuditSystem.planOwnProfileEdit(
    cmd.callerUserId,
    AuditSystem.changedProfileFields(stored, { ...stored, ...keys }),
    nowUtcMs,
    cmd.operationId,
  );
  if (audit === null) return [WriteOp.update(path, keys)];
  return [
    WriteOp.update(path, { ...keys, profileEditedAtUtcMs: nowUtcMs }),
    ...AuditSystem.createsOf([audit], hash),
  ];
}

export const updateProfile =
  (ports: UpdateProfilePorts) =>
  async (
    cmd: UpdateProfileCommand,
  ): Promise<Result<IdentityCall.UpdateProfileAnswer, UpdateProfileError>> => {
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    const ageDay = AgeSystem.judgedOn(nowUtcMs);
    const path = [Collections.Users, cmd.callerUserId];
    const customerId = CustomerId.forUser(cmd.callerUserId, ports.hash);
    const committed = await ports.commit(
      async (tx): Promise<ProfileRead> => {
        const [stored, customer] = await tx.getAll<User | Customer>([
          path,
          customerPath(customerId),
        ]);
        return {
          stored: (stored ?? null) as User | null,
          customer: (customer ?? null) as Customer | null,
        };
      },
      ({ stored, customer }): Result<ProfileDecision, AccountsError> => {
        const decided = ProfileEditSystem.decide(stored, cmd.edits, ageDay);
        if (!decided.ok) return decided;
        // `decide` answers only for a stored, registered account.
        if (stored === null) return Result.ok({ changed: false, writes: [] });
        const keys = decided.value;
        const account = keys === null ? stored : { ...stored, ...keys };
        return Result.ok({
          changed: keys !== null,
          writes: [
            ...(keys === null
              ? []
              : editWrites(stored, keys, cmd, nowUtcMs, ports.hash)),
            ...CustomerRecordSystem.accountSync(
              customer,
              account,
              cmd.operationId,
            ),
          ],
        });
      },
    );
    if (!committed.ok) {
      ports.log('info', LogEvent.ProfileUpdateRefused, {
        uid: cmd.callerUserId,
        errorCode: committed.error.errorCode,
      });
      return committed;
    }
    return Result.ok({ changed: committed.value.changed });
  };
