import { CallAnswer } from '@creativo/domains/contracts/components';
import {
  ClientOperationId,
  Currency,
  LocationId,
  PriceCents,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

const movement = {
  Float: 'OPENING_FLOAT',
  Add: 'CASH_IN',
  Safe: 'TO_SAFE',
  Expense: 'PETTY_CASH',
} as const;
const movementLimit = 100;
// One complete statement per shift. The drawer stores no external receipt IDs.
const receiptLimit = 5000;

export const ShiftReason = {
  Matched: 'MATCHED',
  MissingRecord: 'MISSING_RECORD',
  Counting: 'COUNTING',
  Review: 'REVIEW',
} as const;
export type ShiftReason = (typeof ShiftReason)[keyof typeof ShiftReason];

export type TillShift = TillShift.Scope & {
  readonly revision: number;
  readonly changes: number;
  /** Non-sale movements belong only to this register period. */
  readonly cashMovements: readonly TillShift.Movement[];
  readonly cashReceiptsCents: readonly PriceCents[];
  readonly cardReceiptsCents: readonly PriceCents[];
  readonly lastCloseId: ClientOperationId | null;
  readonly openedAtUtcMs: UtcEpochMs;
  readonly cashCents: PriceCents;
  readonly cardCents: PriceCents;
  readonly tipsCents: PriceCents;
  readonly discountCents: PriceCents;
  readonly redeemedCents: PriceCents;
};

function signed(value: unknown): value is PriceCents {
  return typeof value === 'number' && PriceCents.signed(value).ok;
}

function counter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validReason(raw: unknown): raw is TillShift.MovementReason {
  return Object.values(movement).some((value) => value === raw);
}
function validAmounts(
  raw: unknown,
  total: unknown,
): raw is readonly PriceCents[] {
  if (!Array.isArray(raw) || raw.length > receiptLimit) return false;
  let sum = PriceCents.ZERO;
  for (const value of raw) {
    if (!signed(value) || value === 0) return false;
    sum = PriceCents.add(sum, value);
    if (!Number.isSafeInteger(sum)) return false;
  }
  return sum === total;
}
function validLog(
  raw: unknown,
  revision: number,
  changes: number,
): raw is readonly TillShift.Movement[] {
  if (!Array.isArray(raw) || raw.length > movementLimit || raw.length > changes)
    return false;
  let previous = revision - changes;
  for (const [i, value] of raw.entries()) {
    const item = CallAnswer.read(value);
    if (
      !item ||
      Object.keys(item).length !== 6 ||
      !ClientOperationId.is(item['operationId']) ||
      !UserId.is(item['recordedBy']) ||
      !UtcEpochMs.is(item['recordedAtUtcMs']) ||
      !validReason(item['cashReason']) ||
      !PriceCents.is(item['amountCents']) ||
      item['amountCents'] <= 0 ||
      !counter(item['revision']) ||
      item['revision'] <= previous ||
      item['revision'] > revision ||
      (item['cashReason'] === movement.Float &&
        item['revision'] !== revision - changes + 1) ||
      raw.findIndex((other) => other.operationId === item['operationId']) !== i
    )
      return false;
    previous = item['revision'];
  }
  return true;
}

const drawerFields = [
  'id',
  'locationId',
  'currency',
  'revision',
  'changes',
  'cashMovements',
  'cashReceiptsCents',
  'cardReceiptsCents',
  'lastCloseId',
  'openedAtUtcMs',
  'cashCents',
  'cardCents',
  'tipsCents',
  'discountCents',
  'redeemedCents',
] as const;
const closingFields = [
  ...drawerFields,
  'operationId',
  'closedBy',
  'closedAtUtcMs',
  'shiftReason',
  'countedCashCents',
  'countedCardCents',
  'cashDifferenceCents',
  'cardDifferenceCents',
] as const;

/** Firestore reads carry a path id. Callable answers carry only the body. */
function validShift(raw: unknown, archived: boolean): raw is TillShift {
  const row = CallAnswer.read(raw);
  const allowed: readonly string[] = archived ? closingFields : drawerFields;
  return (
    !!row &&
    Object.keys(row).every((key) => allowed.includes(key)) &&
    (!('id' in row) ||
      row['id'] === (archived ? row['operationId'] : row['currency'])) &&
    LocationId.is(row['locationId']) &&
    Currency.is(row['currency']) &&
    counter(row['revision']) &&
    counter(row['changes']) &&
    row['revision'] >= row['changes'] &&
    validLog(row['cashMovements'], row['revision'], row['changes']) &&
    (row['lastCloseId'] === null || ClientOperationId.is(row['lastCloseId'])) &&
    UtcEpochMs.is(row['openedAtUtcMs']) &&
    validAmounts(row['cashReceiptsCents'], row['cashCents']) &&
    validAmounts(row['cardReceiptsCents'], row['cardCents']) &&
    row['changes'] - row['cashMovements'].length <= receiptLimit &&
    row['changes'] ===
      row['cashMovements'].length +
        row['cashReceiptsCents'].length +
        row['cardReceiptsCents'].length &&
    signed(row['tipsCents']) &&
    signed(row['discountCents']) &&
    signed(row['redeemedCents'])
  );
}

function counts(raw: unknown): raw is TillShift.Counts {
  const row = CallAnswer.read(raw);
  return (
    !!row && signed(row['countedCashCents']) && signed(row['countedCardCents'])
  );
}

function reason(value: unknown): value is ShiftReason {
  return (
    value === ShiftReason.Matched ||
    value === ShiftReason.Counting ||
    value === ShiftReason.MissingRecord ||
    value === ShiftReason.Review
  );
}

export const TillShift = {
  counter,
  counts,
  reason,
  movement,
  movementLimit,
  receiptLimit,
  validReason,
  is(raw: unknown): raw is TillShift {
    return validShift(raw, false);
  },
  closed(raw: unknown): raw is TillShift.Closed {
    const row = CallAnswer.read(raw);
    return (
      !!row &&
      validShift(raw, true) &&
      counts(raw) &&
      reason(row['shiftReason']) &&
      ClientOperationId.is(row['operationId']) &&
      UserId.is(row['closedBy']) &&
      UtcEpochMs.is(row['closedAtUtcMs']) &&
      signed(row['cashDifferenceCents']) &&
      signed(row['cardDifferenceCents'])
    );
  },
} as const;

export namespace TillShift {
  export type Scope = {
    readonly locationId: LocationId;
    readonly currency: Currency;
  };
  export type MovementReason = (typeof movement)[keyof typeof movement];
  export type CashEntry = {
    readonly amountCents: PriceCents;
    readonly cashReason: MovementReason;
    readonly operationId: ClientOperationId;
    readonly revision: number;
  };
  export type Movement = CashEntry & {
    readonly recordedBy: UserId;
    readonly recordedAtUtcMs: UtcEpochMs;
  };
  export type Counts = {
    readonly countedCashCents: PriceCents;
    readonly countedCardCents: PriceCents;
  };
  export type Comparison = {
    readonly cashDifferenceCents: PriceCents;
    readonly cardDifferenceCents: PriceCents;
  };
  export type Confirmation = Counts & {
    readonly revision: number;
    readonly operationId: ClientOperationId;
    readonly shiftReason: ShiftReason;
  };
  export type Closed = TillShift &
    Confirmation &
    Comparison & {
      readonly closedBy: UserId;
      readonly closedAtUtcMs: UtcEpochMs;
    };
}
