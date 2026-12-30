import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  AppointmentId,
  ClientOperationId,
  Currency,
  LocationId,
  OperationId,
  PriceCents,
  Result,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { RetailCode } from '@creativo/domains/foundation/primitives';
import { TillAction } from './till-call.data';
const tender = (raw: unknown): raw is RetailCall.Tender =>
  raw === TillAction.Cash || raw === TillAction.Card;
function code(raw: unknown): raw is RetailCode {
  return RetailCode.is(raw) && /^[A-ZА-Я0-9][A-ZА-Я0-9_-]{0,31}$/.test(raw);
}

const action = {
  Inspect: 'INSPECT',
  Receive: 'RECEIVE',
  Sell: 'SELL',
  Return: 'RETURN',
  Adjust: 'ADJUST',
  Count: 'COUNT',
  Levels: 'STOCK_LEVELS',
  Order: 'ORDER_STOCK',
  Deliver: 'RECEIVE_ORDER',
  CancelOrder: 'CANCEL_ORDER',
  Transfer: 'TRANSFER_STOCK',
} as const;
const reason = {
  Supply: 'SUPPLY',
  Sale: 'SALE',
  Return: 'RETURN',
  Damage: 'DAMAGE',
  Loss: 'LOSS',
  Correction: 'CORRECTION',
  Count: 'PHYSICAL_COUNT',
  Levels: 'LEVELS_CHANGED',
  Order: 'ORDER_PLACED',
  Deliver: 'ORDER_DELIVERED',
  CancelOrder: 'ORDER_CANCELLED',
  Outgoing: 'TRANSFER_OUT',
  Incoming: 'TRANSFER_IN',
} as const;

export type RetailCall = RetailCall.Inspect | RetailCall.Change;
const cap = 300;
const recent = 20;
/** These client ids are also Firestore path segments, unlike a bare
 * client request key. Reject reserved document names at the wire. */
const reference = (raw: unknown): raw is ClientOperationId =>
  ClientOperationId.is(raw) && OperationId.is(raw);
const natural = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const positive = (n: unknown): n is number => natural(n) && n > 0;
const signed = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && Math.abs(n) <= 99999;
function levels(low: unknown, target: unknown): boolean {
  return (
    natural(low) &&
    natural(target) &&
    signed(target) &&
    ((target === 0 && low === 0) || low < target)
  );
}
function product(raw: unknown): raw is RetailCall.Product {
  const item = CallAnswer.read(raw);
  return (
    !!item &&
    code(item['code']) &&
    natural(item['onHand']) &&
    signed(item['onHand']) &&
    PriceCents.is(item['unitCents']) &&
    positive(item['unitCents']) &&
    levels(item['reorderAt'], item['targetUnits']) &&
    natural(item['onOrder']) &&
    signed(item['onOrder'] + item['onHand']) &&
    (item['onOrder'] === 0
      ? item['orderId'] === null
      : reference(item['orderId'])) &&
    Object.keys(item).length === 7
  );
}
function scoped(raw: unknown): raw is RetailCall.Scope {
  const row = CallAnswer.read(raw);
  return (
    !!row &&
    LocationId.is(row['locationId']) &&
    row['currency'] === Currency.EUR
  );
}
function stock(raw: unknown): raw is RetailCall.Stock {
  if (!scoped(raw)) return false;
  const row = CallAnswer.read(raw);
  const items = row?.['products'];
  return (
    !!row &&
    natural(row['stockRevision']) &&
    Array.isArray(items) &&
    items.length <= cap &&
    items.every(product) &&
    items.every(
      (item, i) => items.findIndex((other) => other.code === item.code) === i,
    )
  );
}
function movement(raw: unknown): raw is RetailCall.Movement {
  const row = CallAnswer.read(raw);
  return (
    !!row &&
    scoped(raw) &&
    reference(row['operationId']) &&
    Object.values(action).some(
      (a) => a !== action.Inspect && row['retailAction'] === a,
    ) &&
    Object.values(reason).some((r) => row['stockReason'] === r) &&
    code(row['code']) &&
    PriceCents.is(row['unitCents']) &&
    positive(row['unitCents']) &&
    natural(row['before']) &&
    signed(row['before']) &&
    natural(row['after']) &&
    signed(row['after']) &&
    positive(row['stockRevision']) &&
    (row['retailAction'] === action.Transfer
      ? LocationId.is(row['otherLocationId']) &&
        row['otherLocationId'] !== row['locationId'] &&
        ((row['stockReason'] === reason.Outgoing &&
          row['before'] > row['after']) ||
          (row['stockReason'] === reason.Incoming &&
            row['before'] < row['after']))
      : row['otherLocationId'] === null &&
        row['stockReason'] !== reason.Outgoing &&
        row['stockReason'] !== reason.Incoming) &&
    levels(row['reorderAt'], row['targetUnits']) &&
    natural(row['onOrder']) &&
    signed(row['onOrder'] + row['after']) &&
    (row['retailAction'] === action.Order
      ? row['orderId'] === row['operationId'] &&
        row['onOrder'] > 0 &&
        row['after'] === row['before']
      : row['retailAction'] === action.Deliver
        ? reference(row['orderId']) && row['after'] > row['before']
        : row['retailAction'] === action.CancelOrder
          ? reference(row['orderId']) &&
            row['after'] === row['before'] &&
            row['onOrder'] === 0
          : row['orderId'] === null) &&
    UtcEpochMs.is(row['recordedAtUtcMs']) &&
    (row['retailAction'] === action.Return
      ? reference(row['saleId']) && row['after'] > row['before']
      : row['saleId'] === null) &&
    (row['retailAction'] !== action.Sell || row['before'] > row['after']) &&
    (row['retailAction'] === action.Sell ||
    row['retailAction'] === action.Return
      ? tender(row['retailTender'])
      : row['retailTender'] === null)
  );
}
export const RetailCall = {
  action,
  reason,
  cap,
  recent,
  stock,
  movement,
  code,
  accepts(raw: unknown): raw is RetailCall {
    const row = CallAnswer.read(raw);
    if (!row || !scoped(raw) || !reference(row['operationId'])) return false;
    const mode = row['retailAction'];
    if (mode === action.Inspect)
      return (
        Object.keys(row).length === 5 &&
        (row['saleId'] === null || reference(row['saleId']))
      );
    if (
      !natural(row['expectedRevision']) ||
      !code(row['code']) ||
      !signed(row['units'])
    )
      return false;
    const units = row['units'];
    const yes = units > 0;
    const count = Object.keys(row).length;
    switch (mode) {
      case action.Receive:
        return (
          count === 8 &&
          yes &&
          PriceCents.is(row['unitCents']) &&
          positive(row['unitCents'])
        );
      case action.Sell:
        return (
          count === 11 &&
          yes &&
          tender(row['retailTender']) &&
          AppointmentId.is(row['appointmentId']) &&
          natural(row['visitRevision']) &&
          (row['visitWriteOperationId'] === null ||
            OperationId.is(row['visitWriteOperationId']))
        );
      case action.Return:
        return count === 8 && yes && reference(row['saleId']);
      case action.Adjust:
        return (
          count === 8 &&
          units !== 0 &&
          (row['stockReason'] === reason.Correction ||
            (units < 0 &&
              (row['stockReason'] === reason.Loss ||
                row['stockReason'] === reason.Damage)))
        );
      case action.Transfer:
        return (
          count === 8 &&
          yes &&
          LocationId.is(row['destinationId']) &&
          row['destinationId'] !== row['locationId']
        );
      case action.Levels:
        return count === 8 && levels(row['reorderAt'], units);
      case action.Order:
        return count === 7 && yes;
      case action.Deliver:
      case action.CancelOrder:
        return count === 8 && yes && reference(row['orderId']);
      case action.Count:
        return count === 7 && units >= 0;
      default:
        return false;
    }
  },
  decode(raw: unknown): Result<RetailCall.Answer, PipelineError> {
    const rows = CallAnswer.read(raw)?.['movements'];
    if (
      !stock(raw) ||
      !Array.isArray(rows) ||
      rows.length > recent ||
      !rows.every(movement) ||
      rows.some(
        (item) =>
          item.locationId !== raw.locationId ||
          item.currency !== raw.currency ||
          Object.keys(item).length !== 18,
      )
    )
      return CallAnswer.unusable();
    return Result.ok({
      locationId: raw.locationId,
      currency: raw.currency,
      products: raw.products,
      stockRevision: raw.stockRevision,
      movements: rows,
    });
  },
} as const;

export namespace RetailCall {
  export type Scope = {
    readonly locationId: LocationId;
    readonly currency: Currency;
  };
  export type Tender = typeof TillAction.Cash | typeof TillAction.Card;
  export type Inspect = Scope & {
    readonly operationId: ClientOperationId;
    readonly retailAction: typeof action.Inspect;
    readonly saleId: ClientOperationId | null;
  };
  export type Replenishment = {
    readonly reorderAt: number;
    readonly targetUnits: number;
    readonly onOrder: number;
    readonly orderId: ClientOperationId | null;
  };
  export type Product = Replenishment & {
    readonly code: RetailCode;
    readonly onHand: number;
    readonly unitCents: PriceCents;
  };
  export type Stock = Scope & {
    readonly stockRevision: number;
    readonly products: readonly Product[];
  };
  export type Change = Scope & {
    readonly operationId: ClientOperationId;
    readonly expectedRevision: number;
    readonly code: RetailCode;
    readonly units: number;
  } & (
      | {
          readonly retailAction: typeof action.Receive;
          readonly unitCents: PriceCents;
        }
      | {
          readonly retailAction: typeof action.Sell;
          readonly retailTender: Tender;
          readonly appointmentId: AppointmentId;
          readonly visitRevision: number;
          readonly visitWriteOperationId: OperationId | null;
        }
      | {
          readonly retailAction: typeof action.Return;
          readonly saleId: ClientOperationId;
        }
      | {
          readonly retailAction: typeof action.Adjust;
          readonly stockReason:
            | typeof reason.Correction
            | typeof reason.Damage
            | typeof reason.Loss;
        }
      | { readonly retailAction: typeof action.Count }
      | {
          readonly retailAction: typeof action.Levels;
          readonly reorderAt: number;
        }
      | { readonly retailAction: typeof action.Order }
      | {
          readonly retailAction: typeof action.Transfer;
          readonly destinationId: LocationId;
        }
      | {
          readonly retailAction:
            typeof action.Deliver | typeof action.CancelOrder;
          readonly orderId: ClientOperationId;
        }
    );
  export type Movement = Scope &
    Replenishment & {
      readonly retailAction: Change['retailAction'];
      readonly otherLocationId: LocationId | null;
      readonly operationId: ClientOperationId;
      readonly stockRevision: number;
      readonly code: RetailCode;
      readonly unitCents: PriceCents;
      readonly before: number;
      readonly after: number;
      readonly stockReason: (typeof reason)[keyof typeof reason];
      readonly saleId: ClientOperationId | null;
      readonly recordedAtUtcMs: UtcEpochMs;
      readonly retailTender: Tender | null;
    };
  export type Answer = Stock & { readonly movements: readonly Movement[] };
}
