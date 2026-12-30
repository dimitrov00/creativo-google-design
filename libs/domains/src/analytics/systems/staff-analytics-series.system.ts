import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import {
  LocalDate,
  MinuteCount,
  PriceCents,
  type AppointmentId,
  type BarberId,
  type LocationId,
  type ServiceId,
} from '@creativo/domains/foundation/primitives';
import {
  type AnalyticsPeriod,
  type AnalyticsReport,
  AnalyticsSpan,
  type DayFigures,
} from '@creativo/domains/analytics/components';
import {
  DateRange,
  type MinuteRange,
  type ShopNow,
} from '@creativo/domains/foundation/components';
import type { RosterWindow } from '@creativo/domains/scheduling/components';
import { Seat } from '@creativo/domains/booking/components';
import { AnalyticsHourSystem, type HourDay } from './analytics-hour.system';
import {
  MoneyAllocation,
  MoneyAllocationSystem,
  type SeatNet,
} from './money-allocation.system';
import {
  type BuildDayWindowsInput,
  RosterSystem,
} from '@creativo/domains/scheduling/systems';
import {
  type AnalyticsDay,
  type AnalyticsInput,
  type AnalyticsVisit,
  type Counting,
  DAYS_PER_WEEK,
  rowsPerMonth,
  type ShopNowAt,
} from './staff-analytics-figures.system';

/**
 * How a period is cut into chart buckets: the first day of each, and the
 * bucket every day of the period falls in. Per day for a period of up to
 * `DAY_GRAIN_MAX_DAYS` days; per ISO week beyond — the first bucket
 * runs from the period's first day to the Sunday of its ISO week, every
 * later one starts on a Monday, the last ends with the period; per month
 * for a `YEAR`.
 */
export type SeriesGrain = {
  readonly starts: readonly LocalDate[];
  readonly bucketOf: ReadonlyMap<LocalDate, number>;
};

export function grainOf(period: AnalyticsPeriod): SeriesGrain {
  const from = period.fromLocalDate;
  const to = period.toLocalDate;
  const starts: LocalDate[] = [];
  if (period.analyticsSpan === AnalyticsSpan.Year) {
    let first = from;
    while (first <= to) {
      starts.push(first);
      first = LocalDate.addMonths(first, 1);
    }
  } else if (rowsPerMonth(from, to)) {
    starts.push(from);
    let monday = LocalDate.addDays(LocalDate.startOfWeek(from), DAYS_PER_WEEK);
    while (monday <= to) {
      starts.push(monday);
      monday = LocalDate.addDays(monday, DAYS_PER_WEEK);
    }
  } else {
    starts.push(...LocalDate.range(from, to));
  }
  const bucketOf = new Map<LocalDate, number>();
  const days = LocalDate.range(from, to);
  let bucket = 0;
  for (let i = 0; i < days.length; i++) {
    const day = days[i] as LocalDate;
    while (
      bucket + 1 < starts.length &&
      (starts[bucket + 1] as LocalDate) <= day
    ) {
      bucket++;
    }
    bucketOf.set(day, bucket);
  }
  return { starts, bucketOf };
}

/** The bucket `localDate` falls in, `-1` outside the grain's period. */
export function bucketIndexOf(
  grain: SeriesGrain,
  localDate: LocalDate,
): number {
  return grain.bucketOf.get(localDate) ?? -1;
}

/**
 * The takings and the tips per bucket of `grain`, each summed the one way
 * the report's totals are: the past days' stored figures, then each
 * allocated worked seat of a live visit — the tips line and the takings
 * line share their buckets at every range.
 */
export function moneyByBucket(
  visits: readonly AnalyticsVisit[],
  pastDays: readonly DayFigures[],
  counting: Counting,
  grain: SeriesGrain,
): {
  readonly takings: readonly PriceCents[];
  readonly tips: readonly PriceCents[];
  readonly services: readonly (readonly AnalyticsReport.ServiceTakings[])[];
} {
  const takings: PriceCents[] = [];
  const tips: PriceCents[] = [];
  const byService: Map<ServiceId, PriceCents>[] = [];
  for (let i = 0; i < grain.starts.length; i++) {
    takings.push(PriceCents.ZERO);
    tips.push(PriceCents.ZERO);
    byService.push(new Map());
  }
  const addService = (
    index: number,
    serviceId: ServiceId,
    cents: PriceCents,
  ): void => {
    const bucket = byService[index] as Map<ServiceId, PriceCents>;
    bucket.set(
      serviceId,
      PriceCents.add(bucket.get(serviceId) ?? PriceCents.ZERO, cents),
    );
  };
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    const index = bucketIndexOf(grain, day.localDate);
    if (index < 0 || !counting.inScope(day.barberId)) continue;
    takings[index] = PriceCents.add(
      takings[index] as PriceCents,
      day.dayTakingsCents,
    );
    tips[index] = PriceCents.add(tips[index] as PriceCents, day.dayTipsCents);
    for (let r = 0; r < day.dayServices.length; r++) {
      const row = day.dayServices[r] as DayFigures.ServiceRow;
      addService(index, row.serviceId, row.takingsCents);
    }
  }
  for (let v = 0; v < visits.length; v++) {
    const visit = visits[v] as AnalyticsVisit;
    const index = bucketIndexOf(grain, visit.localDate);
    if (index < 0) continue;
    const nets = MoneyAllocationSystem.seatNets(visit);
    if (nets.moneyAllocation !== MoneyAllocation.Allocated) continue;
    for (let s = 0; s < visit.seats.length; s++) {
      const seat = visit.seats[s] as Seat;
      if (
        seat.attendanceState !== AttendanceState.Worked ||
        !counting.live(seat.barberId, visit.localDate)
      ) {
        continue;
      }
      const net = nets.nets[s] as SeatNet;
      takings[index] = PriceCents.add(
        takings[index] as PriceCents,
        net.netCents,
      );
      tips[index] = PriceCents.add(tips[index] as PriceCents, net.tipCents);
      addService(index, seat.serviceId, net.netCents);
    }
  }
  // Each bucket's services by id — the order a report's arrays keep —
  // and only the ones that took something.
  const services = byService.map((bucket) =>
    [...bucket.entries()]
      .filter(([, cents]) => cents > 0)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([serviceId, takingsCents]) => ({ serviceId, takingsCents })),
  );
  return { takings, tips, services };
}

/**
 * The takings line: this period's buckets against the comparison period's
 * at the same position — every comparison `null` when the period is not
 * comparable (`previous` is then `null`).
 */
export function seriesOf(
  input: AnalyticsInput,
  counting: Counting,
  previousCounting: Counting,
  grain: SeriesGrain,
  previous: AnalyticsPeriod | null,
): readonly AnalyticsReport.SeriesPoint[] {
  const current = moneyByBucket(input.visits, input.pastDays, counting, grain);
  const compared =
    previous === null
      ? []
      : moneyByBucket(
          input.previousVisits,
          input.previousPastDays,
          previousCounting,
          grainOf(previous),
        ).takings;
  const out: AnalyticsReport.SeriesPoint[] = [];
  for (let i = 0; i < grain.starts.length; i++) {
    out.push({
      localDate: grain.starts[i] as LocalDate,
      takingsCents: current.takings[i] as PriceCents,
      tipsCents: current.tips[i] as PriceCents,
      serviceTakings: current.services[i] ?? [],
      comparisonTakingsCents:
        i < compared.length ? (compared[i] as PriceCents) : null,
    });
  }
  return out;
}

/** The six bar parts per bucket — each day's as the `reportBar…` totals count them. */
export function timeSeriesOf(
  days: readonly AnalyticsDay[],
  pastDays: readonly DayFigures[],
  counting: Counting,
  grain: SeriesGrain,
): readonly AnalyticsReport.TimePoint[] {
  const out: {
    localDate: LocalDate;
    workedMinutes: MinuteCount;
    noShowMinutes: MinuteCount;
    unmarkedMinutes: MinuteCount;
    blockedMinutes: MinuteCount;
    unsoldMinutes: MinuteCount;
    otherMinutes: MinuteCount;
  }[] = [];
  for (let i = 0; i < grain.starts.length; i++) {
    out.push({
      localDate: grain.starts[i] as LocalDate,
      workedMinutes: MinuteCount.ZERO,
      noShowMinutes: MinuteCount.ZERO,
      unmarkedMinutes: MinuteCount.ZERO,
      blockedMinutes: MinuteCount.ZERO,
      unsoldMinutes: MinuteCount.ZERO,
      otherMinutes: MinuteCount.ZERO,
    });
  }
  const add = (
    index: number,
    worked: MinuteCount,
    noShow: MinuteCount,
    unmarked: MinuteCount,
    blocked: MinuteCount,
    unsold: MinuteCount,
    held: MinuteCount,
    shortGap: MinuteCount,
  ): void => {
    const point = out[index] as (typeof out)[number];
    point.workedMinutes = MinuteCount.add(point.workedMinutes, worked);
    point.noShowMinutes = MinuteCount.add(point.noShowMinutes, noShow);
    point.unmarkedMinutes = MinuteCount.add(point.unmarkedMinutes, unmarked);
    point.blockedMinutes = MinuteCount.add(point.blockedMinutes, blocked);
    point.unsoldMinutes = MinuteCount.add(point.unsoldMinutes, unsold);
    point.otherMinutes = MinuteCount.add(
      MinuteCount.add(point.otherMinutes, held),
      shortGap,
    );
  };
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    const index = bucketIndexOf(grain, day.localDate);
    if (index < 0 || !counting.inScope(day.barberId)) continue;
    add(
      index,
      day.dayWorkedMinutes,
      day.dayNoShowMinutes,
      day.dayUnmarkedMinutes,
      day.dayBlockedMinutes,
      day.dayUnsoldMinutes,
      day.dayHeldMinutes,
      day.dayShortGapMinutes,
    );
  }
  for (let d = 0; d < days.length; d++) {
    const day = days[d] as AnalyticsDay;
    const index = bucketIndexOf(grain, day.localDate);
    if (index < 0 || !counting.live(day.barberId, day.localDate)) continue;
    add(
      index,
      day.workedMinutes,
      day.noShowMinutes,
      day.unmarkedMinutes,
      day.pastBlockedMinutes,
      day.unsoldMinutes,
      day.pastHeldMinutes,
      day.pastShortGapMinutes,
    );
  }
  return out;
}

/**
 * Each counted barber-day's hour buckets: a stored day's as held; a live
 * day's from its offered stretches and the chair time of its WORKED seats
 * (a wholly cancelled visit holds no chair, as `ChairTimeSystem` reads it).
 * A live day with neither is skipped — it has no cell to add to.
 */
export function hourDaysOf(
  days: readonly AnalyticsDay[],
  pastDays: readonly DayFigures[],
  visits: readonly AnalyticsVisit[],
  counting: Counting,
): readonly HourDay[] {
  const out: HourDay[] = [];
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    if (!counting.inScope(day.barberId)) continue;
    out.push({
      localDate: day.localDate,
      worked: day.dayHourWorked,
      rostered: day.dayHourRostered,
    });
  }
  const seatsOn = new Map<BusyKey, MinuteRange[]>();
  for (let v = 0; v < visits.length; v++) {
    const visit = visits[v] as AnalyticsVisit;
    if (visit.bookingStatus === BookingStatus.Cancelled) continue;
    for (let s = 0; s < visit.seats.length; s++) {
      const seat = visit.seats[s] as Seat;
      if (
        seat.attendanceState !== AttendanceState.Worked ||
        !counting.live(seat.barberId, visit.localDate)
      ) {
        continue;
      }
      const key = BusyKey.of(seat.barberId, visit.localDate);
      const list = seatsOn.get(key);
      const chair = Seat.chairTime(seat);
      if (list === undefined) seatsOn.set(key, [chair]);
      else list.push(chair);
    }
  }
  for (let d = 0; d < days.length; d++) {
    const day = days[d] as AnalyticsDay;
    if (!counting.live(day.barberId, day.localDate)) continue;
    const seats = seatsOn.get(BusyKey.of(day.barberId, day.localDate));
    if (day.stretches.length === 0 && seats === undefined) continue;
    out.push(
      AnalyticsHourSystem.bucketsOf(day.localDate, seats ?? [], day.stretches),
    );
  }
  return out;
}

/**
 * The distinct shop days of the period that roster any minute in scope —
 * a day with a stretch, counted from its stored figures or its live fold.
 * On the shop scope a day counts ONCE when any barber has a stretch on it.
 */
export function rosteredDatesOf(
  days: readonly AnalyticsDay[],
  pastDays: readonly DayFigures[],
  counting: Counting,
): ReadonlySet<LocalDate> {
  const dates = new Set<LocalDate>();
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    if (counting.inScope(day.barberId) && day.dayRosteredMinutes > 0) {
      dates.add(day.localDate);
    }
  }
  for (let d = 0; d < days.length; d++) {
    const day = days[d] as AnalyticsDay;
    if (counting.live(day.barberId, day.localDate) && day.rosteredMinutes > 0) {
      dates.add(day.localDate);
    }
  }
  return dates;
}

/** How many distinct shop days of the period roster any minute in scope — the heatmap sentence's base. */
export function rosteredDayCountOf(
  days: readonly AnalyticsDay[],
  pastDays: readonly DayFigures[],
  counting: Counting,
): number {
  return rosteredDatesOf(days, pastDays, counting).size;
}

/** The goal formula's two day counts: the rostered days up to and including `today`, and all of them. */
export type GoalDays = {
  readonly daysWorkedSoFar: number;
  readonly daysRosteredInMonth: number;
};

/** What a report off `MONTH` carries — no days, so the pace is `NONE`. */
export const NO_GOAL_DAYS: GoalDays = {
  daysWorkedSoFar: 0,
  daysRosteredInMonth: 0,
};

/** The goal formula's counts over the month's rostered dates (PR 6): `daysWorkedSoFar` ≤ today, `daysRosteredInMonth` all. */
export function goalDaysOf(
  dates: ReadonlySet<LocalDate>,
  today: LocalDate,
): GoalDays {
  let soFar = 0;
  for (const date of dates) if (date <= today) soFar++;
  return { daysWorkedSoFar: soFar, daysRosteredInMonth: dates.size };
}

/**
 * The visits a barber's follow-ups are read by: those in the rebooking
 * base — a `WORKED` seat of the barber, the window (its shop day and the
 * next) ended before `today` — the only ones a follow-up can count for.
 */
export function followUpSourcesOf(
  visits: readonly AnalyticsVisit[],
  barberId: BarberId,
  today: LocalDate,
): readonly AppointmentId[] {
  const ids: AppointmentId[] = [];
  for (let v = 0; v < visits.length; v++) {
    const visit = visits[v] as AnalyticsVisit;
    if (!(LocalDate.addDays(visit.localDate, 1) < today)) continue;
    for (let s = 0; s < visit.seats.length; s++) {
      const seat = visit.seats[s] as Seat;
      if (
        seat.barberId === barberId &&
        seat.attendanceState === AttendanceState.Worked
      ) {
        ids.push(visit.id);
        break;
      }
    }
  }
  return ids;
}

/**
 * The shop reads bookings made on a missing past day or the following day.
 * Keep a single range for a month or less. A year can exceed the adapter's
 * 20,000-visit limit, so partition its required dates into disjoint windows
 * of at most 32 shop days. A lone gap needs only two dates. The same day
 * shared by barbers is read once, including at a window boundary.
 */
export function followUpRangesOf(
  period: AnalyticsPeriod,
  days: readonly AnalyticsDay[],
  live: ReadonlySet<BusyKey>,
): readonly DateRange[] {
  if (period.analyticsSpan === AnalyticsSpan.Day) return [];
  const short =
    LocalDate.daysBetween(period.fromLocalDate, period.toLocalDate) < 31;
  const needed = new Set<LocalDate>();
  for (const day of days) {
    if (!day.pastDay || !live.has(BusyKey.of(day.barberId, day.localDate))) {
      continue;
    }
    if (short) {
      return [
        DateRange.of(
          period.fromLocalDate,
          LocalDate.addDays(period.toLocalDate, 1),
        ),
      ];
    }
    needed.add(day.localDate);
    needed.add(LocalDate.addDays(day.localDate, 1));
  }
  const ranges: DateRange[] = [];
  let from: LocalDate | undefined;
  let to = period.fromLocalDate;
  for (const date of [...needed].sort()) {
    if (from === undefined) {
      from = date;
    } else if (LocalDate.daysBetween(from, date) >= 32) {
      ranges.push(DateRange.of(from, to));
      from = date;
    }
    to = date;
  }
  if (from !== undefined) ranges.push(DateRange.of(from, to));
  return ranges;
}

/**
 * A shop year can contain 50,000 new visitors. At most 93 local dates per
 * first-visit query keeps an opening quarter under the adapter's 20,000
 * document cap, and a month with its comparison still needs one range.
 */
export function firstSeenRangesOf(
  from: LocalDate,
  to: LocalDate,
): readonly DateRange[] {
  const ranges: DateRange[] = [];
  let start = from;
  while (LocalDate.daysBetween(start, to) >= 93) {
    ranges.push(DateRange.of(start, LocalDate.addDays(start, 92)));
    start = LocalDate.addDays(start, 93);
  }
  if (start <= to) ranges.push(DateRange.of(start, to));
  return ranges;
}

/** The past barber-days in scope computed live — no current document held them. */
export function missingDaysOf(
  days: readonly AnalyticsDay[],
  counting: Counting,
): number {
  let count = 0;
  for (let d = 0; d < days.length; d++) {
    const day = days[d] as AnalyticsDay;
    if (day.pastDay && counting.live(day.barberId, day.localDate)) count++;
  }
  return count;
}

/** Whether any counted barber-day of the comparison period holds a WORKED seat in scope — else there was no previous period to compare with. */
export function hadWorkedSeat(
  visits: readonly AnalyticsVisit[],
  pastDays: readonly DayFigures[],
  counting: Counting,
): boolean {
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    if (counting.inScope(day.barberId) && day.dayWorkedSeatCount > 0) {
      return true;
    }
  }
  for (let v = 0; v < visits.length; v++) {
    const visit = visits[v] as AnalyticsVisit;
    for (let s = 0; s < visit.seats.length; s++) {
      const seat = visit.seats[s] as Seat;
      if (
        counting.inScope(seat.barberId) &&
        seat.attendanceState === AttendanceState.Worked
      ) {
        return true;
      }
    }
  }
  return false;
}

/** The minutes `input`'s day would roster — its windows, blocks and breaks, normalized. */
export function offeredOf(
  input: BuildDayWindowsInput,
): readonly RosterWindow[] {
  return [
    ...RosterSystem.offeredWindows(input),
    ...RosterSystem.offeredCarveOuts(input),
    ...RosterSystem.offeredBreaks(input),
  ];
}

/**
 * The locations a barber-day touched: those of its stretches (offered, or
 * what a `CLOSED` day would have offered) and of every visit with a seat of
 * the barber — sorted, each once.
 */
export function touchedOf(
  stretches: readonly RosterWindow[],
  visits: readonly AnalyticsVisit[] | undefined,
  barberId: BarberId,
): readonly LocationId[] {
  const ids = new Set<LocationId>();
  for (let i = 0; i < stretches.length; i++) {
    ids.add((stretches[i] as RosterWindow).locationId);
  }
  if (visits !== undefined) {
    for (let v = 0; v < visits.length; v++) {
      const visit = visits[v] as AnalyticsVisit;
      for (let s = 0; s < visit.seats.length; s++) {
        if ((visit.seats[s] as Seat).barberId === barberId) {
          ids.add(visit.locationId);
          break;
        }
      }
    }
  }
  return [...ids].sort();
}

/** One shop's clock among those read, else the report's own. */
export function clockOf(
  locationId: LocationId,
  nowByLocation: readonly ShopNowAt[],
  fallback: ShopNow,
): ShopNow {
  for (let i = 0; i < nowByLocation.length; i++) {
    const at = nowByLocation[i] as ShopNowAt;
    if (at.locationId === locationId) return at;
  }
  return fallback;
}

/** The clock of the shop the day is worked at — its first offered stretch's — else the report's. */
export function nowOf(
  stretches: readonly { readonly locationId: LocationId }[],
  nowByLocation: readonly ShopNowAt[],
  fallback: ShopNow,
): ShopNow {
  const first = stretches[0];
  if (first === undefined) return fallback;
  return clockOf(first.locationId, nowByLocation, fallback);
}
