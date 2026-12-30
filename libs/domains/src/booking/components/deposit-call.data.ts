import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  AppointmentId,
  ClientOperationId,
  CustomerId,
  LocationId,
  ServiceId,
  OperationId,
  UserId,
  UtcEpochMs,
  Currency,
  PriceCents,
  Result,
  StoredFields,
  Tag,
} from '@creativo/domains/foundation/primitives';
import {
  DepositCheckout,
  DepositProvider,
  DepositProviderState,
  DepositSimulation,
} from './deposit-provider.data';

const action = {
  Read: 'READ',
  Start: 'START',
  Abandon: 'ABANDON',
  Refund: 'REFUND',
  ...DepositSimulation,
} as const;
const state = {
  Unavailable: 'UNAVAILABLE',
  Ready: 'READY',
  Creating: 'CREATING',
  Review: 'REVIEW',
  ...DepositProviderState,
} as const;

/** A booking reference and a compare-and-set revision. The customer never
 * supplies a price, payment identifier, currency or redirect destination. */
export type DepositCall = {
  readonly depositAction: DepositCall.Action;
  readonly appointmentId: AppointmentId;
  readonly operationId: ClientOperationId;
  readonly revision: number;
  readonly refundCents: PriceCents | null;
};

function accepts(raw: unknown): raw is DepositCall {
  const x = CallAnswer.read(raw);
  if (!x || Object.keys(x).length !== 5) return false;
  const amount = x['refundCents'];
  return (
    Tag.has(action, x['depositAction']) &&
    AppointmentId.is(x['appointmentId']) &&
    ClientOperationId.is(x['operationId']) &&
    StoredFields.isCount(x['revision']) &&
    (x['depositAction'] === action.Refund
      ? PriceCents.is(amount) && amount > 0
      : amount === null)
  );
}

function answer(raw: unknown): raw is DepositCall.Answer {
  const x = CallAnswer.read(raw);
  if (!x || Object.keys(x).length !== 13 || !Tag.has(state, x['depositState']))
    return false;
  const amount = x['amountCents'],
    paid = x['paidCents'],
    refunded = x['refundedCents'];
  const cap = x['refundableCents'],
    url = x['checkoutUrl'];
  return (
    StoredFields.isCount(x['revision']) &&
    PriceCents.is(amount) &&
    PriceCents.is(paid) &&
    paid <= amount &&
    PriceCents.is(refunded) &&
    refunded <= paid &&
    PriceCents.is(cap) &&
    cap <= paid - refunded &&
    (x['dueCents'] === null || PriceCents.is(x['dueCents'])) &&
    typeof x['simulated'] === 'boolean' &&
    typeof x['canStart'] === 'boolean' &&
    typeof x['canRefund'] === 'boolean' &&
    typeof x['fullRefundOnly'] === 'boolean' &&
    (!x['fullRefundOnly'] || x['canRefund']) &&
    typeof x['canAbandon'] === 'boolean' &&
    (url === null ||
      (x['depositState'] === state.Open &&
        x['simulated'] === false &&
        typeof url === 'string' &&
        /^https:\/\/checkout\.stripe\.com\/[A-Za-z0-9/][^\s\\]*$/.test(url)))
  );
}

/** Both the till and checkout must refuse malformed balances, including
 * extra fields that could carry a URL, provider payload or personal data. */
function validStored(raw: unknown): boolean {
  const x = CallAnswer.read(raw);
  if (!x || Object.keys(x).length !== 23 || !DepositCheckout.is(raw))
    return false;
  const paid = x['paidCents'],
    refunded = x['refundedCents'],
    target = x['refundTargetCents'];
  const pending = x['pendingAction'],
    requested = x['requestedAction'],
    requestedAmount = x['requestedRefundCents'];
  const session = x['sessionId'],
    current = x['depositState'];
  return (
    AppointmentId.is(x['id']) &&
    CustomerId.is(x['holderCustomerId']) &&
    LocationId.is(x['locationId']) &&
    ServiceId.is(x['serviceId']) &&
    StoredFields.isCount(x['revision']) &&
    x['revision'] > 0 &&
    raw.currency === Currency.EUR &&
    PriceCents.is(x['principalCents']) &&
    raw.amountCents <= x['principalCents'] &&
    Tag.has(DepositProvider, x['depositProvider']) &&
    ClientOperationId.is(x['requestId']) &&
    (x['requestedBy'] === null || UserId.is(x['requestedBy'])) &&
    UtcEpochMs.is(x['updatedAtUtcMs']) &&
    (session === null
      ? pending === action.Start && current === state.Creating
      : OperationId.is(session) &&
        Tag.has(DepositProviderState, current) &&
        pending !== action.Start) &&
    Tag.has(action, requested) &&
    requested !== action.Read &&
    (pending === null ||
      (Tag.has(action, pending) && pending !== action.Read)) &&
    (requested === action.Refund
      ? PriceCents.is(requestedAmount) && requestedAmount > 0
      : requestedAmount === null) &&
    PriceCents.is(paid) &&
    PriceCents.is(refunded) &&
    PriceCents.is(target) &&
    (paid === 0
      ? x['paidAtUtcMs'] === null
      : UtcEpochMs.is(x['paidAtUtcMs'])) &&
    refunded <= paid &&
    paid <= raw.amountCents &&
    target <= raw.amountCents
  );
}

export const DepositCall = {
  validStored,
  action,
  state,
  accepts,
  validRefund(view: DepositCall.Answer, amount: PriceCents): boolean {
    return (
      view.canRefund &&
      PriceCents.is(amount) &&
      amount > 0 &&
      amount <= view.refundableCents &&
      (!view.fullRefundOnly || amount === view.refundableCents)
    );
  },
  decode(raw: unknown): Result<DepositCall.Answer, PipelineError> {
    return answer(raw) ? Result.ok(raw) : CallAnswer.unusable();
  },
} as const;

export namespace DepositCall {
  export type Action = (typeof action)[keyof typeof action];
  export type State = (typeof state)[keyof typeof state];
  export type Answer = {
    readonly depositState: State;
    readonly revision: number;
    readonly amountCents: PriceCents;
    readonly paidCents: PriceCents;
    readonly refundedCents: PriceCents;
    readonly refundableCents: PriceCents;
    readonly dueCents: PriceCents | null;
    readonly checkoutUrl: string | null;
    readonly simulated: boolean;
    readonly canStart: boolean;
    readonly canRefund: boolean;
    readonly fullRefundOnly: boolean;
    readonly canAbandon: boolean;
  };
}
