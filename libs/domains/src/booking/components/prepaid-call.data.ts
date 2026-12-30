import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  AppointmentId,
  ClientOperationId,
  Currency,
  CustomerId,
  GiftVoucherId,
  LocalDate,
  LocationId,
  PrepaidReceiptId,
  PriceCents,
  Result,
  ServiceId,
  StoredFields,
  Tag,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { VoucherCode } from '@creativo/domains/loyalty/components';
import { TillAction } from './till-call.data';

export const PrepaidAction = {
  Resolve: 'RESOLVE',
  Wallet: 'WALLET',
  Sell: 'SELL',
  Refund: 'REFUND',
} as const;
export type PrepaidAction = (typeof PrepaidAction)[keyof typeof PrepaidAction];
export const PrepaidProduct = { Gift: 'GIFT', Package: 'PACKAGE' } as const;
export type PrepaidProduct =
  (typeof PrepaidProduct)[keyof typeof PrepaidProduct];
export const PrepaidState = {
  Available: 'AVAILABLE',
  Expired: 'EXPIRED',
  Spent: 'SPENT',
  Refunded: 'REFUNDED',
} as const;
export type PrepaidState = (typeof PrepaidState)[keyof typeof PrepaidState];

export type PrepaidCall =
  | PrepaidCall.Resolve
  | PrepaidCall.Wallet
  | PrepaidCall.Sell
  | PrepaidCall.Refund;
const field = StoredFields.field;
function terms(raw: unknown): raw is PrepaidCall.Terms {
  const product = field(raw, 'prepaidProduct'),
    service = field(raw, 'prepaidServiceId');
  const units = field(raw, 'prepaidUnits'),
    value = field(raw, 'initialValueCents');
  return (
    PriceCents.is(value) &&
    value > 0 &&
    field(raw, 'currency') === Currency.EUR &&
    (product === PrepaidProduct.Gift
      ? service === null && units === null
      : product === PrepaidProduct.Package &&
        ServiceId.is(service) &&
        StoredFields.isCount(units) &&
        units > 1 &&
        value % units === 0)
  );
}
function tender(raw: unknown): raw is PrepaidCall.Tender {
  return raw === TillAction.Cash || raw === TillAction.Card;
}
function item(raw: unknown): raw is PrepaidCall.Item {
  const code = field(raw, 'code'),
    remaining = field(raw, 'remainingVisits'),
    balance = field(raw, 'balanceCents');
  const expiry = field(raw, 'expiresLocalDate');
  return (
    terms(raw) &&
    GiftVoucherId.is(field(raw, 'id')) &&
    (code === null ||
      (typeof code === 'string' && VoucherCode.parse(code).ok)) &&
    (expiry === null || LocalDate.is(expiry)) &&
    LocationId.is(field(raw, 'prepaidLocationId')) &&
    tender(field(raw, 'prepaidTender')) &&
    UtcEpochMs.is(field(raw, 'issuedAtUtcMs')) &&
    PriceCents.is(balance) &&
    balance <= raw.initialValueCents &&
    (remaining === null || StoredFields.isCount(remaining)) &&
    typeof field(raw, 'refundable') === 'boolean' &&
    Tag.has(PrepaidState, field(raw, 'prepaidState'))
  );
}
function accepts(raw: unknown): raw is PrepaidCall {
  const action = field(raw, 'prepaidAction'),
    customerId = field(raw, 'customerId');
  if (!ClientOperationId.is(field(raw, 'operationId'))) return false;
  if (action === PrepaidAction.Resolve)
    return (
      customerId === null &&
      AppointmentId.is(field(raw, 'appointmentId')) &&
      VoucherCode.prepaid(field(raw, 'code'))
    );
  if (action === PrepaidAction.Wallet) {
    const stamp = field(raw, 'afterStamp'),
      id = field(raw, 'afterId');
    return (
      (customerId === null || CustomerId.is(customerId)) &&
      ((stamp === null && id === null) ||
        (GiftVoucherId.is(id) && UtcEpochMs.is(stamp)))
    );
  }
  if (
    !CustomerId.is(customerId) ||
    !PrepaidReceiptId.is(field(raw, 'receipt')) ||
    field(raw, 'recordedExternally') !== true
  )
    return false;
  const expiry = field(raw, 'expiresLocalDate');
  if (action === PrepaidAction.Sell)
    return (
      terms(raw) &&
      tender(field(raw, 'prepaidTender')) &&
      LocationId.is(field(raw, 'prepaidLocationId')) &&
      (expiry === null || LocalDate.is(expiry))
    );
  return (
    action === PrepaidAction.Refund &&
    GiftVoucherId.is(field(raw, 'voucherId')) &&
    PrepaidReceiptId.is(field(raw, 'refundReceipt')) &&
    field(raw, 'receipt') !== field(raw, 'refundReceipt')
  );
}
export const PrepaidCall = {
  PAGE: 20,
  terms,
  tender,
  accepts,
  decode(raw: unknown): Result<PrepaidCall.Answer, PipelineError> {
    const more = field(raw, 'more'),
      items = field(raw, 'items');
    return typeof more === 'boolean' &&
      StoredFields.isArrayOf(items, item) &&
      items.length <= PrepaidCall.PAGE
      ? Result.ok({ more, items })
      : CallAnswer.unusable();
  },
} as const;
export namespace PrepaidCall {
  export type Tender = typeof TillAction.Cash | typeof TillAction.Card;
  export type Terms = {
    readonly prepaidProduct: PrepaidProduct;
    readonly prepaidServiceId: ServiceId | null;
    readonly prepaidUnits: number | null;
    readonly initialValueCents: PriceCents;
    readonly currency: Currency;
  };
  export type Conditions = Terms & {
    readonly prepaidTender: Tender;
    readonly prepaidLocationId: LocationId;
    readonly expiresLocalDate: LocalDate | null;
  };
  export type Resolve = {
    readonly prepaidAction: typeof PrepaidAction.Resolve;
    readonly customerId: null;
    readonly appointmentId: AppointmentId;
    readonly code: VoucherCode;
    readonly operationId: ClientOperationId;
  };
  export type Wallet = {
    readonly prepaidAction: typeof PrepaidAction.Wallet;
    readonly customerId: CustomerId | null;
    readonly afterStamp: UtcEpochMs | null;
    readonly afterId: GiftVoucherId | null;
    readonly operationId: ClientOperationId;
  };
  export type RecordExternal = {
    readonly receipt: PrepaidReceiptId;
    readonly customerId: CustomerId;
    readonly operationId: ClientOperationId;
    readonly recordedExternally: true;
  };
  export type Sell = RecordExternal &
    Conditions & { readonly prepaidAction: typeof PrepaidAction.Sell };
  export type Refund = RecordExternal & {
    readonly prepaidAction: typeof PrepaidAction.Refund;
    readonly voucherId: GiftVoucherId;
    readonly refundReceipt: PrepaidReceiptId;
  };
  export type Item = Conditions & {
    readonly id: GiftVoucherId;
    readonly code: VoucherCode | null;
    readonly prepaidState: PrepaidState;
    readonly issuedAtUtcMs: UtcEpochMs;
    readonly balanceCents: PriceCents;
    readonly remainingVisits: number | null;
    readonly refundable: boolean;
  };
  export type Answer = {
    readonly items: readonly Item[];
    readonly more: boolean;
  };
}
