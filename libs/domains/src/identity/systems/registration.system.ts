import {
  AccountLifecycle,
  AuthClaims,
  type AuthStrategy,
  type ParsedIdentifier,
  Registration,
  RegistrationField,
  type RegistrationFields,
  RegistrationState,
  Role,
} from '@creativo/domains/identity/components';
import {
  type BirthDate,
  Email,
  E164,
} from '@creativo/domains/foundation/components';
import { StaffLink } from '@creativo/domains/team/components';
import { IdentifierChannel } from '@creativo/domains/identity/primitives';
import {
  type OtpId,
  Result,
  type TenantId,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { IdentityError } from '@creativo/domains/identity/errors';
import type { User } from '@creativo/domains/identity/entities';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';

/**
 * RegistrationSystem — how a provisioned account becomes a registered one
 * (blueprint §2.8: `settle`, `missingField`), the math of the
 * `completeRegistration` pipeline (`complete-registration.pipeline.ts`) and
 * of its client twin `RegisterUserUseCase` (the legacy identity application
 * lib's `register-user.use-case.ts`, deleted in Phase 4b),
 * the claims the `verifyOtp` pipeline mints (`verify-otp.pipeline.ts`), the
 * contact-channel stub it provisions and its in-transaction decision over a
 * stored account ({@link RegistrationSystem.adoptStub}, F2-9).
 *
 * The deployment's `AuthStrategy.required` is the single source of which
 * fields gate submission; the login channel always satisfies its own field.
 * A re-run of the registration (the callable is idempotent) KEEPS what the
 * server granted — the roles, the status, the registered contact channels.
 */

/**
 * What `users/{uid}` already holds that a registration must respect —
 * the stub of a first sign-in, or a registered body on a re-run.
 */
export type RegistrationStanding = Pick<
  User,
  'registrationState' | 'roles' | 'email' | 'phone' | 'birthDate'
>;

/**
 * The registered profile a submission settles to, before the edge parses
 * its contact text: names trimmed (`''` when absent — the name rule then
 * refuses), the phone a kept E.164 or the trimmed form text, the e-mail
 * kept or taken from the form, the birth date the checked one or the
 * stored one, the roles the granted ones.
 */
export type RegistrationSettlement = {
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
  readonly email: string | null;
  readonly birthDate: BirthDate | null;
  readonly roles: readonly Role[];
};

/**
 * The parsed profile a registered body is written from —
 * `ProfileEditSystem.registrationProfile`'s answer.
 */
export type RegisteredProfile = {
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: E164;
  readonly email: Email | null;
  readonly birthDate: BirthDate | null;
  readonly roles: readonly Role[];
};

/**
 * `verifyOtp`'s tx-2 decision (F2-9): the account the session signs into,
 * and whether the stub must be created (`WriteOp.create`) — `false` when the
 * transaction read an adoptable stub, which is minted from as read.
 */
export type StubAdoption = {
  readonly user: User;
  readonly createStub: boolean;
};

/** The self-registration default: a stub or a pre-roles document grants plain `client`, never nothing. */
const DEFAULT_ROLES: readonly Role[] = [Role.Client];

/** The same text — two brands over one stored string (an `E164`/`Email` beside an `Identifier`). */
function sameText(held: string | null, identifier: string): boolean {
  return held === identifier;
}

/** Trimmed text, or `null` for an absent or blank field. */
function trimmedOrNull(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export const RegistrationSystem = {
  /** The registration field a login channel fills. */
  fieldOf(identifierChannel: IdentifierChannel): RegistrationField {
    return identifierChannel === IdentifierChannel.Phone
      ? RegistrationField.Phone
      : RegistrationField.Email;
  },

  /**
   * The submitted fields with the login channel's own field filled from the
   * identifier when the form left it out — the about step never re-collects
   * the channel just used to sign in. A field the form DID send (even
   * blank) is kept as sent.
   */
  effectiveFields(
    identifierChannel: IdentifierChannel,
    value: string,
    fields: RegistrationFields,
  ): RegistrationFields {
    const field = RegistrationSystem.fieldOf(identifierChannel);
    return { ...fields, [field]: fields[field] ?? value };
  },

  /** The first field the strategy requires that is absent or blank, in the strategy's order; `null` when all are there. */
  missingField(
    strategy: Pick<AuthStrategy, 'required'>,
    fields: RegistrationFields,
  ): RegistrationField | null {
    for (let i = 0; i < strategy.required.length; i++) {
      const field = strategy.required[i] as RegistrationField;
      if (trimmedOrNull(fields[field]) === null) return field;
    }
    return null;
  },

  /** The stored roles, or plain `client` when none were granted. */
  grantedRoles(stored: readonly Role[]): readonly Role[] {
    return stored.length > 0 ? stored : DEFAULT_ROLES;
  },

  /**
   * The registered profile a submission settles to. A contact the document
   * already holds always stands: the stub holds exactly the login channel
   * ({@link provision}), which the one-time code proved, so a form can never
   * replace a proven e-mail or phone with someone else's (team onboarding
   * D7 — a staff invite is matched on the proven e-mail). On a first
   * registration the form supplies only the channel the login did not
   * verify; once registered, a missing e-mail stays missing (it moves only
   * through a verified contact change), while a missing phone is still
   * taken from the form. `birthDate` is the submission's own, already
   * through `AgeSystem` (or `null` when it sent none — the stored one then
   * stands).
   */
  settle(
    standing: RegistrationStanding,
    fields: RegistrationFields,
    birthDate: BirthDate | null,
  ): RegistrationSettlement {
    const formEmail = trimmedOrNull(fields[RegistrationField.Email]);
    const formPhone = fields[RegistrationField.Phone];
    return {
      firstName: fields[RegistrationField.FirstName]?.trim() ?? '',
      lastName: fields[RegistrationField.LastName]?.trim() ?? '',
      phone:
        standing.phone !== null ? standing.phone : (formPhone?.trim() ?? ''),
      email:
        standing.email !== null || Registration.isRegistered(standing)
          ? standing.email
          : formEmail,
      birthDate: birthDate ?? standing.birthDate,
      roles: RegistrationSystem.grantedRoles(standing.roles),
    };
  },

  /**
   * The claims a sign-in token carries: active with the granted roles once
   * registered — never a hardcoded `client` that would demote staff —
   * onboarding before that (an abandoned registration lands back in
   * onboarding on its next sign-in).
   */
  claimsFor(
    registrationState: RegistrationState,
    storedRoles: readonly Role[],
    tenantId: TenantId,
    sessionRevision: OtpId | null = null,
  ): AuthClaims {
    if (!Registration.isRegistered({ registrationState })) {
      return AuthClaims.onboarding(tenantId, sessionRevision);
    }
    const active = AuthClaims.active(
      tenantId,
      RegistrationSystem.grantedRoles(storedRoles),
      sessionRevision,
    );
    // `grantedRoles` is never empty, so `active` never refuses.
    return active.ok
      ? active.value
      : AuthClaims.onboarding(tenantId, sessionRevision);
  },

  /**
   * The `users/{uid}` stub of a first sign-in: only the login channel,
   * every other key present and empty — no names, no roles, `ACTIVE`, no
   * search keys, no staff link. `completeRegistration` writes the registered body over it.
   */
  provision(userId: UserId, parsed: ParsedIdentifier): User {
    const isPhone = parsed.identifierChannel === IdentifierChannel.Phone;
    return {
      id: userId,
      registrationState: RegistrationState.Provisioned,
      phone: isPhone ? E164.of(parsed.identifier) : null,
      firstName: null,
      lastName: null,
      roles: [],
      ...AccountLifecycle.active(),
      email: isPhone ? null : Email.of(parsed.identifier),
      birthDate: null,
      profileEditedAtUtcMs: null,
      sessionRevision: null,
      searchName: null,
      searchPrefixes: [],
      ...StaffLink.NONE,
    };
  },

  /** Recheck a sign-in destination against the current account snapshot. */
  holdsDestination(stored: User, parsed: ParsedIdentifier): boolean {
    if (AccountLifecycle.isErased(stored)) return false;
    const held =
      parsed.identifierChannel === IdentifierChannel.Phone
        ? stored.phone
        : stored.email;
    return sameText(held, parsed.identifier);
  },

  /** The session row may commit only for the same sole owner, access and contact proof as the mint. */
  mayIssueSession(
    signed: User,
    owners: readonly User[],
    parsed: ParsedIdentifier,
  ): boolean {
    const owner = owners[0];
    return (
      owners.length === 1 &&
      owner !== undefined &&
      owner.id === signed.id &&
      RegistrationSystem.holdsDestination(owner, parsed) &&
      owner.registrationState === signed.registrationState &&
      (owner.sessionRevision ?? null) === (signed.sessionRevision ?? null) &&
      owner.roles.length === signed.roles.length &&
      owner.roles.every((role, index) => signed.roles.at(index) === role)
    );
  },

  /**
   * `verifyOtp`'s tx-2 decision for the uid Auth answered (F2-9), on the
   * transaction's own read of `users/{uid}`:
   *
   * - **absent** → the stub ({@link provision}) to create, and sign into;
   * - **`PROVISIONED`, its login-channel contact (`phone` for a phone,
   *   `email` for an e-mail) equal to the parsed identifier** → that stub
   *   as read, nothing to write (the first-verification race's winner, or a
   *   re-run that lost its `Create`);
   * - **`REGISTERED`, or a contact mismatch** → `IDENTITY_OTP_ACCOUNT_CONFLICT`:
   *   an orphan Auth uid is adopted only when its document is a stub of
   *   THIS destination, never signed into otherwise.
   *
   * The claims and the session kind are then read off the answered `user`,
   * never off a stub built outside the transaction.
   */
  adoptStub(
    stored: User | null,
    uid: UserId,
    parsed: ParsedIdentifier,
    owners: readonly User[],
  ): Result<StubAdoption, IdentityError> {
    if (
      owners.length > 1 ||
      (owners.length === 1 && owners[0]?.id !== uid) ||
      (stored !== null && stored.id !== uid)
    ) {
      return Result.err(IdentityError.otpAccountConflict());
    }
    if (stored === null) {
      return Result.ok({
        user: RegistrationSystem.provision(uid, parsed),
        createStub: true,
      });
    }
    if (Registration.isRegistered(stored)) {
      return Result.err(IdentityError.otpAccountConflict());
    }
    return RegistrationSystem.holdsDestination(stored, parsed)
      ? Result.ok({ user: stored, createStub: false })
      : Result.err(IdentityError.otpAccountConflict());
  },

  /**
   * The registered body written over the standing document: the profile,
   * the `REGISTERED` tag and the search keys of the new names and contact
   * channels. The account lifecycle the document holds is kept — a re-run
   * never lifts a pause — and so is its staff link (`StaffLink.of`: an
   * absent field is written as `null`, so the body always carries the key).
   */
  register(user: User, profile: RegisteredProfile): User {
    const { searchName, searchPrefixes } = SearchFieldsSystem.searchFields(
      profile.firstName,
      profile.lastName,
      profile.phone,
      profile.email,
    );
    return {
      ...user,
      registrationState: RegistrationState.Registered,
      phone: profile.phone,
      firstName: profile.firstName,
      lastName: profile.lastName,
      roles: profile.roles,
      email: profile.email,
      birthDate: profile.birthDate,
      searchName,
      searchPrefixes,
      // Kept as stored; a document written before the link existed reads as `null`.
      ...StaffLink.of(user),
    };
  },
} as const;
