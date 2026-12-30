import { type CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import type { AppCheckOutcome } from '@creativo/domains/identity/primitives';
import { Roles } from '@creativo/domains/identity/components';
import { AccessError } from '@creativo/domains/identity/errors';
import {
  ClientOperationId,
  OperationId,
  Result,
  StoredFields,
  Tag,
  TriggerEventId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { StaffCapability } from '@creativo/domains/team/primitives';
import {
  GovernanceError,
  PrivacyError,
} from '@creativo/domains/governance/errors';
import {
  HttpsStatus as S,
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { AttemptOutcome } from '@creativo/domains/contracts/components';
import { ReadAsClaims } from '@creativo/domains/governance/components';
import type {
  AppCheckModePorts,
  ProfileLoadPorts,
} from '@creativo/domains/identity/ports';
import {
  CALLABLE_APP_CHECK_TOKEN,
  Callables,
  type CallableName,
  type ClockPorts,
  type LogContext,
  type LogContextPorts,
  type LogDigestPorts,
  type NowUtcMs,
  OPERATION_ID_FIELD,
  type OperationIdField,
  type TelemetryPorts,
} from '@creativo/domains/contracts/ports';
import type { TriggerFailurePorts } from '@creativo/domains/governance/ports';
import { AppCheckSystem } from '@creativo/domains/identity/systems';
import {
  type AttemptEvent,
  type AttemptLine,
  TriggerAttemptSystem,
} from '@creativo/domains/governance/systems';
import { WorkBudgetSystem } from '@creativo/domains/contracts/systems';
import { appCheckFactsOf } from './lib/app-check';
import {
  CALLABLE_READ_AS_ACCESS,
  directSupportAllows,
  ReadAsAccess,
} from './lib/read-as-access';
import {
  callerKnownRoles,
  callerReadAs,
  callerUserId,
} from './lib/booking/caller-roles';
import { type EdgeCode, type EdgeError, toHttpsError } from './edge-wire-table';
import { eventInstantOf, idOf, operationIdOf } from './wire/wire-read';

export {
  EDGE_DICTIONARIES,
  EDGE_WIRE,
  NamedField,
  WireShape,
  isAnswered,
  projected,
  toHttpsError,
  wireDetails,
  wireRuleOf,
} from './edge-wire-table';
export type {
  AnsweredWireRule,
  EdgeCode,
  EdgeError,
  ThrownWireRule,
  WireRule,
} from './edge-wire-table';

/**
 * THE EDGE (blueprint §4.3, D1(a)) — the one place a `Result.err` becomes an
 * `HttpsError`, and the only place, besides a pipeline's write half, that
 * telemetry is invoked. A handler in `main.ts` is `callableEdge(spec, ports,
 * pipeline(bundle))` (or `retryingTrigger` for an event); it holds no logic.
 * A callable any device may dial without a session — the client issue sink
 * (OR-34) — first passes a per-instance token bucket (`throttledCallable`).
 *
 * **The wire, flipped (Phase 4a 4A-4).** A refusal leaves as its domains
 * struct: `HttpsError(status, errorCode, details)`, `details` the struct
 * PROJECTED to its code's allowlist — `errorCode`, then `refusal`/`field`
 * where its row names them, then the scalar context
 * `WIRE_PARAM_ALLOWLIST` (`@creativo/domains/<owner>/errors` — the ONE table the web reads
 * through too) lists for the code, under the struct's own field names, as
 * the struct holds them (a wall clock as `localDate` + minutes, a list as a
 * list). A struct field that is not listed NEVER leaves: a person key
 * (`detail`), a refusal's internal `reason`, a violation list, a
 * repository's `path` and cause, a deadline no row names. An aggregate
 * carries its nested refusals as `errors`, each projected by its own row.
 *
 * The table {@link EDGE_WIRE} is TOTAL over every code of every domains
 * error dictionary ({@link EDGE_DICTIONARIES}); its statuses are the ones
 * the legacy wire answered, kept one for one — the web's retry,
 * unauthenticated and blocked paths read them.
 */

// ── Work budget ────────────────────────────────────────────────────────────

/** Cloud Functions gen 2's timeout when a definition sets none. */
export const PLATFORM_TIMEOUT_SECONDS = 60;

/**
 * One invocation's allowance of new work, started when the edge starts the
 * handler (`work-budget.ts`'s `timeBudget`, as data plus the one clock
 * question): a budgeted walk takes no new unit once `spent()`.
 */
export type WorkBudget = {
  /** The instant the edge started the handler — a stamp, read once off the clock port. */
  readonly startedAtUtcMs: UtcEpochMs;
  /** The allowance, in milliseconds of elapsed time (a span, not an instant). */
  readonly limitMs: number;
  readonly spent: () => boolean;
};

export const workBudget = (nowUtcMs: NowUtcMs, limitMs: number): WorkBudget => {
  const startedAtUtcMs = nowUtcMs();
  return {
    startedAtUtcMs,
    limitMs,
    spent: () => WorkBudgetSystem.isSpent(startedAtUtcMs, nowUtcMs(), limitMs),
  };
};

// ── Throttle ───────────────────────────────────────────────────────────────

/**
 * A callable's admission rate on ONE instance: a bucket that holds
 * `capacity` calls (the burst it absorbs) and earns one call back every
 * `refillMsPerCall` milliseconds — twenty a second is `50`, one every
 * twenty seconds `20_000`. Per instance, never global — the definition's
 * `maxInstances` bounds the whole.
 */
export type ThrottleRate = {
  readonly capacity: number;
  readonly refillMsPerCall: number;
};

/**
 * One instance's bucket, in milliseconds of refill — every elapsed
 * millisecond earns one, and a call costs `refillMsPerCall` of them — so
 * the refill is a whole number at any rate and no fraction drifts, as of
 * the instant it was last filled.
 */
export type TokenBucket = {
  readonly creditMs: number;
  readonly filledAtUtcMs: UtcEpochMs;
};

/** One call's turn at the bucket: admitted or not, and the bucket it leaves behind. */
export type BucketTurn = {
  readonly admitted: boolean;
  readonly bucket: TokenBucket;
};

/** A full bucket — how an instance starts. */
export function fullBucket(
  rate: ThrottleRate,
  nowUtcMs: UtcEpochMs,
): TokenBucket {
  return {
    creditMs: rate.capacity * rate.refillMsPerCall,
    filledAtUtcMs: nowUtcMs,
  };
}

/**
 * One call's turn — pure: the bucket refilled for the time since it was
 * last filled, never past its capacity, then one call taken when a whole
 * one is there. A clock that stepped back refills nothing and re-anchors
 * the bucket on now (an elapsed-time rule on stamps, Law 7.3 T2: a
 * cooldown).
 */
export function takeToken(
  rate: ThrottleRate,
  bucket: TokenBucket,
  nowUtcMs: UtcEpochMs,
): BucketTurn {
  const elapsedMs = Math.max(
    0,
    UtcEpochMs.elapsedMs(bucket.filledAtUtcMs, nowUtcMs),
  );
  const creditMs = Math.min(
    rate.capacity * rate.refillMsPerCall,
    bucket.creditMs + elapsedMs,
  );
  const admitted = creditMs >= rate.refillMsPerCall;
  return {
    admitted,
    bucket: {
      creditMs: admitted ? creditMs - rate.refillMsPerCall : creditMs,
      filledAtUtcMs: nowUtcMs,
    },
  };
}

/**
 * A per-instance token bucket over the clock port: the bucket lives in this
 * closure — module state of the composition root, so each instance (each
 * cold start) has its own — full at its first call, one {@link takeToken}
 * per call after. What it answers is the admission question a throttled
 * callable asks before anything else (an edge closure, no port).
 */
export const tokenBucket = (
  rate: ThrottleRate,
  nowUtcMs: NowUtcMs,
): (() => boolean) => {
  let bucket: TokenBucket | null = null;
  return () => {
    const now = nowUtcMs();
    const turn = takeToken(rate, bucket ?? fullBucket(rate, now), now);
    bucket = turn.bucket;
    return turn.admitted;
  };
};

// ── The wrappers ───────────────────────────────────────────────────────────

/** What the edge itself reads: telemetry and the clock (`ClockPorts`, flatten-spec T4). */
export type EdgePorts = TelemetryPorts & ClockPorts;

/**
 * What a callable's edge reads (audit-hardening WS-4.2, RU-26): the edge's
 * own ports, the per-invocation log scope, the keyed input digest the
 * composition root notes after a decode, and the App Check switch it reads
 * per call (security hardening S-RU-17) — `EdgePorts` keep their members.
 */
export type CallableEdgePorts = EdgePorts &
  LogContextPorts &
  LogDigestPorts &
  ProfileLoadPorts &
  AppCheckModePorts;

/**
 * What a retrying trigger's edge reads (audit-hardening WS-6, RU-32): the
 * edge's own ports and the dead-letter writer `retryingTrigger` records a
 * delivery it gives up on through — `EdgePorts` keep their members.
 */
export type TriggerEdgePorts = EdgePorts & TriggerFailurePorts;

/**
 * What a traced handler may tell its edge mid-call (WS-4.2): the decoded
 * command's keyed digest (`LogDigestSystem.digestOf`, `null` with no key),
 * printed as the outcome line's `inputDigest` and added to the scope.
 */
export type CallTrace = {
  readonly noteInputDigest: (digest: string | null) => void;
};

/** The trace an untraced callable (the sink) is handed: it records nothing. */
const NO_TRACE: CallTrace = { noteInputDigest: () => undefined };

/**
 * How an invocation ended, as its ONE outcome line says it: the
 * `LogEvent`, its level, the code (`null` on success) and the status the
 * wire carried (`'ok'` for an answer, an answered refusal included).
 */
type Outcome = {
  readonly level: 'info' | 'warn' | 'error';
  readonly msg: LogEvent;
  readonly errorCode: string | null;
  readonly wireStatus: string;
  /**
   * The capability a staff-access refusal names (`ACCESS_DENIED`,
   * `ACCESS_OWN_ONLY` — staff permissions P11), else `null`: a rise in
   * refusals for one capability after a change means the owner cut
   * something people need. A tag, never a person.
   */
  readonly staffCapability: StaffCapability | null;
};

/** The `errorCode` an `HttpsError`'s details carry (the flipped wire, 4A-4), else `null`. */
function wireCodeOf(error: HttpsError): string | null {
  const code = StoredFields.field(error.details, 'errorCode');
  return typeof code === 'string' ? code : null;
}

/** The capability an `HttpsError`'s details name — what its code's allowlist let leave — else `null`. */
function wireCapabilityOf(error: HttpsError): StaffCapability | null {
  const capability = StoredFields.field(error.details, 'staffCapability');
  return Tag.has(StaffCapability, capability) ? capability : null;
}

/**
 * A thrown `HttpsError` — a refusal or a decoder's own — as its outcome:
 * warn, its status; but an `internal` one (a store failure answered as the
 * callable's coded failure, the streak publish's `…_STORE_FAILED`) is a
 * failure, not a refusal — error, `callable.failed`, as an unexpected throw.
 */
function thrownOutcome(error: HttpsError, errorCode: string | null): Outcome {
  const failed = error.code === S.Internal;
  return {
    level: failed ? 'error' : 'warn',
    msg: failed ? LogEvent.CallableFailed : LogEvent.CallableRefused,
    errorCode,
    wireStatus: error.code,
    staffCapability: wireCapabilityOf(error),
  };
}

/**
 * The correlation fields ONE invocation binds (WS-4.2): the callable, the
 * operation id its payload carries in its `OPERATION_ID_FIELD` (a
 * client-minted key of the right shape, else `null` — never refused here),
 * the VERIFIED uid, the claim's known roles and the request's App Check
 * outcome (security hardening S-RU-17: `null` while the switch is OFF, the
 * tag under MONITOR / ENFORCE — never the token). Ids, codes, tags and
 * roles only (R36 / T5).
 */
function invocationContext(
  callable: CallableName,
  request: CallableRequest<unknown>,
  appCheckOutcome: AppCheckOutcome | null,
): LogContext {
  const idField =
    (StoredFields.field(OPERATION_ID_FIELD, callable) as
      OperationIdField | null | undefined) ?? null;
  return {
    callable,
    operationId: idField === null ? null : operationIdOf(request.data, idField),
    uid: callerUserId(request),
    roles: callerKnownRoles(request),
    appCheckOutcome,
  };
}

/** The platform's own answer to an uncaught throw: `internal`, `INTERNAL`, no details. */
const PLATFORM_INTERNAL_MESSAGE = 'INTERNAL';

/**
 * A throw the handler did not answer. An `HttpsError` passes through as
 * thrown; anything else is tracked — ids and the callable's name, never the
 * payload — and answered with the callable's coded failure, or with the
 * platform's bare INTERNAL exactly as an uncaught throw is answered.
 */
function unexpected(
  callable: CallableName,
  failureCode: EdgeCode | null,
  ports: TelemetryPorts,
  thrown: unknown,
): HttpsError {
  if (thrown instanceof HttpsError) return thrown;
  ports.trackError(thrown, { callable });
  return failureCode === null
    ? new HttpsError(S.Internal, PLATFORM_INTERNAL_MESSAGE)
    : toHttpsError({ errorCode: failureCode });
}

/** How one callable meets the wire — `N`, its name, keys its wire answer (`WireAnswer<N>`). */
export type CallableSpec<N extends CallableName = CallableName> = {
  readonly callable: N;
  /**
   * The code an infrastructure failure answers with — the callable's coded
   * `internal` (`BOOKING_COMMIT_STORE_FAILED`) — or `null` for the
   * platform's bare INTERNAL.
   */
  readonly failureCode: EdgeCode | null;
  /** The definition's `timeoutSeconds`, which the work budget is a share of; `null`: the platform's. */
  readonly timeoutSeconds: number | null;
  /**
   * Whether the invocation is traced (WS-4.2, DEP-18): a scope bound around
   * the handler and ONE outcome line. `false` for the client issue sink
   * alone (RU-24 — OR-34's privacy by shape: no uid, no line of ours).
   */
  readonly traced: boolean;
};

/**
 * THE READ-AS GATE (OR-24, docs/designs/support-read-as.md): `null` for a
 * plain session; for a token that names a support read-as, the refusal —
 * `GOVERNANCE_IMPERSONATION_EXPIRED` once its window is over (or when its
 * claims do not read: a malformed claim is an ended read-as, never a plain
 * session), `GOVERNANCE_IMPERSONATION_READ_ONLY` on a callable the table
 * closes (`CALLABLE_READ_AS_ACCESS`). The rules hold the same two lines for
 * the browser's own reads and writes.
 */
export function readAsRefusal(
  callable: CallableName,
  request: CallableRequest<unknown>,
  nowUtcMs: UtcEpochMs,
): GovernanceError | null {
  const readAs = callerReadAs(request);
  if (!readAs.claimed) return null;
  const claims = readAs.claims;
  if (claims === null || !ReadAsClaims.isLive(claims, nowUtcMs)) {
    return GovernanceError.impersonationExpired();
  }
  // eslint-disable-next-line security/detect-object-injection -- `callable` is a closed `CallableName` literal and the table is total over it.
  return CALLABLE_READ_AS_ACCESS[callable] === ReadAsAccess.Closed
    ? GovernanceError.impersonationReadOnly(claims.readAsSessionId)
    : null;
}

/**
 * A fresh ID token may still originate from a custom token minted before
 * the transfer. Compare its signed revision to the live account. Read-as
 * sessions belong to both the target and the support operator.
 */
async function sessionRefusal(
  ports: ProfileLoadPorts,
  request: CallableRequest<unknown>,
  callable: CallableName,
): Promise<EdgeError | null> {
  if (
    !request.auth ||
    callable === Callables.RequestOtpChallenge ||
    callable === Callables.VerifyOtpChallenge ||
    callable === Callables.ReportClientIssues
  )
    return null;
  const uid = callerUserId(request);
  if (uid === null)
    return PipelineError.bare(PipelineErrorCode.Unauthenticated);
  const support = callerReadAs(request).claims;
  const checks = [{ uid, field: 'sessionRevision' }];
  if (support !== null)
    checks.push({ uid: support.readAsByUserId, field: 'impByRevision' });
  for (const check of checks) {
    const stored = await ports.loadProfile(check.uid);
    if (!stored.ok) return PipelineError.bare(PipelineErrorCode.Unavailable);
    const signed = StoredFields.field(request.auth.token, check.field);
    if ((signed ?? null) !== (stored.value?.sessionRevision ?? null)) {
      return PipelineError.bare(PipelineErrorCode.Unauthenticated);
    }
    // A read-as already passed the stricter table above. A direct operator
    // only has shop authority when BOTH token and live account are Admin.
    // Neither a stale Admin claim nor an additional staff role unlocks writes.
    if (support === null) {
      const claims = callerKnownRoles(request);
      const roles = Array.isArray(stored.value?.roles)
        ? Roles.known(stored.value.roles)
        : [];
      const restricted =
        Roles.isSupportOnly(claims) ||
        Roles.isSupportOnly(roles) ||
        (Roles.runsReadAs(claims) && !Roles.assignsRoles(roles)) ||
        (Roles.runsReadAs(roles) && !Roles.assignsRoles(claims));
      if (restricted && !directSupportAllows(callable, request.data)) {
        // Keep the existing owner-only refusal codes on their public wires.
        switch (callable) {
          case Callables.SetRoles:
            return GovernanceError.rolesForbidden(uid);
          case Callables.SetStaffPermissions:
            return GovernanceError.permissionsForbidden(uid);
          case Callables.ExportClientData:
          case Callables.PreviewClientErasure:
          case Callables.EraseClient:
            return PrivacyError.forbidden();
          default:
            return AccessError.notStaff();
        }
      }
    }
  }
  return null;
}

/**
 * A pipeline as a callable handler: `Result.ok` is the answer, every
 * `Result.err` is thrown as the table says, and an infrastructure throw is
 * tracked and answered as {@link unexpected} says. A callable that answers
 * its own refusal (the rhythm's publish, `loyalty.wire.ts`) returns it as
 * `Result.ok`, so its outcome line is `callable.completed`; an ANSWERED
 * code that reaches the table as a `Result.err` was wired to a callable
 * that does not answer it, and leaves `internal` ({@link toHttpsError}). The budget is a share of whichever gives up first — the platform's
 * timeout or the callable client's 70 s wait.
 *
 * **Traced (WS-4.2, DEP-18).** A traced callable runs its handler inside
 * a log scope bound ONCE (`bindLogContext`: `callable`, `operationId`,
 * `uid`, `roles` — every `log` line of the invocation carries them) and
 * writes ONE outcome line: `callable.completed` (info) for an answer,
 * `callable.refused` (warn) for a thrown refusal or a decoder's own
 * `HttpsError` (its status), and
 * `callable.failed` (error) for an unexpected throw (`'internal'`, the
 * coded failure as `errorCode`) — tracked once, as before. The line holds
 * `{ callable, operationId, uid, roles, appCheckOutcome, errorCode,
 * wireStatus, durationMs, inputDigest }`; the answer is unchanged.
 *
 * **App Check FIRST (security hardening S-RU-17, S-L-1).** Before anything
 * is decoded, digested or run, the edge reads the switch
 * (`ports.appCheckMode()`) and the request's facts ({@link appCheckFactsOf}
 * — presence and the platform's verdict, never the token) and asks
 * `AppCheckSystem.verdictOf`, with the callable's token use
 * (`CALLABLE_APP_CHECK_TOKEN`). OFF reports nothing (`appCheckOutcome:
 * null`); MONITOR reports the outcome and refuses nothing; ENFORCE refuses
 * a missing or unverified token (`APP_CHECK_REQUIRED`) and a replayed one
 * on a limited-use callable (`APP_CHECK_REPLAYED`), both
 * `failed-precondition`: a traced callable writes ONE `callable.refused`
 * line carrying the tag and never runs its handler; the untraced sink is
 * refused with no line (RU-24).
 *
 * **The read-as gate next (OR-24).** A token that names a support read-as
 * is refused past its window, and on every callable the read-as table
 * closes ({@link readAsRefusal}) — through the same outcome path, so the
 * line names the refusal and its code; the handler never runs.
 */
export const callableEdge =
  <In, Out>(
    spec: CallableSpec,
    ports: CallableEdgePorts,
    handle: (
      request: CallableRequest<In>,
      budget: WorkBudget,
      trace: CallTrace,
    ) => Promise<Result<Out, EdgeError>>,
  ) =>
  async (request: CallableRequest<In>): Promise<Out> => {
    const verdict = AppCheckSystem.verdictOf(
      ports.appCheckMode(),
      appCheckFactsOf(request as CallableRequest<unknown>),
      CALLABLE_APP_CHECK_TOKEN[spec.callable],
    );
    if (!spec.traced && !verdict.ok) throw toHttpsError(verdict.error);
    // The read-as gate (OR-24), on the same footing as App Check: a refused
    // call never reaches its handler.
    const readAs = readAsRefusal(
      spec.callable,
      request as CallableRequest<unknown>,
      ports.nowUtcMs(),
    );
    if (!spec.traced && readAs !== null) throw toHttpsError(readAs);
    const budget = workBudget(
      ports.nowUtcMs,
      WorkBudgetSystem.callableBudgetMs(
        spec.timeoutSeconds ?? PLATFORM_TIMEOUT_SECONDS,
      ),
    );
    if (!spec.traced) {
      return settleCallable(
        await attempt(spec, ports, handle, request, budget, NO_TRACE),
      );
    }
    const context = invocationContext(
      spec.callable,
      request as CallableRequest<unknown>,
      verdict.ok ? verdict.value : verdict.error.appCheckOutcome,
    );
    // A refused request never reaches its handler: nothing decoded,
    // digested or run — the refusal settles through the same outcome path.
    const run = !verdict.ok
      ? async (): Promise<Result<Out, EdgeError>> => verdict
      : readAs !== null
        ? async (): Promise<Result<Out, EdgeError>> => Result.err(readAs)
        : async (
            req: CallableRequest<In>,
            work: WorkBudget,
            trace: CallTrace,
          ): Promise<Result<Out, EdgeError>> => {
            const refused = await sessionRefusal(ports, req, spec.callable);
            return refused ? Result.err(refused) : handle(req, work, trace);
          };
    return ports.bindLogContext(context, async () => {
      let inputDigest: string | null = null;
      const trace: CallTrace = {
        noteInputDigest: (digest) => {
          inputDigest = digest;
          ports.addLogContext({ inputDigest: digest });
        },
      };
      const settled = await attempt(spec, ports, run, request, budget, trace);
      const outcome = outcomeOf(spec, settled);
      ports.log(outcome.level, outcome.msg, {
        ...context,
        errorCode: outcome.errorCode,
        // Only a staff-access refusal names one; every other line is as it was.
        ...(outcome.staffCapability === null
          ? {}
          : { staffCapability: outcome.staffCapability }),
        wireStatus: outcome.wireStatus,
        durationMs: UtcEpochMs.elapsedMs(
          budget.startedAtUtcMs,
          ports.nowUtcMs(),
        ),
        inputDigest,
      });
      return settleCallable(settled);
    });
  };

/** How a handler run settled — the ONLY source of these strings (Law 1). */
const SettledAs = { Result: 'RESULT', Thrown: 'THROWN' } as const;

/** One handler run, settled into what the edge does with it — never a throw. */
type Settled<Out> =
  | {
      readonly settledAs: typeof SettledAs.Result;
      readonly result: Result<Out, EdgeError>;
    }
  | {
      readonly settledAs: typeof SettledAs.Thrown;
      readonly thrown: HttpsError;
      readonly unexpected: boolean;
    };

/** Runs the handler; a throw becomes the `HttpsError` {@link unexpected} answers (tracked there, once). */
async function attempt<In, Out>(
  spec: CallableSpec,
  ports: EdgePorts,
  handle: (
    request: CallableRequest<In>,
    budget: WorkBudget,
    trace: CallTrace,
  ) => Promise<Result<Out, EdgeError>>,
  request: CallableRequest<In>,
  budget: WorkBudget,
  trace: CallTrace,
): Promise<Settled<Out>> {
  try {
    return {
      settledAs: SettledAs.Result,
      result: await handle(request, budget, trace),
    };
  } catch (thrown) {
    return {
      settledAs: SettledAs.Thrown,
      thrown: unexpected(spec.callable, spec.failureCode, ports, thrown),
      unexpected: !(thrown instanceof HttpsError),
    };
  }
}

/** What the caller gets: the answer, or the throw. */
function settleCallable<Out>(settled: Settled<Out>): Out {
  if (settled.settledAs === SettledAs.Thrown) throw settled.thrown;
  const result = settled.result;
  if (result.ok) return result.value;
  throw toHttpsError(result.error);
}

/** The outcome line's verdict over a settled run — the same branches {@link settleCallable} takes. */
function outcomeOf<Out>(spec: CallableSpec, settled: Settled<Out>): Outcome {
  if (settled.settledAs === SettledAs.Thrown) {
    return settled.unexpected
      ? {
          level: 'error',
          msg: LogEvent.CallableFailed,
          errorCode: spec.failureCode,
          wireStatus: settled.thrown.code,
          staffCapability: null,
        }
      : thrownOutcome(settled.thrown, wireCodeOf(settled.thrown));
  }
  const result = settled.result;
  if (result.ok) {
    return {
      level: 'info',
      msg: LogEvent.CallableCompleted,
      errorCode: null,
      wireStatus: 'ok',
      staffCapability: null,
    };
  }
  return thrownOutcome(toHttpsError(result.error), result.error.errorCode);
}

/** The answer a throttled call gets: the status's own name, as the platform's bare INTERNAL is named. */
const THROTTLED_MESSAGE = 'RESOURCE_EXHAUSTED';

/**
 * A callable behind its instance's token bucket ({@link tokenBucket}): a
 * call the bucket admits runs the handler as it is; one it refuses is
 * answered `resource-exhausted` before anything is read — no details, no
 * line of ours (the platform's request log counts it, HTTP 429), so a flood
 * costs neither a decode nor a log line.
 */
export const throttledCallable =
  <In, Out>(
    admit: () => boolean,
    handle: (request: CallableRequest<In>) => Promise<Out>,
  ) =>
  async (request: CallableRequest<In>): Promise<Out> => {
    if (!admit()) throw new HttpsError(S.ResourceExhausted, THROTTLED_MESSAGE);
    return handle(request);
  };

/** How one retrying trigger meets the platform. */
export type TriggerSpec = {
  /** The export's name — the `fn` of the attempt line. */
  readonly fn: string;
  /** The definition's `timeoutSeconds`; `null`: the platform's. */
  readonly timeoutSeconds: number | null;
};

/** What the attempt line reads off a delivery: its id and its own wire time. */
export type DeliveredEvent = { readonly id: string; readonly time: string };

/**
 * A `retry: true` trigger's tail (`trigger-attempts.ts`'s `reportAttempt`):
 * a failed attempt logs its ONE line — ids and codes, and how deep into
 * the retry window it is — then rethrows what a redelivery could fix and
 * returns on the rest, which would fail the same way for the whole window.
 *
 * The dead letter (audit-hardening WS-6, DEP-23): after the line, a
 * delivery `TriggerAttemptSystem.deadLetter` gives up on — a PERMANENT
 * failure, or a TRANSIENT one in the window's last stretch — is recorded
 * once at `triggerFailures/{eventId}` ({@link recordDeadLetter}). Neither
 * the verdict nor the rethrow depends on that write.
 */
export const retryingTrigger =
  <E extends DeliveredEvent>(
    spec: TriggerSpec,
    ports: TriggerEdgePorts,
    handle: (event: E, budget: WorkBudget) => Promise<void>,
  ) =>
  async (event: E): Promise<void> => {
    const budget = workBudget(
      ports.nowUtcMs,
      WorkBudgetSystem.budgetMsFor(
        spec.timeoutSeconds ?? PLATFORM_TIMEOUT_SECONDS,
      ),
    );
    try {
      await handle(event, budget);
    } catch (thrown) {
      const failure = TriggerAttemptSystem.attemptFailure(thrown);
      const nowUtcMs = ports.nowUtcMs();
      const line = TriggerAttemptSystem.attemptLine(
        spec.fn,
        attemptEventOf(event),
        failure,
        nowUtcMs,
      );
      ports.log(
        'error',
        LogEvent.TriggerAttemptFailed,
        attemptLineFields(line),
      );
      if (TriggerAttemptSystem.deadLetter(failure, line.ageMs)) {
        await recordDeadLetter(ports, line, nowUtcMs);
      }
      if (failure.attemptOutcome === AttemptOutcome.Transient) throw thrown;
    }
  };

/**
 * Writes one attempt line's dead letter (WS-6, RU-32) — never throws: a
 * refused write, or a writer that throws, is logged as ONE
 * `trigger.failure_not_recorded` line (ids and the write's own code, judged
 * as `TriggerAttemptSystem` judges any failure) and the trigger's verdict
 * stands as it was.
 */
async function recordDeadLetter(
  ports: TriggerEdgePorts,
  line: AttemptLine,
  nowUtcMs: UtcEpochMs,
): Promise<void> {
  let refusal: unknown;
  try {
    const written = await ports.writeTriggerFailure(
      TriggerAttemptSystem.triggerFailure(line, nowUtcMs),
    );
    if (written.ok) return;
    refusal = written.error;
  } catch (thrown) {
    refusal = thrown;
  }
  ports.log('error', LogEvent.TriggerFailureNotRecorded, {
    fn: line.fn,
    eventId: line.eventId,
    errorCode: TriggerAttemptSystem.attemptFailure(refusal).failureCode,
  });
}

/**
 * THE ONE attempt line, in the flipped vocabulary (Phase 4a 4A-2 (c)) —
 * `{ fn, eventId, outcome, errorCode, ageMs, documentPath,
 * writeOperationId }`: `outcome` the SCREAMING `AttemptOutcome`,
 * `errorCode` the failure's code as `TriggerAttemptSystem` judged it, the
 * written document and the operation id it carries (WS-4.3, DEP-19 — the
 * join from a failed trigger back to the callable that wrote). Operator
 * telemetry, never a user surface; every retrying trigger and every
 * survived failure (`triggers.wire.ts`) logs through it.
 */
export function attemptLineFields(line: AttemptLine): Record<string, unknown> {
  return {
    fn: line.fn,
    eventId: line.eventId,
    outcome: line.attemptOutcome,
    errorCode: line.failureCode,
    ageMs: line.ageMs,
    documentPath: line.documentPath,
    writeOperationId: line.writeOperationId,
  };
}

/**
 * A side of a write event that exists, read defensively: its body, else
 * `undefined`. A snapshot's `exists` and `data()` live on its prototype
 * (the Admin SDK's getter and method), so they are read as members.
 */
function existingBody(side: unknown): unknown {
  if (side === null || typeof side !== 'object') return undefined;
  const snapshot = side as {
    readonly exists?: unknown;
    readonly data?: unknown;
  };
  if (snapshot.exists !== true || typeof snapshot.data !== 'function') {
    return undefined;
  }
  return (snapshot.data as () => unknown).call(side);
}

/**
 * What a delivery says about the write that woke it (audit-hardening WS-4.3,
 * DEP-19): `event.document` (the written path — ids only) and the
 * `writeOperationId` the after-image (else the before-image, on a delete)
 * carries, read in the shape the server stamps — the client-minted key's
 * shape (`ClientOperationId.inPayload`, `[A-Za-z0-9_-]{16,64}`), then a
 * plain id (`OperationId.parse`), never a cast (Law 7.4). Anything else —
 * free text a browser writer put on a governed document, an over-length
 * value, a reserved name — reads `null` (review round 2, the DEP-19
 * amendment) and never refuses the attempt. A schedule tick names neither.
 */
export function attemptProvenanceOf(event: unknown): {
  readonly documentPath: string | null;
  readonly writeOperationId: OperationId | null;
} {
  const document = StoredFields.field(event, 'document');
  const data = StoredFields.field(event, 'data');
  const body =
    existingBody(StoredFields.field(data, 'after')) ??
    existingBody(StoredFields.field(data, 'before'));
  const sent = ClientOperationId.inPayload(body, 'writeOperationId');
  return {
    documentPath: typeof document === 'string' ? document : null,
    writeOperationId: sent === null ? null : idOf(sent, OperationId.parse),
  };
}

/** A delivery as the attempt verdict reads it: its id, its own time and its provenance. */
export function attemptEventOf(event: DeliveredEvent): AttemptEvent {
  return {
    id: TriggerEventId.of(event.id),
    eventAtUtcMs: eventInstantOf(event.time),
    ...attemptProvenanceOf(event),
  };
}
