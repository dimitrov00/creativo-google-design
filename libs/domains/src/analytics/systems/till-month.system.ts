import { TillMonthCall } from '@creativo/domains/analytics/components';
import { TillAction, TillCall } from '@creativo/domains/booking/components';
import type {
  Appointment,
  TillRecord,
} from '@creativo/domains/booking/entities';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import { TillSystem } from '@creativo/domains/booking/systems';
import {
  type AppointmentId,
  Currency,
  LocalDate,
  PriceCents,
} from '@creativo/domains/foundation/primitives';
import {
  MoneyAllocation,
  MoneyAllocationSystem,
  type SeatNet,
} from './money-allocation.system';

function dayOf(localDate: LocalDate) {
  return { localDate, ...TillMonthCall.empty() };
}
type Day = ReturnType<typeof dayOf>;
type ChairTotals = Map<string, TillMonthCall.Chair>;

/** Project only chair-day totals. No client, booking or receipt identifiers
 * survive the server read. One party's discount uses the same allocated
 * seats as the service report, even across multiple barbers. */
function addChairs(
  chairs: ChairTotals,
  visit: Appointment,
  nets: readonly SeatNet[],
  chairSettlement: TillMonthCall.Chair['chairSettlement'],
): void {
  const { localDate } = visit;
  const split =
    new Set(
      nets
        .filter((net) => net.attendanceState === AttendanceState.Worked)
        .map((net) => net.barberId),
    ).size > 1;
  for (const [i, net] of nets.entries()) {
    const seat = visit.seats.at(i);
    if (!seat || net.attendanceState !== AttendanceState.Worked) continue;
    const { barberId } = net;
    const key = localDate + '/' + chairSettlement + '/' + barberId;
    const prev = chairs.get(key);
    chairs.set(key, {
      localDate,
      barberId,
      chairSettlement,
      seats: (prev?.seats ?? 0) + 1,
      splitSeats: (prev?.splitSeats ?? 0) + (split ? 1 : 0),
      netCents: PriceCents.add(prev?.netCents ?? PriceCents.ZERO, net.netCents),
      tipsCents: PriceCents.add(
        prev?.tipsCents ?? PriceCents.ZERO,
        net.tipCents,
      ),
      discountCents: PriceCents.add(
        prev?.discountCents ?? PriceCents.ZERO,
        PriceCents.sub(seat.priceCents, net.netCents),
      ),
    });
  }
}

function tender(day: Day, record: TillRecord): PriceCents {
  if (record.currency !== Currency.EUR) {
    day.excluded++;
    return PriceCents.ZERO;
  }
  if (!TillSystem.paid(record)) {
    day.reversed++;
    return PriceCents.ZERO;
  }
  const amount = TillSystem.amount(record);
  if (record.tillAction === TillAction.Cash)
    day.cashCents = PriceCents.add(day.cashCents, amount);
  else day.cardCents = PriceCents.add(day.cardCents, amount);
  return amount;
}

/** Compare one complete bill against the same worked-seat nets as Analytics.
 * A partially served party with an unallocated discount or voucher needs a human. */
function work(
  day: Day,
  visit: Appointment,
  bill: TillCall.Price | null,
  chairs: ChairTotals,
  mark: TillRecord | undefined,
  changed: boolean,
): PriceCents | null {
  if (!bill || bill.currency !== Currency.EUR) return null;
  const allocation = MoneyAllocationSystem.seatNets(visit);
  if (allocation.moneyAllocation !== MoneyAllocation.Allocated) return null;
  let net = PriceCents.ZERO;
  let tips = PriceCents.ZERO;
  for (const seat of allocation.nets) {
    if (seat.attendanceState !== AttendanceState.Worked) continue;
    net = PriceCents.add(net, seat.netCents);
    tips = PriceCents.add(tips, seat.tipCents);
  }
  const covered = PriceCents.add(bill.redeemedCents, bill.depositCents);
  if (
    tips !== bill.tipsCents ||
    net !== PriceCents.add(bill.balanceDueCents, covered)
  )
    return null;
  day.worked++;
  day.netCents = PriceCents.add(day.netCents, net);
  day.tipsCents = PriceCents.add(day.tipsCents, tips);
  day.discountCents = PriceCents.add(day.discountCents, bill.discountCents);
  day.voucherCents = PriceCents.add(day.voucherCents, bill.redeemedCents);
  day.depositCents = PriceCents.add(day.depositCents, bill.depositCents);
  const expected = TillSystem.amount(bill);
  day.expectedCents = PriceCents.add(day.expectedCents, expected);
  const { Cleared, Missing, Changed, Reversed } = TillMonthCall.settlement;
  addChairs(
    chairs,
    visit,
    allocation.nets,
    changed
      ? Changed
      : mark && !TillSystem.paid(mark)
        ? Reversed
        : !mark && expected > 0
          ? Missing
          : Cleared,
  );
  return expected;
}

export const TillMonthSystem = {
  MAX: 2_000,
  /** Service dates and the latest receipt for each bill, all from one snapshot.
   * Older dates may change on correction. No drawer or payroll state is saved. */
  report(
    scope: TillMonthCall,
    visits: readonly Appointment[],
    records: readonly TillRecord[],
    credits: readonly TillCall.Credit[] | null = null,
  ): TillMonthCall.Report | null {
    if (
      visits.length > TillMonthSystem.MAX ||
      records.length > TillMonthSystem.MAX
    )
      return null;
    const days = new Map<LocalDate, Day>();
    const chairs: ChairTotals = new Map();
    const row = (date: LocalDate) => {
      const current = days.get(date);
      if (current) return current;
      const day = dayOf(date);
      days.set(date, day);
      return day;
    };
    const inScope = (item: Appointment | TillRecord) =>
      item.locationId === scope.locationId &&
      LocalDate.startOfMonth(item.localDate) === scope.monthStart;
    const marks = new Map<AppointmentId, TillRecord>();
    for (const record of records) {
      if (
        !TillCall.entry(record) ||
        record.id !== record.appointmentId ||
        !inScope(record) ||
        marks.has(record.id)
      )
        return null;
      marks.set(record.id, record);
    }
    const seen = new Set<AppointmentId>();
    const lines = new Map(
      TillSystem.lines(visits, records, credits).map((line) => [
        line.appointmentId,
        line,
      ]),
    );
    for (const visit of visits) {
      if (!inScope(visit) || seen.has(visit.id)) return null;
      seen.add(visit.id);
      const mark = marks.get(visit.id);
      const line = lines.get(visit.id);
      const worked = visit.seats.some(
        (s) => s.attendanceState === AttendanceState.Worked,
      );
      const open =
        visit.bookingStatus === BookingStatus.Confirmed ||
        visit.bookingStatus === BookingStatus.Pending;
      if (!worked && !mark && !open) continue;
      const day = row(visit.localDate);
      if (open) day.unresolved++;
      const changed =
        !!mark &&
        (line?.changed ||
          mark.localDate !== visit.localDate ||
          mark.currency !== Currency.EUR);
      const expected =
        worked && !open
          ? work(day, visit, line?.price ?? null, chairs, mark, changed)
          : null;
      if (!open && worked && expected === null) {
        day.excluded++;
        if (line?.depositReview) day.depositReviews++;
      }
      if (changed) day.changed++;
      if (!mark && expected !== null && expected > 0) day.missing++;
      const paid = mark ? tender(row(mark.localDate), mark) : PriceCents.ZERO;
      if (
        TillMonthCall.large(PriceCents.sub(expected ?? PriceCents.ZERO, paid))
      )
        day.largeDifferences++;
    }
    // A moved or removed appointment must not silently erase the original mark.
    for (const mark of records) {
      if (seen.has(mark.id)) continue;
      const day = row(mark.localDate);
      day.changed++;
      if (TillMonthCall.large(tender(day, mark))) day.largeDifferences++;
    }
    const ordered = [...days.values()].sort((a, b) =>
      a.localDate < b.localDate ? -1 : 1,
    );
    return TillMonthCall.total(ordered)
      ? {
          locationId: scope.locationId,
          monthStart: scope.monthStart,
          days: ordered,
          chairs: [...chairs.values()].sort(TillMonthCall.compareChairs),
        }
      : null;
  },
} as const;
