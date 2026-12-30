import {
  AppointmentId,
  ClientOperationId,
  Currency,
  LocalDate,
  LocationId,
  OperationId,
  PriceCents,
  Result,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { TillShift } from './till-shift.data';
import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';

/** One external tender for the remainder of a visit, or a correction of the
 * last mark. This never initiates a payment, refund or fiscal receipt. */
export const TillAction = {
  Check: 'CHECK',
  History: 'VISIT_HISTORY',
  Inspect: 'INSPECT_SHIFT',
  Close: 'CLOSE_SHIFT',
  Move: 'MOVE_CASH',
  Cash: 'CASH',
  Card: 'EXTERNAL_CARD',
  WrongTender: 'WRONG_TENDER',
  WrongVisit: 'WRONG_VISIT',
  Refunded: 'REFUNDED_EXTERNALLY',
} as const;
export type TillAction = (typeof TillAction)[keyof typeof TillAction];
export type TillCall =
  | TillCall.Check
  | TillCall.History
  | TillCall.Change
  | TillCall.Inspect
  | TillCall.Close
  | TillCall.Move;

function action(raw: unknown): raw is TillCall.EntryAction {
  return (
    raw === TillAction.Cash ||
    raw === TillAction.Card ||
    raw === TillAction.WrongTender ||
    raw === TillAction.WrongVisit ||
    raw === TillAction.Refunded
  );
}

function priced(raw: CallAnswer): boolean {
  return (
    TillShift.counter(raw['visitRevision']) &&
    (raw['visitWriteOperationId'] === null ||
      OperationId.is(raw['visitWriteOperationId'])) &&
    Currency.is(raw['currency']) &&
    LocalDate.is(raw['localDate']) &&
    LocationId.is(raw['locationId']) &&
    PriceCents.is(raw['balanceDueCents']) &&
    PriceCents.is(raw['depositCents']) &&
    PriceCents.is(raw['balanceDueCents'] + raw['depositCents']) &&
    PriceCents.is(raw['tipsCents']) &&
    PriceCents.is(raw['discountCents']) &&
    PriceCents.is(raw['redeemedCents'])
  );
}

function credit(raw: unknown): raw is TillCall.Credit {
  const row = CallAnswer.read(raw);
  return (
    !!row &&
    Object.keys(row).length === 4 &&
    AppointmentId.is(row['appointmentId']) &&
    TillShift.counter(row['visitRevision']) &&
    (row['visitWriteOperationId'] === null ||
      OperationId.is(row['visitWriteOperationId'])) &&
    (row['depositCents'] === null || PriceCents.is(row['depositCents']))
  );
}

function entry(raw: unknown): raw is TillCall.Entry {
  const row = CallAnswer.read(raw);
  // Only the stored id and drawer version may accompany receipt fields.
  // Never project provider data or a client reference from a corrupt head.
  return (
    row !== null &&
    Object.keys(row).every((key) => receiptFields.includes(key)) &&
    (!('id' in row) ||
      row['id'] === row['appointmentId'] ||
      row['id'] === row['operationId']) &&
    (!('drawerRevision' in row) ||
      (TillShift.counter(row['drawerRevision']) &&
        row['drawerRevision'] > 0)) &&
    priced(row) &&
    action(row['tillAction']) &&
    AppointmentId.is(row['appointmentId']) &&
    UserId.is(row['recordedBy']) &&
    ClientOperationId.is(row['operationId']) &&
    UtcEpochMs.is(row['utcEpochMs']) &&
    (row['previousId'] === null || ClientOperationId.is(row['previousId']))
  );
}
const receiptFields: readonly string[] = [
  'id',
  'drawerRevision',
  'appointmentId',
  'visitRevision',
  'visitWriteOperationId',
  'currency',
  'localDate',
  'locationId',
  'balanceDueCents',
  'depositCents',
  'tipsCents',
  'discountCents',
  'redeemedCents',
  'tillAction',
  'recordedBy',
  'operationId',
  'utcEpochMs',
  'previousId',
];

export const TillCall = {
  entry,
  action,
  MAX: 100,
  accepts(raw: unknown): raw is TillCall {
    const row = CallAnswer.read(raw);
    if (!row || !ClientOperationId.is(row['operationId'])) return false;
    if (row['tillAction'] === TillAction.History)
      return AppointmentId.is(row['appointmentId']);
    if (row['tillAction'] === TillAction.Check) {
      const ids = row['appointmentIds'];
      return (
        Array.isArray(ids) &&
        ids.length > 0 &&
        ids.length <= TillCall.MAX &&
        ids.every((id, i) => AppointmentId.is(id) && ids.indexOf(id) === i)
      );
    }
    if (row['tillAction'] === TillAction.Move) {
      return (
        Object.keys(row).length === 7 &&
        OperationId.is(row['operationId']) &&
        row['currency'] === Currency.EUR &&
        LocationId.is(row['locationId']) &&
        TillShift.counter(row['revision']) &&
        TillShift.validReason(row['cashReason']) &&
        PriceCents.is(row['amountCents']) &&
        row['amountCents'] > 0
      );
    }
    if (
      row['tillAction'] === TillAction.Close ||
      row['tillAction'] === TillAction.Inspect
    ) {
      return (
        Currency.is(row['currency']) &&
        LocationId.is(row['locationId']) &&
        (row['tillAction'] === TillAction.Inspect ||
          (TillShift.counter(row['revision']) &&
            TillShift.counts(raw) &&
            TillShift.reason(row['shiftReason'])))
      );
    }
    return (
      priced(row) &&
      AppointmentId.is(row['appointmentId']) &&
      action(row['tillAction']) &&
      (row['previousId'] === null || ClientOperationId.is(row['previousId']))
    );
  },
  decode(raw: unknown): Result<TillCall.Answer, PipelineError> {
    const rows = CallAnswer.read(raw)?.['entries'];
    const credits = CallAnswer.read(raw)?.['credits'];
    if (
      !Array.isArray(credits) ||
      credits.length > TillCall.MAX ||
      !credits.every(credit) ||
      credits.some(
        (row, i) =>
          credits.findIndex(
            (other) => other.appointmentId === row.appointmentId,
          ) !== i,
      )
    )
      return CallAnswer.unusable();
    if (
      !Array.isArray(rows) ||
      rows.length > TillCall.MAX ||
      !rows.every(entry)
    )
      return CallAnswer.unusable();
    const shift = CallAnswer.read(raw)?.['shift'];
    const closed = CallAnswer.read(raw)?.['closed'];
    if (
      ((rows.length || credits.length) && (shift || closed)) ||
      (shift !== null && !TillShift.is(shift)) ||
      (closed !== null && !TillShift.closed(closed))
    )
      return CallAnswer.unusable();
    return Result.ok({ entries: rows, credits, shift, closed });
  },
} as const;

export namespace TillCall {
  export type EntryAction = Exclude<
    TillAction,
    | typeof TillAction.Check
    | typeof TillAction.History
    | typeof TillAction.Inspect
    | typeof TillAction.Close
    | typeof TillAction.Move
  >;
  export type Move = TillShift.Scope &
    TillShift.CashEntry & {
      readonly tillAction: typeof TillAction.Move;
    };
  export type History = {
    readonly tillAction: typeof TillAction.History;
    readonly appointmentId: AppointmentId;
    readonly operationId: ClientOperationId;
  };
  export type Inspect = TillShift.Scope & {
    readonly tillAction: typeof TillAction.Inspect;
    readonly operationId: ClientOperationId;
  };
  export type Close = TillShift.Scope &
    TillShift.Confirmation & {
      readonly tillAction: typeof TillAction.Close;
    };
  export type Check = {
    readonly tillAction: typeof TillAction.Check;
    readonly appointmentIds: readonly AppointmentId[];
    readonly operationId: ClientOperationId;
  };
  export type Amounts = {
    readonly appointmentId: AppointmentId;
    readonly localDate: LocalDate;
    readonly locationId: LocationId;
    readonly currency: Currency;
    /** Service principal still due after vouchers and any funded deposit. */
    readonly balanceDueCents: PriceCents;
    readonly depositCents: PriceCents;
    readonly tipsCents: PriceCents;
    readonly discountCents: PriceCents;
    readonly redeemedCents: PriceCents;
  };
  /** Edits advance revision. Seat and tip corrections stamp only the write operation. */
  export type Price = Amounts & {
    readonly visitRevision: number;
    readonly visitWriteOperationId: OperationId | null;
  };
  export type Change = Price & {
    readonly tillAction: EntryAction;
    readonly previousId: ClientOperationId | null;
    readonly operationId: ClientOperationId;
  };
  export type Entry = Change & {
    readonly recordedBy: UserId;
    readonly utcEpochMs: UtcEpochMs;
  };
  /** Amount-only snapshot of a deposit, bound to the exact worked visit.
   * Null requires resolution before the desk may collect. */
  export type Credit = {
    readonly appointmentId: AppointmentId;
    readonly visitRevision: number;
    readonly visitWriteOperationId: OperationId | null;
    readonly depositCents: PriceCents | null;
  };
  export type Answer = {
    readonly entries: readonly Entry[];
    readonly credits: readonly Credit[];
    readonly shift: TillShift | null;
    readonly closed: TillShift.Closed | null;
  };
}
