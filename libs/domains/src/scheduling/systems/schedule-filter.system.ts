import type {
  AppointmentId,
  BarberId,
  LocalDate,
  LocationId,
  MinuteOfDay,
} from '@creativo/domains/foundation/primitives';
import type { MinuteRange } from '@creativo/domains/foundation/components';
import type { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  BookingLifecycle,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import { RosterSystem } from './roster.system';
import {
  LocationClosuresSystem,
  type ShopHoursSource,
} from './location-closures.system';

type Visit = {
  readonly id: AppointmentId;
  readonly locationId: LocationId;
  readonly localDate: LocalDate;
  readonly bookingStatus: BookingStatus;
  readonly startMinutes: MinuteOfDay;
  readonly seats: readonly (SeatOutcome & { readonly barberId: BarberId })[];
};

/** The slice the schedule's status filter reads — any visit carrying it is accepted as is. */
export type BookingStatusSlice = {
  readonly bookingStatus: BookingStatus;
  /** Whose visit the row draws — what a kept visit is named by. */
  readonly appointmentId: AppointmentId;
};

/**
 * WHICH VISITS THE SCHEDULE DRAWS — the staff's own status filter
 * (owner, 2026-11-05: "filter by statuses"). The filter names the states
 * it HIDES, so a state the product adds later is shown until somebody
 * hides it, and an empty list hides nothing.
 *
 * It decides what is DRAWN, never what is true: the day's free time, its
 * totals and the frames a sheet draws round a visit read every visit.
 *
 * A KEPT visit is drawn whatever its state (notifications design §6): a
 * notice opened the schedule on it, so a cancellation the filter would
 * hide still shows while it is spotlit, and leaves when the spotlight ends.
 */
export const ScheduleFilterSystem = {
  /**
   * Live visits with work still scheduled in a closed chair on this day.
   * A split party has one editor, even if several chairs are off. Keep the
   * first affected chair as the route into the editor. As each chair is
   * resolved the next affected one takes its place until none remain.
   */
  disrupted<T extends Visit>(
    lanes: readonly {
      readonly barberId: BarberId;
      readonly appointments: readonly T[];
      readonly rostered: readonly MinuteRange[];
      readonly rosterRead: boolean;
      readonly failed: boolean;
    }[],
    shops: readonly ShopHoursSource[] = [],
  ): readonly (T & { readonly disruptedBarberId: BarberId })[] {
    const seen = new Set<AppointmentId>();
    const out: (T & { readonly disruptedBarberId: BarberId })[] = [];
    for (const lane of lanes) {
      if (lane.failed) continue;
      const off = RosterSystem.offAllDay(lane);
      for (const visit of lane.appointments) {
        if (seen.has(visit.id) || !BookingLifecycle.isLive(visit)) continue;
        // A barber may still work at another location on the paused day.
        // Use the visit's own location even when its column has working hours.
        if (
          !off &&
          !LocationClosuresSystem.closedOn(
            shops.find((shop) => shop.id === visit.locationId) ?? null,
            visit.localDate,
          )
        )
          continue;
        for (const seat of visit.seats) {
          if (seat.barberId !== lane.barberId || SeatOutcome.isResolved(seat))
            continue;
          seen.add(visit.id);
          out.push({ ...visit, disruptedBarberId: lane.barberId });
          break;
        }
      }
    }
    return out.sort((a, b) => a.startMinutes - b.startMinutes);
  },

  /**
   * The visits whose state is not hidden, plus the `kept` one, in their
   * order — the same array when nothing is hidden. One linear scan; the
   * inputs are read, never written.
   */
  shown<T extends BookingStatusSlice>(
    visits: readonly T[],
    hidden: readonly BookingStatus[],
    kept: AppointmentId | null = null,
  ): readonly T[] {
    if (hidden.length === 0) return visits;
    const out: T[] = [];
    for (let i = 0; i < visits.length; i++) {
      const visit = visits[i] as T;
      if (
        !hidden.includes(visit.bookingStatus) ||
        visit.appointmentId === kept
      ) {
        out.push(visit);
      }
    }
    return out;
  },
} as const;
