import {
  RetentionGroup,
  WaitlistFigures,
} from '@creativo/domains/analytics/components';
import { Seat } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import { AttendanceState } from '@creativo/domains/booking/primitives';
import type { DateRange } from '@creativo/domains/foundation/components';
import {
  type AppointmentId,
  type BarberId,
  LocalDate,
  type LocationId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import type { WaitlistOutcome } from '@creativo/domains/waitlist/entities';
import { RetentionSystem } from './retention.system';

type Round = WaitlistOutcome['rounds'][number];

/** Repeated hand-offs with the same chairs in another order are one opening. */
function opening(row: Round): string {
  const slots = row.chairs.map((chair) =>
    JSON.stringify([chair.barberId, chair.startMinutes, chair.endMinutes]),
  );
  return JSON.stringify([row.localDate, row.locationId, slots.sort()]);
}

function inScope(
  row: WaitlistOutcome['eligibleDays'][number],
  dates: readonly LocalDate[],
  locations: readonly LocationId[],
): boolean {
  return (
    dates.includes(row.localDate) &&
    (!locations.length || locations.includes(row.locationId))
  );
}

export const WaitlistReportSystem = {
  /** Shared with the reader's cap. Never truncate a report. */
  MAX_REQUESTS: 2_000,

  /** No personal scope, including a delegated whole-shop reader. A day
   * before the guaranteed TTL window cannot accurately answer zero. */
  days(
    roles: readonly string[],
    barbers: readonly BarberId[],
    period: DateRange,
    today: LocalDate,
    now: UtcEpochMs,
  ): readonly LocalDate[] {
    if (!roles.includes(Role.Admin) || barbers.length) return [];
    const dates: LocalDate[] = [];
    for (
      let offset = 1 - RetentionSystem.WAITLIST_KEEP_DAYS;
      offset <= 0;
      offset++
    ) {
      const day = LocalDate.addDays(today, offset);
      if (day < period.fromLocalDate || day > period.toLocalDate) continue;
      // The TTL turns over at midnight UTC, which can still be the prior
      // chair date. Even one expired single-day request makes a total partial.
      const expires = RetentionSystem.purgeAtUtcMs({
        retentionGroup: RetentionGroup.WaitlistRequests,
        localDates: [day],
      });
      if (expires !== null && UtcEpochMs.compare(now, expires) < 0)
        dates.push(day);
    }
    return dates;
  },

  /** The live report may already hold these. Only fetch missing claims,
   * e.g. where stored barber-days replaced the underlying visits. */
  missing(
    outcomes: readonly WaitlistOutcome[],
    dates: readonly LocalDate[],
    locations: readonly LocationId[],
    visits: readonly Appointment[],
  ): readonly AppointmentId[] {
    const held = new Set(visits.map((visit) => visit.id));
    const ids = new Set<AppointmentId>();
    for (const outcome of outcomes) {
      for (const row of outcome.rounds) {
        if (
          row.appointmentId &&
          inScope(row, dates, locations) &&
          !held.has(row.appointmentId)
        )
          ids.add(row.appointmentId);
      }
    }
    return [...ids];
  },

  figures(
    outcomes: readonly WaitlistOutcome[],
    dates: readonly LocalDate[],
    locations: readonly LocationId[],
    visits: readonly Appointment[],
    now: UtcEpochMs,
  ): WaitlistFigures {
    if (!dates.length) return WaitlistFigures.EMPTY;
    const byId = new Map(visits.map((visit) => [visit.id, visit]));
    const eligible = new Set<string>();
    const openings = new Set<string>();
    const offers = new Set<string>();
    const claims = new Set<AppointmentId>();
    let worked = 0,
      expired = 0,
      withdrawn = 0,
      pending = 0,
      elapsed = 0;
    let failed = 0,
      unknown = 0;
    for (const outcome of outcomes) {
      if (outcome.eligibleDays.some((day) => inScope(day, dates, locations)))
        eligible.add(outcome.id);
      for (const row of outcome.rounds) {
        if (!inScope(row, dates, locations)) continue;
        const key = JSON.stringify([outcome.id, row.expiresAtUtcMs]);
        if (offers.has(key)) continue;
        offers.add(key);
        openings.add(opening(row));
        if (row.pushAccepted === false) failed++;
        if (row.pushAccepted === null) unknown++;
        const closed = row.closedAtUtcMs;
        if (
          closed !== null &&
          UtcEpochMs.compare(closed, row.expiresAtUtcMs) < 0
        ) {
          if (!row.appointmentId) {
            withdrawn++;
            continue;
          }
          if (claims.has(row.appointmentId)) continue;
          claims.add(row.appointmentId);
          elapsed += UtcEpochMs.elapsedMs(row.offeredAtUtcMs, closed);
          const visit = byId.get(row.appointmentId);
          // A party counts once. Moving the visit away from every original
          // chair, a cancellation or a correction removes the worked credit.
          if (
            visit &&
            visit.ownerUserId === outcome.ownerUserId &&
            visit.localDate === row.localDate &&
            visit.locationId === row.locationId &&
            visit.seats.some(
              (seat) =>
                seat.attendanceState === AttendanceState.Worked &&
                row.chairs.some(
                  (chair) =>
                    chair.barberId === seat.barberId &&
                    chair.startMinutes === seat.startMinutes &&
                    chair.endMinutes === Seat.endMinutes(seat),
                ),
            )
          ) {
            worked++;
          }
        } else if (UtcEpochMs.compare(row.expiresAtUtcMs, now) <= 0) expired++;
        else pending++;
      }
    }
    return {
      reportWaitlistFromLocalDate: dates[0] ?? null,
      reportWaitlistToLocalDate: dates.at(-1) ?? null,
      reportWaitlistOpenings: openings.size,
      reportWaitlistEligible: eligible.size,
      reportWaitlistOffers: offers.size,
      reportWaitlistClaims: claims.size,
      reportWaitlistWorked: worked,
      reportWaitlistExpired: expired,
      reportWaitlistWithdrawn: withdrawn,
      reportWaitlistPending: pending,
      reportWaitlistPushFailed: failed,
      reportWaitlistPushUnknown: unknown,
      reportWaitlistClaimSeconds: claims.size
        ? Math.round(elapsed / claims.size / 1000)
        : null,
    };
  },
} as const;
