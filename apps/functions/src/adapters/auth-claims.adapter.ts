import type { Auth } from 'firebase-admin/auth';
import { IdentifierChannel } from '@creativo/domains/identity/primitives';
import { Result, UserId } from '@creativo/domains/foundation/primitives';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { AttemptOutcome } from '@creativo/domains/contracts/components';
import { AuthClaims } from '@creativo/domains/identity/components';
import { ReadAsClaims } from '@creativo/domains/governance/components';
import type {
  AuthAdminPorts,
  AuthSessionRevokePorts,
  AuthUserLookupPorts,
  ReadAsTokenPorts,
} from '@creativo/domains/identity/ports';
import { FailureCodeSystem } from '@creativo/domains/contracts/systems';
import { TriggerAttemptSystem } from '@creativo/domains/governance/systems';

/**
 * The Admin-Auth bundles of `identity.port.ts` over `firebase-admin/auth`
 * (Law 9 — the factory returns the `&` of the two bundles it serves, never
 * a local record): `AuthAdminPorts` — the Auth user of a first
 * verification (`provisionAuthUser`), custom-token minting, custom claims
 * and the Auth user's display name — and `AuthUserLookupPorts` — the Auth
 * user holding a destination (`findAuthUserByDestination`), which resolves
 * the first-verification race's winner or an orphan Auth user (blueprint
 * §4.1 `verifyOtp`, F2-9).
 *
 * Beside it, `authSessionRevokePorts` serves `AuthSessionRevokePorts` —
 * Admin Auth's session revocation, `setRoles`' only (security hardening
 * S-RU-10): a factory of its own, so no other export is handed it.
 *
 * The claims bag written on the token is the component's own stored shape,
 * `AuthClaims.toToken` — the adapter maps nothing, and the token shape has
 * one source of truth beside `AuthClaims.fromToken`.
 */

/** The Admin SDK's refusal codes this adapter answers as values. */
const AuthRefusal = {
  /** `createUser` on a phone another Auth user holds — the race loser. */
  PhoneTaken: 'auth/phone-number-already-exists',
  /** `createUser` on an e-mail another Auth user holds — the race loser. */
  EmailTaken: 'auth/email-already-exists',
  /** `getUserByPhoneNumber` / `getUserByEmail` / `revokeRefreshTokens` found nobody. */
  UserNotFound: 'auth/user-not-found',
} as const;

/**
 * The Admin SDK error's own code (`auth/…`), or `null` — the ONE home of the
 * Admin-Auth error helpers, reused by `firebase-auth-eraser.adapter.ts`.
 */
export function authCodeOf(error: unknown): string | null {
  if (error === null || typeof error !== 'object' || !('code' in error)) {
    return null;
  }
  return typeof error.code === 'string' ? error.code : null;
}

/**
 * An Admin-Auth call that failed for a reason this adapter does not answer
 * as a value: `unavailable` when a retry could help (the trigger-attempt
 * vocabulary's transient codes), `unknown` otherwise; the SDK's code rides
 * as `refusal`.
 */
export function authFailure(error: unknown): PipelineError {
  const canonical = FailureCodeSystem.codeOf(error);
  const code =
    TriggerAttemptSystem.attemptOutcome(canonical) === AttemptOutcome.Transient
      ? PipelineErrorCode.Unavailable
      : PipelineErrorCode.Unknown;
  return PipelineError.of(code, null, authCodeOf(error), null);
}

export const authClaimsPorts = (
  auth: Auth,
): AuthAdminPorts & AuthUserLookupPorts => ({
  mintCustomToken: async (uid, claims) => {
    try {
      return Result.ok(
        await auth.createCustomToken(uid, AuthClaims.toToken(claims)),
      );
    } catch (error) {
      return Result.err(authFailure(error));
    }
  },

  setDisplayName: async (uid, displayName) => {
    try {
      await auth.updateUser(uid, { displayName });
      return Result.ok(undefined);
    } catch (error) {
      return Result.err(authFailure(error));
    }
  },

  provisionAuthUser: async (destination) => {
    try {
      const created = await auth.createUser(
        destination.identifierChannel === IdentifierChannel.Email
          ? { email: destination.identifier, emailVerified: true }
          : { phoneNumber: destination.identifier },
      );
      return Result.ok(UserId.of(created.uid));
    } catch (error) {
      const code = authCodeOf(error);
      return code === AuthRefusal.PhoneTaken || code === AuthRefusal.EmailTaken
        ? Result.ok(null)
        : Result.err(authFailure(error));
    }
  },

  findAuthUserByDestination: async (destination) => {
    try {
      const found =
        destination.identifierChannel === IdentifierChannel.Email
          ? await auth.getUserByEmail(destination.identifier)
          : await auth.getUserByPhoneNumber(destination.identifier);
      return Result.ok(UserId.of(found.uid));
    } catch (error) {
      return authCodeOf(error) === AuthRefusal.UserNotFound
        ? Result.ok(null)
        : Result.err(authFailure(error));
    }
  },
});

/**
 * The support read-as token (`ReadAsTokenPorts`, OR-24): a custom token for
 * the TARGET's uid carrying the target's own claims and the four read-as
 * claims beside them — the one place the two bags are joined, each spelled
 * by its own `toToken`. Firebase keeps a custom token's claims on every ID
 * token of the session it starts, so the rules and the edge read them
 * without a lookup; `impExp` is what ends it (docs/designs/support-read-as.md).
 */
export const readAsTokenPorts = (auth: Auth): ReadAsTokenPorts => ({
  mintReadAsToken: async (uid, claims, readAs, operatorRevision) => {
    try {
      return Result.ok(
        await auth.createCustomToken(uid, {
          ...AuthClaims.toToken(claims),
          ...ReadAsClaims.toToken(readAs),
          ...(operatorRevision === null
            ? {}
            : { impByRevision: operatorRevision }),
        }),
      );
    } catch (error) {
      return Result.err(authFailure(error));
    }
  },
});

/**
 * Admin Auth's session revocation (`AuthSessionRevokePorts`, security
 * hardening S-RU-10 — `setRoles`): `revokeRefreshTokens` moves the account's
 * `tokensValidAfterTime` to now, so its next refresh fails and its next
 * session is minted from the written `users.roles`. An account with no Auth
 * user (`auth/user-not-found`) has no session to end: ok. Any other failure
 * answers `authFailure` — the SDK's code, never its message.
 */
export const authSessionRevokePorts = (auth: Auth): AuthSessionRevokePorts => ({
  revokeRefreshTokens: async (uid) => {
    try {
      await auth.revokeRefreshTokens(uid);
      return Result.ok(undefined);
    } catch (error) {
      return authCodeOf(error) === AuthRefusal.UserNotFound
        ? Result.ok(undefined)
        : Result.err(authFailure(error));
    }
  },
});
