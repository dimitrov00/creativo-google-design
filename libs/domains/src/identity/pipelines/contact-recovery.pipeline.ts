import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type {
  ClockPorts,
  CommitPorts,
  Hash,
  HashPorts,
  ReadTx,
} from '@creativo/domains/contracts/ports';
import { Email } from '@creativo/domains/foundation/components';
import {
  type OtpId,
  Result,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  ContactTransfer,
  OtpPurpose,
} from '@creativo/domains/identity/components';
import type { ContactLock, User } from '@creativo/domains/identity/entities';
import {
  IdentityError,
  type VerifyOtpError,
} from '@creativo/domains/identity/errors';
import type {
  ContactAdminPorts,
  ContactGatePorts,
} from '@creativo/domains/identity/ports';
import {
  type ContactProof,
  ContactRecoverySystem,
  ContactTransferSystem,
  type TransferReceipt,
} from '@creativo/domains/identity/systems';

export type ContactRecoveryPorts = CommitPorts &
  ClockPorts &
  HashPorts &
  ContactGatePorts &
  ContactAdminPorts;

const lockPath = (uid: UserId) => [Collections.ContactTransfers, uid];
const digest = (hash: Hash, pair: OtpId, email: Email) =>
  hash(JSON.stringify([pair, email]));

export function reserveContact(
  proof: ContactProof,
  now: UtcEpochMs,
  hash: Hash,
): WriteOp.Create {
  return WriteOp.create(lockPath(proof.userId), {
    currentId: proof.currentId,
    previousRevision: proof.sessionRevision,
    currentDigest: digest(hash, proof.currentId, proof.currentEmail),
    replacementDigest: digest(hash, proof.currentId, proof.replacementEmail),
    reservedAtUtcMs: now,
    recoveryAtUtcMs: null,
  });
}

export function readContactLock(
  tx: ReadTx,
  uid: UserId,
): Promise<ContactLock | null> {
  return tx.get<ContactLock>(lockPath(uid));
}

export const ownsContactLock = ContactRecoverySystem.owns;
export const releaseContact = (uid: UserId): WriteOp =>
  WriteOp.remove(lockPath(uid));

async function soleOwner(tx: ReadTx, uid: UserId): Promise<User | null> {
  const user = await tx.get<User>([Collections.Users, uid]);
  if (
    !user ||
    typeof user.email !== 'string' ||
    Email.parse(user.email) !== user.email
  )
    return null;
  const owners = await tx.query<User>({
    collection: [Collections.Users],
    where: [{ field: 'email', op: QueryOp.Eq, value: user.email }],
    orderBy: [],
    limit: 2,
  });
  return owners.length === 1 && owners[0]?.id === uid ? user : null;
}

type RecoveryPlan = {
  readonly claim: ContactLock | null;
  readonly email: Email | null;
  readonly writes: readonly WriteOp[];
};

/** The database commit deletes its marker atomically. A surviving stale
 * marker therefore permits rollback only, never completion with old proof.
 * A fresh, exclusive recovery lease fences a second failed invocation. */
export const recoverContact =
  (ports: ContactRecoveryPorts) =>
  async (uid: UserId): Promise<Result<void, VerifyOtpError>> => {
    const now = ports.nowUtcMs();
    const canRecoverContact = ports.contactChangeEnabled();
    const claimed = await ports.commit(
      async (tx) => {
        const lock = await readContactLock(tx, uid);
        const owner =
          lock && canRecoverContact && ContactRecoverySystem.stale(lock, now)
            ? await soleOwner(tx, uid)
            : null;
        return { lock, owner };
      },
      ({ lock, owner }): Result<RecoveryPlan, IdentityError> => {
        if (!lock) return Result.ok({ claim: null, email: null, writes: [] });
        if (
          !owner?.email ||
          lock.id !== uid ||
          !ContactRecoverySystem.originalOwner(
            lock,
            owner,
            digest(ports.hash, lock.currentId, owner.email),
          )
        )
          return Result.err(IdentityError.otpAccountConflict());
        return Result.ok({
          claim: { ...lock, recoveryAtUtcMs: now },
          email: owner.email,
          writes: [WriteOp.update(lockPath(uid), { recoveryAtUtcMs: now })],
        });
      },
    );
    if (!claimed.ok) return claimed;
    const { claim, email } = claimed.value;
    if (!claim || !email) return Result.ok(undefined);

    // Provider I/O is outside the retryable Firestore callback. An unknown
    // outcome leaves the marker in place for another attempt after the lease.
    const auth = await ports.readAuthContact(uid);
    if (!auth.ok) return auth;
    if (!ContactTransferSystem.ownsAddress(auth.value, email)) {
      const live = auth.value.email;
      if (
        !live ||
        !ContactTransferSystem.ownsAddress(auth.value, live) ||
        digest(ports.hash, claim.currentId, live) !== claim.replacementDigest ||
        !ContactRecoverySystem.recovering(claim, claim, ports.nowUtcMs())
      ) {
        return Result.err(IdentityError.otpAccountConflict());
      }
      const restored = await ports.setVerifiedContact(uid, email);
      if (!restored.ok) return restored;
      const check = await ports.readAuthContact(uid);
      if (!check.ok) return check;
      if (!ContactTransferSystem.ownsAddress(check.value, email)) {
        return Result.err(IdentityError.otpAccountConflict());
      }
    }

    const path = [Collections.Otps, claim.currentId];
    const finished = ports.nowUtcMs();
    const released = await ports.commit(
      (tx) =>
        Promise.all([
          readContactLock(tx, uid),
          soleOwner(tx, uid),
          tx.get<TransferReceipt>(path),
        ]),
      ([lock, owner, receipt]): Result<
        { readonly writes: readonly WriteOp[] },
        IdentityError
      > => {
        if (
          !ContactRecoverySystem.recovering(lock, claim, finished) ||
          owner?.email !== email ||
          !ContactRecoverySystem.originalOwner(
            claim,
            owner,
            digest(ports.hash, claim.currentId, email),
          )
        ) {
          return Result.err(IdentityError.otpAccountConflict());
        }
        const writes = [releaseContact(uid)];
        // The old OTP can already have been deleted by its independent TTL.
        if (
          receipt?.otpPurpose === OtpPurpose.ContactCurrent &&
          receipt.contactUserId === uid &&
          receipt.contactCurrentId === claim.currentId &&
          receipt.sessionRevision === claim.previousRevision &&
          receipt.contactTransfer === ContactTransfer.Reserved
        ) {
          writes.push(
            WriteOp.update(path, { contactTransfer: ContactTransfer.Aborted }),
          );
        }
        return Result.ok({ writes });
      },
    );
    return released.ok ? Result.ok(undefined) : released;
  };
