import { AccessScope } from '@creativo/domains/team/primitives';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import {
  BusyKey,
  ExceptionEffect,
} from '@creativo/domains/scheduling/primitives';
import {
  LocalDate,
  MinuteCount,
  PriceCents,
  Result,
  type AppointmentId,
  type BarberId,
  type LocationId,
  type MonthKey,
  type TimeZone,
} from '@creativo/domains/foundation/primitives';
import type { AccessError } from '@creativo/domains/identity/errors';
import { AnalyticsError } from '@creativo/domains/analytics/errors';
import {
  ANALYTICS_DEFINITION_VERSION,
  AnalyticsBarPart,
  AnalyticsFigure,
  type AnalyticsGoal,
  AnalyticsPeriod,
  AnalyticsSpan,
  GoalPaceTag,
  HeroChange,
  type AnalyticsReport,
  type DayBody,
  DayFigures,
  type DayRow,
  RadarBase,
} from '@creativo/domains/analytics/components';
import type { Seat } from '@creativo/domains/booking/components';
import type { ShopNow } from '@creativo/domains/foundation/components';
import type {
  BarberSchedule,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import { AnalyticsHourSystem } from './analytics-hour.system';
import { AnalyticsRadarSystem } from './analytics-radar.system';
import {
  ChairTimeSystem,
  type BuildDayWindowsInput,
  RosterSystem,
} from '@creativo/domains/scheduling/systems';
import { DayFiguresSystem } from './day-figures.system';
import {
  IntervalSetSystem,
  ZonedTimeSystem,
} from '@creativo/domains/foundation/systems';
import { PartyAdmissionSystem } from '@creativo/domains/booking/systems';

import type { StaffAccess } from '@creativo/domains/team/systems';

import {
  AHEAD_DAYS,
  aheadDaysOf,
  countingOf,
  DAY_GRAIN_MAX_DAYS,
  figuresOf,
  FOLLOW_UPS_PER_VISIT,
  heroTakings,
  minutes,
  newClientCountOf,
  pastOf,
  RATE_BASE,
  rateOf,
  rowsPerMonth,
  timeOf,
  VISITS_PER_BARBER_DAY,
  type AnalyticsBarSegment,
  type AnalyticsDay,
  type AnalyticsDaysInput,
  type AnalyticsFollowUp,
  type AnalyticsHeroChange,
  type AnalyticsInput,
  type AnalyticsRowFilter,
  type AnalyticsRowsTotal,
  type AnalyticsScopeBarber,
  type AnalyticsScopeMenu,
  type AnalyticsScreen,
  type AnalyticsSteps,
  type AnalyticsVisit,
  type CountedFollowUp,
  type FollowUpVisit,
  type ShopNowAt,
  type StoredDayInput,
} from './staff-analytics-figures.system';
import {
  clockOf,
  goalDaysOf,
  grainOf,
  hadWorkedSeat,
  hourDaysOf,
  missingDaysOf,
  NO_GOAL_DAYS,
  nowOf,
  offeredOf,
  rosteredDatesOf,
  seriesOf,
  timeSeriesOf,
  touchedOf,
} from './staff-analytics-series.system';
import {
  barbersOf,
  bookableOf,
  carriesRadar,
  comparisonBarbersOf,
  dayRowsOf,
  originsOf,
  seatRowCounts,
  seatRowsOf,
  servicesOf,
  sharesOf,
  shortOf,
  weekdayFillOf,
} from './staff-analytics-breakdowns.system';

export type {
  AnalyticsBarSegment,
  AnalyticsDay,
  AnalyticsDaysInput,
  AnalyticsFirstSeen,
  AnalyticsFollowUp,
  AnalyticsHeroChange,
  AnalyticsInput,
  AnalyticsRowFilter,
  AnalyticsRowsTotal,
  AnalyticsScopeBarber,
  AnalyticsScopeMenu,
  AnalyticsScreen,
  AnalyticsSteps,
  AnalyticsVisit,
  CountedFollowUp,
  FollowUpVisit,
  ShopNowAt,
  StoredDayInput,
} from './staff-analytics-figures.system';

/**
 * STAFF ANALYTICS (`docs/designs/staff-analytics.md`, catalogue v1;
 * `docs/designs/staff-analytics-v2.md`) — the visibility table and the
 * report, every value decided here so a presenter only words it (Law 10).
 * A past day is read from its stored figures when a document holds them
 * and computed live otherwise; one formula per figure, whichever the source.
 */
export const StaffAnalyticsSystem = {
  RATE_BASE,
  VISITS_PER_BARBER_DAY,
  FOLLOW_UPS_PER_VISIT,
  AHEAD_DAYS,
  DAY_GRAIN_MAX_DAYS,

  /**
   * Is the barber-day `localDate` PAST (staff analytics v2, Terms «Past
   * day»): `localDate + 1 < today` on the clock of EVERY shop the barber has
   * a stretch at on it — two days back, so the rebooking window (a
   * follow-up booked by the end of the next day) has closed everywhere the
   * day was worked. With no stretch at any shop, past is judged on `now`,
   * the default shop's clock. A shop whose clock was not read reads as
   * `now` too.
   */
  isPastDay(
    localDate: LocalDate,
    nowByLocation: readonly ShopNowAt[],
    stretches: readonly { readonly locationId: LocationId }[],
    now: ShopNow,
  ): boolean {
    const next = LocalDate.addDays(localDate, 1);
    if (stretches.length === 0) return next < now.localDate;
    for (let i = 0; i < stretches.length; i++) {
      const stretch = stretches[i] as { readonly locationId: LocationId };
      const clock = clockOf(stretch.locationId, nowByLocation, now);
      if (!(next < clock.localDate)) return false;
    }
    return true;
  },

  /**
   * The first day of each bucket the charts cut `period` into
   * (`reportSeries`, `reportTimeSeries`): every day for a period of up to
   * {@link DAY_GRAIN_MAX_DAYS} days; beyond that the period's first day and
   * then every Monday inside it — a partial first or last ISO week is a
   * bucket of its own; for a `YEAR` the first day of each month.
   */
  seriesStartsOf(period: AnalyticsPeriod): readonly LocalDate[] {
    return grainOf(period).starts;
  },

  /**
   * Whether `report`'s day rows are per month rather than per barber-day —
   * a period longer than {@link DAY_GRAIN_MAX_DAYS} days (a `YEAR`, a
   * `CUSTOM` range over a quarter): the presenter titles such a row by its
   * month and lets it open the `MONTH` span, and never re-derives the rule.
   */
  dayRowsAreMonths(report: AnalyticsReport): boolean {
    return rowsPerMonth(report.reportFromLocalDate, report.reportToLocalDate);
  },

  /**
   * The same rule asked of a period before its report is here: whether
   * `period` is listed per month — longer than {@link DAY_GRAIN_MAX_DAYS}
   * days (every `YEAR`, a `CUSTOM` range over a quarter). A report spans its
   * period (`report`), so the two answers agree; a page still loading draws
   * its free time's bone without a week by this, as its tile will have
   * none (owner ruling R22), whatever the last report of the scope spanned.
   */
  periodRowsAreMonths(period: AnalyticsPeriod): boolean {
    return rowsPerMonth(period.fromLocalDate, period.toLocalDate);
  },

  /**
   * The shop whose clock says what "today" is: the deployment's default
   * shop when it is listed, else the first by id (any status — a zone is
   * configuration); `null` with no shop at all.
   */
  clockLocationOf(
    locations: readonly ShopLocation[],
    defaultLocationId: LocationId,
  ): ShopLocation | null {
    let first: ShopLocation | null = null;
    for (let i = 0; i < locations.length; i++) {
      const location = locations[i] as ShopLocation;
      if (location.id === defaultLocationId) return location;
      if (first === null || location.id < first.id) first = location;
    }
    return first;
  },

  /** The barber records a scope reports on: the named ones, or every record of the shop by id. */
  barbersInScope(
    scopeBarberIds: readonly BarberId[],
    barberIds: readonly BarberId[],
  ): readonly BarberId[] {
    return scopeBarberIds.length === 0 ? [...barberIds].sort() : scopeBarberIds;
  },

  /**
   * A scope list's tick boxes (owner review 2026-11-09, round 2: "either
   * you choose salon within the submenus or all"): «all» and the boxes
   * are either/or. From the whole list (none named) a box names that one
   * alone; then a toggle flips one box; the last box off, or every box on,
   * is the whole list again. Answers the scope sorted, each once.
   */
  scopeToggled<T extends string>(
    named: readonly T[],
    id: T,
    all: readonly T[],
  ): readonly T[] {
    if (named.length === 0)
      return all.every((entry) => entry === id) ? [] : [id];
    const next = named.includes(id)
      ? named.filter((entry) => entry !== id)
      : [...named, id];
    if (all.every((entry) => next.includes(entry))) return [];
    return [...new Set(next)].sort();
  },

  /** The one barber a scope names — a barber's own report — or `null` for the team or a part of it. */
  soleBarberOf(scopeBarberIds: readonly BarberId[]): BarberId | null {
    return scopeBarberIds.length === 1 ? (scopeBarberIds[0] as BarberId) : null;
  },

  /** The shop days the open-hours card reads: `today` and the six after it. */
  aheadDaysOf,

  /** Every barber-day's busy key (`barberId__localDate`), barber by barber — what a visit read asks for. */
  busyKeysOf(
    barberIds: readonly BarberId[],
    localDates: readonly LocalDate[],
  ): readonly BusyKey[] {
    const keys: BusyKey[] = [];
    for (let b = 0; b < barberIds.length; b++) {
      for (let d = 0; d < localDates.length; d++) {
        keys.push(
          BusyKey.of(barberIds[b] as BarberId, localDates[d] as LocalDate),
        );
      }
    }
    return keys;
  },

  /**
   * The busy keys of the barber-days computed LIVE — every `barberIds` ×
   * `localDates` key no stored day in `stored` (`currentStoredOf`) holds,
   * barber by barber: the keys the pipeline reads visits by; the past days
   * among them are `reportMissingDays`.
   */
  liveKeysOf(
    barberIds: readonly BarberId[],
    localDates: readonly LocalDate[],
    stored: readonly DayFigures[],
  ): readonly BusyKey[] {
    const held = new Set<BusyKey>();
    for (let i = 0; i < stored.length; i++) {
      const day = stored[i] as DayFigures;
      held.add(BusyKey.of(day.barberId, day.localDate));
    }
    const out: BusyKey[] = [];
    for (let b = 0; b < barberIds.length; b++) {
      for (let d = 0; d < localDates.length; d++) {
        const key = BusyKey.of(
          barberIds[b] as BarberId,
          localDates[d] as LocalDate,
        );
        if (!held.has(key)) out.push(key);
      }
    }
    return out;
  },

  /**
   * The stored days the report counts: those of `stored` folded under THIS
   * definition (`dayDefinitionVersion`) — a document of an older definition
   * is version-stale and left to the live path, as the design's `staffAnalytics`
   * step 3 rules, until the recompute rewrites it.
   */
  currentStoredOf<D extends DayFigures>(stored: readonly D[]): readonly D[] {
    const out: D[] = [];
    for (let i = 0; i < stored.length; i++) {
      const day = stored[i] as D;
      if (day.dayDefinitionVersion === ANALYTICS_DEFINITION_VERSION) {
        out.push(day);
      }
    }
    return out;
  },

  /**
   * Each appointment once, in first-read order — a party split across
   * barbers holds a key of each, so it can come back from two queries.
   */
  mergeVisits<V extends { readonly id: AppointmentId }>(
    visits: readonly V[],
  ): readonly V[] {
    const seen = new Set<AppointmentId>();
    const out: V[] = [];
    for (let i = 0; i < visits.length; i++) {
      const visit = visits[i] as V;
      if (seen.has(visit.id)) continue;
      seen.add(visit.id);
      out.push(visit);
    }
    return out;
  },

  /**
   * The visits a barber's follow-ups are read by: those in the rebooking
   * base — a `WORKED` seat of the barber, the window (its shop day and the
   * next) ended before `today` — the only ones a follow-up can count for.
   */
  followUpSourcesOf(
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
  },

  /**
   * Whether a read visit is a follow-up the rebooking rule can judge:
   * booked from another visit, at a known instant (a row stamped before
   * `bookedAtUtcMs` existed is left out, as the catalogue says).
   */
  isCountedFollowUp(visit: FollowUpVisit): visit is CountedFollowUp {
    return (
      visit.bookedFromAppointmentId !== null && visit.bookedAtUtcMs !== null
    );
  },

  /**
   * A follow-up as the report reads it: the visit it was booked from, the
   * shop day it was booked on (converted once, at the pipeline's boundary,
   * on its shop's clock) and whether it is cancelled now.
   */
  followUpOf(
    visit: CountedFollowUp,
    bookedOnLocalDate: LocalDate,
  ): AnalyticsFollowUp {
    return {
      bookedFromAppointmentId: visit.bookedFromAppointmentId,
      bookedOnLocalDate,
      followUpCancelled: visit.bookingStatus === BookingStatus.Cancelled,
    };
  },

  /**
   * THE SCOPE'S BARBER-DAYS, partitioned (`ChairTimeSystem.dayBreakdown`),
   * barber by barber and day by day. Each day is the schedule's own: the
   * roster in force, its departure, the hours of the ACTIVE shops
   * (`PartyAdmissionSystem.shopListed` — the rule every booking surface
   * and the capacity rebuild ask), read through `RosterSystem`'s offered
   * windows, blocks and breaks; the day's clock is its shop's (the first
   * offered stretch's), else the report's. A `CLOSED` day rosters nothing;
   * its `closedDayMinutes` are what the roster would have given without
   * the departure.
   */
  daysOf(input: AnalyticsDaysInput): readonly AnalyticsDay[] {
    const active: ShopLocation[] = [];
    for (let i = 0; i < input.locations.length; i++) {
      const location = input.locations[i] as ShopLocation;
      if (PartyAdmissionSystem.shopListed(location)) active.push(location);
    }
    const rosterOf = new Map<BarberId, BarberSchedule>();
    for (let i = 0; i < input.rosters.length; i++) {
      const roster = input.rosters[i] as BarberSchedule;
      rosterOf.set(roster.id, roster);
    }
    const departuresOf = new Map<BarberId, ScheduleException[]>();
    for (let i = 0; i < input.departures.length; i++) {
      const departure = input.departures[i] as ScheduleException;
      const list = departuresOf.get(departure.barberId);
      if (list === undefined) departuresOf.set(departure.barberId, [departure]);
      else list.push(departure);
    }
    const visitsOn = new Map<LocalDate, AnalyticsVisit[]>();
    for (let i = 0; i < input.visits.length; i++) {
      const visit = input.visits[i] as AnalyticsVisit;
      const list = visitsOn.get(visit.localDate);
      if (list === undefined) visitsOn.set(visit.localDate, [visit]);
      else list.push(visit);
    }

    const days: AnalyticsDay[] = [];
    for (let b = 0; b < input.barberIds.length; b++) {
      const barberId = input.barberIds[b] as BarberId;
      const versions = rosterOf.get(barberId)?.versions ?? [];
      const exceptions = departuresOf.get(barberId) ?? [];
      for (let d = 0; d < input.localDates.length; d++) {
        const localDate = input.localDates[d] as LocalDate;
        const shopHours = RosterSystem.shopHoursOn(active, localDate);
        const day: BuildDayWindowsInput = {
          barberId,
          localDate,
          versions,
          exceptions,
          shopHours,
        };
        const windows = RosterSystem.offeredWindows(day);
        const blocks = RosterSystem.offeredCarveOuts(day);
        const breaks = RosterSystem.offeredBreaks(day);
        const stretches = IntervalSetSystem.normalize([
          ...windows,
          ...blocks,
          ...breaks,
        ]);
        const closed = exceptions.some(
          (exception) =>
            exception.localDate === localDate &&
            exception.exceptionEffect === ExceptionEffect.Closed,
        );
        // What a CLOSED day would have offered without its departure.
        const wouldOffer = closed
          ? offeredOf({
              ...day,
              exceptions: exceptions.filter(
                (exception) => exception.localDate !== localDate,
              ),
            })
          : [];
        const chairDay = ChairTimeSystem.dayBreakdown({
          barberId,
          localDate,
          windows,
          blocks,
          breaks,
          visits: visitsOn.get(localDate) ?? [],
          now: nowOf(
            windows.length > 0 ? windows : [...blocks, ...breaks],
            input.nowByLocation,
            input.now,
          ),
        });
        days.push({
          ...chairDay,
          stretches,
          pastDay: StaffAnalyticsSystem.isPastDay(
            localDate,
            input.nowByLocation,
            [...windows, ...blocks, ...breaks],
            input.now,
          ),
          closedDayMinutes: closed
            ? IntervalSetSystem.totalMinutes(
                IntervalSetSystem.normalize(wouldOffer),
              )
            : MinuteCount.ZERO,
          locationIds: touchedOf(
            [...windows, ...blocks, ...breaks, ...wouldOffer],
            visitsOn.get(localDate),
            barberId,
          ),
        });
      }
    }
    return days;
  },

  /**
   * A scope's days cut to the named locations (ADR 2026-11-09): only those
   * shops' hours — the roster offers nothing at a shop it is not given
   * (`RosterSystem.offeredWindows`) — and only the visits booked there.
   * None is every location: the input as it is.
   */
  atLocations(
    input: AnalyticsDaysInput,
    locationIds: readonly LocationId[],
  ): AnalyticsDaysInput {
    if (locationIds.length === 0) return input;
    const locations: ShopLocation[] = [];
    for (let i = 0; i < input.locations.length; i++) {
      const location = input.locations[i] as ShopLocation;
      if (locationIds.includes(location.id)) locations.push(location);
    }
    return {
      ...input,
      locations,
      visits: StaffAnalyticsSystem.visitsAt(input.visits, locationIds),
    };
  },

  /**
   * The locations a report compares (owner review 2026-11-09): the ones
   * the scope names, or every location of the shop when it names none —
   * when that is two or more, and only for a reader of the whole shop
   * (`ANALYTICS` for everyone; an own-only scope names no location).
   * Empty otherwise: one location IS its report.
   */
  comparedLocationsOf(
    access: StaffAccess,
    scopeLocationIds: readonly LocationId[],
    locations: readonly ShopLocation[],
  ): readonly LocationId[] {
    if (access.accessScope !== AccessScope.All) return [];
    const ids =
      scopeLocationIds.length > 0
        ? scopeLocationIds
        : locations.map((location) => location.id);
    return ids.length > 1 ? ids : [];
  },

  /** The visits booked at one of `locationIds`; none keeps every one. */
  visitsAt<V extends { readonly locationId: LocationId }>(
    visits: readonly V[],
    locationIds: readonly LocationId[],
  ): readonly V[] {
    if (locationIds.length === 0) return visits;
    const out: V[] = [];
    for (let i = 0; i < visits.length; i++) {
      const visit = visits[i] as V;
      if (locationIds.includes(visit.locationId)) out.push(visit);
    }
    return out;
  },

  /**
   * The stored days as the named locations' figures: one per stored day,
   * so every day stays held — each location's share
   * (`DayFigures.atLocation`), summed when the scope names several
   * (`DayFiguresSystem.sum`, under the day's own barber, date and stamp);
   * a day that touched none of them answers an empty one. None keeps the
   * days as they are.
   */
  storedAt<D extends DayFigures>(
    days: readonly D[],
    locationIds: readonly LocationId[],
  ): readonly DayFigures[] {
    if (locationIds.length === 0) return days;
    const out: DayFigures[] = [];
    for (let i = 0; i < days.length; i++) {
      const day = days[i] as D;
      if (locationIds.length === 1) {
        out.push(DayFigures.atLocation(day, locationIds[0] as LocationId));
        continue;
      }
      const shares: DayFigures[] = [];
      for (let l = 0; l < locationIds.length; l++) {
        shares.push(DayFigures.atLocation(day, locationIds[l] as LocationId));
      }
      const sum = DayFiguresSystem.sum(shares, day.barberId, day.localDate);
      out.push({
        ...sum,
        dayLocationIds: day.dayLocationIds.filter((id) =>
          locationIds.includes(id),
        ),
        dayLocations: [],
        dayDefinitionVersion: day.dayDefinitionVersion,
        dayComputedAtUtcMs: day.dayComputedAtUtcMs,
      });
    }
    return out;
  },

  /**
   * ONE STORED BARBER-DAY (the writer's fold): the day's figures over every
   * location, the locations it touched, and — when it touched two or more —
   * each one's share, folded from the day cut to that location
   * ({@link atLocation}), so a stored share and a live location day are
   * spelt by one rule. `input.dayInput` names one barber and one date.
   */
  storedDayOf(input: StoredDayInput): DayFigures {
    const day = StaffAnalyticsSystem.daysOf(input.dayInput)[0] as AnalyticsDay;
    const shares: DayBody[] = [];
    if (day.locationIds.length > 1) {
      for (let i = 0; i < day.locationIds.length; i++) {
        const cut = StaffAnalyticsSystem.atLocations(input.dayInput, [
          day.locationIds[i] as LocationId,
        ]);
        shares.push(
          DayFiguresSystem.body({
            day: StaffAnalyticsSystem.daysOf(cut)[0] as AnalyticsDay,
            visits: cut.visits,
            followUps: input.followUps,
            policy: input.policy,
          }),
        );
      }
    }
    return DayFiguresSystem.fold({
      day,
      visits: input.dayInput.visits,
      followUps: input.followUps,
      policy: input.policy,
      computedAtUtcMs: input.computedAtUtcMs,
      locationShares: shares,
    });
  },

  /**
   * Where the first-seen read starts: the comparison period's first day
   * when the report draws a radar against it — a shop scope on a MONTH,
   * YEAR or CUSTOM span whose comparison is in reach, the comparison
   * period then ending the day before this one's — else the period's own
   * first day. One range read covers both periods.
   */
  firstSeenFromOf(
    period: AnalyticsPeriod,
    today: LocalDate,
    scopeBarberIds: readonly BarberId[],
  ): LocalDate {
    return StaffAnalyticsSystem.soleBarberOf(scopeBarberIds) === null &&
      carriesRadar(period.analyticsSpan) &&
      AnalyticsPeriod.isComparable(period, today)
      ? AnalyticsPeriod.previous(period).fromLocalDate
      : period.fromLocalDate;
  },

  /**
   * THE NEW CLIENTS of a scope's period: the clients whose first worked
   * visit at the shop fell in it — with one of `scopeBarberIds` when the
   * scope names barbers, at one of `scopeLocationIds` when it names
   * locations, anywhere for the shop. Each record is one client, so a
   * client counts once.
   */
  newClientCountOf,

  /**
   * THE LOCATION SCOPE (ADR 2026-11-09; sets since 2026-11-09), beside
   * {@link scopeOf}: none — every location — unless the request names
   * some. Only a reader of the whole shop may (`ANALYTICS` for everyone —
   * else the capability's refusal), and only locations of the shop's; they
   * may sit beside barbers (those barbers' work at those locations).
   * Answers them sorted, each once.
   */
  locationScopeOf(
    access: StaffAccess,
    request: { readonly scopeLocationIds: readonly LocationId[] },
    locations: readonly ShopLocation[],
  ): Result<readonly LocationId[], AnalyticsError | AccessError> {
    const asked = request.scopeLocationIds;
    if (asked.length === 0) return Result.ok([]);
    if (access.accessScope !== AccessScope.All) {
      return Result.err(shortOf(access.accessScope));
    }
    const known = new Set(locations.map((location) => location.id));
    for (let i = 0; i < asked.length; i++) {
      const locationId = asked[i] as LocationId;
      if (!known.has(locationId)) {
        return Result.err(AnalyticsError.locationUnknown(locationId));
      }
    }
    return Result.ok([...new Set(asked)].sort());
  },

  /**
   * THE VISIBILITY TABLE, read top-down on how far `ANALYTICS` reaches
   * for the caller (`StaffAccessSystem.accessOf` over their STORED roles
   * and the owner's cells — staff permissions P3; a missing or blocked
   * account was refused before this is asked):
   *
   * - nobody → `ACCESS_DENIED`;
   * - everyone → the whole team (none named) or any known barber records,
   *   one or several — an id that is no record is
   *   `ANALYTICS_SCOPE_UNKNOWN`;
   * - own → only the record the account is linked to: no link is
   *   `ANALYTICS_BARBER_NOT_LINKED`; a request that names no barber reads
   *   as that record; one that names a colleague is `ACCESS_OWN_ONLY`.
   *
   * By default the admin reads everyone and a barber their own. Answers
   * the barber records the scope names — sorted, each once — none for the
   * whole team.
   */
  scopeOf(
    access: StaffAccess,
    request: { readonly scopeBarberIds: readonly BarberId[] },
    barberIds: readonly BarberId[],
  ): Result<readonly BarberId[], AnalyticsError | AccessError> {
    if (access.accessScope === AccessScope.None) {
      return Result.err(shortOf(access.accessScope));
    }
    const asked = request.scopeBarberIds;
    if (access.accessScope === AccessScope.All) {
      for (let i = 0; i < asked.length; i++) {
        const barberId = asked[i] as BarberId;
        if (!barberIds.includes(barberId)) {
          return Result.err(AnalyticsError.scopeUnknown(barberId));
        }
      }
      return Result.ok([...new Set(asked)].sort());
    }
    if (access.linkedBarberId === null) {
      return Result.err(AnalyticsError.barberNotLinked());
    }
    const own = access.linkedBarberId;
    return asked.every((id) => id === own)
      ? Result.ok([own])
      : Result.err(shortOf(access.accessScope));
  },

  report(input: AnalyticsInput): AnalyticsReport {
    // Which barber-days are held as stored figures — the period's and the
    // comparison period's each on their own side.
    const counting = countingOf(input.barberIds, input.pastDays);
    const previousCounting = countingOf(
      input.barberIds,
      input.previousPastDays,
    );
    const today = input.now.localDate;
    const past = pastOf(input.days, today);
    const rebooked = DayFiguresSystem.rebookedVisits(
      input.visits,
      input.followUps,
    );
    const figures = figuresOf(
      input.visits,
      input.pastDays,
      counting,
      rebooked,
      past,
      input.policy,
    );
    const time = timeOf(input.days, input.pastDays, counting);

    // The hero: the compared days of this period against the comparison
    // period's — the same elapsed days, the counterpart day (a DAY's whole
    // comparison) cut at the current minute while the period runs. No
    // comparison at all when the period is not comparable (its comparison
    // period would start before the reach).
    const period = input.period;
    const previous = AnalyticsPeriod.isComparable(period, today)
      ? AnalyticsPeriod.previous(period)
      : null;
    const running =
      period.fromLocalDate <= today && today <= period.toLocalDate;
    const length = AnalyticsPeriod.length(period);
    const compared = running
      ? LocalDate.daysBetween(period.fromLocalDate, today) + 1
      : length;
    const cutIndex = running ? compared - 1 : null;
    const heroCurrent = heroTakings(
      input.visits,
      input.pastDays,
      counting,
      period.fromLocalDate,
      compared,
      cutIndex,
      input.now.currentMinute,
    );
    const hadPrevious =
      previous !== null &&
      hadWorkedSeat(
        input.previousVisits,
        input.previousPastDays,
        previousCounting,
      );
    const previousCompared =
      previous === null
        ? 0
        : Math.min(compared, AnalyticsPeriod.length(previous));
    const heroPrevious =
      previous !== null && hadPrevious
        ? heroTakings(
            input.previousVisits,
            input.previousPastDays,
            previousCounting,
            previous.fromLocalDate,
            previousCompared,
            cutIndex !== null && cutIndex < previousCompared ? cutIndex : null,
            input.now.currentMinute,
          )
        : null;

    // The charts: the period cut into buckets, the hour grid and its peaks.
    const grain = grainOf(period);
    const hourGrid = AnalyticsHourSystem.grid(
      hourDaysOf(input.days, input.pastDays, input.visits, counting),
    );
    const rosteredDates = rosteredDatesOf(input.days, input.pastDays, counting);
    const peaks = AnalyticsHourSystem.peak(hourGrid, rosteredDates.size);

    // The month's goal and its pace (PR 6) — on a MONTH only.
    const onMonth = period.analyticsSpan === AnalyticsSpan.Month;
    const goal = onMonth ? input.goal : null;
    const goalDays = onMonth ? goalDaysOf(rosteredDates, today) : NO_GOAL_DAYS;

    // The shop's barbers, this period's and the comparison's, and the admin's
    // radar over them on a MONTH, YEAR or CUSTOM span; a barber's report
    // carries none of the three.
    const sole = StaffAnalyticsSystem.soleBarberOf(input.scopeBarberIds);
    const shop = sole === null;
    const barbers = shop ? barbersOf(input, rebooked, past, counting) : [];
    const comparisonBarbers =
      shop && previous !== null
        ? comparisonBarbersOf(input, previous, previousCounting)
        : [];
    const radars =
      shop && carriesRadar(period.analyticsSpan)
        ? AnalyticsRadarSystem.radarsOf(barbers, comparisonBarbers)
        : { reportRadars: [], reportRadarBase: RadarBase.TooFewBarbers };

    return {
      reportDefinitionVersion: ANALYTICS_DEFINITION_VERSION,
      reportComputedAtUtcMs: input.now.utcEpochMs,
      reportScopeBarberId: sole,
      reportScopeBarberIds: input.scopeBarberIds,
      reportScopeLocationIds: input.scopeLocationIds,
      reportAnalyticsSpan: period.analyticsSpan,
      reportFromLocalDate: period.fromLocalDate,
      reportToLocalDate: period.toLocalDate,
      reportAnalyticsComparison: input.analyticsComparison,
      reportComparisonFromLocalDate:
        previous === null ? null : previous.fromLocalDate,
      reportComparisonToLocalDate:
        previous === null ? null : previous.toLocalDate,
      reportMissingDays: missingDaysOf(input.days, counting),

      reportRosteredMinutes: minutes(time.rostered),
      reportWorkedMinutes: minutes(time.worked),
      reportNoShowMinutes: minutes(time.noShow),
      reportUnmarkedMinutes: minutes(time.unmarked),
      reportBookedAheadMinutes: minutes(time.bookedAhead),
      reportHeldMinutes: minutes(time.held),
      reportBlockedMinutes: minutes(time.blocked),
      reportBreakMinutes: minutes(time.breaks),
      reportShortGapMinutes: minutes(time.shortGap),
      reportUnsoldMinutes: minutes(time.unsold),
      reportOpenMinutes: minutes(time.open),
      reportClosedDayMinutes: minutes(time.closed),
      reportOutsideHoursMinutes: minutes(time.outside),
      reportOutsideHoursSeatCount: time.outsideSeats,

      reportBarWorkedMinutes: minutes(time.worked),
      reportBarNoShowMinutes: minutes(time.noShow),
      reportBarUnmarkedMinutes: minutes(time.unmarked),
      reportBarBlockedMinutes: minutes(time.pastBlocked),
      reportBarUnsoldMinutes: minutes(time.unsold),
      reportBarOtherMinutes: minutes(time.pastHeld + time.pastShortGap),

      reportTakingsCents: figures.takingsCents,
      reportTipsCents: figures.tipsCents,
      reportExcludedVisitCount: figures.excludedVisitCount,
      reportHeroCurrentCents: heroCurrent,
      reportHeroPreviousCents: heroPrevious,

      reportRebookedCount: figures.rebookedCount,
      reportRebookedBase: figures.rebookedBase,
      reportRebookedRate: rateOf(figures.rebookedCount, figures.rebookedBase),
      reportNoShowCount: figures.noShowCount,
      reportNoShowBase: figures.noShowBase,
      reportNewClientCount: StaffAnalyticsSystem.newClientCountOf(
        input.firstSeen,
        input.scopeBarberIds,
        input.scopeLocationIds,
        period,
      ),
      reportNoShowRate: rateOf(figures.noShowCount, figures.noShowBase),
      reportLateCancellationCount: figures.lateCancellationCount,

      ...bookableOf(input.aheadDays, counting, today),

      reportBusiestWeekday:
        peaks.busiest === null ? null : peaks.busiest.weekday,
      reportBusiestHour: peaks.busiest === null ? null : peaks.busiest.hour,
      reportEmptiestWeekday:
        peaks.emptiest === null ? null : peaks.emptiest.weekday,
      reportEmptiestHour: peaks.emptiest === null ? null : peaks.emptiest.hour,

      reportSeries: seriesOf(
        input,
        counting,
        previousCounting,
        grain,
        previous,
      ),
      reportTimeSeries: timeSeriesOf(
        input.days,
        input.pastDays,
        counting,
        grain,
      ),
      reportHourGrid: hourGrid,

      reportServices: servicesOf(input.visits, input.pastDays, counting),
      reportWeekdayFill: weekdayFillOf(
        input.days,
        input.pastDays,
        counting,
        today,
      ),
      reportOrigins: originsOf(input.visits, input.pastDays, counting),
      reportBarbers: barbers,
      reportComparisonBarbers: comparisonBarbers,
      reportLocations: input.locationFigures,
      reportRadars: radars.reportRadars,
      reportRadarBase: radars.reportRadarBase,
      reportDayRows: dayRowsOf(input, counting),
      reportSeatRows:
        sole === null ? [] : seatRowsOf(input, rebooked, past, sole, counting),

      reportGoalLowCents: goal === null ? null : goal.goalLowCents,
      reportGoalHighCents: goal === null ? null : goal.goalHighCents,
      reportGoalPaceTag: StaffAnalyticsSystem.goalPaceOf(
        figures.takingsCents,
        goal,
        goalDays.daysWorkedSoFar,
        goalDays.daysRosteredInMonth,
      ),
      reportGoalDaysSoFar: goalDays.daysWorkedSoFar,
      reportGoalDaysInMonth: goalDays.daysRosteredInMonth,
    };
  },

  /**
   * Where the month's takings stand against its goal (PR 6, the contract's
   * formula): `expectedLow/High = goalLow/High × daysWorkedSoFar ÷
   * daysRosteredInMonth` — the days with a stretch up to and including
   * today over the month's; takings at or over the expected high are
   * `AHEAD`, at or over the expected low `ON_TRACK`, under it `BEHIND`.
   * `NONE` without a goal, and before the first rostered day is worked
   * (`daysWorkedSoFar` 0 — nothing to pace yet; a report off `MONTH` hands
   * no goal and no days). Integer cents compared against a rational
   * expectation — no rounding decides a boundary.
   */
  goalPaceOf(
    takingsCents: PriceCents,
    goal: AnalyticsGoal | null,
    daysWorkedSoFar: number,
    daysRosteredInMonth: number,
  ): GoalPaceTag {
    if (goal === null || daysWorkedSoFar <= 0 || daysRosteredInMonth <= 0) {
      return GoalPaceTag.None;
    }
    // `takings ≥ goal × soFar ÷ all` ⇔ `takings × all ≥ goal × soFar` — exact in integers.
    const scaled = takingsCents * daysRosteredInMonth;
    if (scaled >= goal.goalHighCents * daysWorkedSoFar)
      return GoalPaceTag.Ahead;
    if (scaled >= goal.goalLowCents * daysWorkedSoFar) {
      return GoalPaceTag.OnTrack;
    }
    return GoalPaceTag.Behind;
  },

  /**
   * The months a goal may be set for (PR 6, «Goals»): the current month or
   * the next one on the shop's clock — `today`'s month and the month after
   * it. The pipeline refuses every other month (`ANALYTICS_GOAL_INVALID_RANGE`
   * on `goalMonth`); the screen offers «Задай цел» by the same rule.
   */
  goalMonthAllowed(month: MonthKey, today: LocalDate): boolean {
    const first = LocalDate.startOfMonth(today);
    return (
      month === LocalDate.monthKey(first) ||
      month === LocalDate.monthKey(LocalDate.addMonths(first, 1))
    );
  },

  /**
   * Whether the screen offers «Задай цел» on `period`: a `MONTH` whose
   * month {@link goalMonthAllowed} admits — the current or the next. Never
   * on another span, and never on a past or farther month.
   */
  goalMonthOffered(period: AnalyticsPeriod, today: LocalDate): boolean {
    return (
      period.analyticsSpan === AnalyticsSpan.Month &&
      StaffAnalyticsSystem.goalMonthAllowed(
        LocalDate.monthKey(period.fromLocalDate),
        today,
      )
    );
  },

  /**
   * Whether the account linked to `linkedBarberId` may set the goal of
   * the scope naming `scopeBarberIds`: the shop's (none named), or its own
   * record's — a barber record's goal is that barber's alone, so an admin
   * on a colleague's scope reads it and sets none. A part of the team, or
   * any named location, has no goal (ADR 2026-11-09, L5).
   * `setAnalyticsGoal` refuses by this rule (`ANALYTICS_GOAL_FORBIDDEN`)
   * and the screen offers «Задай цел» by it.
   */
  goalScopeAllowed(
    scopeBarberIds: readonly BarberId[],
    linkedBarberId: BarberId | null,
    scopeLocationIds: readonly LocationId[],
  ): boolean {
    if (scopeLocationIds.length > 0 || scopeBarberIds.length > 1) return false;
    return scopeBarberIds.length === 0 || scopeBarberIds[0] === linkedBarberId;
  },

  /** Whether the scope has a goal to read at all: the shop's or one barber's, at every location. */
  scopeHasGoal(
    scopeBarberIds: readonly BarberId[],
    scopeLocationIds: readonly LocationId[],
  ): boolean {
    return scopeLocationIds.length === 0 && scopeBarberIds.length <= 1;
  },

  /**
   * The seat rows behind a money or count figure, narrowed by `filter` — the
   * rows a drill-down lists, which add up to the figure: their `netCents`
   * to `TAKINGS`, their `tipCents` to `TIPS`, their count to the others.
   */
  seatRowsFor(
    report: AnalyticsReport,
    figure: AnalyticsFigure,
    filter: AnalyticsRowFilter,
  ): readonly AnalyticsReport.SeatRow[] {
    const out: AnalyticsReport.SeatRow[] = [];
    for (let i = 0; i < report.reportSeatRows.length; i++) {
      const row = report.reportSeatRows[i] as AnalyticsReport.SeatRow;
      if (filter.serviceId !== null && row.serviceId !== filter.serviceId) {
        continue;
      }
      if (filter.localDate !== null && row.localDate !== filter.localDate) {
        continue;
      }
      if (seatRowCounts(row, figure)) out.push(row);
    }
    return out;
  },

  /** The day rows behind the time figures, narrowed by `filter.localDate`. */
  dayRowsFor(
    report: AnalyticsReport,
    filter: AnalyticsRowFilter,
  ): readonly DayRow[] {
    return filter.localDate === null
      ? report.reportDayRows
      : report.reportDayRows.filter(
          (row) => row.localDate === filter.localDate,
        );
  },
  /**
   * The hero's change (design, «Comparison»): `NONE` with no previous
   * period, else the direction of the compared days' takings, and the rate
   * of change when the previous takings are not 0.
   */
  heroChangeOf(report: AnalyticsReport): AnalyticsHeroChange {
    const previous = report.reportHeroPreviousCents;
    if (previous === null) {
      return { heroChange: HeroChange.None, heroChangeRate: null };
    }
    const current = report.reportHeroCurrentCents;
    const heroChange =
      current > previous
        ? HeroChange.Up
        : current < previous
          ? HeroChange.Down
          : HeroChange.Flat;
    return {
      heroChange,
      heroChangeRate: previous > 0 ? (current - previous) / previous : null,
    };
  },

  /**
   * The time bar up to now, in its order — worked, no-show, unmarked,
   * blocked, unsold, other — each with its share of the bar's whole. Every
   * segment is listed, an empty one at 0, so the legend keeps its rows.
   */
  barSegmentsOf(report: AnalyticsReport): readonly AnalyticsBarSegment[] {
    const parts: readonly (readonly [AnalyticsBarPart, MinuteCount])[] = [
      [AnalyticsBarPart.Worked, report.reportBarWorkedMinutes],
      [AnalyticsBarPart.NoShow, report.reportBarNoShowMinutes],
      [AnalyticsBarPart.Unmarked, report.reportBarUnmarkedMinutes],
      [AnalyticsBarPart.Blocked, report.reportBarBlockedMinutes],
      [AnalyticsBarPart.Unsold, report.reportBarUnsoldMinutes],
      [AnalyticsBarPart.Other, report.reportBarOtherMinutes],
    ];
    let whole = 0;
    for (let i = 0; i < parts.length; i++)
      whole += (parts[i] as readonly [AnalyticsBarPart, MinuteCount])[1];
    return parts.map(([analyticsBarPart, partMinutes]) => ({
      analyticsBarPart,
      minutes: partMinutes,
      share: whole > 0 ? partMinutes / whole : 0,
    }));
  },

  /** Each service row's share of the services' takings, in the report's order; `0` each when nothing was taken. */
  serviceSharesOf(report: AnalyticsReport): readonly number[] {
    return sharesOf(report.reportServices.map((row) => row.takingsCents));
  },

  /**
   * The takings line's dashed rule: the mean of
   * {@link AnalyticsReport.reportSeries}' points, in whole cents (rounded);
   * `null` with no points.
   */
  seriesAverageCentsOf(report: AnalyticsReport): PriceCents | null {
    const points = report.reportSeries;
    if (points.length === 0) return null;
    let sum = 0;
    for (let i = 0; i < points.length; i++) {
      sum += (points[i] as AnalyticsReport.SeriesPoint).takingsCents;
    }
    const average = PriceCents.of(Math.round(sum / points.length));
    return average.ok ? average.value : null;
  },

  /** Each origin's share of the counted visits, in the report's order; `0` each with none. */
  originSharesOf(report: AnalyticsReport): readonly number[] {
    return sharesOf(report.reportOrigins.map((row) => row.visitCount));
  },

  /** Which sections and states the screen shows for `report`. */
  screenOf(report: AnalyticsReport): AnalyticsScreen {
    const shopScope = report.reportScopeBarberId === null;
    return {
      shopScope,
      drillsToSeats: !shopScope,
      periodEmpty:
        report.reportWorkedMinutes +
          report.reportNoShowMinutes +
          report.reportUnmarkedMinutes +
          report.reportBookedAheadMinutes +
          report.reportHeldMinutes ===
          0 &&
        report.reportTakingsCents === 0 &&
        report.reportNoShowCount === 0 &&
        report.reportLateCancellationCount === 0,
      rostered: report.reportRosteredMinutes > 0,
      smallSample:
        (report.reportRebookedRate === null && report.reportRebookedBase > 0) ||
        (report.reportNoShowRate === null && report.reportNoShowBase > 0),
      opensEmptiestDay: report.reportEmptiestLocalDate !== null,
      excludesVisits: report.reportExcludedVisitCount > 0,
    };
  },

  /**
   * The admin's scope menu (owner review 2026-11-09): the locations to
   * tick when there are two or more (with one, it IS the shop), then the
   * barber records — the admin's own linked record first, then every
   * other as listed.
   */
  scopeMenuOf(
    barberIds: readonly BarberId[],
    linkedBarberId: BarberId | null,
    locationIds: readonly LocationId[],
  ): AnalyticsScopeMenu {
    const barbers: AnalyticsScopeBarber[] = [];
    if (linkedBarberId !== null) {
      barbers.push({ barberId: linkedBarberId, scopeMine: true });
    }
    for (let i = 0; i < barberIds.length; i++) {
      const barberId = barberIds[i] as BarberId;
      if (barberId !== linkedBarberId) {
        barbers.push({ barberId, scopeMine: false });
      }
    }
    return {
      locationIds: locationIds.length > 1 ? locationIds : [],
      barbers,
    };
  },

  /** Whether the report was computed on `today` of the shop in `timeZone` — its time alone then says when. */
  computedOn(
    report: AnalyticsReport,
    timeZone: TimeZone,
    today: LocalDate,
  ): boolean {
    return (
      ZonedTimeSystem.shopNow(report.reportComputedAtUtcMs, timeZone)
        .localDate === today
    );
  },

  /**
   * The period before and after `period` of its span — the week, month or
   * year before and after, the day before and after (a `DAY` steps by one
   * day; its COMPARISON is a week back, `AnalyticsPeriod.previous`), a
   * `CUSTOM` range shifted by its own length either way — each only when it
   * may be asked for on `today` (`AnalyticsPeriod.isWithinRange`: back no
   * further than the reach, forward never starting past today): the
   * switcher never offers what the callable refuses.
   */
  stepsOf(period: AnalyticsPeriod, today: LocalDate): AnalyticsSteps {
    const custom = period.analyticsSpan === AnalyticsSpan.Custom;
    const previous = custom
      ? AnalyticsPeriod.previous(period)
      : AnalyticsPeriod.holding(
          period.analyticsSpan,
          LocalDate.addDays(period.fromLocalDate, -1),
        );
    const after = LocalDate.addDays(period.toLocalDate, 1);
    const next = custom
      ? AnalyticsPeriod.customOf(
          after,
          LocalDate.addDays(after, AnalyticsPeriod.length(period) - 1),
        )
      : AnalyticsPeriod.holding(period.analyticsSpan, after);
    return {
      previous: AnalyticsPeriod.isWithinRange(previous, today)
        ? previous
        : null,
      next: AnalyticsPeriod.isWithinRange(next, today) ? next : null,
    };
  },

  /**
   * The period of `span` a switch from `period` lands on (design, The
   * callable v2 contract). To a `DAY`: today when `period` holds it, else
   * `period`'s first day. To a `YEAR`: the year holding `period`'s first
   * day. From a `YEAR` to a `WEEK` or a `MONTH`: the one holding the year's
   * first day. Otherwise to a `WEEK` or a `MONTH`: the one holding `period`'s
   * last day, or today when that is later — so a past month switches to its
   * last week, the current one to this week, a day to the week or month
   * holding it. The span's current period when the one landed on is out of
   * reach. To `CUSTOM` the period stays as it is: the range sheet opens and
   * the period changes only on «Приложи» (the store's job).
   */
  periodInSpan(
    period: AnalyticsPeriod,
    span: AnalyticsSpan,
    today: LocalDate,
  ): AnalyticsPeriod {
    if (span === period.analyticsSpan || span === AnalyticsSpan.Custom) {
      return period;
    }
    const running =
      period.fromLocalDate <= today && today <= period.toLocalDate;
    const day =
      span === AnalyticsSpan.Day
        ? running
          ? today
          : period.fromLocalDate
        : span === AnalyticsSpan.Year ||
            period.analyticsSpan === AnalyticsSpan.Year
          ? period.fromLocalDate
          : period.toLocalDate < today
            ? period.toLocalDate
            : today;
    const landed = AnalyticsPeriod.holding(span, day);
    return AnalyticsPeriod.isWithinRange(landed, today)
      ? landed
      : AnalyticsPeriod.holding(span, today);
  },

  /**
   * What a drill-down's seat rows add up to for `figure` — the footer: their
   * nets for `TAKINGS`, their tips for `TIPS`, no money for the counts.
   */
  seatRowsTotalOf(
    rows: readonly AnalyticsReport.SeatRow[],
    figure: AnalyticsFigure,
  ): AnalyticsRowsTotal {
    let total = PriceCents.ZERO;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as AnalyticsReport.SeatRow;
      if (figure === AnalyticsFigure.Takings) {
        total = PriceCents.add(total, row.netCents);
      } else if (figure === AnalyticsFigure.Tips) {
        total = PriceCents.add(total, row.tipCents);
      }
    }
    return { totalCents: total, rowCount: rows.length };
  },

  /** The rebooked rows among a `REBOOKED` drill-down's — its footer's «n of m». */
  rebookedCountOf(rows: readonly AnalyticsReport.SeatRow[]): number {
    let count = 0;
    for (let i = 0; i < rows.length; i++) {
      if ((rows[i] as AnalyticsReport.SeatRow).seatRebooked === true) count++;
    }
    return count;
  },
} as const;
