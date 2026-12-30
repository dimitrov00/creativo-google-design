import { UtcEpochMs } from '@creativo/domains/foundation/primitives';
import {
  AccountLifecycle,
  Registration,
} from '@creativo/domains/identity/components';
import type { ContactLock, User } from '@creativo/domains/identity/entities';
import type { ContactProof } from './contact-proof.system';

// Twice the 60-second timeout of both contact callables. Only one
// invocation may drive the Auth write or its rollback in a lease.
const LEASE_MS = 120_000;

function live(start: UtcEpochMs, now: UtcEpochMs): boolean {
  const elapsed = UtcEpochMs.elapsedMs(start, now);
  return elapsed >= 0 && elapsed < LEASE_MS;
}

export const ContactRecoverySystem = {
  LEASE_MS,

  owns(
    lock: ContactLock | null,
    proof: ContactProof,
    now: UtcEpochMs,
  ): boolean {
    return (
      lock !== null &&
      lock.id === proof.userId &&
      lock.currentId === proof.currentId &&
      lock.previousRevision === proof.sessionRevision &&
      lock.recoveryAtUtcMs === null &&
      live(lock.reservedAtUtcMs, now)
    );
  },

  stale(lock: ContactLock, now: UtcEpochMs): boolean {
    return (
      UtcEpochMs.elapsedMs(lock.recoveryAtUtcMs ?? lock.reservedAtUtcMs, now) >=
      LEASE_MS
    );
  },

  /** Recheck a recovery claim on release, including takeover after a second crash. */
  recovering(
    lock: ContactLock | null,
    claim: ContactLock,
    now: UtcEpochMs,
  ): boolean {
    return (
      lock !== null &&
      lock.id === claim.id &&
      lock.currentId === claim.currentId &&
      lock.previousRevision === claim.previousRevision &&
      lock.reservedAtUtcMs === claim.reservedAtUtcMs &&
      lock.currentDigest === claim.currentDigest &&
      lock.replacementDigest === claim.replacementDigest &&
      lock.recoveryAtUtcMs !== null &&
      lock.recoveryAtUtcMs === claim.recoveryAtUtcMs &&
      live(lock.recoveryAtUtcMs, now)
    );
  },

  /** A booking pause still allows account recovery. A changed or erased account cannot be restored. */
  originalOwner(lock: ContactLock, user: User, digest: string): boolean {
    return (
      user.id === lock.id &&
      Registration.isRegistered(user) &&
      !AccountLifecycle.isErased(user) &&
      user.email !== null &&
      (user.sessionRevision ?? null) === lock.previousRevision &&
      lock.currentDigest === digest
    );
  },
} as const;
