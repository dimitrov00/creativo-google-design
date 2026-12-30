import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { BookingLifecycle } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type { ReadTx } from '@creativo/domains/contracts/ports';
import {
  type LocalDate,
  ResourceDayId,
} from '@creativo/domains/foundation/primitives';
import type {
  ResourceDay,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import type { ResourceSnapshot } from '@creativo/domains/scheduling/systems';

/** Read the day key even when absent. Two barbers claiming the last room
 * must conflict on the same document even if the live query was empty.
 * Authoritative occupancy always comes from the live appointment query. */
export async function readResourceDays(
  tx: ReadTx,
  shop: ShopLocation | null,
  localDate: LocalDate | null,
  previous?: Appointment,
): Promise<readonly ResourceSnapshot[]> {
  const days: ResourceSnapshot[] = [];
  async function visitDay(
    location: ShopLocation | null,
    date: LocalDate | null,
  ) {
    if (!location?.sharedResources.length || !date) return;
    const [, visits, offers] = await Promise.all([
      tx.get<ResourceDay>([
        Collections.ResourceDays,
        ResourceDayId.forDay(location.id, date),
      ]),
      tx.query<Appointment>({
        collection: [Collections.Appointments],
        where: [
          { field: 'locationId', op: QueryOp.Eq, value: location.id },
          { field: 'localDate', op: QueryOp.Eq, value: date },
          {
            field: 'bookingStatus',
            op: QueryOp.In,
            value: BookingLifecycle.LIVE_STATUSES,
          },
        ],
        orderBy: [],
        // unbounded-ok: one location's single day of pending and confirmed visits
        limit: null,
      }),
      tx.query<WaitlistRequest>({
        collection: [Collections.WaitlistRequests],
        where: [
          { field: 'offerLocationId', op: QueryOp.Eq, value: location.id },
          { field: 'offerLocalDate', op: QueryOp.Eq, value: date },
        ],
        orderBy: [],
        // unbounded-ok: one shop day, each active offer occupies a chair
        limit: null,
      }),
    ]);
    days.push({ shop: location, localDate: date, visits, offers });
  }
  await visitDay(shop, localDate);
  if (
    previous &&
    (previous.locationId !== shop?.id || previous.localDate !== localDate)
  ) {
    const from =
      shop?.id === previous.locationId
        ? shop
        : await tx.get<ShopLocation>([
            Collections.Locations,
            previous.locationId,
          ]);
    await visitDay(from, previous.localDate);
  }
  return days;
}

/** The last private copy of a match must release the shared units as well
 * as the chairs. One projection per affected shop day even on bulk erasure. */
export async function readOfferedDays(
  tx: ReadTx,
  requests: readonly WaitlistRequest[],
) {
  const days: ResourceSnapshot[] = [];
  const seen = new Set<ResourceDayId>();
  for (const request of requests) {
    const { offerLocationId, offerLocalDate } = request;
    if (
      !offerLocationId ||
      !offerLocalDate ||
      request.waitlistStatus !== WaitlistStatus.Matched
    )
      continue;
    const id = ResourceDayId.forDay(offerLocationId, offerLocalDate);
    if (seen.has(id)) continue;
    seen.add(id);
    const shop = await tx.get<ShopLocation>([
      Collections.Locations,
      offerLocationId,
    ]);
    days.push(...(await readResourceDays(tx, shop, offerLocalDate)));
  }
  return days;
}
