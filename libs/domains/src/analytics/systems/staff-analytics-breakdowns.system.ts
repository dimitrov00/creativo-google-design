import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { AttendanceState } from '@creativo/domains/booking/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import {
  LocalDate,
  MinuteCount,
  PriceCents,
  defect,
  type AppointmentId,
  type BarberId,
  type ServiceId,
  type Weekday,
} from '@creativo/domains/foundation/primitives';
import { AccessError } from '@creativo/domains/identity/errors';
import {
  AnalyticsFigure,
  type AnalyticsPeriod,
  type AnalyticsReport,
  AnalyticsSpan,
  BookingOrigin,
  DayFigures,
  type DayRow,
} from '@creativo/domains/analytics/components';
import type { ClientStatsPolicy } from '@creativo/domains/customers/components';
import { Placement, type Seat } from '@creativo/domains/booking/components';
import type { ChairDay } from '@creativo/domains/scheduling/systems';
import { DayFiguresSystem } from './day-figures.system';
import {
  MoneyAllocation,
  MoneyAllocationSystem,
  type SeatNet,
} from './money-allocation.system';
import {
  aheadDaysOf,
  type AnalyticsDay,
  type AnalyticsInput,
  type AnalyticsVisit,
  type Counting,
  figuresOf,
  minutes,
  NEVER_PAST,
  newClientCountOf,
  NO_REBOOKED,
  onlyOf,
  type PastOf,
  rateOf,
  rowsPerMonth,
  timeOf,
  workedBarbersOf,
} from './staff-analytics-figures.system';
import { rosteredDayCountOf } from './staff-analytics-series.system';

export function sharesOf(values: readonly number[]): readonly number[] {
  let whole = 0;
  for (let i = 0; i < values.length; i++) whole += values[i] as number;
  return values.map((value) => (whole > 0 ? value / whole : 0));
}

export function seatRowCounts(
  row: AnalyticsReport.SeatRow,
  figure: AnalyticsFigure,
): boolean {
  switch (figure) {
    case AnalyticsFigure.Takings:
    case AnalyticsFigure.Tips:
      return row.attendanceState === AttendanceState.Worked;
    case AnalyticsFigure.NoShows:
      return row.attendanceState === AttendanceState.NoShow;
    case AnalyticsFigure.LateCancellations:
      return row.seatLateCancelled;
    case AnalyticsFigure.Rebooked:
      return row.seatRebooked !== null;
    case AnalyticsFigure.Time:
      return false;
  }
}

/**
 * The open-hours card: today and the six days after it, each with the open
 * (still bookable) minutes in scope; their total, and the emptiest — the day
 * with the most open minutes, the earliest on a tie, `null` when none is
 * open. One rule for the three, so the bars sum to the total.
 */
export function bookableOf(
  aheadDays: readonly ChairDay[],
  counting: Counting,
  today: LocalDate,
): {
  readonly reportBookableOpenMinutes: MinuteCount;
  readonly reportBookableWorkingMinutes: MinuteCount;
  readonly reportAheadBarberCount: number;
  readonly reportEmptiestLocalDate: LocalDate | null;
  readonly reportAheadDays: readonly AnalyticsReport.AheadDay[];
} {
  const dates = aheadDaysOf(today);
  const open: MinuteCount[] = [];
  const working: MinuteCount[] = [];
  for (let i = 0; i < dates.length; i++) {
    open.push(MinuteCount.ZERO);
    working.push(MinuteCount.ZERO);
  }
  const barbers = new Set<BarberId>();
  for (let i = 0; i < aheadDays.length; i++) {
    const day = aheadDays[i] as ChairDay;
    if (!counting.inScope(day.barberId)) continue;
    const index = LocalDate.daysBetween(today, day.localDate);
    if (index < 0 || index >= dates.length) continue;
    open[index] = MinuteCount.add(open[index] as MinuteCount, day.openMinutes);
    const ahead = workingAheadOf(day);
    working[index] = MinuteCount.add(working[index] as MinuteCount, ahead);
    if (ahead > 0) barbers.add(day.barberId);
  }
  const rows: AnalyticsReport.AheadDay[] = [];
  let total = MinuteCount.ZERO;
  let workingTotal = MinuteCount.ZERO;
  let emptiest: LocalDate | null = null;
  let most = 0;
  for (let i = 0; i < dates.length; i++) {
    const localDate = dates[i] as LocalDate;
    const openMinutes = open[i] as MinuteCount;
    const workingMinutes = working[i] as MinuteCount;
    rows.push({ localDate, openMinutes, workingMinutes });
    total = MinuteCount.add(total, openMinutes);
    workingTotal = MinuteCount.add(workingTotal, workingMinutes);
    if (openMinutes > most) {
      most = openMinutes;
      emptiest = localDate;
    }
  }
  return {
    reportBookableOpenMinutes: total,
    reportBookableWorkingMinutes: workingTotal,
    reportAheadBarberCount: barbers.size,
    reportEmptiestLocalDate: emptiest,
    reportAheadDays: rows,
  };
}

/**
 * A barber-day's working time still to come: the parts of its rostered
 * time that lie from now on — booked ahead, open, and the future share of
 * held time and short gaps. Breaks and blocks are not working time, and a
 * day off rosters nothing.
 */
export function workingAheadOf(day: ChairDay): MinuteCount {
  let total = MinuteCount.add(day.bookedAheadMinutes, day.openMinutes);
  total = MinuteCount.add(
    total,
    MinuteCount.minus(day.heldMinutes, day.pastHeldMinutes),
  );
  return MinuteCount.add(
    total,
    MinuteCount.minus(day.shortGapMinutes, day.pastShortGapMinutes),
  );
}

/** A service row under construction — mutable inside one call only. */
type ServiceTotals = { count: number; takings: PriceCents; minutes: number };

/**
 * The worked seats by service: a stored day's rows as held, a live day's
 * seats as the fold would count them; the takings per hour of service
 * derived here, never stored. Most takings first; a tie by service id, so
 * the order is stable.
 */
export function servicesOf(
  visits: readonly AnalyticsVisit[],
  pastDays: readonly DayFigures[],
  counting: Counting,
): readonly AnalyticsReport.ServiceRow[] {
  const rows = new Map<ServiceId, ServiceTotals>();
  const add = (
    serviceId: ServiceId,
    count: number,
    takings: PriceCents,
    serviceMinutes: number,
  ): void => {
    const row = rows.get(serviceId);
    if (row === undefined) {
      rows.set(serviceId, { count, takings, minutes: serviceMinutes });
    } else {
      row.count += count;
      row.takings = PriceCents.add(row.takings, takings);
      row.minutes += serviceMinutes;
    }
  };
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    if (!counting.inScope(day.barberId)) continue;
    for (let s = 0; s < day.dayServices.length; s++) {
      const row = day.dayServices[s] as DayFigures.ServiceRow;
      add(
        row.serviceId,
        row.workedSeatCount,
        row.takingsCents,
        row.serviceMinutes,
      );
    }
  }
  for (let v = 0; v < visits.length; v++) {
    const visit = visits[v] as AnalyticsVisit;
    const nets = MoneyAllocationSystem.seatNets(visit);
    for (let s = 0; s < visit.seats.length; s++) {
      const seat = visit.seats[s] as Seat;
      if (
        seat.attendanceState !== AttendanceState.Worked ||
        !counting.live(seat.barberId, visit.localDate)
      ) {
        continue;
      }
      add(
        seat.serviceId,
        1,
        nets.moneyAllocation === MoneyAllocation.Allocated
          ? (nets.nets[s] as SeatNet).netCents
          : PriceCents.ZERO,
        seat.durationMinutes,
      );
    }
  }
  const out: AnalyticsReport.ServiceRow[] = [];
  for (const [serviceId, row] of rows) {
    out.push({
      serviceId,
      workedSeatCount: row.count,
      takingsCents: row.takings,
      serviceMinutes: minutes(row.minutes),
      takingsPerHourCents:
        row.minutes > 0 ? perHourOf(row.takings, row.minutes) : null,
    });
  }
  return out.sort(
    (a, b) =>
      b.takingsCents - a.takingsCents ||
      (a.serviceId < b.serviceId ? -1 : a.serviceId > b.serviceId ? 1 : 0),
  );
}

/** Takings per worked hour, rounded to the cent: `takings` cents over `minutes` (> 0). */
function perHourOf(takings: PriceCents, minutes: number): PriceCents {
  const parsed = PriceCents.signed(Math.round((takings * 60) / minutes));
  return parsed.ok
    ? parsed.value
    : defect(
        `takings per hour is a whole number of cents, got ${takings}/${minutes}`,
      );
}

/** Fill by weekday over the period's days before today: (worked + no-show + unmarked) ÷ (rostered − break). */
export function weekdayFillOf(
  days: readonly AnalyticsDay[],
  pastDays: readonly DayFigures[],
  counting: Counting,
  today: LocalDate,
): readonly AnalyticsReport.WeekdayFill[] {
  const byWeekday = new Map<Weekday, { filled: number; capacity: number }>();
  const add = (
    localDate: LocalDate,
    filled: number,
    capacity: number,
  ): void => {
    const weekday = LocalDate.weekday(localDate);
    const entry = byWeekday.get(weekday) ?? { filled: 0, capacity: 0 };
    entry.filled += filled;
    entry.capacity += capacity;
    byWeekday.set(weekday, entry);
  };
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    if (!counting.inScope(day.barberId) || day.localDate >= today) continue;
    add(
      day.localDate,
      day.dayWorkedMinutes + day.dayNoShowMinutes + day.dayUnmarkedMinutes,
      day.dayRosteredMinutes - day.dayBreakMinutes,
    );
  }
  for (let i = 0; i < days.length; i++) {
    const day = days[i] as AnalyticsDay;
    if (!counting.live(day.barberId, day.localDate) || day.localDate >= today) {
      continue;
    }
    add(
      day.localDate,
      day.workedMinutes + day.noShowMinutes + day.unmarkedMinutes,
      day.rosteredMinutes - day.breakMinutes,
    );
  }
  const out: AnalyticsReport.WeekdayFill[] = [];
  for (const [weekday, entry] of byWeekday) {
    out.push({
      weekday,
      filledMinutes: minutes(entry.filled),
      capacityMinutes: minutes(entry.capacity),
      fillRate: entry.capacity > 0 ? entry.filled / entry.capacity : null,
    });
  }
  return out.sort((a, b) => a.weekday - b.weekday);
}

/**
 * Visits by where they were booked — a stored day's counts as held; a live
 * visit counted once per barber in scope with a worked seat on it
 * (`workedBarbersOf`), so a shop's shares are the sum of its barbers' and
 * of its stored days'.
 */
export function originsOf(
  visits: readonly AnalyticsVisit[],
  pastDays: readonly DayFigures[],
  counting: Counting,
): readonly AnalyticsReport.OriginShare[] {
  let online = 0;
  let staff = 0;
  let unknown = 0;
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    if (!counting.inScope(day.barberId)) continue;
    online += day.dayOnlineVisitCount;
    staff += day.dayStaffVisitCount;
    unknown += day.dayUnknownOriginVisitCount;
  }
  for (let v = 0; v < visits.length; v++) {
    const visit = visits[v] as AnalyticsVisit;
    const counts = workedBarbersOf(visit, counting).size;
    if (counts === 0) continue;
    if (visit.placement === Placement.Self) online += counts;
    else if (visit.placement === Placement.Staff) staff += counts;
    else unknown += counts;
  }
  return [
    { bookingOrigin: BookingOrigin.Online, visitCount: online },
    { bookingOrigin: BookingOrigin.Staff, visitCount: staff },
    { bookingOrigin: BookingOrigin.Unknown, visitCount: unknown },
  ];
}

/** One barber's figures over one period's sources — the per-barber rows of a shop report, this period's and the comparison's. */
export function barberFiguresOf(
  barberId: BarberId,
  visits: readonly AnalyticsVisit[],
  days: readonly AnalyticsDay[],
  pastDays: readonly DayFigures[],
  counting: Counting,
  rebooked: ReadonlySet<AppointmentId>,
  past: PastOf,
  policy: ClientStatsPolicy,
  newClientCount: number,
): AnalyticsReport.BarberFigures {
  const only = onlyOf(counting, barberId);
  const figures = figuresOf(visits, pastDays, only, rebooked, past, policy);
  const time = timeOf(days, pastDays, only);
  return {
    barberId,
    rosteredMinutes: minutes(time.rostered),
    workedMinutes: minutes(time.worked),
    noShowMinutes: minutes(time.noShow),
    unmarkedMinutes: minutes(time.unmarked),
    blockedMinutes: minutes(time.blocked),
    unsoldMinutes: minutes(time.unsold),
    openMinutes: minutes(time.open),
    takingsCents: figures.takingsCents,
    tipsCents: figures.tipsCents,
    rebookedCount: figures.rebookedCount,
    rebookedBase: figures.rebookedBase,
    rebookedRate: rateOf(figures.rebookedCount, figures.rebookedBase),
    noShowCount: figures.noShowCount,
    noShowBase: figures.noShowBase,
    noShowRate: rateOf(figures.noShowCount, figures.noShowBase),
    lateCancellationCount: figures.lateCancellationCount,
    serviceMinutes: figures.serviceMinutes,
    workedSeatCount: figures.workedSeatCount,
    rosteredDayCount: rosteredDayCountOf(days, pastDays, only),
    newClientCount,
  };
}

export function barbersOf(
  input: AnalyticsInput,
  rebooked: ReadonlySet<AppointmentId>,
  past: PastOf,
  counting: Counting,
): readonly AnalyticsReport.BarberFigures[] {
  const out: AnalyticsReport.BarberFigures[] = [];
  for (let b = 0; b < input.barberIds.length; b++) {
    out.push(
      barberFiguresOf(
        input.barberIds[b] as BarberId,
        input.visits,
        input.days,
        input.pastDays,
        counting,
        rebooked,
        past,
        input.policy,
        newClientCountOf(
          input.firstSeen,
          [input.barberIds[b] as BarberId],
          input.scopeLocationIds,
          input.period,
        ),
      ),
    );
  }
  return out;
}

/**
 * The comparison period's figures per barber (the radars' grey outline),
 * from what the pipeline reads of it: its stored days and its live visits
 * (`previousPastDays`, `previousVisits`). No cut day and no follow-up is
 * read for it, so its time parts and rostered days are the stored days'
 * alone — a live comparison day adds no minutes — and its rebooking pair is
 * the stored days' alone: a live visit enters no base ({@link NEVER_PAST}).
 * Its money, worked seats, service minutes and the other counts come from
 * both sources, as this period's do; its new clients from the first-seen
 * records of `previous` (`StaffAnalyticsSystem.firstSeenFromOf`).
 */
export function comparisonBarbersOf(
  input: AnalyticsInput,
  previous: AnalyticsPeriod,
  previousCounting: Counting,
): readonly AnalyticsReport.BarberFigures[] {
  const out: AnalyticsReport.BarberFigures[] = [];
  for (let b = 0; b < input.barberIds.length; b++) {
    out.push(
      barberFiguresOf(
        input.barberIds[b] as BarberId,
        input.previousVisits,
        [],
        input.previousPastDays,
        previousCounting,
        NO_REBOOKED,
        NEVER_PAST,
        input.policy,
        newClientCountOf(
          input.firstSeen,
          [input.barberIds[b] as BarberId],
          input.scopeLocationIds,
          previous,
        ),
      ),
    );
  }
  return out;
}

/** Whether a span carries the admin's radar — a `MONTH`, a `YEAR` or a `CUSTOM` range (design, «The admin's radar»). */
export function carriesRadar(span: AnalyticsSpan): boolean {
  return (
    span === AnalyticsSpan.Month ||
    span === AnalyticsSpan.Year ||
    span === AnalyticsSpan.Custom
  );
}

/** Date, then barber — the order the day rows are listed in. */
function byDateThenBarber(a: DayRow, b: DayRow): number {
  return (
    (a.localDate < b.localDate ? -1 : a.localDate > b.localDate ? 1 : 0) ||
    (a.barberId < b.barberId ? -1 : a.barberId > b.barberId ? 1 : 0)
  );
}

/**
 * The `TIME` drill-down's rows: each counted barber-day's figures — a
 * stored day's as held, a live day's `DayFiguresSystem.fold` (the same fold
 * that writes a day document) over the visits of its shop day — so the
 * live rows the report computes and the rows a stored day answers are spelt
 * by one rule. One row per barber-day (`DayFigures.rowOf`) for a period of
 * up to `DAY_GRAIN_MAX_DAYS` days; beyond that one per barber-month,
 * `DayFiguresSystem.sum` of the month's days filed under its first day.
 * Date, then barber.
 */
export function dayRowsOf(
  input: AnalyticsInput,
  counting: Counting,
): readonly DayRow[] {
  const figures: DayFigures[] = [];
  for (let i = 0; i < input.pastDays.length; i++) {
    const day = input.pastDays[i] as DayFigures;
    if (counting.inScope(day.barberId)) figures.push(day);
  }
  const visitsOn = new Map<LocalDate, AnalyticsVisit[]>();
  for (let v = 0; v < input.visits.length; v++) {
    const visit = input.visits[v] as AnalyticsVisit;
    const list = visitsOn.get(visit.localDate);
    if (list === undefined) visitsOn.set(visit.localDate, [visit]);
    else list.push(visit);
  }
  for (let i = 0; i < input.days.length; i++) {
    const day = input.days[i] as AnalyticsDay;
    if (!counting.live(day.barberId, day.localDate)) continue;
    figures.push(
      DayFiguresSystem.fold({
        day,
        visits: visitsOn.get(day.localDate) ?? [],
        followUps: input.followUps,
        policy: input.policy,
        computedAtUtcMs: input.now.utcEpochMs,
        // A drill-down row reads the root alone.
        locationShares: [],
      }),
    );
  }
  const out: DayRow[] = [];
  if (rowsPerMonth(input.period.fromLocalDate, input.period.toLocalDate)) {
    const months = new Map<BusyKey, DayFigures[]>();
    for (let i = 0; i < figures.length; i++) {
      const day = figures[i] as DayFigures;
      const key = BusyKey.of(
        day.barberId,
        LocalDate.startOfMonth(day.localDate),
      );
      const list = months.get(key);
      if (list === undefined) months.set(key, [day]);
      else list.push(day);
    }
    for (const [key, list] of months) {
      const { barberId, localDate } = BusyKey.split(key);
      out.push(
        DayFigures.rowOf(DayFiguresSystem.sum(list, barberId, localDate)),
      );
    }
  } else {
    for (let i = 0; i < figures.length; i++) {
      out.push(DayFigures.rowOf(figures[i] as DayFigures));
    }
  }
  return out.sort(byDateThenBarber);
}

export function seatRowsOf(
  input: AnalyticsInput,
  rebooked: ReadonlySet<AppointmentId>,
  past: PastOf,
  barberId: BarberId,
  counting: Counting,
): readonly AnalyticsReport.SeatRow[] {
  const out: AnalyticsReport.SeatRow[] = [];
  for (let v = 0; v < input.visits.length; v++) {
    const visit = input.visits[v] as AnalyticsVisit;
    // Every visit the pipeline read is a row (G4: the rows add up to the
    // figure the user tapped). A visit of a day HELD as stored figures
    // carries no rebooking mark: its follow-ups were not read — the
    // document knows the count, not the visits.
    const held = !counting.live(barberId, visit.localDate);
    const nets = MoneyAllocationSystem.seatNets(visit);
    const inBase = !held && past(barberId, visit.localDate);
    let rebookMarked = false;
    for (let s = 0; s < visit.seats.length; s++) {
      const seat = visit.seats[s] as Seat;
      if (seat.barberId !== barberId) continue;
      const worked = seat.attendanceState === AttendanceState.Worked;
      const net =
        worked && nets.moneyAllocation === MoneyAllocation.Allocated
          ? (nets.nets[s] as SeatNet)
          : null;
      // The rebooking mark sits on the barber's first worked seat of the
      // visit only, so the REBOOKED rows count visits, as the figure does.
      let seatRebooked: boolean | null = null;
      if (worked && inBase && !rebookMarked) {
        seatRebooked = rebooked.has(visit.id);
        rebookMarked = true;
      }
      out.push({
        appointmentId: visit.id,
        seatId: seat.seatId,
        localDate: visit.localDate,
        startMinutes: seat.startMinutes,
        serviceId: seat.serviceId,
        attendanceState: seat.attendanceState,
        netCents: net === null ? PriceCents.ZERO : net.netCents,
        tipCents: net === null ? PriceCents.ZERO : net.tipCents,
        seatRebooked,
        seatLateCancelled: DayFiguresSystem.isLateCancellation(
          visit,
          seat,
          input.policy,
        ),
      });
    }
  }
  return out.sort(
    (a, b) =>
      (a.localDate < b.localDate ? -1 : a.localDate > b.localDate ? 1 : 0) ||
      a.startMinutes - b.startMinutes,
  );
}

/** Why a scope short of everyone does not reach what was asked: nobody has the capability, or it is the caller's own only. */
export function shortOf(accessScope: AccessScope): AccessError {
  return accessScope === AccessScope.None
    ? AccessError.denied(StaffCapability.Analytics)
    : AccessError.ownOnly(StaffCapability.Analytics);
}
