import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { BookingLifecycle, Seat } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import { BookingError } from '@creativo/domains/booking/errors';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  type LocalDate,
  ResourceDayId,
  Result,
  type ServiceId,
  type WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import type {
  ChairGeometry,
  SharedResource,
} from '@creativo/domains/scheduling/components';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';

export type ResourceUse = ChairGeometry & { readonly serviceId: ServiceId };
export type ResourceSnapshot = {
  readonly shop: ShopLocation;
  readonly localDate: LocalDate;
  readonly offers: readonly WaitlistRequest[];
  readonly visits: readonly Pick<
    Appointment,
    'id' | 'localDate' | 'locationId' | 'seats' | 'bookingStatus'
  >[];
};

function blocksFor(
  groups: readonly SharedResource[],
  seats: readonly ResourceUse[],
): SharedResource.Block[] {
  const blocks: SharedResource.Block[] = [];
  for (const seat of seats) {
    for (
      let resourceIndex = 0;
      resourceIndex < groups.length;
      resourceIndex++
    ) {
      if (groups[resourceIndex]?.serviceIds.includes(seat.serviceId)) {
        blocks.push({ resourceIndex, ...Seat.chairTime(seat) });
      }
    }
  }
  return blocks;
}

/** End points precede starts at the same minute. Summing all intersecting
 * visits would falsely reject a long service spanning two sequential ones. */
function fits(
  groups: readonly SharedResource[],
  blocks: readonly SharedResource.Block[],
): boolean {
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    if (!group) return false;
    const points: number[] = [];
    for (const block of blocks) {
      if (block.resourceIndex === i)
        points.push(block.startMinutes * 2 + 1, block.endMinutes * 2);
    }
    points.sort((a, b) => a - b);
    let used = 0;
    for (const point of points) {
      used += point % 2 ? 1 : -1;
      if (used > group.units) return false;
    }
  }
  return true;
}

function offerBlocks(
  shop: ShopLocation,
  request: Pick<WaitlistRequest, 'cartSeats' | 'offerSeats'>,
) {
  const lines = request.cartSeats.flatMap((seat) => seat.lines);
  const blocks: SharedResource.Block[] = [];
  for (const seat of request.offerSeats ?? []) {
    const line = lines.find((item) => item.lineId === seat.lineId);
    if (!line) continue;
    for (
      let resourceIndex = 0;
      resourceIndex < shop.sharedResources.length;
      resourceIndex++
    ) {
      if (
        shop.sharedResources[resourceIndex]?.serviceIds.includes(line.serviceId)
      ) {
        blocks.push({
          resourceIndex,
          startMinutes: seat.chairStartMinutes,
          endMinutes: seat.chairEndMinutes,
        });
      }
    }
  }
  return blocks;
}

function blocksOf(
  day: ResourceSnapshot,
  replacement: Appointment | null,
  releases: readonly WaitlistRequestId[] = [],
) {
  const { shop, localDate, visits } = day;
  const groups = shop.sharedResources;
  const blocks: SharedResource.Block[] = [];
  // The expiry sweep releases the private offer and both public projections
  // together. A claim exchanges its own lease for a booked use exactly once.
  for (const offer of day.offers) {
    if (
      offer.waitlistStatus === WaitlistStatus.Matched &&
      offer.offerLocationId === shop.id &&
      offer.offerLocalDate === localDate &&
      !releases.includes(offer.id)
    )
      blocks.push(...offerBlocks(shop, offer));
  }
  for (const visit of visits) {
    if (
      visit.id !== replacement?.id &&
      visit.locationId === shop.id &&
      visit.localDate === localDate &&
      BookingLifecycle.isLive(visit)
    )
      blocks.push(...blocksFor(groups, visit.seats));
  }
  if (
    replacement &&
    replacement.locationId === shop.id &&
    replacement.localDate === localDate &&
    BookingLifecycle.isLive(replacement)
  )
    blocks.push(...blocksFor(groups, replacement.seats));
  return blocks.sort(
    (a, b) =>
      a.resourceIndex - b.resourceIndex ||
      a.startMinutes - b.startMinutes ||
      a.endMinutes - b.endMinutes,
  );
}

function write(day: ResourceSnapshot, blocks: readonly SharedResource.Block[]) {
  const { shop, localDate } = day;
  const path = [
    Collections.ResourceDays,
    ResourceDayId.forDay(shop.id, localDate),
  ];
  return blocks.length === 0
    ? WriteOp.remove(path)
    : WriteOp.set(path, {
        locationId: shop.id,
        localDate,
        resourceRevision: shop.resourceRevision,
        utcEpochMs: ZonedTimeSystem.startOfLocalDay(localDate, shop.timeZone),
        blocks,
      });
}

export const SharedResourceSystem = {
  fits,
  blocksFor,
  offerBlocks,
  blocksOf,
  write,

  /** Check final, server-priced seats. The previous day is recomputed in
   * the same transaction, also when the final appointment is no longer live. */
  plan(
    days: readonly ResourceSnapshot[],
    replacement: Appointment,
    claim: WaitlistRequestId | null = null,
  ): Result<readonly WriteOp[], BookingError> {
    const writes: WriteOp[] = [];
    for (const day of days) {
      const blocks = blocksOf(day, replacement, claim ? [claim] : []);
      const groups = day.shop.sharedResources;
      if (
        day.shop.id === replacement.locationId &&
        day.localDate === replacement.localDate &&
        BookingLifecycle.isLive(replacement) &&
        !fits(groups, blocks)
      ) {
        const index = replacement.seats.findIndex((seat) =>
          groups.some((group) => group.serviceIds.includes(seat.serviceId)),
        );
        const seat = replacement.seats[index];
        if (seat)
          return Result.err(
            BookingError.slotUnavailable(
              seat.barberId,
              replacement.localDate,
              seat.startMinutes,
              index,
            ),
          );
      }
      writes.push(write(day, blocks));
    }
    return Result.ok(writes);
  },
} as const;
