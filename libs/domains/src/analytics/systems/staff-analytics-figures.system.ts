import { AttendanceState } from '@creativo/domains/booking/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import {
  LocalDate,
  MinuteCount,
  PriceCents,
  defect,
  type AppointmentId,
  type BarberId,
  type LocationId,
  type ServiceId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type {
  AnalyticsBarPart,
  AnalyticsComparison,
  AnalyticsGoal,
  AnalyticsPeriod,
  AnalyticsReport,
  DayFigures,
  HeroChange,
} from '@creativo/domains/analytics/components';
import type { ClientStatsPolicy } from '@creativo/domains/customers/components';
import type {
  MinuteRange,
  ShopNow,
} from '@creativo/domains/foundation/components';
import type { Seat } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  BarberSchedule,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import type { ClientStatsRecord } from '@creativo/domains/customers/entities';
import { AnalyticsRadarSystem } from './analytics-radar.system';
import type { ChairDay } from '@creativo/domains/scheduling/systems';
import { DayFiguresSystem } from './day-figures.system';
import {
  MoneyAllocation,
  MoneyAllocationSystem,
  type SeatNet,
} from './money-allocation.system';

/** A visit as the report reads it — an `Appointment` satisfies it as is. */
export type AnalyticsVisit = Pick<
  Appointment,
  | 'id'
  | 'locationId'
  | 'localDate'
  | 'startMinutes'
  | 'utcEpochMs'
  | 'bookingStatus'
  | 'placement'
  | 'bookedAtUtcMs'
  | 'seats'
  | 'discounts'
>;

/** A visit booked from an earlier one, with the shop day it was booked on (converted once, at the pipeline's boundary). */
export type AnalyticsFollowUp = {
  readonly bookedFromAppointmentId: AppointmentId;
  readonly bookedOnLocalDate: LocalDate;
  /** The follow-up is cancelled now. */
  readonly followUpCancelled: boolean;
};

/**
 * A barber-day's parts, with the minutes a `CLOSED` day would have rostered,
 * the day's offered stretches — the rostered ranges on the wall clock (the
 * roster's offered windows, blocks and breaks at the ACTIVE shops,
 * normalized: what `rosteredMinutes` totals), which the hour grid buckets —
 * and whether the day is PAST (Terms, «Past day»: two days back at every
 * shop the barber has a stretch at on it, `isPastDay`), decided once here so
 * the fold and the report stay zone-blind. `locationIds` are the locations
 * the day touched (ADR 2026-11-09): its offered windows, blocks and
 * breaks, the roster a `CLOSED` day would have given, and every visit with
 * a seat of the barber — sorted, each once.
 */
export type AnalyticsDay = ChairDay & {
  readonly closedDayMinutes: MinuteCount;
  readonly stretches: readonly MinuteRange[];
  readonly pastDay: boolean;
  readonly locationIds: readonly LocationId[];
};

/**
 * Everything a report is computed from — read by the pipeline, nothing else
 * (`docs/designs/staff-analytics-v2.md`, `staffAnalytics`). A barber-day of
 * the period is counted ONCE, from exactly one source: its stored figures
 * (`pastDays`, a day document of this definition) when it has them, else
 * live — its cut day in `days` and its visits in `visits`. The same rule
 * holds for the comparison period over `previousPastDays` and
 * `previousVisits`; the hero's cut day (today's counterpart) is the one
 * exception, counted from its visits up to the current minute even when a
 * document holds it.
 */
export type AnalyticsInput = {
  /**
   * The barber records the scope names (owner review 2026-11-09, the
   * scope as sets): none is the whole team, one is that barber's report
   * (its seat rows, its goal), two or more a team of them — read like the
   * shop's, over them alone.
   */
  readonly scopeBarberIds: readonly BarberId[];
  /**
   * The locations the scope names (ADR 2026-11-09, sets since 2026-11-09);
   * none is every location. Every list below is already cut to them — the
   * days by `StaffAnalyticsSystem.atLocations`, the stored days by
   * `StaffAnalyticsSystem.storedAt`, the visits by
   * `StaffAnalyticsSystem.visitsAt` — so the report only states them.
   */
  readonly scopeLocationIds: readonly LocationId[];
  /** The barber records in scope: the named ones, or every one of the shop. */
  readonly barberIds: readonly BarberId[];
  readonly period: AnalyticsPeriod;
  /** The comparison the call asked for — stated on the report as it is. */
  readonly analyticsComparison: AnalyticsComparison;
  /**
   * The scope's barber-days of the period computed LIVE (`daysOf`): the
   * live days, and the past days no current document exists for — those
   * count in `reportMissingDays`. A day listed in `pastDays` too is read
   * from its figures, never from here.
   */
  readonly days: readonly AnalyticsDay[];
  /**
   * The stored figures of the period's PAST barber-days (the day documents
   * of this definition, `DayFiguresSystem.fold` as the writer folded them);
   * empty with the flag off.
   */
  readonly pastDays: readonly DayFigures[];
  /** The scope's barber-days of the next 7 shop days from today. */
  readonly aheadDays: readonly ChairDay[];
  /** The visits of the period's live barber-days with a seat in scope, each once. */
  readonly visits: readonly AnalyticsVisit[];
  /**
   * The comparison period's visits with a seat in scope — its live
   * barber-days' and, while the period runs, the counterpart day's (the
   * hero's cut, read live however the day is held); empty (never read) when
   * the period is not comparable (`AnalyticsPeriod.isComparable`).
   */
  readonly previousVisits: readonly AnalyticsVisit[];
  /** The comparison period's stored past days, held like `pastDays`; empty when not comparable. */
  readonly previousPastDays: readonly DayFigures[];
  readonly followUps: readonly AnalyticsFollowUp[];
  /**
   * The clients first seen from `firstSeenFromOf` to the period's end,
   * shop-wide (the client-stats projection's records) — the report counts
   * the scope's own in the period, and each barber's in the period and the
   * comparison period (the radar's «Нови клиенти»).
   */
  readonly firstSeen: readonly AnalyticsFirstSeen[];
  readonly policy: ClientStatsPolicy;
  readonly now: ShopNow;
  /**
   * How the shop's locations compete — each location's figures from its
   * own report (`AnalyticsCarouselSystem.locationFiguresOf`), computed by
   * the pipeline for a shop report over two or more locations; empty
   * otherwise. The report carries it as `reportLocations`.
   */
  readonly locationFigures: readonly AnalyticsReport.LocationFigures[];
  /**
   * The scope's goal for the period's month (PR 6, «Goals») — read on a
   * `MONTH` only; `null` off `MONTH` or without one. The report hands its
   * range back and paces the takings against it (`StaffAnalyticsSystem.goalPaceOf`).
   */
  readonly goal: AnalyticsGoal | null;
};

/** A client's first visit as the projection records it — a `ClientStatsRecord` satisfies it as is. */
export type AnalyticsFirstSeen = Pick<
  ClientStatsRecord,
  | 'customerId'
  | 'firstVisitLocalDate'
  | 'firstVisitBarberIds'
  | 'firstVisitLocationId'
>;

/** A visit as a follow-up read answers it — an `Appointment` satisfies it as is. */
export type FollowUpVisit = Pick<
  Appointment,
  | 'id'
  | 'locationId'
  | 'bookingStatus'
  | 'bookedAtUtcMs'
  | 'bookedFromAppointmentId'
>;

/** A follow-up the rebooking rule can judge: booked from a visit, at a known instant. */
export type CountedFollowUp = FollowUpVisit & {
  readonly bookedFromAppointmentId: AppointmentId;
  readonly bookedAtUtcMs: UtcEpochMs;
};

/** One shop's clock at the call's instant — derived once per location at the pipeline's boundary. */
export type ShopNowAt = ShopNow & {
  readonly locationId: LocationId;
};

/**
 * Everything a scope's barber-days are built from: the days, the rosters
 * and departures as stored, every shop (the ACTIVE ones bound rostered time,
 * as the schedule does), the visits of those days, and the clocks — each
 * shop's, and the report's own for a day worked at no known shop.
 */
export type AnalyticsDaysInput = {
  readonly barberIds: readonly BarberId[];
  readonly localDates: readonly LocalDate[];
  readonly rosters: readonly BarberSchedule[];
  readonly departures: readonly ScheduleException[];
  readonly locations: readonly ShopLocation[];
  readonly visits: readonly AnalyticsVisit[];
  readonly nowByLocation: readonly ShopNowAt[];
  readonly now: ShopNow;
};

/** What a drill-down narrows its rows by; `null` narrows nothing. */
export type AnalyticsRowFilter = {
  readonly serviceId: ServiceId | null;
  readonly localDate: LocalDate | null;
};

/** The hero's comparison: which way, and by how much when there is a base to divide by. */
export type AnalyticsHeroChange = {
  readonly heroChange: HeroChange;
  /** `(current − previous) ÷ previous`; `null` with no previous period or a previous of 0. */
  readonly heroChangeRate: number | null;
};

/** One segment of the time bar: its minutes and its share of the bar. */
export type AnalyticsBarSegment = {
  readonly analyticsBarPart: AnalyticsBarPart;
  readonly minutes: MinuteCount;
  /** `minutes ÷` the bar's whole; `0` for an empty bar. */
  readonly share: number;
};

/** What the screen shows of a report — every "which sections" answer, decided here. */
export type AnalyticsScreen = {
  /** A shop report: fill by weekday, booking origins, and per-barber drill-downs. */
  readonly shopScope: boolean;
  /** A barber report: its figures open to their seats. */
  readonly drillsToSeats: boolean;
  /** Nothing booked, worked or cancelled in the period — the empty state. */
  readonly periodEmpty: boolean;
  /** The period holds rostered time — the empty state names it. */
  readonly rostered: boolean;
  /** A count rate sits under its base of 20, so it shows as "n of m" (design G6). */
  readonly smallSample: boolean;
  /** The open-hours card leads to a day in the schedule. */
  readonly opensEmptiestDay: boolean;
  /** The hero leaves some visits out (their bill could not be evaluated). */
  readonly excludesVisits: boolean;
};

/** The periods either side of one, `null` where the screen may not go (design: 12 months back, never past today). */
export type AnalyticsSteps = {
  readonly previous: AnalyticsPeriod | null;
  readonly next: AnalyticsPeriod | null;
};

/**
 * The admin's scope menu (owner review 2026-11-09): the locations to tick
 * — none listed with fewer than two, where the one IS the shop — and the
 * barber records, the admin's own first, each saying whether it is theirs.
 */
export type AnalyticsScopeMenu = {
  readonly locationIds: readonly LocationId[];
  readonly barbers: readonly AnalyticsScopeBarber[];
};

/** One barber record of the scope menu, and whether it is the admin's own. */
export type AnalyticsScopeBarber = {
  readonly barberId: BarberId;
  readonly scopeMine: boolean;
};

/**
 * Everything one stored barber-day is folded from: the day's inputs as
 * `daysOf` reads them (one barber, one date), its follow-ups, the policy
 * and the writer's stamp.
 */
export type StoredDayInput = {
  readonly dayInput: AnalyticsDaysInput;
  readonly followUps: readonly AnalyticsFollowUp[];
  readonly policy: ClientStatsPolicy;
  readonly computedAtUtcMs: UtcEpochMs;
};

/** What a drill-down's rows add up to: their money (the figure's) and how many they are. */
export type AnalyticsRowsTotal = {
  readonly totalCents: PriceCents;
  readonly rowCount: number;
};

/** The base a count rate needs before it is shown as a rate (design G6) — declared with the radar's floors, which share it. */
export const RATE_BASE = AnalyticsRadarSystem.RATE_BASE;

/**
 * The most visits one barber-day is read with (staff analytics v2, «Stamp
 * ordering»): the day writer's transaction queries `limit
 * VISITS_PER_BARBER_DAY + 1`, and one row over the cap is a refused read,
 * never a truncated day.
 */
export const VISITS_PER_BARBER_DAY = 60;

/**
 * The most follow-ups booked from one visit — one per client of a small
 * party, and a rebooking or two: the cap a follow-up read (the analytics
 * adapter's `loadFollowUpsOf`, the day writer's transaction query) is
 * bounded at, per source visit; one row over it is a refused read.
 */
export const FOLLOW_UPS_PER_VISIT = 5;

/** The next shop days the open-hours card reads: today and the six after it. */
export const AHEAD_DAYS = 7;

/**
 * The longest period charted and listed day by day (a quarter); a longer
 * `CUSTOM` range is charted per ISO week and listed per month, a `YEAR`
 * charted and listed per month (design, `reportSeries`, `reportDayRows`).
 */
export const DAY_GRAIN_MAX_DAYS = 93;

/** Days in an ISO week — the weekly grain's step. */
export const DAYS_PER_WEEK = 7;

/** Is a period of `from … to` listed per month rather than per day — longer than {@link DAY_GRAIN_MAX_DAYS}. */
export function rowsPerMonth(from: LocalDate, to: LocalDate): boolean {
  return LocalDate.daysBetween(from, to) + 1 > DAY_GRAIN_MAX_DAYS;
}

/** The shop days the open-hours card reads: `today` and the six after it. */
export function aheadDaysOf(today: LocalDate): readonly LocalDate[] {
  return LocalDate.range(today, LocalDate.addDays(today, AHEAD_DAYS - 1));
}

/**
 * THE NEW CLIENTS of a scope's period: the clients whose first worked
 * visit at the shop fell in it — with one of `scopeBarberIds` when the
 * scope names barbers, at one of `scopeLocationIds` when it names
 * locations, anywhere for the shop. Each record is one client, so a
 * client counts once.
 */
export function newClientCountOf(
  firstSeen: readonly AnalyticsFirstSeen[],
  scopeBarberIds: readonly BarberId[],
  scopeLocationIds: readonly LocationId[],
  period: AnalyticsPeriod,
): number {
  let count = 0;
  for (let i = 0; i < firstSeen.length; i++) {
    const record = firstSeen[i] as AnalyticsFirstSeen;
    const day = record.firstVisitLocalDate;
    if (
      day === null ||
      day < period.fromLocalDate ||
      day > period.toLocalDate
    ) {
      continue;
    }
    if (
      scopeBarberIds.length > 0 &&
      !record.firstVisitBarberIds.some((id) => scopeBarberIds.includes(id))
    ) {
      continue;
    }
    if (
      scopeLocationIds.length > 0 &&
      (record.firstVisitLocationId === null ||
        !scopeLocationIds.includes(record.firstVisitLocationId))
    ) {
      continue;
    }
    count++;
  }
  return count;
}

/** Whether the barber-day a visit sits on is past — looked up from the scope's days. */
export type PastOf = (barberId: BarberId, localDate: LocalDate) => boolean;

/**
 * The past-day rule over the scope's days, by busy key; a barber-day the
 * scope does not list (never, through `daysOf`, which lists every barber ×
 * day) falls back to the report's clock: its window — the shop day and the
 * next — has ended before today.
 */
export function pastOf(
  days: readonly AnalyticsDay[],
  today: LocalDate,
): PastOf {
  const past = new Map<BusyKey, boolean>();
  for (let i = 0; i < days.length; i++) {
    const day = days[i] as AnalyticsDay;
    past.set(BusyKey.of(day.barberId, day.localDate), day.pastDay);
  }
  return (barberId, localDate) =>
    past.get(BusyKey.of(barberId, localDate)) ??
    LocalDate.addDays(localDate, 1) < today;
}

/**
 * Which barber-days the report counts, and from where: `inScope` admits a
 * barber's stored figures; `live` admits a barber-day's cut day and seats —
 * in scope AND not held as stored figures, so a day is never counted twice.
 */
export type Counting = {
  readonly inScope: (barberId: BarberId) => boolean;
  readonly live: (barberId: BarberId, localDate: LocalDate) => boolean;
};

export function countingOf(
  barberIds: readonly BarberId[],
  pastDays: readonly DayFigures[],
): Counting {
  const scope = new Set<BarberId>(barberIds);
  const stored = new Set<BusyKey>();
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    stored.add(BusyKey.of(day.barberId, day.localDate));
  }
  return {
    inScope: (barberId) => scope.has(barberId),
    live: (barberId, localDate) =>
      scope.has(barberId) && !stored.has(BusyKey.of(barberId, localDate)),
  };
}

/** `counting` narrowed to one barber — a shop report's per-barber figures. */
export function onlyOf(counting: Counting, barberId: BarberId): Counting {
  return {
    inScope: (id) => id === barberId,
    live: (id, localDate) => id === barberId && counting.live(id, localDate),
  };
}

export function rateOf(count: number, base: number): number | null {
  return base >= RATE_BASE ? count / base : null;
}

export function minutes(raw: number): MinuteCount {
  const parsed = MinuteCount.of(raw);
  return parsed.ok
    ? parsed.value
    : defect(`a minute count is a whole number ≥ 0, got ${raw}`);
}

/** A seat's end on the shop's clock, in minutes of the day. */
export function seatEnd(seat: Seat): number {
  return seat.startMinutes + seat.durationMinutes;
}

/** The figures one set of barbers earns over the period — shared by the report and each barber of a shop report. */
export type Figures = {
  takingsCents: PriceCents;
  tipsCents: PriceCents;
  excludedVisitCount: number;
  rebookedCount: number;
  rebookedBase: number;
  noShowCount: number;
  noShowBase: number;
  lateCancellationCount: number;
  /** Every worked seat, its bill evaluated or not — what `dayWorkedSeatCount` and the service rows count. */
  workedSeatCount: number;
  /** Σ the worked seats' `durationMinutes` — what the service rows' `serviceMinutes` sum to. */
  serviceMinutes: MinuteCount;
};

/** A visit is never in the rebooking base — the comparison period's live visits, whose follow-ups are not read. */
export const NEVER_PAST: PastOf = () => false;

/** No visit rebooked — beside {@link NEVER_PAST}, which admits none to the base. */
export const NO_REBOOKED: ReadonlySet<AppointmentId> = new Set();

/**
 * The distinct barbers counted LIVE with a WORKED seat on `visit` — the
 * figures a visit earns per barber (the excluded count, the origin counts,
 * the rebooking pair) count once for each, so a stored day, which knows no
 * other barber's seats, sums to the report.
 */
export function workedBarbersOf(
  visit: AnalyticsVisit,
  counting: Counting,
): ReadonlySet<BarberId> {
  const out = new Set<BarberId>();
  for (let s = 0; s < visit.seats.length; s++) {
    const seat = visit.seats[s] as Seat;
    if (
      counting.live(seat.barberId, visit.localDate) &&
      seat.attendanceState === AttendanceState.Worked
    ) {
      out.add(seat.barberId);
    }
  }
  return out;
}

/**
 * The money and count figures: the stored days' sums (`DayFigures`, the
 * same fields `DayFiguresSystem.sum` adds) plus the live days' seats under
 * the catalogue's per-visit rules — one formula per figure, held together
 * by property P1 (`sum(fold)` equals `report`).
 */
export function figuresOf(
  visits: readonly AnalyticsVisit[],
  pastDays: readonly DayFigures[],
  counting: Counting,
  rebookedVisits: ReadonlySet<AppointmentId>,
  past: PastOf,
  policy: ClientStatsPolicy,
): Figures {
  const out: Figures = {
    takingsCents: PriceCents.ZERO,
    tipsCents: PriceCents.ZERO,
    excludedVisitCount: 0,
    rebookedCount: 0,
    rebookedBase: 0,
    noShowCount: 0,
    noShowBase: 0,
    lateCancellationCount: 0,
    workedSeatCount: 0,
    serviceMinutes: MinuteCount.ZERO,
  };
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    if (!counting.inScope(day.barberId)) continue;
    out.takingsCents = PriceCents.add(out.takingsCents, day.dayTakingsCents);
    out.tipsCents = PriceCents.add(out.tipsCents, day.dayTipsCents);
    out.excludedVisitCount += day.dayExcludedVisitCount;
    out.rebookedCount += day.dayRebookedCount;
    out.rebookedBase += day.dayRebookedBase;
    out.noShowCount += day.dayNoShowCount;
    out.noShowBase += day.dayNoShowBase;
    out.lateCancellationCount += day.dayLateCancellationCount;
    out.workedSeatCount += day.dayWorkedSeatCount;
    for (let s = 0; s < day.dayServices.length; s++) {
      out.serviceMinutes = MinuteCount.add(
        out.serviceMinutes,
        (day.dayServices[s] as DayFigures.ServiceRow).serviceMinutes,
      );
    }
  }
  for (let v = 0; v < visits.length; v++) {
    const visit = visits[v] as AnalyticsVisit;
    const nets = MoneyAllocationSystem.seatNets(visit);
    for (let s = 0; s < visit.seats.length; s++) {
      const seat = visit.seats[s] as Seat;
      if (!counting.live(seat.barberId, visit.localDate)) continue;
      switch (seat.attendanceState) {
        case AttendanceState.Worked: {
          out.noShowBase++;
          out.workedSeatCount++;
          out.serviceMinutes = MinuteCount.add(
            out.serviceMinutes,
            MinuteCount.fromDuration(seat.durationMinutes),
          );
          if (nets.moneyAllocation === MoneyAllocation.Allocated) {
            const net = nets.nets[s] as SeatNet;
            out.takingsCents = PriceCents.add(out.takingsCents, net.netCents);
            out.tipsCents = PriceCents.add(out.tipsCents, net.tipCents);
          }
          break;
        }
        case AttendanceState.NoShow:
          out.noShowCount++;
          out.noShowBase++;
          break;
        case AttendanceState.Cancelled:
          if (DayFiguresSystem.isLateCancellation(visit, seat, policy)) {
            out.lateCancellationCount++;
          }
          break;
        case AttendanceState.Scheduled:
          break;
      }
    }
    const workedBarbers = workedBarbersOf(visit, counting);
    if (nets.moneyAllocation === MoneyAllocation.NotEvaluated) {
      out.excludedVisitCount += workedBarbers.size;
    }
    // Rebooking: a visit counts once for each barber with a worked seat on
    // it, once that barber-day is past (its window — the shop day and the
    // next — has ended).
    for (const barberId of workedBarbers) {
      if (!past(barberId, visit.localDate)) continue;
      out.rebookedBase++;
      if (rebookedVisits.has(visit.id)) out.rebookedCount++;
    }
  }
  return out;
}

/**
 * The hero's takings over the compared days of one period: a stored day's
 * takings as held, a live day's from its seats — except the cut day (today,
 * or its counterpart), counted from its visits up to `cutMinute` whether or
 * not a document holds it.
 */
export function heroTakings(
  visits: readonly AnalyticsVisit[],
  pastDays: readonly DayFigures[],
  counting: Counting,
  from: LocalDate,
  comparedDays: number,
  cutDayIndex: number | null,
  cutMinute: number,
): PriceCents {
  let sum = PriceCents.ZERO;
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    const index = LocalDate.daysBetween(from, day.localDate);
    if (index < 0 || index >= comparedDays || index === cutDayIndex) continue;
    if (!counting.inScope(day.barberId)) continue;
    sum = PriceCents.add(sum, day.dayTakingsCents);
  }
  for (let v = 0; v < visits.length; v++) {
    const visit = visits[v] as AnalyticsVisit;
    const index = LocalDate.daysBetween(from, visit.localDate);
    if (index < 0 || index >= comparedDays) continue;
    const cut = index === cutDayIndex;
    const nets = MoneyAllocationSystem.seatNets(visit);
    if (nets.moneyAllocation !== MoneyAllocation.Allocated) continue;
    for (let s = 0; s < visit.seats.length; s++) {
      const seat = visit.seats[s] as Seat;
      if (seat.attendanceState !== AttendanceState.Worked) continue;
      const counted = cut
        ? counting.inScope(seat.barberId)
        : counting.live(seat.barberId, visit.localDate);
      if (!counted) continue;
      if (cut && seatEnd(seat) > cutMinute) continue;
      sum = PriceCents.add(sum, (nets.nets[s] as SeatNet).netCents);
    }
  }
  return sum;
}

export type TimeTotals = {
  rostered: number;
  worked: number;
  noShow: number;
  unmarked: number;
  bookedAhead: number;
  held: number;
  blocked: number;
  breaks: number;
  shortGap: number;
  unsold: number;
  open: number;
  closed: number;
  outside: number;
  outsideSeats: number;
  pastBlocked: number;
  pastHeld: number;
  pastShortGap: number;
};

/**
 * The time parts: the live days' as `ChairTimeSystem` cut them, the stored
 * days' as held — a stored day has wholly elapsed, so its blocked, held and
 * short-gap minutes are all past ones.
 */
export function timeOf(
  days: readonly AnalyticsDay[],
  pastDays: readonly DayFigures[],
  counting: Counting,
): TimeTotals {
  const t: TimeTotals = {
    rostered: 0,
    worked: 0,
    noShow: 0,
    unmarked: 0,
    bookedAhead: 0,
    held: 0,
    blocked: 0,
    breaks: 0,
    shortGap: 0,
    unsold: 0,
    open: 0,
    closed: 0,
    outside: 0,
    outsideSeats: 0,
    pastBlocked: 0,
    pastHeld: 0,
    pastShortGap: 0,
  };
  for (let i = 0; i < pastDays.length; i++) {
    const day = pastDays[i] as DayFigures;
    if (!counting.inScope(day.barberId)) continue;
    t.rostered += day.dayRosteredMinutes;
    t.worked += day.dayWorkedMinutes;
    t.noShow += day.dayNoShowMinutes;
    t.unmarked += day.dayUnmarkedMinutes;
    t.bookedAhead += day.dayBookedAheadMinutes;
    t.held += day.dayHeldMinutes;
    t.blocked += day.dayBlockedMinutes;
    t.breaks += day.dayBreakMinutes;
    t.shortGap += day.dayShortGapMinutes;
    t.unsold += day.dayUnsoldMinutes;
    t.open += day.dayOpenMinutes;
    t.closed += day.dayClosedDayMinutes;
    t.outside += day.dayOutsideHoursMinutes;
    t.outsideSeats += day.dayOutsideHoursSeatCount;
    t.pastBlocked += day.dayBlockedMinutes;
    t.pastHeld += day.dayHeldMinutes;
    t.pastShortGap += day.dayShortGapMinutes;
  }
  for (let i = 0; i < days.length; i++) {
    const day = days[i] as AnalyticsDay;
    if (!counting.live(day.barberId, day.localDate)) continue;
    t.rostered += day.rosteredMinutes;
    t.worked += day.workedMinutes;
    t.noShow += day.noShowMinutes;
    t.unmarked += day.unmarkedMinutes;
    t.bookedAhead += day.bookedAheadMinutes;
    t.held += day.heldMinutes;
    t.blocked += day.blockedMinutes;
    t.breaks += day.breakMinutes;
    t.shortGap += day.shortGapMinutes;
    t.unsold += day.unsoldMinutes;
    t.open += day.openMinutes;
    t.closed += day.closedDayMinutes;
    t.outside += day.outsideHoursMinutes;
    t.outsideSeats += day.outsideHoursSeatCount;
    t.pastBlocked += day.pastBlockedMinutes;
    t.pastHeld += day.pastHeldMinutes;
    t.pastShortGap += day.pastShortGapMinutes;
  }
  return t;
}
