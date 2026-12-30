import {
  DepositCall,
  DepositCheckout,
  DepositObservation,
  DepositProvider,
  DepositProviderState,
} from '@creativo/domains/booking/components';
import type {
  Appointment,
  DepositRecord,
  TillRecord,
} from '@creativo/domains/booking/entities';
import { BookingError, StaffEditError } from '@creativo/domains/booking/errors';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  type AppointmentId,
  type ClientOperationId,
  PriceCents,
  Result,
  UtcEpochMs,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { DepositSystem as S, type DepositAccess } from './deposit.system';

export type DepositCaller = {
  readonly callerUserId: UserId;
  readonly callerRoles: readonly string[];
};
export type DepositContext = {
  readonly visit: Appointment | null;
  readonly caller: User | null;
  readonly till: TillRecord | null;
  readonly record: DepositRecord | null;
  readonly appointmentId: AppointmentId;
  readonly now: UtcEpochMs;
  readonly provider: DepositProvider;
};
export type DepositStep = {
  readonly dispatch: DepositRecord | null;
  readonly view: DepositCall.Answer;
};
type Failure =
  BookingError.InvalidInput | ReturnType<typeof StaffEditError.forbidden>;
type Plan = Result<
  DepositStep & { readonly writes: readonly WriteOp[] },
  Failure
>;
const invalid = () => Result.err(BookingError.invalidInput('deposit'));

function trustworthy(r: DepositRecord, c: DepositContext) {
  return (
    r.id === c.appointmentId &&
    r.depositProvider === c.provider &&
    DepositCall.validStored(r)
  );
}

function authorize(c: DepositContext, caller: DepositCaller) {
  if (
    c.record &&
    c.visit?.ownerUserId === caller.callerUserId &&
    c.record.holderCustomerId !== c.visit.ownerCustomerId
  )
    return null;
  return c.caller?.id === caller.callerUserId
    ? S.access(c.visit, c.caller, caller.callerRoles, c.now)
    : null;
}

function writes(
  record: DepositRecord | null,
  previous: DepositRecord | null,
): readonly WriteOp[] {
  if (!record || record === previous) return [];
  const { id, ...body } = record;
  const {
    attemptId,
    revision,
    depositState,
    pendingAction,
    paidCents,
    refundedCents,
    currency,
    amountCents,
    updatedAtUtcMs,
    requestedAction,
    requestedBy,
    refundTargetCents,
  } = record;
  const changes = [
    WriteOp.set([Collections.Deposits, id], body),
    WriteOp.create([Collections.DepositEvents, attemptId + '-' + revision], {
      appointmentId: id,
      revision,
      attemptId,
      depositState,
      pendingAction,
      paidCents,
      refundedCents,
      currency,
      amountCents,
      updatedAtUtcMs,
      requestedAction,
      requestedBy,
      refundTargetCents,
    }),
  ];
  if (previous?.attemptId !== attemptId)
    changes.push(
      WriteOp.create([Collections.DepositAttempts, attemptId], {
        appointmentId: id,
      }),
    );
  return changes;
}

function stage(
  c: DepositContext,
  actor: DepositAccess | null,
  current: DepositRecord | null,
  observed: boolean,
  url: string | null,
): Plan {
  let next = current;
  if (current && !current.pendingAction) {
    const recovery = S.recovery(c.visit, current, c.till, c.now);
    if (recovery)
      next = {
        ...current,
        pendingAction: recovery,
        updatedAtUtcMs: c.now,
        revision: (c.record?.revision ?? 0) + 1,
        refundTargetCents:
          recovery === DepositCall.action.Refund
            ? current.paidCents
            : current.refundTargetCents,
      };
  }
  return Result.ok({
    dispatch: !observed || next?.pendingAction ? next : null,
    view: S.view(c.visit, next, c.till, c.now, c.provider, actor, url),
    writes: writes(next, c.record),
  });
}

/** A late callback may never start an operation on a replacement checkout. */
function superseded(c: DepositContext): Plan {
  return Result.ok({
    dispatch: null,
    writes: [],
    view: S.view(null, null, null, c.now, c.provider, null, null),
  });
}

function prepare(
  c: DepositContext,
  caller: DepositCaller | null,
  input: DepositCall | null,
  attemptId: ClientOperationId | null,
): Plan {
  const who = caller ? authorize(c, caller) : null;
  if (caller && !who) return Result.err(StaffEditError.forbidden());
  const r = c.record;
  if (r && !trustworthy(r, c)) return invalid();
  const a = DepositCall.action;
  if (!input || input.depositAction === a.Read)
    return stage(c, who, r, false, null);
  if (
    !caller ||
    !who ||
    !DepositCall.accepts(input) ||
    input.appointmentId !== c.appointmentId
  )
    return invalid();
  const by = who.admin ? caller.callerUserId : null;
  const intent = input.depositAction;
  if (r && r.requestId === input.operationId) {
    return r.requestedBy === by &&
      r.requestedAction === intent &&
      r.requestedRefundCents === input.refundCents
      ? stage(c, who, r, false, null)
      : invalid();
  }

  const view = S.view(c.visit, r, c.till, c.now, c.provider, who, null);
  if (r?.pendingAction || view.revision !== input.revision) return invalid();
  const request = {
    requestId: input.operationId,
    requestedBy: by,
    requestedAction: intent,
    requestedRefundCents: input.refundCents,
    revision: (r?.revision ?? 0) + 1,
    pendingAction: intent,
    updatedAtUtcMs: c.now,
  };
  if (intent === a.Start) {
    const quote = S.quote(c.visit);
    if (!view.canStart || !quote || !attemptId) return invalid();
    return stage(
      c,
      who,
      {
        ...quote,
        ...request,
        id: c.appointmentId,
        attemptId,
        depositProvider: c.provider,
        depositState: DepositCall.state.Creating,
        sessionId: null,
        expiresAtUtcMs: UtcEpochMs.plusHours(c.now, 1),
        paidAtUtcMs: null,
        paidCents: PriceCents.ZERO,
        refundedCents: PriceCents.ZERO,
        refundTargetCents: PriceCents.ZERO,
      },
      false,
      null,
    );
  }
  if (!r) return invalid();
  if (
    intent === a.Refund &&
    input.refundCents &&
    DepositCall.validRefund(view, input.refundCents)
  ) {
    return stage(
      c,
      who,
      {
        ...r,
        ...request,
        refundTargetCents: PriceCents.add(r.refundedCents, input.refundCents),
      },
      false,
      null,
    );
  }
  const sim = r.depositProvider === DepositProvider.Simulator;
  if (
    (view.canAbandon &&
      (intent === a.Abandon ||
        (sim && (intent === a.Pay || intent === a.Expire)))) ||
    (sim && who.admin && intent === a.Dispute && S.funded(r.depositState)) ||
    (sim &&
      who.admin &&
      intent === a.Resolve &&
      r.depositState === DepositProviderState.Disputed)
  ) {
    return stage(c, who, { ...r, ...request }, false, null);
  }
  return invalid();
}

/** Use the current provider snapshot, never a browser result or the event's
 * old payment state. A concurrent settlement invalidates this observation. */
function settle(
  c: DepositContext,
  caller: DepositCaller | null,
  before: DepositRecord,
  seen: DepositObservation,
): Plan {
  const who = caller ? authorize(c, caller) : null;
  if (caller && !who) return Result.err(StaffEditError.forbidden());
  const r = c.record;
  if (!r || !trustworthy(r, c)) return invalid();
  if (r.attemptId !== before.attemptId)
    return caller ? invalid() : superseded(c);
  if (r.revision !== before.revision) return stage(c, who, r, false, null);
  if (
    !DepositObservation.is(seen) ||
    !DepositCheckout.matches(r, seen) ||
    r.depositProvider !== seen.depositProvider ||
    (r.sessionId !== null && seen.sessionId !== r.sessionId) ||
    seen.paidCents < r.paidCents ||
    seen.refundedCents < r.refundedCents ||
    (r.paidAtUtcMs !== null && r.paidAtUtcMs !== seen.paidAtUtcMs)
  )
    return invalid();
  const p = DepositProviderState;
  const state = seen.providerState;
  if (
    (state === p.Expired || state === p.Failed || state === p.Pending) &&
    seen.paidCents !== 0
  )
    return invalid();
  if (state === p.Paid && seen.refundedCents !== 0) return invalid();
  if (state === p.PartiallyRefunded && seen.refundedCents === 0)
    return invalid();
  if (
    state === p.Open &&
    (seen.paidCents !== 0 ||
      (seen.depositProvider === DepositProvider.StripeTest &&
        !seen.checkoutUrl?.startsWith('https://checkout.stripe.com/')))
  )
    return invalid();
  if (
    S.funded(state) &&
    (seen.paidCents !== r.amountCents || seen.refundedCents >= seen.paidCents)
  )
    return invalid();
  if (
    state === p.Refunded &&
    (seen.refundedCents !== r.amountCents || seen.paidCents !== r.amountCents)
  )
    return invalid();
  if (
    r.pendingAction === DepositCall.action.Refund &&
    S.funded(state) &&
    seen.refundedCents < r.refundTargetCents
  )
    return invalid();
  const changed =
    r.pendingAction !== null ||
    r.depositState !== state ||
    r.refundedCents !== seen.refundedCents ||
    r.paidCents !== seen.paidCents ||
    r.sessionId === null;
  return stage(
    c,
    who,
    changed
      ? {
          ...r,
          revision: r.revision + 1,
          sessionId: seen.sessionId,
          depositState: state,
          paidCents: seen.paidCents,
          refundedCents: seen.refundedCents,
          paidAtUtcMs: seen.paidAtUtcMs,
          pendingAction: null,
          updatedAtUtcMs: c.now,
        }
      : r,
    true,
    seen.checkoutUrl,
  );
}

export const DepositSettlementSystem = { superseded, prepare, settle } as const;
