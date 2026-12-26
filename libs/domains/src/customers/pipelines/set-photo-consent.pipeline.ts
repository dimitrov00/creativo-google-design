import { Actor, type Role } from '@creativo/domains/identity/components';
import type {
  PhotoConsent,
  PhotoConsentCall,
} from '@creativo/domains/customers/components';
import type { WriteOp } from '@creativo/domains/contracts/components';
import {
  CustomerId,
  type OperationId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import type { AccessError } from '@creativo/domains/identity/errors';
import { PrivacyError } from '@creativo/domains/governance/errors';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type { User } from '@creativo/domains/identity/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
} from '@creativo/domains/contracts/ports';
import { PhotoConsentSystem } from '@creativo/domains/customers/systems';
import { StaffAccessSystem } from '@creativo/domains/team/systems';

/**
 * `setPhotoConsent` — a client's answer to "may the shop show photos of my
 * visits?", recorded on their client record
 * (`docs/designs/catalogue-editor.md` «Gallery»): by the client in their
 * own account's privacy settings, or by staff on the client card, told in
 * person.
 *
 * 1. **Who**, on the VERIFIED token: a signed-in session
 *    (`PRIVACY_UNAUTHENTICATED`).
 * 2. **ONE commit** (Law 4: the transaction is the sandwich) reading the
 *    caller's STORED account and the record:
 *    - naming no record, the caller's own (`CustomerId.forUser`), recorded
 *      as the client's;
 *    - naming one, the caller must be staff, not blocked
 *      (`ACCESS_NOT_STAFF`), working the book (`Roles.mayBook`, else
 *      `PRIVACY_FORBIDDEN`), recorded as staff's.
 * 3. **The plan** (`PhotoConsentSystem.planSet`): a record not there is
 *    `PRIVACY_CLIENT_NOT_FOUND`, one under erasure
 *    `PRIVACY_PHOTO_CONSENT_ERASED`; the same answer again writes nothing;
 *    else the record's three consent fields, stamped with the act, and ONE
 *    `PRIVACY_PHOTO_CONSENT_SET` row in the same commit.
 *
 * The client's gallery photos follow on the record's trigger
 * (`syncServicePhotoConsent`): published when the answer is yes, taken
 * back when it is no.
 *
 * The answer: the answer the record now holds.
 */

/** The call as the wire decoded it, with the verified caller. */
export type SetPhotoConsentCommand = {
  /** The verified session's uid; `null` without one. */
  readonly callerUserId: UserId | null;
  /** The verified token's known roles. */
  readonly callerRoles: readonly Role[];
  /** The record staff name; `null` — the caller's own. */
  readonly customerId: CustomerId | null;
  readonly photoConsent: PhotoConsent;
  readonly operationId: OperationId;
};

export type SetPhotoConsentPorts = CommitPorts & ClockPorts & HashPorts;

type Snapshot = {
  readonly caller: User | null;
  readonly record: Customer | null;
};

type Refusal = PrivacyError | AccessError | RepositoryError;

export const setPhotoConsent =
  (ports: SetPhotoConsentPorts) =>
  async (
    cmd: SetPhotoConsentCommand,
  ): Promise<Result<PhotoConsentCall.Saved, Refusal>> => {
    const callerUserId = cmd.callerUserId;
    if (callerUserId === null) {
      return Result.err(PrivacyError.unauthenticated());
    }
    const ownRecordOf = (userId: UserId) =>
      CustomerId.forUser(userId, ports.hash);
    // The record a client answers for is their own; staff name one. The
    // stored roles decide staff's reach inside the transaction.
    const customerId = cmd.customerId ?? ownRecordOf(callerUserId);
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    const committed = await ports.commit(
      async (tx): Promise<Snapshot> => {
        const [caller, record] = await Promise.all([
          tx.get<User>([Collections.Users, callerUserId]),
          tx.get<Customer>([Collections.Customers, customerId]),
        ]);
        return { caller, record };
      },
      ({
        caller,
        record,
      }): Result<
        { readonly writes: readonly WriteOp[] },
        PrivacyError | AccessError
      > => {
        let roles: readonly string[] = caller?.roles ?? [];
        if (cmd.customerId !== null) {
          const staff = StaffAccessSystem.staffOf(caller, nowUtcMs);
          if (!staff.ok) return staff;
          roles = staff.value.roles;
        }
        const reach = PhotoConsentSystem.reachOf(
          callerUserId,
          roles,
          cmd.customerId,
          ownRecordOf,
        );
        if (!reach.ok) return reach;
        const writes = PhotoConsentSystem.planSet(
          record,
          reach.value.customerId,
          cmd.photoConsent,
          reach.value.photoConsentSource,
          {
            actor: Actor.forCaller(callerUserId, roles),
            operationId: cmd.operationId,
            nowUtcMs,
          },
          ports.hash,
        );
        return writes.ok ? Result.ok({ writes: writes.value }) : writes;
      },
    );
    return committed.ok
      ? Result.ok({ photoConsent: cmd.photoConsent })
      : committed;
  };
