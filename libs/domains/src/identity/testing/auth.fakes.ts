import { BehaviorSubject } from 'rxjs';
import {
  type OtpCode,
  type ParsedIdentifier,
  Principal,
  type RegistrationFields,
  SessionKind,
} from '@creativo/domains/identity/components';
import { OtpId, Result } from '@creativo/domains/foundation/primitives';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import type {
  AuthSessionPorts,
  OtpChallengePorts,
} from '@creativo/domains/identity/ports';

/** How `memoryAuthSessionPorts` answers — every part optional. */
export type AuthSessionScript = {
  /** The live principal — shared with the spec, which `next`s it; anonymous unless given. */
  readonly principals$?: BehaviorSubject<Principal>;
  /** Each refresh's answer (`ok` unless given) — may `next` the principal it unlocks. */
  readonly refresh?: () => Result<void, PipelineError>;
  /** Each sign-out's answer; an `ok` sign-out emits the anonymous principal. */
  readonly signOut?: () => Result<void, PipelineError>;
  readonly identifier?: ParsedIdentifier | null;
  readonly displayName?: string | null;
};

/**
 * `AUTH_SESSION_PORTS` — the session over a `BehaviorSubject` of the ecs
 * `Principal` the spec scripts: `observePrincipal` replays the current one
 * and every later `next`; `refreshToken` and `signOut` answer the script
 * (an `ok` sign-out drops to `Principal.anonymous()`).
 */
export function memoryAuthSessionPorts(
  script: AuthSessionScript = {},
): AuthSessionPorts {
  const principals$ =
    script.principals$ ?? new BehaviorSubject<Principal>(Principal.anonymous());
  return {
    observePrincipal: () => principals$.asObservable(),
    refreshToken: async () => script.refresh?.() ?? Result.ok(undefined),
    signOut: async () => {
      const answer = script.signOut?.() ?? Result.ok(undefined);
      if (answer.ok) principals$.next(Principal.anonymous());
      return answer;
    },
    currentIdentifier: () => script.identifier ?? null,
    currentDisplayName: () => script.displayName ?? null,
  };
}

/** One call `memoryOtpChallengePorts` was asked, in order. */
export type OtpChallengeCall =
  | { readonly otpCall: 'REQUEST'; readonly identifier: ParsedIdentifier }
  | {
      readonly otpCall: 'VERIFY';
      readonly challengeId: OtpId;
      readonly code: OtpCode;
    }
  | {
      readonly otpCall: 'COMPLETE';
      readonly identifier: ParsedIdentifier;
      readonly fields: RegistrationFields;
    };

/** How `memoryOtpChallengePorts` answers — every part optional. */
export type OtpChallengeScript = {
  /** Every call, recorded in order — the spec's own array. */
  readonly calls?: OtpChallengeCall[];
  /** The challenge a request answers (`otp-1` unless given), or its failure. */
  readonly request?: Result<OtpId, PipelineError>;
  /** The session a verify opens (`RETURNING` unless given), or its failure. */
  readonly verify?: Result<SessionKind, PipelineError>;
  /** A registration's answer (`ok` unless given). */
  readonly complete?: Result<void, PipelineError>;
};

/** `OTP_CHALLENGE_PORTS` — the three OTP callables, scripted and recorded. */
export function memoryOtpChallengePorts(
  script: OtpChallengeScript = {},
): OtpChallengePorts {
  const calls = script.calls ?? [];
  return {
    requestOtpChallenge: async (identifier) => {
      calls.push({ otpCall: 'REQUEST', identifier });
      return script.request ?? Result.ok(OtpId.of('otp-1'));
    },
    verifyOtpChallenge: async (challengeId, code) => {
      calls.push({ otpCall: 'VERIFY', challengeId, code });
      return script.verify ?? Result.ok(SessionKind.Returning);
    },
    completeRegistration: async (identifier, fields) => {
      calls.push({ otpCall: 'COMPLETE', identifier, fields });
      return script.complete ?? Result.ok(undefined);
    },
  };
}
