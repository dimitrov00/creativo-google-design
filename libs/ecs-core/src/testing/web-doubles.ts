import { BehaviorSubject } from 'rxjs';
import {
  type BookingCall,
  type ClientIssue,
  type FlagName,
  type OtpCode,
  type ParsedIdentifier,
  Principal,
  type RegistrationFields,
  SessionKind,
} from '@core/components';
import {
  type AppointmentId,
  OtpId,
  Result,
  type UserId,
  type UtcEpochMs,
} from '@core/primitives';
import { MediaError, PipelineError, PipelineErrorCode } from '@core/errors';
import type {
  AuthSessionPorts,
  AvatarPorts,
  CallableClient,
  CallableName,
  CallableWire,
  ClientIssuePorts,
  ClockPorts,
  FlagsPorts,
  GatewayPorts,
  IdPorts,
  MediaResolvePorts,
  OtpChallengePorts,
  StoredFile,
  TimerPorts,
  VisitEditWritePorts,
} from '@core/ports';
import {
  FIXTURE_NOW_UTC_MS,
  pinnedNowUtcMs,
  sequentialIds,
} from './test-support';

// ── The clock and the id source (`tx.port.ts`) ───────────────────────────

/** `CLOCK_PORTS` — the pinned instant, `FIXTURE_NOW_UTC_MS` unless given. */
export function memoryClockPorts(
  nowUtcMs: UtcEpochMs = FIXTURE_NOW_UTC_MS,
): ClockPorts {
  return { nowUtcMs: pinnedNowUtcMs(nowUtcMs) };
}

/** `ID_PORTS` — `prefix-1`, `prefix-2`, … in call order (`sequentialIds`). */
export function memoryIdPorts(prefix?: string): IdPorts {
  return { nextId: sequentialIds(prefix) };
}

// ── The web's wiring (Phase 4a §3.7) ──────────────────────────────────────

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

/** One callable `scriptedGatewayPorts` was dialled with, in order. */
export type GatewayCall = {
  readonly callable: CallableName;
  readonly input: unknown;
};

/** Per callable, its answer to an input — a callable the script names nothing for is `PIPELINE_UNKNOWN`. */
export type GatewayScript = {
  readonly [N in CallableName]?: (
    input: CallableWire[N]['input'],
  ) =>
    | Result<CallableWire[N]['answer'], PipelineError>
    | Promise<Result<CallableWire[N]['answer'], PipelineError>>;
};

/**
 * `GATEWAY_PORTS` — the typed `callableClient` over a script, recording
 * every call (name and input) in the spec's `calls` array. A callable the
 * script does not answer fails `PIPELINE_UNKNOWN` (recorded too).
 */
export function scriptedGatewayPorts(
  script: GatewayScript = {},
  calls: GatewayCall[] = [],
): GatewayPorts {
  const answerOf = (
    callable: CallableName,
    input: unknown,
  ): Promise<Result<unknown, PipelineError>> => {
    calls.push({ callable, input });
    const handler = script[callable] as
      | ((
          input: unknown,
        ) =>
          | Result<unknown, PipelineError>
          | Promise<Result<unknown, PipelineError>>)
      | undefined;
    return handler === undefined
      ? Promise.resolve(
          Result.err(PipelineError.bare(PipelineErrorCode.Unknown)),
        )
      : Promise.resolve(handler(input));
  };
  const callableClient = (<N extends CallableName>(name: N) =>
    (input: CallableWire[N]['input']) =>
      answerOf(name, input) as Promise<
        Result<CallableWire[N]['answer'], PipelineError>
      >) as CallableClient;
  return { callableClient };
}

/** One write `scriptedVisitEditWritePorts` was asked for, in order — named by its bundle member. */
export type VisitEditWriteCall =
  | {
      readonly port: 'sendStaffEdit';
      readonly intent: BookingCall.StaffEditIntent;
    }
  | {
      readonly port: 'saveTeamNoteText';
      readonly appointmentId: AppointmentId;
      readonly text: string | null;
    }
  | { readonly port: 'sendSeatTip'; readonly request: BookingCall.TipIntent };

/** How `scriptedVisitEditWritePorts` answers — every part optional. */
export type VisitEditWriteScript = {
  /** Every write, recorded in order — the spec's own array. */
  readonly calls?: VisitEditWriteCall[];
  /** Whether the staff-edit batch lands (`true` unless given). */
  readonly staffEdit?: boolean;
  /** Whether the team note is written (`true` unless given). */
  readonly teamNote?: boolean;
  /** Whether the tip is recorded (`true` unless given). */
  readonly seatTip?: boolean;
};

/**
 * The visit sheet's three writes (OR-4), scripted and recorded: each call
 * pushed to `calls` in the order it was made — what a `saveVisitEdit` spec
 * asserts the sequence by — and answered `true` (landed) unless the script
 * says otherwise. Nothing is stored: the store's writers own the state.
 */
export function scriptedVisitEditWritePorts(
  script: VisitEditWriteScript = {},
): VisitEditWritePorts {
  const calls = script.calls ?? [];
  return {
    sendStaffEdit: async (intent) => {
      calls.push({ port: 'sendStaffEdit', intent });
      return script.staffEdit ?? true;
    },
    saveTeamNoteText: async (appointmentId, text) => {
      calls.push({ port: 'saveTeamNoteText', appointmentId, text });
      return script.teamNote ?? true;
    },
    sendSeatTip: async (request) => {
      calls.push({ port: 'sendSeatTip', request });
      return script.seatTip ?? true;
    },
  };
}

/**
 * The client issue sink (OR-34), recording: every issue handed over is
 * pushed to `reported`, in order, one batch after another — nothing is
 * deduplicated, capped or sent (that is the web reporter's adapter).
 */
export function recordingClientIssuePorts(): {
  readonly ports: ClientIssuePorts;
  readonly reported: readonly ClientIssue[];
} {
  const reported: ClientIssue[] = [];
  return {
    reported,
    ports: {
      reportClientIssues: (issues) => {
        reported.push(...issues);
      },
    },
  };
}

/**
 * `AVATAR_PORTS` — one avatar per account in the spec's map
 * (`avatars/{uid}/original`, a `https://avatars.test/…` URL), replaced on
 * upload, `null` when none, removed in place.
 */
export function memoryAvatarPorts(
  avatars: Map<UserId, StoredFile> = new Map(),
): AvatarPorts {
  return {
    uploadAvatar: async (userId) => {
      const path = `avatars/${userId}/original`;
      const file = { path, url: `https://avatars.test/${path}` };
      avatars.set(userId, file);
      return Result.ok(file);
    },
    findAvatar: async (userId) => Result.ok(avatars.get(userId) ?? null),
    removeAvatar: async (userId) => {
      avatars.delete(userId);
      return Result.ok(undefined);
    },
  };
}

/** Which Storage paths `memoryMediaResolvePorts` refuses, and how. */
export type MediaResolveScript = {
  readonly forbidden?: readonly string[];
  readonly notFound?: readonly string[];
  readonly transient?: readonly string[];
};

/**
 * `MEDIA_RESOLVE_PORTS` — one rendition per ref, `ref.mediaWidth` wide at
 * `https://media.test/<path>`, unless the script names its path forbidden,
 * not found or transient (the permanent and the retryable failures).
 */
export function memoryMediaResolvePorts(
  script: MediaResolveScript = {},
): MediaResolvePorts {
  return {
    resolveMedia: async (ref) => {
      const path = ref.mediaPath;
      if (script.forbidden?.includes(path)) {
        return Result.err(MediaError.forbidden(path));
      }
      if (script.notFound?.includes(path)) {
        return Result.err(MediaError.notFound(path));
      }
      if (script.transient?.includes(path)) {
        return Result.err(MediaError.transient(path));
      }
      return Result.ok([
        { width: ref.mediaWidth, url: `https://media.test/${path}` },
      ]);
    },
  };
}

/** `FLAGS_PORTS` — the named flags on, every other off (all off unless given). */
export function memoryFlagsPorts(on: readonly FlagName[] = []): FlagsPorts {
  return { flagOn: (key) => on.includes(key) };
}

/** `TIMER_PORTS` — no waiting: each delay resolves at once, recorded in the spec's array. */
export function immediateTimerPorts(delays: number[] = []): TimerPorts {
  return {
    delay: async (ms) => {
      delays.push(ms);
    },
  };
}
