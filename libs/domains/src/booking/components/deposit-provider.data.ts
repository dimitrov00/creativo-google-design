import {
  ClientOperationId,
  Currency,
  OperationId,
  PriceCents,
  StoredFields,
  Tag,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

export const DepositProvider = {
  Simulator: 'SIMULATOR',
  StripeTest: 'STRIPE_TEST',
} as const;
export type DepositProvider =
  (typeof DepositProvider)[keyof typeof DepositProvider];

export const DepositSimulation = {
  Pay: 'PAY',
  Expire: 'EXPIRE',
  Dispute: 'DISPUTE',
  /** Simulate the shop winning a previously contested charge. */
  Resolve: 'RESOLVE',
} as const;
export type DepositSimulation =
  (typeof DepositSimulation)[keyof typeof DepositSimulation];

export const DepositProviderState = {
  Open: 'OPEN',
  Pending: 'PENDING',
  Paid: 'PAID',
  Failed: 'FAILED',
  Expired: 'EXPIRED',
  RefundPending: 'REFUND_PENDING',
  RefundFailed: 'REFUND_FAILED',
  PartiallyRefunded: 'PARTIALLY_REFUNDED',
  Refunded: 'REFUNDED',
  Disputed: 'DISPUTED',
} as const;
export type DepositProviderState =
  (typeof DepositProviderState)[keyof typeof DepositProviderState];

/** Immutable terms of one checkout. The attempt key is opaque and carries no client or visit data. */
export type DepositCheckout = {
  readonly attemptId: ClientOperationId;
  readonly amountCents: PriceCents;
  readonly currency: Currency;
  readonly expiresAtUtcMs: UtcEpochMs;
};

export type DepositLookup = DepositCheckout & {
  readonly depositProvider: DepositProvider;
  readonly sessionId: OperationId;
};

/** A trusted snapshot. Only completed refunds count toward refundedCents.
 * checkoutUrl is short-lived and must never be filed in the visit or audit log. */
export type DepositObservation = DepositLookup & {
  readonly checkoutUrl: string | null;
  readonly providerState: DepositProviderState;
  readonly paidCents: PriceCents;
  readonly refundedCents: PriceCents;
  readonly paidAtUtcMs: UtcEpochMs | null;
};

const field = StoredFields.field;
export const DepositCheckout = {
  is(raw: unknown): raw is DepositCheckout {
    const amount = field(raw, 'amountCents');
    return (
      ClientOperationId.is(field(raw, 'attemptId')) &&
      PriceCents.is(amount) &&
      amount > 0 &&
      Currency.is(field(raw, 'currency')) &&
      UtcEpochMs.is(field(raw, 'expiresAtUtcMs'))
    );
  },
  matches(a: DepositCheckout, b: DepositCheckout): boolean {
    return (
      a.attemptId === b.attemptId &&
      a.currency === b.currency &&
      a.amountCents === b.amountCents &&
      a.expiresAtUtcMs === b.expiresAtUtcMs
    );
  },
} as const;

export const DepositObservation = {
  is(raw: unknown): raw is DepositObservation {
    const url = field(raw, 'checkoutUrl'),
      stamp = field(raw, 'paidAtUtcMs');
    const paid = field(raw, 'paidCents'),
      refunded = field(raw, 'refundedCents');
    return (
      DepositCheckout.is(raw) &&
      OperationId.is(field(raw, 'sessionId')) &&
      Tag.has(DepositProvider, field(raw, 'depositProvider')) &&
      Tag.has(DepositProviderState, field(raw, 'providerState')) &&
      (url === null || typeof url === 'string') &&
      PriceCents.is(paid) &&
      PriceCents.is(refunded) &&
      paid <= raw.amountCents &&
      refunded <= paid &&
      (paid === 0 ? stamp === null : UtcEpochMs.is(stamp))
    );
  },
} as const;
