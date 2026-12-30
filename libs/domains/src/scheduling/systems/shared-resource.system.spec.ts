import { describe, expect, it } from 'vitest';
import { BookingLifecycle } from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  at,
  locationFixture,
  until,
} from '@creativo/domains/booking/testing';
import { WriteAction } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  ResourceDayId,
} from '@creativo/domains/foundation/primitives';
import { SharedResource } from '@creativo/domains/scheduling/components';
import { SharedResourceSystem as resources } from './shared-resource.system';

const room = {
  label: 'Treatment room',
  units: 1,
  serviceIds: [FIXTURE_IDS.service],
};
const shop = locationFixture({ sharedResources: [room], resourceRevision: 1 });
const visit = appointmentFixture();
const day = deepFreeze({
  shop,
  localDate: visit.localDate,
  offers: [],
  visits: [visit],
});

describe('SharedResourceSystem', () => {
  it('distinguishes touching, sequential and overlapping uses, including groups needing two units', () => {
    const group = [{ ...room, units: 2 }];
    const blocks = deepFreeze([
      { resourceIndex: 0, startMinutes: at(9), endMinutes: until(11) },
      { resourceIndex: 0, startMinutes: at(9), endMinutes: until(10) },
      { resourceIndex: 0, startMinutes: at(10), endMinutes: until(11) },
    ]);
    expect(resources.fits(group, blocks)).toBe(true);
    expect(resources.fits([room], blocks)).toBe(false);
    expect(resources.fits(group, [...blocks, blocks[0]!])).toBe(false);
    expect(resources.fits([room], blocks.slice(1))).toBe(true);
  });

  it('counts each service occurrence, replaces the previous visit once and frees a terminal visit', () => {
    const compute = () => resources.plan([day], visit);
    expect(compute()).toEqual(compute());
    const [projection] = unwrapOk(compute());
    expect(projection?.writeAction).toBe(WriteAction.Set);
    if (projection?.writeAction !== WriteAction.Set) return;
    expect(projection.body['blocks']).toEqual([
      { resourceIndex: 0, startMinutes: 600, endMinutes: 630 },
    ]);
    const id = ResourceDayId.forDay(shop.id, visit.localDate);
    const guard = StoredDocumentSystem.guardOf(Collections.ResourceDays);
    expect(guard?.({ id, ...projection.body }).ok).toBe(true);
    expect(
      guard?.({ id, ...projection.body, blocks: [{ resourceIndex: -1 }] }).ok,
    ).toBe(false);
    expect(
      resources.plan([day], { ...visit, id: AppointmentId.of('another') }),
    ).toMatchObject({
      ok: false,
      error: { errorCode: 'BOOKING_SLOT_UNAVAILABLE' },
    });
    expect(
      resources.plan([day], {
        ...visit,
        seats: [...visit.seats, ...visit.seats],
      }).ok,
    ).toBe(false);
    const ended = {
      ...visit,
      ...BookingLifecycle.complete(FIXTURE_NOW_UTC_MS),
    };
    expect(unwrapOk(resources.plan([day], ended))[0]?.writeAction).toBe(
      WriteAction.Delete,
    );
  });

  it('rejects duplicate names, invalid units and malformed service assignments', () => {
    for (const units of [0, 1.5, 101])
      expect(SharedResource.read([{ ...room, units }])).toBeNull();
    expect(
      SharedResource.read([room, { ...room, label: ' Treatment ROOM ' }]),
    ).toBeNull();
    expect(SharedResource.read([{ ...room, serviceIds: [] }])).toBeNull();
    expect(
      SharedResource.read([{ ...room, serviceIds: ['bad/id'] }]),
    ).toBeNull();
    expect(
      SharedResource.read([
        { ...room, serviceIds: [...room.serviceIds, ...room.serviceIds] },
      ]),
    ).toBeNull();
  });
});
