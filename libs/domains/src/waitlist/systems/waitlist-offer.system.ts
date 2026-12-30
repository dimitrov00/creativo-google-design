import {
  MinuteOfDay,
  EndMinute,
  StoredFields,
  LocalDate,
  UtcEpochMs,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import {
  SharedResourceSystem,
  type ResourceSnapshot,
} from '@creativo/domains/scheduling/systems';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import {
  BarberEmployment,
  BarberLifecycle,
} from '@creativo/domains/team/components';
import { BookingCart, Seat } from '@creativo/domains/booking/components';
import { MinuteRange } from '@creativo/domains/foundation/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import type { Barber } from '@creativo/domains/team/entities';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { BarberBusyDay } from '@creativo/domains/scheduling/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import { IntervalSetSystem } from '@creativo/domains/foundation/systems';
import { OfferingPriceSystem } from '@creativo/domains/catalog/systems';
import type { WaitlistMatch } from './waitlist.system';

function occupied(doc: StoredFields | undefined): readonly MinuteRange[] {
  const spans: MinuteRange[] = [];
  for (const field of ['blocks', 'holds']) {
    const ranges = doc?.[field];
    if (!StoredFields.isRecordArray(ranges)) continue;
    for (const range of ranges) {
      const start = range['startMinutes'],
        end = range['endMinutes'];
      if (MinuteOfDay.is(start) && EndMinute.is(end) && start < end)
        spans.push(MinuteRange.of(start, end));
    }
  }
  return spans;
}
function live(request: WaitlistRequest, now: UtcEpochMs): boolean {
  return (
    request.waitlistStatus === WaitlistStatus.Matched &&
    request.offerExpiresAtUtcMs != null &&
    UtcEpochMs.compare(now, request.offerExpiresAtUtcMs) < 0 &&
    !!request.offerSeats?.length
  );
}

function owns(
  request: WaitlistRequest,
  day: BarberBusyDay,
  hold: NonNullable<BarberBusyDay['holds']>[number],
): boolean {
  return (
    day.localDate === request.offerLocalDate &&
    request.offerExpiresAtUtcMs === hold.expiresAtUtcMs &&
    !!request.offerSeats?.some(
      (seat) =>
        seat.barberId === day.barberId &&
        seat.chairStartMinutes === hold.startMinutes &&
        seat.chairEndMinutes === hold.endMinutes,
    )
  );
}

function release(day: BarberBusyDay, request: WaitlistRequest): BarberBusyDay {
  if (!day.holds?.length) return day;
  const holds = day.holds.filter((hold) => !owns(request, day, hold));
  return holds.length === day.holds.length ? day : { ...day, holds };
}

function close(
  request: WaitlistRequest,
  waitlistStatus:
    | typeof WaitlistStatus.Open
    | typeof WaitlistStatus.Booked
    | typeof WaitlistStatus.Cancelled,
  now: UtcEpochMs,
): WriteOp {
  return WriteOp.update([Collections.WaitlistRequests, request.id], {
    waitlistStatus,
    waitlistStatusAtUtcMs: now,
    offerLocationId: null,
    offerLocalDate: null,
    offerExpiresAtUtcMs: null,
    offerSeats: [],
  });
}

/** A lease covers every chair, including prep and cleanup. The public half
 * never needs the private request key. Equal times on different chairs do
 * not compete. The private round and all busy keys change atomically. */
export const WaitlistOfferSystem = {
  live,
  release,
  close,
  deadline(now: UtcEpochMs): UtcEpochMs {
    return UtcEpochMs.plusMs(now, 5 * 60_000);
  },
  /** A booking, a new hold, or a hold becoming a booking frees nothing. */
  freed(
    key: BusyKey,
    before: StoredFields | undefined,
    after: StoredFields | undefined,
  ) {
    const released = IntervalSetSystem.subtract(
      occupied(before),
      occupied(after),
    );
    return released.length ? { ...BusyKey.split(key), released } : null;
  },
  secondsLeft(request: WaitlistRequest, now: UtcEpochMs): number {
    return request.offerExpiresAtUtcMs && live(request, now)
      ? Math.ceil(UtcEpochMs.elapsedMs(now, request.offerExpiresAtUtcMs) / 1000)
      : 0;
  },
  /** One extra day either side is a suggestion only. Never widen the alert. */
  previewDates(
    request: WaitlistRequest,
    today: LocalDate,
    horizon: LocalDate,
  ): readonly LocalDate[] {
    const dates = request.localDates
      .filter((date) => date >= today && date <= horizon)
      .sort();
    const first = dates[0],
      last = dates.at(-1);
    if (first && first > today) dates.push(LocalDate.addDays(first, -1));
    if (last && last < horizon) dates.push(LocalDate.addDays(last, 1));
    return dates;
  },
  byDay(requests: readonly WaitlistRequest[]) {
    const groups = new Map<LocalDate, WaitlistRequest[]>();
    for (const request of requests) {
      for (const date of request.localDates) {
        const group = groups.get(date);
        if (group) group.push(request);
        else groups.set(date, [request]);
      }
    }
    return groups;
  },
  recipients(
    request: WaitlistRequest,
    pool: readonly Barber[],
    services: readonly Service[],
  ) {
    const accepted = BookingCart.acceptedBarbers(request, pool);
    return pool.filter(
      (barber) =>
        BarberLifecycle.isLive(barber) &&
        accepted.includes(barber.id) &&
        request.localDates.some((day) =>
          BarberEmployment.covers(barber, day),
        ) &&
        request.cartSeats.some((seat) =>
          seat.lines.some(
            (line) =>
              (line.barberId === barber.id ||
                (line.barberId === null && barber.barberJoinsAnyPool)) &&
              services.some(
                (service) =>
                  service.id === line.serviceId &&
                  (!service.offerings.length ||
                    !!OfferingPriceSystem.offeringFor(service, barber.id)),
              ),
          ),
        ),
    );
  },

  queue(requests: readonly WaitlistRequest[]): readonly WaitlistRequest[] {
    return [...requests].sort(
      (a, b) =>
        UtcEpochMs.compare(a.createdAtUtcMs, b.createdAtUtcMs) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  },

  keys(request: WaitlistRequest): readonly BusyKey[] {
    if (!request.offerLocalDate) return [];
    const keys = new Set<BusyKey>();
    for (const seat of request.offerSeats ?? [])
      keys.add(BusyKey.of(seat.barberId, request.offerLocalDate));
    return [...keys].sort();
  },

  reserve(
    request: WaitlistRequest,
    match: WaitlistMatch,
    services: readonly Service[],
    days: readonly (BarberBusyDay | null)[],
    now: UtcEpochMs,
    dayStart: UtcEpochMs,
    resources: readonly ResourceSnapshot[] = [],
  ): readonly WriteOp[] | null {
    if (request.waitlistStatus !== WaitlistStatus.Open) return null;
    const expiresAtUtcMs = WaitlistOfferSystem.deadline(now);
    const lines = request.cartSeats.flatMap((seat) => seat.lines);
    const offerSeats: NonNullable<WaitlistRequest['offerSeats']>[number][] = [];
    for (const assignment of match.assignments) {
      const line = lines.find((item) => item.lineId === assignment.lineId);
      const service = services.find((item) => item.id === line?.serviceId);
      if (!service || !line) return null;
      const { barberId, lineId, startMinutes, endMinutes } = assignment;
      const terms = OfferingPriceSystem.termsFor(
        service,
        barberId,
        line.variantId,
      );
      const chair = MinuteRange.pad(
        assignment,
        terms.setupMinutes,
        terms.cleanupMinutes,
      );
      offerSeats.push({
        barberId,
        lineId,
        startMinutes,
        endMinutes,
        chairStartMinutes: chair.startMinutes,
        chairEndMinutes: chair.endMinutes,
      });
    }
    if (!offerSeats.length || offerSeats.length !== lines.length) return null;
    const writes: WriteOp[] = [];
    for (const day of resources) {
      const blocks = [
        ...SharedResourceSystem.blocksOf(day, null),
        ...SharedResourceSystem.offerBlocks(day.shop, {
          cartSeats: request.cartSeats,
          offerSeats,
        }),
      ];
      if (!SharedResourceSystem.fits(day.shop.sharedResources, blocks))
        return null;
      writes.push(SharedResourceSystem.write(day, blocks));
    }
    for (const barberId of new Set(match.barberIds)) {
      const day = days.find(
        (d) => d?.barberId === barberId && d.localDate === match.localDate,
      );
      const holds = [...(day?.holds ?? [])];
      for (const seat of offerSeats) {
        if (seat.barberId !== barberId) continue;
        const span = {
          startMinutes: seat.chairStartMinutes,
          endMinutes: seat.chairEndMinutes,
          expiresAtUtcMs,
        };
        if (
          day?.blocks.some((b) => MinuteRange.overlaps(span, b)) ||
          holds.some((b) => MinuteRange.overlaps(span, b))
        )
          return null;
        holds.push(span);
      }
      writes.push(
        WriteOp.set(
          [Collections.BarberBusy, BusyKey.of(barberId, match.localDate)],
          {
            barberId,
            localDate: match.localDate,
            utcEpochMs: day?.utcEpochMs ?? dayStart,
            blocks: day?.blocks ?? [],
            holds,
          },
        ),
      );
    }
    writes.push(
      WriteOp.update([Collections.WaitlistRequests, request.id], {
        waitlistStatus: WaitlistStatus.Matched,
        waitlistStatusAtUtcMs: now,
        offerExpiresAtUtcMs: expiresAtUtcMs,
        offerLocalDate: match.localDate,
        offerLocationId: match.locationId,
        offerSeats,
      }),
    );
    return writes;
  },

  /** Removing a request also removes the only expiry record. Release
   * exactly its holds in that commit, once per busy day even if several
   * of the removed requests share a date and a chair. */
  releaseRemoved(
    requests: readonly WaitlistRequest[],
    days: readonly (BarberBusyDay | null)[],
    resources: readonly ResourceSnapshot[] = [],
  ): readonly WriteOp[] {
    const writes: WriteOp[] = [];
    for (const day of resources) {
      writes.push(
        SharedResourceSystem.write(
          day,
          SharedResourceSystem.blocksOf(
            day,
            null,
            requests.map((request) => request.id),
          ),
        ),
      );
    }
    for (const day of days) {
      if (!day) continue;
      let remaining = day;
      for (const request of requests) remaining = release(remaining, request);
      if (remaining !== day)
        writes.push(
          WriteOp.update([Collections.BarberBusy, day.id], {
            holds: remaining.holds,
          }),
        );
    }
    return writes;
  },

  surrender(
    request: WaitlistRequest,
    days: readonly (BarberBusyDay | null)[],
    now: UtcEpochMs,
    to: typeof WaitlistStatus.Cancelled | typeof WaitlistStatus.Open,
    resources: readonly ResourceSnapshot[] = [],
  ): readonly WriteOp[] {
    if (
      request.waitlistStatus !== WaitlistStatus.Matched ||
      (to === WaitlistStatus.Open && live(request, now))
    )
      return [];
    return [
      close(request, to, now),
      ...WaitlistOfferSystem.releaseRemoved([request], days, resources),
    ];
  },

  claimable(
    request: WaitlistRequest | null,
    owner: UserId | null,
    round: UtcEpochMs | null,
    now: UtcEpochMs,
    days: readonly BarberBusyDay[],
  ): request is WaitlistRequest {
    return (
      !!request &&
      request.ownerUserId === owner &&
      live(request, now) &&
      request.offerExpiresAtUtcMs === round &&
      !!request.offerSeats?.every((seat) =>
        days.some(
          (day) =>
            day.barberId === seat.barberId &&
            day.localDate === request.offerLocalDate &&
            day.holds?.some(
              (hold) =>
                hold.expiresAtUtcMs === round &&
                seat.chairStartMinutes === hold.startMinutes &&
                seat.chairEndMinutes === hold.endMinutes,
            ),
        ),
      )
    );
  },

  fits(request: WaitlistRequest, visit: Appointment): boolean {
    if (
      request.offerLocationId !== visit.locationId ||
      request.offerLocalDate !== visit.localDate ||
      request.offerSeats?.length !== visit.seats.length
    )
      return false;
    const seats = [...visit.seats];
    const lines = request.cartSeats.flatMap((seat) => seat.lines);
    for (const offered of request.offerSeats) {
      const line = lines.find((item) => item.lineId === offered.lineId);
      const found = seats.findIndex(
        (seat) =>
          seat.barberId === offered.barberId &&
          seat.startMinutes === offered.startMinutes &&
          seat.serviceId === line?.serviceId &&
          seat.variantId === line.variantId &&
          Seat.chairTime(seat).startMinutes === offered.chairStartMinutes &&
          Seat.chairTime(seat).endMinutes === offered.chairEndMinutes,
      );
      if (found < 0) return false;
      seats.splice(found, 1);
    }
    return true;
  },

  reopenConflict(
    visit: Appointment,
    days: readonly BarberBusyDay[],
  ): number | null {
    const index = visit.seats.findIndex((seat) =>
      days.some(
        (day) =>
          day.barberId === seat.barberId &&
          day.localDate === visit.localDate &&
          day.holds?.some((hold) =>
            MinuteRange.overlaps(hold, Seat.chairTime(seat)),
          ),
      ),
    );
    return index < 0 ? null : index;
  },
} as const;
