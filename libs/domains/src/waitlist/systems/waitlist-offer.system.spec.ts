import { describe, expect, it } from 'vitest';
import {
  BarberBusyDayId,
  CartLineId,
  SeatKeyText,
  UserId,
  UtcEpochMs,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { DayWindows } from '@creativo/domains/scheduling/components';
import { WaitlistLifecycle } from '@creativo/domains/waitlist/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import type { BarberBusyDay } from '@creativo/domains/scheduling/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import {
  deepFreeze,
  endMinute,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  localDate,
  minute,
} from '@creativo/domains/contracts/testing';
import { SharedResourceSystem } from '@creativo/domains/scheduling/systems';
import {
  locationFixture,
  appointmentFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { WaitlistOfferSystem } from './waitlist-offer.system';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';

const date = localDate('2026-09-29');
const utcEpochMs = ZonedTimeSystem.startOfLocalDay(date, FIXTURE_TIME_ZONE);
const barberId = FIXTURE_IDS.barber;
const locationId = FIXTURE_IDS.location;
const key = BusyKey.of(barberId, date);
const now = FIXTURE_NOW_UTC_MS;
const deadline = UtcEpochMs.plusMs(now, 300_000);
const seatKey = SeatKeyText.of('self');
const lineId = CartLineId.of('line-1');
const request: WaitlistRequest = deepFreeze({
  id: WaitlistRequestId.of('request-a'),
  ownerUserId: FIXTURE_IDS.client,
  locationId,
  localDates: [date],
  utcEpochMs,
  createdAtUtcMs: now,
  cartSeats: [
    {
      seatKey,
      lines: [
        {
          lineId,
          seatKey,
          barberId,
          locationId,
          serviceId: FIXTURE_IDS.service,
          variantId: null,
        },
      ],
    },
  ],
  cartNextSequence: 1,
  flexibleDays: [DayWindows.of(date, [])],
  ...WaitlistLifecycle.open(now),
  offerLocationId: null,
  offerLocalDate: null,
  offerExpiresAtUtcMs: null,
  offerSeats: [],
});
const time = { startMinutes: minute(600), endMinutes: endMinute(630) };
const match = deepFreeze({
  requestId: request.id,
  localDate: date,
  locationId,
  ...time,
  barberIds: [barberId],
  assignments: [{ barberId, lineId, barberIndex: 0, ...time }],
});
const held: WaitlistRequest = deepFreeze({
  ...request,
  waitlistStatus: WaitlistStatus.Matched,
  offerLocationId: locationId,
  offerLocalDate: date,
  offerExpiresAtUtcMs: deadline,
  offerSeats: [
    {
      barberId,
      lineId,
      ...time,
      chairStartMinutes: time.startMinutes,
      chairEndMinutes: time.endMinutes,
    },
  ],
});
const other = {
  startMinutes: minute(630),
  endMinutes: endMinute(660),
  expiresAtUtcMs: deadline,
};
const day: BarberBusyDay = deepFreeze({
  id: BarberBusyDayId.of(key),
  barberId,
  localDate: date,
  utcEpochMs,
  blocks: [],
  holds: [other, { ...time, expiresAtUtcMs: deadline }],
});

describe('exclusive waitlist offers', () => {
  it('only emits the wall time actually released, even when a hold becomes a booking', () => {
    const busy = deepFreeze({ blocks: [time] });
    const heldTime = deepFreeze({
      holds: [{ ...time, expiresAtUtcMs: deadline }],
    });
    expect(WaitlistOfferSystem.freed(key, undefined, busy)).toBeNull();
    expect(WaitlistOfferSystem.freed(key, undefined, heldTime)).toBeNull();
    expect(WaitlistOfferSystem.freed(key, heldTime, busy)).toBeNull();
    expect(WaitlistOfferSystem.freed(key, heldTime, undefined)).toEqual({
      barberId,
      localDate: date,
      released: [time],
    });
    expect(
      WaitlistOfferSystem.freed(key, busy, {
        blocks: [{ ...time, startMinutes: minute(615) }],
      }),
    ).toEqual({
      barberId,
      localDate: date,
      released: [{ ...time, endMinutes: endMinute(615) }],
    });
  });
  it('reserves the same public span and private request deterministically and refuses a competing lease', () => {
    const services = deepFreeze([
      serviceFixture({ offerings: [], locationIds: [] }),
    ]);
    const reserve = (days: readonly BarberBusyDay[]) =>
      WaitlistOfferSystem.reserve(
        request,
        match,
        services,
        days,
        now,
        utcEpochMs,
      );
    const plan = reserve([]);
    expect(reserve([])).toEqual(plan);
    expect(plan).toEqual([
      WriteOp.set([Collections.BarberBusy, key], {
        barberId,
        localDate: date,
        utcEpochMs,
        blocks: [],
        holds: [{ ...time, expiresAtUtcMs: deadline }],
      }),
      WriteOp.update([Collections.WaitlistRequests, request.id], {
        waitlistStatus: WaitlistStatus.Matched,
        waitlistStatusAtUtcMs: now,
        offerLocationId: locationId,
        offerLocalDate: date,
        offerExpiresAtUtcMs: deadline,
        offerSeats: held.offerSeats,
      }),
    ]);
    expect(reserve([day])).toBeNull();
  });
  it('requires the owner, round, and exact public hold through the last millisecond', () => {
    const before = UtcEpochMs.plusMs(deadline, -1);
    const claim = WaitlistOfferSystem.claimable;
    expect(WaitlistOfferSystem.secondsLeft(held, before)).toBe(1);
    expect(claim(held, request.ownerUserId, deadline, before, [day])).toBe(
      true,
    );
    expect(
      claim(held, UserId.of('someone-else'), deadline, before, [day]),
    ).toBe(false);
    expect(claim(held, request.ownerUserId, before, before, [day])).toBe(false);
    expect(claim(held, request.ownerUserId, deadline, before, [])).toBe(false);
    expect(claim(held, request.ownerUserId, deadline, deadline, [day])).toBe(
      false,
    );
    expect(WaitlistOfferSystem.secondsLeft(held, deadline)).toBe(0);
    expect(
      WaitlistOfferSystem.surrender(held, [day], before, WaitlistStatus.Open),
    ).toEqual([]);
    const release = () =>
      WaitlistOfferSystem.surrender(held, [day], deadline, WaitlistStatus.Open);
    expect(release()).toEqual(release());
    expect(release()).toEqual([
      WaitlistOfferSystem.close(held, WaitlistStatus.Open, deadline),
      WriteOp.update([Collections.BarberBusy, key], { holds: [other] }),
    ]);
    expect(day.holds).toHaveLength(2);
  });
  it('breaks arrival ties by id, keeping nearby suggestions out of the selected days', () => {
    const next = { ...request, id: WaitlistRequestId.of('request-b') };
    const first = {
      ...request,
      id: WaitlistRequestId.of('request-c'),
      createdAtUtcMs: UtcEpochMs.plusMs(now, -1),
    };
    const input = deepFreeze([next, first, request]);
    expect(WaitlistOfferSystem.queue(input)).toEqual([first, request, next]);
    const yesterday = localDate('2026-09-28'),
      tomorrow = localDate('2026-09-30');
    expect(
      WaitlistOfferSystem.previewDates(request, yesterday, tomorrow),
    ).toEqual([date, yesterday, tomorrow]);
    expect(WaitlistOfferSystem.previewDates(request, date, date)).toEqual([
      date,
    ]);
    expect(request.localDates).toEqual([date]);
  });
});

it('protects the last shared room until its exact offer is claimed or surrendered', () => {
  const shop = locationFixture({
    sharedResources: [
      { label: 'Room', units: 1, serviceIds: [FIXTURE_IDS.service] },
    ],
  });
  const day = deepFreeze({ shop, localDate: date, visits: [], offers: [held] });
  const visit = appointmentFixture({ localDate: date });
  const reserve = (offers: readonly WaitlistRequest[]) =>
    WaitlistOfferSystem.reserve(
      request,
      match,
      [serviceFixture()],
      [],
      now,
      utcEpochMs,
      [{ ...day, offers }],
    );
  expect(reserve([])?.[0]).toMatchObject({
    body: { blocks: [{ resourceIndex: 0, ...time }], localDate: date },
  });
  expect(reserve([held])).toBeNull();
  expect(SharedResourceSystem.plan([day], visit).ok).toBe(false);
  expect(SharedResourceSystem.plan([day], visit, held.id)).toMatchObject({
    ok: true,
    value: [{ body: { blocks: [{ resourceIndex: 0, ...time }] } }],
  });
  expect(
    WaitlistOfferSystem.surrender(held, [], now, WaitlistStatus.Cancelled, [
      day,
    ]),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        writeAction: 'DELETE',
        path: [Collections.ResourceDays, expect.any(String)],
      }),
    ]),
  );
});
