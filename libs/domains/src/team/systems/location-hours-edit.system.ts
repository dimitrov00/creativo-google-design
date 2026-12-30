import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import { ServiceStatus } from '@creativo/domains/catalog/components';
import type { WriteOp } from '@creativo/domains/contracts/components';
import { BookingLifecycle } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  EndMinute,
  LocalDate,
  MinuteOfDay,
  Result,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  CanonicalJsonSystem,
  ZonedTimeSystem,
  LocationScopeSystem,
} from '@creativo/domains/foundation/systems';
import { GovernanceError } from '@creativo/domains/governance/errors';
import {
  DayHours,
  LocationStatus,
  OpeningState,
} from '@creativo/domains/scheduling/components';
import type {
  LocationClosure,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import {
  LocationClosuresSystem,
  type ShopHoursSource,
  SharedResourceSystem,
} from '@creativo/domains/scheduling/systems';
import { LocationHoursCall } from '@creativo/domains/team/components';

const MAX_VISITS = 2000;
const MAX_CHANGES = 366;
type Visit = Pick<
  Appointment,
  | 'id'
  | 'localDate'
  | 'locationId'
  | 'seats'
  | 'bookingStatus'
  | 'startMinutes'
  | 'endMinutes'
>;

function covers(
  week: readonly DayHours[],
  closures: ReadonlySet<LocalDate>,
  visit: Visit,
): boolean {
  const day = DayHours.forWeekday(week, LocalDate.weekday(visit.localDate));
  return (
    day?.openingState === OpeningState.Open &&
    !closures.has(visit.localDate) &&
    day.openMinutes <= visit.startMinutes &&
    visit.endMinutes <= day.closeMinutes
  );
}

function compare(
  a: LocationHoursCall.Affected,
  b: LocationHoursCall.Affected,
): number {
  return (
    LocalDate.compare(a.localDate, b.localDate) ||
    a.startMinutes - b.startMinutes ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

/** A closure may affect a future reservation but cannot move or cancel it.
 * The review carries no client names, contact data or services. */
export const LocationHoursEditSystem = {
  MAX_VISITS,
  MAX_CHANGES,

  eligible(
    shop: ShopLocation,
    services: readonly Service[],
  ): readonly Service[] {
    return services.filter(
      (service) =>
        service.serviceStatus === ServiceStatus.Active &&
        LocationScopeSystem.servesLocation(service, shop.id),
    );
  },

  /** An exclusive midnight close is 24:00. An opening is always within the day. */
  draft(
    current: LocationHoursCall,
    rows: readonly {
      readonly open: boolean;
      readonly from: string;
      readonly until: string;
    }[],
    closedDates: readonly LocalDate[],
  ): LocationHoursCall | null {
    const openingHours: DayHours[] = [];
    for (const row of rows) {
      if (!row.open) {
        openingHours.push(DayHours.closed());
        continue;
      }
      const start = MinuteOfDay.parseClock(row.from);
      const end =
        row.until.trim() === '24:00'
          ? EndMinute.of(1440)
          : MinuteOfDay.parseClock(row.until);
      if (!start.ok || !end.ok || start.value >= end.value) return null;
      openingHours.push(
        DayHours.open(start.value, EndMinute.ofProven(end.value)),
      );
    }
    return LocationHoursCall.read({
      ...current,
      openingHours,
      closedDates,
      reviewDigest: null,
    });
  },

  current(
    shop: ShopLocation & ShopHoursSource,
    at: UtcEpochMs,
  ): LocationHoursCall {
    const today = ZonedTimeSystem.shopNow(at, shop.timeZone).localDate;
    const dates = LocationClosuresSystem.datesOf(shop).filter(
      (day) => day >= today,
    );
    return {
      sharedResources: shop.sharedResources,
      expectedResourceRevision: shop.resourceRevision,
      locationId: shop.id,
      openingHours: shop.openingHours,
      expectedOpeningHours: shop.openingHours,
      closedDates: dates,
      expectedClosedDates: dates,
      reviewDigest: null,
    };
  },

  plan(
    owner: UserId,
    shop: ShopLocation,
    closures: readonly LocationClosure[],
    visits: readonly Visit[],
    input: LocationHoursCall,
    at: UtcEpochMs,
    services: readonly Service[] = [],
    offers: readonly WaitlistRequest[] = [],
  ) {
    const cmd = LocationHoursCall.read(input);
    const now = ZonedTimeSystem.shopNow(at, shop.timeZone);
    const invalid = () =>
      Result.err(GovernanceError.permissionsInvalid('locationHours'));
    if (
      !cmd ||
      cmd.locationId !== shop.id ||
      shop.locationStatus !== LocationStatus.Active ||
      visits.length > MAX_VISITS ||
      closures.length > MAX_CHANGES ||
      cmd.closedDates.some((date) => date < now.localDate)
    )
      return invalid();

    const before = closures.map((item) => item.localDate).sort();
    const previous = new Set(before);
    const next = new Set(cmd.closedDates);
    const toClose = cmd.closedDates.filter((date) => !previous.has(date));
    const toReopen = before.filter((date) => !next.has(date));
    if (toClose.length + toReopen.length > MAX_CHANGES) return invalid();
    const fields: string[] = [];
    const currentWeek = CanonicalJsonSystem.of(shop.openingHours);
    if (currentWeek !== CanonicalJsonSystem.of(cmd.openingHours))
      fields.push('openingHours');
    if (toClose.length || toReopen.length) fields.push('closedDates');
    const resourcesChanged =
      CanonicalJsonSystem.of(shop.sharedResources) !==
      CanonicalJsonSystem.of(cmd.sharedResources);
    if (resourcesChanged) fields.push('sharedResources');
    const stale =
      fields.length > 0 &&
      (shop.resourceRevision !== cmd.expectedResourceRevision ||
        currentWeek !== CanonicalJsonSystem.of(cmd.expectedOpeningHours) ||
        CanonicalJsonSystem.of(before) !==
          CanonicalJsonSystem.of(cmd.expectedClosedDates));
    const affected: LocationHoursCall.Affected[] = [];
    if (!stale && fields.length > 0) {
      const relevant = visits.filter(
        (visit) =>
          visit.locationId === shop.id &&
          BookingLifecycle.isLive(visit) &&
          (visit.localDate > now.localDate ||
            (visit.localDate === now.localDate &&
              visit.endMinutes > now.currentMinute)) &&
          // The desk can book outside public hours. Closing the entire
          // date still affects that client, including a late arrival
          // between the owner's first preview and final confirmation.
          ((!previous.has(visit.localDate) && next.has(visit.localDate)) ||
            (covers(shop.openingHours, previous, visit) &&
              !covers(cmd.openingHours, next, visit))),
      );
      for (const { id, localDate, startMinutes, endMinutes } of relevant.sort(
        compare,
      )) {
        affected.push({ id, localDate, startMinutes, endMinutes });
      }
    }
    const resourceWrites: WriteOp[] = [];
    const conflicts: LocationHoursCall.Affected[] = [];
    if (!stale && resourcesChanged) {
      const eligible = LocationHoursEditSystem.eligible(shop, services);
      for (const resource of cmd.sharedResources) {
        if (
          resource.serviceIds.some(
            (id) => !eligible.some((service) => service.id === id),
          )
        )
          return invalid();
      }
      const updated = {
        ...shop,
        sharedResources: cmd.sharedResources,
        resourceRevision: cmd.expectedResourceRevision + 1,
      };
      const grouped = new Map<LocalDate, Visit[]>();
      if (offers.length > MAX_VISITS) return invalid();
      for (const offer of offers) {
        if (offer.offerLocalDate && offer.offerLocalDate >= now.localDate)
          grouped.set(offer.offerLocalDate, []);
      }
      for (const visit of visits) {
        if (visit.locationId !== shop.id || !BookingLifecycle.isLive(visit))
          continue;
        const group = grouped.get(visit.localDate) ?? [];
        group.push(visit);
        grouped.set(visit.localDate, group);
      }
      for (const [localDate, entries] of grouped) {
        const day = { shop: updated, localDate, visits: entries, offers };
        const blocks = SharedResourceSystem.blocksOf(day, null);
        if (!SharedResourceSystem.fits(cmd.sharedResources, blocks)) {
          if (offers.some((offer) => offer.offerLocalDate === localDate))
            return invalid();
          for (const { id, startMinutes, endMinutes, seats } of entries) {
            if (
              SharedResourceSystem.blocksFor(cmd.sharedResources, seats).length
            )
              conflicts.push({ id, localDate, startMinutes, endMinutes });
          }
        }
        resourceWrites.push(SharedResourceSystem.write(day, blocks));
      }
      // Leave space for the location, audit and holiday writes.
      if (resourceWrites.length + toClose.length + toReopen.length > 490)
        return invalid();
    }
    const fingerprint = CanonicalJsonSystem.of({
      ...cmd,
      reviewDigest: null,
      owner,
      affected,
      today: now.localDate,
    });
    return Result.ok({
      fields,
      stale,
      affected,
      fingerprint,
      toClose,
      toReopen,
      resourcesChanged,
      resourceWrites,
      conflicts: conflicts.sort(compare),
    });
  },
} as const;
