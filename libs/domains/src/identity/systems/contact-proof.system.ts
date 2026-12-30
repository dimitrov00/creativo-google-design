import type { Customer } from '@creativo/domains/customers/entities';
import { ErasureStatus } from '@creativo/domains/governance/components';
import { Email } from '@creativo/domains/foundation/components';
import {
  type OtpId,
  Result,
  type TenantId,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  AccountLifecycle,
  Identifier,
  OtpDestinationType,
  OtpPurpose,
  Registration,
} from '@creativo/domains/identity/components';
import type { ContactOtp, User } from '@creativo/domains/identity/entities';
import { IdentityError } from '@creativo/domains/identity/errors';
import { type OtpAttempt, OtpSystem } from './otp.system';

/** The callable supplies these from authenticated claims, never the payload. */
export type ContactProofSession = {
  readonly userId: UserId;
  readonly sessionRevision: OtpId | null;
};

export type ContactProofIds = {
  readonly currentId: OtpId;
  readonly replacementId: OtpId;
};

type Emails = {
  readonly currentEmail: Email;
  readonly replacementEmail: Email;
};

/** Server-only, returned directly to the mutation. A proof never signs
 * anyone in. Changing the session revision invalidates all older proofs. */
export type ContactProof = ContactProofSession &
  ContactProofIds &
  Emails & {
    readonly verifiedAtUtcMs: UtcEpochMs;
    readonly expiresAtUtcMs: UtcEpochMs;
  };

type Pair = {
  readonly current: ContactOtp;
  readonly replacement: ContactOtp;
};

type PairAttempt = {
  readonly verdict: Result<ContactProof, IdentityError>;
  readonly changes: readonly OtpAttempt<ContactOtp>[];
};

function owns(user: User | null, session: ContactProofSession): user is User {
  // A booking pause still permits access to one's profile. A deleted
  // account and a provisioned stub cannot change a sign-in address.
  return (
    user !== null &&
    user.id === session.userId &&
    Registration.isRegistered(user) &&
    !AccountLifecycle.isErased(user) &&
    (user.sessionRevision ?? null) === session.sessionRevision
  );
}

function safeAddress(raw: unknown): Email | null {
  return typeof raw === 'string' ? Email.parse(raw) : null;
}

function bound(
  otp: ContactOtp,
  user: User,
  tenantId: TenantId,
  currentId: OtpId,
): boolean {
  return (
    otp.tenantId === tenantId &&
    UtcEpochMs.is(otp.createdAtUtcMs) &&
    UtcEpochMs.is(otp.expiresAtUtcMs) &&
    Number.isSafeInteger(otp.attemptCount) &&
    otp.attemptCount >= 0 &&
    Number.isSafeInteger(otp.maxAttempts) &&
    otp.maxAttempts > 0 &&
    typeof otp.codeHash === 'string' &&
    typeof otp.salt === 'string' &&
    otp.otpDestinationType === OtpDestinationType.Email &&
    otp.contactUserId === user.id &&
    otp.contactCurrentId === currentId &&
    otp.sessionRevision === (user.sessionRevision ?? null)
  );
}

export const ContactProofSystem = {
  /** There may be no client card before a first visit. A mismatched
   * link or a tombstone must never acquire a new contact. */
  permitsContact(
    record: Customer | null,
    session: ContactProofSession,
  ): boolean {
    return (
      record === null ||
      (record.userId === session.userId &&
        record.erasureStatus === ErasureStatus.None)
    );
  },

  addresses(
    user: User | null,
    session: ContactProofSession,
    replacement: Email,
  ): Result<Emails, IdentityError> {
    if (!owns(user, session))
      return Result.err(IdentityError.registrationForbidden());
    const currentEmail = safeAddress(user.email);
    const replacementEmail = safeAddress(replacement);
    if (
      !currentEmail ||
      !replacementEmail ||
      currentEmail === replacementEmail
    ) {
      return Result.err(IdentityError.otpAccountConflict());
    }
    return Result.ok({ currentEmail, replacementEmail });
  },

  /** Reject an unrelated id before comparing codes or recording failures
   * against another user's challenges. Both halves name the current id. */
  pair(
    user: User | null,
    session: ContactProofSession & ContactProofIds,
    current: ContactOtp | null,
    replacement: ContactOtp | null,
    tenantId: TenantId,
  ): Result<Pair, IdentityError> {
    if (!owns(user, session))
      return Result.err(IdentityError.registrationForbidden());
    if (
      !current ||
      !replacement ||
      current.id === replacement.id ||
      current.id !== session.currentId ||
      replacement.id !== session.replacementId ||
      current.otpPurpose !== OtpPurpose.ContactCurrent ||
      replacement.otpPurpose !== OtpPurpose.ContactReplacement ||
      !bound(current, user, tenantId, current.id) ||
      !bound(replacement, user, tenantId, current.id) ||
      current.createdAtUtcMs !== replacement.createdAtUtcMs ||
      current.expiresAtUtcMs !== replacement.expiresAtUtcMs
    ) {
      return Result.err(IdentityError.otpNotFound());
    }
    const currentEmail = safeAddress(user.email);
    const replacementEmail = safeAddress(replacement.destination);
    if (
      !currentEmail ||
      !replacementEmail ||
      currentEmail === replacementEmail ||
      current.destination !== Identifier.of(currentEmail) ||
      replacement.destination !== Identifier.of(replacementEmail)
    ) {
      return Result.err(IdentityError.otpAccountConflict());
    }
    return Result.ok({ current, replacement });
  },

  /** An incomplete pair never burns the matching half. Each wrong
   * answer still incurs its own attempt and refusal audit. */
  attempt(
    pair: Pair,
    matchesCurrent: boolean,
    matchesReplacement: boolean,
    now: UtcEpochMs,
  ): PairAttempt {
    const { current, replacement } = pair;
    if (UtcEpochMs.compare(now, current.createdAtUtcMs) < 0) {
      return { verdict: Result.err(IdentityError.otpExpired()), changes: [] };
    }
    const a = OtpSystem.attempt(current, matchesCurrent, now);
    const b = OtpSystem.attempt(replacement, matchesReplacement, now);
    const refusal = !a.result.ok
      ? a.result.error
      : !b.result.ok
        ? b.result.error
        : null;
    if (refusal !== null) {
      return {
        verdict: Result.err(refusal),
        changes: [a, b].filter(
          (step) => !step.result.ok && step.write !== null,
        ),
      };
    }
    return {
      verdict: Result.ok({
        userId: current.contactUserId,
        sessionRevision: current.sessionRevision,
        currentId: current.id,
        replacementId: replacement.id,
        currentEmail: Email.of(current.destination),
        replacementEmail: Email.of(replacement.destination),
        verifiedAtUtcMs: now,
        expiresAtUtcMs: current.expiresAtUtcMs,
      }),
      changes: [a, b],
    };
  },

  /** Re-evaluate the exact record read INSIDE the later mutation.
   * Profile fields unrelated to identity may have changed meanwhile. */
  recheck(
    user: User | null,
    proof: ContactProof,
    now: UtcEpochMs,
  ): Result<User, IdentityError> {
    if (!owns(user, proof))
      return Result.err(IdentityError.registrationForbidden());
    if (
      safeAddress(user.email) !== proof.currentEmail ||
      proof.currentEmail === proof.replacementEmail
    ) {
      return Result.err(IdentityError.otpAccountConflict());
    }
    if (
      UtcEpochMs.compare(now, proof.verifiedAtUtcMs) < 0 ||
      UtcEpochMs.compare(now, proof.expiresAtUtcMs) > 0
    ) {
      return Result.err(IdentityError.otpExpired());
    }
    return Result.ok(user);
  },
} as const;
