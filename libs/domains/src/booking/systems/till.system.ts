import { TillAction, TillCall } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import {
  type AppointmentId,
  type ClientOperationId,
  type SeatId,
  type Currency,
  PriceCents,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BillingSystem } from './billing.system';
import { StaffCapability } from '@creativo/domains/team/primitives';

export type TillTotal = {
  readonly currency: Currency;
  readonly cashCents: PriceCents;
  readonly cardCents: PriceCents;
  readonly tipsCents: PriceCents;
  readonly redeemedCents: PriceCents;
  readonly depositCents: PriceCents;
  readonly discountCents: PriceCents;
};

export type TillLine = {
  readonly appointmentId: AppointmentId;
  readonly price: TillCall.Price | null;
  readonly entry: TillCall.Entry | null;
  readonly changed: boolean;
  readonly depositReview: boolean;
};

function paid(entry: TillCall.Entry | null): entry is TillCall.Entry & {
  readonly tillAction: typeof TillAction.Cash | typeof TillAction.Card;
} {
  return (
    entry?.tillAction === TillAction.Cash ||
    entry?.tillAction === TillAction.Card
  );
}

function identical(a: TillCall.Price, b: TillCall.Price): boolean {
  return (
    a.appointmentId === b.appointmentId &&
    a.currency === b.currency &&
    a.visitRevision === b.visitRevision &&
    a.visitWriteOperationId === b.visitWriteOperationId &&
    a.locationId === b.locationId &&
    a.localDate === b.localDate &&
    a.balanceDueCents === b.balanceDueCents &&
    a.tipsCents === b.tipsCents &&
    a.depositCents === b.depositCents &&
    a.redeemedCents === b.redeemedCents &&
    a.discountCents === b.discountCents
  );
}

/** Never bill a missed guest. A group discount or voucher on a partly
 * worked bill needs manual allocation at the till before it can be marked. */
function price(
  visit: Appointment,
  depositCents: PriceCents | null = PriceCents.ZERO,
): TillCall.Price | null {
  if (!PriceCents.is(depositCents)) return null;
  if (visit.bookingStatus !== BookingStatus.Completed) return null;
  const seats = visit.seats.filter(
    (s) => s.attendanceState === AttendanceState.Worked,
  );
  if (
    !seats.length ||
    visit.seats.some((s) => s.attendanceState === AttendanceState.Scheduled)
  )
    return null;
  if (
    seats.length !== visit.seats.length &&
    (visit.discounts.length || visit.voucherRedemptions.length)
  )
    return null;
  const result = BillingSystem.evaluate({
    seats,
    discounts: visit.discounts,
    voucherRedemptions: visit.voucherRedemptions,
  });
  if (!result.ok) return null;
  const bill = result.value;
  // Deposits fund service principal only. An overpayment cannot be
  // silently applied to a tip, converted to cash or ignored.
  if (depositCents > bill.balanceDueCents) return null;
  const balanceDueCents = PriceCents.sub(bill.balanceDueCents, depositCents);
  const tipsCents = bill.tipsCents ?? PriceCents.ZERO;
  if (!PriceCents.is(PriceCents.add(bill.balanceDueCents, tipsCents)))
    return null;
  return {
    appointmentId: visit.id,
    visitRevision: visit.revision,
    visitWriteOperationId: visit.writeOperationId,
    locationId: visit.locationId,
    localDate: visit.localDate,
    currency: bill.currency,
    balanceDueCents,
    depositCents,
    tipsCents,
    discountCents: PriceCents.sub(bill.subtotalCents, bill.totalCents),
    redeemedCents: bill.redeemedCents,
  };
}

export const TillSystem = {
  paid,
  price,
  /** Every correction undoes a paid mark, whatever reason the operator gives. */
  capability(action: TillAction): StaffCapability | null {
    return TillCall.action(action) &&
      action !== TillAction.Cash &&
      action !== TillAction.Card
      ? StaffCapability.Refunds
      : null;
  },
  credit(visit: Appointment, depositCents: PriceCents | null): TillCall.Credit {
    return {
      appointmentId: visit.id,
      visitRevision: visit.revision,
      visitWriteOperationId: visit.writeOperationId,
      depositCents,
    };
  },
  /** A filtered chair alone is never the whole bill for a multi-chair party. */
  coversWork(visit: Appointment, visible: ReadonlySet<SeatId>): boolean {
    return visit.seats.every(
      (seat) =>
        seat.attendanceState !== AttendanceState.Worked ||
        visible.has(seat.seatId),
    );
  },
  /** Head first. An incomplete chain must never pass for a complete receipt. */
  history(
    appointmentId: AppointmentId,
    head: TillCall.Entry | null,
    events: readonly (TillCall.Entry & { readonly id: ClientOperationId })[],
  ): readonly TillCall.Entry[] | null {
    if (events.length > TillCall.MAX) return null;
    const remaining = new Map<ClientOperationId, TillCall.Entry>();
    for (const { id, ...event } of events) {
      if (
        !TillCall.entry(event) ||
        event.appointmentId !== appointmentId ||
        id !== event.operationId ||
        remaining.has(id)
      )
        return null;
      remaining.set(id, event);
    }
    if (head === null) return remaining.size ? null : [];
    const first = remaining.get(head.operationId);
    if (
      !first ||
      first.utcEpochMs !== head.utcEpochMs ||
      !TillSystem.isReplay(first, head, head.recordedBy)
    )
      return null;
    const chain: TillCall.Entry[] = [];
    let key: ClientOperationId | null = head.operationId;
    while (key !== null) {
      const event = remaining.get(key);
      if (!event) return null;
      const next = chain.at(-1);
      if (
        next &&
        (paid(next) === paid(event) || (!paid(next) && !identical(next, event)))
      )
        return null;
      chain.push(event);
      remaining.delete(key);
      key = event.previousId;
    }
    return remaining.size === 0 && paid(chain.at(-1) ?? null) ? chain : null;
  },
  isReplay(
    entry: TillCall.Entry,
    cmd: TillCall.Change,
    caller: UserId,
  ): boolean {
    return (
      entry.operationId === cmd.operationId &&
      entry.previousId === cmd.previousId &&
      entry.recordedBy === caller &&
      entry.tillAction === cmd.tillAction &&
      identical(entry, cmd)
    );
  },
  amount(row: TillCall.Price): PriceCents {
    return PriceCents.add(row.balanceDueCents, row.tipsCents);
  },
  movement(entry: TillCall.Entry): PriceCents {
    const amount = TillSystem.amount(entry);
    return paid(entry) ? amount : PriceCents.sub(PriceCents.ZERO, amount);
  },
  /** Reversals copy the original receipt even when the booking has changed.
   * The previous operation is a compare-and-swap token, including on retries. */
  decide(
    visit: Appointment,
    previous: TillCall.Entry | null,
    cmd: TillCall.Change,
    recordedBy: UserId,
    utcEpochMs: UtcEpochMs,
    depositCents: PriceCents | null = PriceCents.ZERO,
  ): TillCall.Entry | null {
    if (
      visit.id !== cmd.appointmentId ||
      (previous?.operationId ?? null) !== cmd.previousId ||
      cmd.previousId === cmd.operationId
    )
      return null;
    const collecting =
      cmd.tillAction === TillAction.Cash || cmd.tillAction === TillAction.Card;
    if (collecting === paid(previous)) return null;
    const bill = collecting ? price(visit, depositCents) : previous;
    if (!bill || !identical(bill, cmd) || TillSystem.amount(bill) <= 0)
      return null;
    // The command is foreign. Copy only fields the receipt owns.
    return {
      appointmentId: visit.id,
      visitRevision: bill.visitRevision,
      visitWriteOperationId: bill.visitWriteOperationId,
      localDate: bill.localDate,
      locationId: bill.locationId,
      currency: bill.currency,
      balanceDueCents: bill.balanceDueCents,
      depositCents: bill.depositCents,
      tipsCents: bill.tipsCents,
      redeemedCents: bill.redeemedCents,
      discountCents: bill.discountCents,
      tillAction: cmd.tillAction,
      operationId: cmd.operationId,
      previousId: cmd.previousId,
      recordedBy,
      utcEpochMs,
    };
  },
  /** A multi-chair visit is one bill. Keep a changed paid item visible until corrected. */
  visits(
    lanes: readonly { readonly appointments: readonly Appointment[] }[],
  ): readonly Appointment[] {
    const seen = new Map<AppointmentId, Appointment>();
    for (const lane of lanes) {
      for (const visit of lane.appointments) seen.set(visit.id, visit);
    }
    return [...seen.values()];
  },
  lines(
    visits: readonly Appointment[],
    entries: readonly TillCall.Entry[],
    credits: readonly TillCall.Credit[] | null = null,
  ): readonly TillLine[] {
    const marks = new Map(entries.map((entry) => [entry.appointmentId, entry]));
    const quoted =
      credits && new Map(credits.map((row) => [row.appointmentId, row]));
    const lines: TillLine[] = [];
    for (const visit of visits) {
      const entry = marks.get(visit.id) ?? null;
      if (visit.bookingStatus !== BookingStatus.Completed && !entry) continue;
      const credit = quoted?.get(visit.id);
      const deposit = !quoted
        ? PriceCents.ZERO
        : credit &&
            credit.visitRevision === visit.revision &&
            credit.visitWriteOperationId === visit.writeOperationId
          ? credit.depositCents
          : null;
      const bill = price(visit, deposit);
      lines.push({
        appointmentId: visit.id,
        price: bill,
        entry,
        depositReview: deposit === null || (deposit > 0 && !bill),
        changed: paid(entry) && (bill === null || !identical(bill, entry)),
      });
    }
    return lines;
  },
  /** Tender totals include tips. Discounts and vouchers are separate.
   * Include a fully covered bill without inventing a cash or card receipt.
   * For changed bills the original receipt stays authoritative until reversed. */
  totals(lines: readonly TillLine[]): readonly TillTotal[] {
    const byCurrency = new Map<Currency, TillTotal>();
    for (const { entry: mark, price: bill } of lines) {
      const tender = paid(mark) ? mark : null;
      const entry = tender ?? bill;
      if (!entry || (!tender && TillSystem.amount(entry) > 0)) continue;
      const current = byCurrency.get(entry.currency);
      const isCash = tender?.tillAction === TillAction.Cash;
      const amount = TillSystem.amount(entry);
      const zero = PriceCents.ZERO;
      byCurrency.set(entry.currency, {
        currency: entry.currency,
        cashCents: PriceCents.add(
          current?.cashCents ?? zero,
          isCash ? amount : zero,
        ),
        cardCents: PriceCents.add(
          current?.cardCents ?? zero,
          isCash ? zero : amount,
        ),
        tipsCents: PriceCents.add(current?.tipsCents ?? zero, entry.tipsCents),
        redeemedCents: PriceCents.add(
          current?.redeemedCents ?? zero,
          entry.redeemedCents,
        ),
        depositCents: PriceCents.add(
          current?.depositCents ?? zero,
          entry.depositCents,
        ),
        discountCents: PriceCents.add(
          current?.discountCents ?? zero,
          entry.discountCents,
        ),
      });
    }
    return [...byCurrency.values()];
  },
} as const;
