import {
  BookingLinkCall,
  BookingLinkChannel,
  BookingLinkEvent,
} from '@creativo/domains/analytics/components';
import type {
  BookingLinkAttempt,
  BookingLinkCredit,
  BookingLinkDay,
} from '@creativo/domains/analytics/entities';
import { Placement } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import type { Service } from '@creativo/domains/catalog/entities';
import {
  CatalogListingSystem,
  CatalogPricingSystem,
  CatalogSystem,
} from '@creativo/domains/catalog/systems';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  BookingLinkDayId,
  type BookingLinkKey,
  LocalDate,
  Tag,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { LocationScopeSystem } from '@creativo/domains/foundation/systems';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { BarberStatus } from '@creativo/domains/team/components';
import type { Barber } from '@creativo/domains/team/entities';

type Tracking = BookingLinkCall & { readonly callerUserId: UserId | null };
type Keys = {
  readonly channel: BookingLinkChannel;
  readonly attemptKey: BookingLinkKey;
  readonly linkDigest: string;
  readonly creditKey: BookingLinkKey | null;
  readonly retryDigest: string;
};
type Plan = BookingLinkCall.Tracked & { readonly writes: readonly WriteOp[] };
const ignored: Plan = { accepted: false, writes: [] };
const replay: Plan = { accepted: true, writes: [] };

function dayPath(date: LocalDate, channel: BookingLinkChannel) {
  return [
    Collections.BookingLinkDays,
    BookingLinkDayId.of(date + '__' + channel),
  ];
}

function empty(channel: BookingLinkChannel): BookingLinkCall.Row {
  return { channel, opens: 0, stale: 0, confirmed: 0 };
}

/** A target must exist on at least one active shop's public shelf. Empty
 * offerings mean anyone for a service, never a named barber on a link. */
function listed(
  cmd: BookingLinkCall,
  services: readonly Service[],
  barbers: readonly Barber[],
  shops: readonly ShopLocation[],
): boolean {
  const visible = barbers.filter((b) => b.barberStatus === BarberStatus.Public);
  for (const shop of shops) {
    if (
      shop.locationStatus !== LocationStatus.Active ||
      !visible.some((b) => LocationScopeSystem.servesLocation(b, shop.id))
    )
      continue;
    const shelf = CatalogSystem.shelf(
      CatalogListingSystem.atLocation(services, visible, shop.id),
    );
    if (cmd.barberId === null) {
      if (shelf.some((s) => s.id === cmd.serviceId)) return true;
    } else if (
      CatalogPricingSystem.servicesByBarber(shelf, cmd.barberId).some(
        ({ service }) => cmd.serviceId === null || service.id === cmd.serviceId,
      )
    )
      return true;
  }
  return false;
}

/** Never credit a staff placement, edited visit, rebooking or pre-existing
 * appointment. A service and performer must coincide on the SAME chair. */
function matches(
  cmd: Tracking,
  visit: Appointment | null,
  opened: UtcEpochMs,
  now: UtcEpochMs,
): boolean {
  return (
    visit !== null &&
    cmd.callerUserId !== null &&
    visit.id === cmd.appointmentId &&
    visit.ownerUserId === cmd.callerUserId &&
    visit.placement === Placement.Self &&
    visit.bookingStatus === BookingStatus.Confirmed &&
    visit.revision === 0 &&
    visit.bookedFromAppointmentId === null &&
    visit.bookedAtUtcMs !== null &&
    UtcEpochMs.compare(visit.bookedAtUtcMs, opened) >= 0 &&
    UtcEpochMs.compare(visit.bookedAtUtcMs, now) <= 0 &&
    visit.seats.some(
      (seat) =>
        (cmd.serviceId === null || seat.serviceId === cmd.serviceId) &&
        (cmd.barberId === null || seat.barberId === cmd.barberId),
    )
  );
}

export const BookingLinkSystem = {
  dayPath,
  listed,
  /** A collision never rewrites another attempt, even under a different channel. */
  land(
    cmd: Tracking,
    keys: Keys,
    attempt: BookingLinkAttempt | null,
    day: BookingLinkDay | null,
    available: boolean,
    localDate: LocalDate,
    now: UtcEpochMs,
  ): Plan {
    const stale = cmd.event === BookingLinkEvent.Stale;
    if (cmd.event === BookingLinkEvent.Confirmed || cmd.appointmentId !== null)
      return ignored;
    if (attempt) {
      return attempt.linkDigest === keys.linkDigest &&
        attempt.stale === stale &&
        BookingLinkCall.confirmable(attempt.openedAtUtcMs, now)
        ? replay
        : ignored;
    }
    if (stale === available) return ignored;
    const row = day ?? empty(keys.channel);
    return {
      accepted: true,
      writes: [
        WriteOp.create([Collections.BookingLinkAttempts, keys.attemptKey], {
          localDate,
          openedAtUtcMs: now,
          channel: keys.channel,
          linkDigest: keys.linkDigest,
          stale,
          credited: false,
        }),
        WriteOp.set(dayPath(localDate, keys.channel), {
          localDate,
          channel: keys.channel,
          confirmed: row.confirmed,
          opens: row.opens + (stale ? 0 : 1),
          stale: row.stale + (stale ? 1 : 0),
        }),
      ],
    };
  },

  credit(
    cmd: Tracking,
    keys: Keys,
    attempt: BookingLinkAttempt | null,
    day: BookingLinkDay | null,
    credit: BookingLinkCredit | null,
    visit: Appointment | null,
    now: UtcEpochMs,
  ): Plan {
    if (
      cmd.event !== BookingLinkEvent.Confirmed ||
      !keys.creditKey ||
      !attempt ||
      attempt.stale ||
      attempt.linkDigest !== keys.linkDigest ||
      attempt.channel !== keys.channel ||
      !BookingLinkCall.confirmable(attempt.openedAtUtcMs, now) ||
      !matches(cmd, visit, attempt.openedAtUtcMs, now)
    )
      return ignored;
    if (attempt.credited || credit) {
      return attempt.credited && credit?.retryDigest === keys.retryDigest
        ? replay
        : ignored;
    }
    if (!day || day.confirmed >= day.opens) return ignored;
    return {
      accepted: true,
      writes: [
        WriteOp.create([Collections.BookingLinkCredits, keys.creditKey], {
          creditedAtUtcMs: now,
          retryDigest: keys.retryDigest,
        }),
        WriteOp.update([Collections.BookingLinkAttempts, keys.attemptKey], {
          credited: true,
        }),
        WriteOp.update(dayPath(attempt.localDate, keys.channel), {
          confirmed: day.confirmed + 1,
        }),
      ],
    };
  },

  reportPaths(period: BookingLinkCall.Period, today: LocalDate) {
    const valid = BookingLinkCall.period(period, today);
    if (
      !valid ||
      valid.startDate !== period.startDate ||
      valid.endDate !== period.endDate
    )
      return null;
    return LocalDate.range(valid.startDate, valid.endDate).flatMap((date) =>
      Tag.values(BookingLinkChannel).map((channel) => dayPath(date, channel)),
    );
  },

  report(days: readonly (BookingLinkDay | null)[]): BookingLinkCall.Report {
    return {
      channels: Tag.values(BookingLinkChannel).map((channel) => {
        let opens = 0,
          stale = 0,
          confirmed = 0;
        for (const day of days) {
          if (day?.channel !== channel) continue;
          opens += day.opens;
          stale += day.stale;
          confirmed += day.confirmed;
        }
        return { channel, opens, stale, confirmed };
      }),
    };
  },
} as const;
