import { describe, expect, it } from 'vitest';
import {
  appointmentFixture,
  locationFixture,
  serviceFixture,
  at,
  until,
} from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  auditRowsOf,
  bodyOf,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  localDate,
  memoryClockPorts,
  memoryStore,
  memoryTxPorts,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  ResourceDayId,
  LocationClosureId,
  OperationId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Actor, Role } from '@creativo/domains/identity/components';
import {
  provisionedUserFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { DayHours } from '@creativo/domains/scheduling/components';
import { LocationHoursEditSystem } from '@creativo/domains/team/systems';
import { setLocationHours } from './set-location-hours.pipeline';

const owner = UserId.of('owner-hours');
const shop = locationFixture();
const appointment = appointmentFixture();
const location = 'locations/' + shop.id;
const visit = 'appointments/' + appointment.id;
const holiday =
  'locationClosures/' + LocationClosureId.forDay(shop.id, FIXTURE_TODAY);
const operationId = OperationId.of('owner-hours-0123456789ab');
const cmd = {
  ...LocationHoursEditSystem.current(shop, FIXTURE_NOW_UTC_MS),
  adminUserId: owner,
  adminRoles: [Role.Admin],
  operationId,
  closedDates: [FIXTURE_TODAY],
};

function rig() {
  const store = memoryStore([
    {
      path: [Collections.Users, owner],
      body: bodyOf(registeredUserFixture({ id: owner, roles: [Role.Admin] })),
    },
    { path: [Collections.Locations, shop.id], body: bodyOf(shop) },
  ]);
  const tx = memoryTxPorts(store);
  return {
    store,
    tx,
    run: setLocationHours({ ...tx, ...memoryClockPorts(FIXTURE_NOW_UTC_MS) }),
  };
}

describe('setLocationHours', () => {
  it('requires the shop role on both sides and permits an owner who independently holds that role', async () => {
    const { run, store, tx } = rig();
    const roles = [Role.Admin, Role.Sysadmin];
    for (const support of [
      [Role.Sysadmin],
      [Role.Sysadmin, Role.Receptionist, Role.Barber],
    ]) {
      expect((await run({ ...cmd, adminRoles: support })).ok).toBe(false);
      store.set(
        'users/' + owner,
        bodyOf(registeredUserFixture({ id: owner, roles: support })),
      );
      expect((await run({ ...cmd, adminRoles: roles })).ok).toBe(false);
    }
    store.set(
      'users/' + owner,
      bodyOf(provisionedUserFixture({ id: owner, roles })),
    );
    expect((await run({ ...cmd, adminRoles: roles })).ok).toBe(false);
    expect(auditRowsOf(tx.plans)).toEqual([]);
    store.set(
      'users/' + owner,
      bodyOf(registeredUserFixture({ id: owner, roles })),
    );
    const review = unwrapOk(await run({ ...cmd, adminRoles: roles }));
    expect(review.reviewDigest).toBeTruthy();
    unwrapOk(
      await run({
        ...cmd,
        adminRoles: roles,
        reviewDigest: review.reviewDigest,
      }),
    );
    expect(store.has(holiday)).toBe(true);
    expect(auditRowsOf(tx.plans)).toHaveLength(1);
  });

  it('previews newly affected visits without personal details, saves and reopens without touching the visit', async () => {
    const { run, tx, store } = rig();
    store.set(visit, bodyOf(appointment));
    const { id, localDate, startMinutes, endMinutes } = appointment;
    const review = unwrapOk(await run(cmd));
    expect(review.affected).toEqual([
      { id, localDate, startMinutes, endMinutes },
    ]);
    expect(review.reviewDigest).toBeTruthy();
    expect(store.has(holiday)).toBe(false);
    expect(auditRowsOf(tx.plans)).toEqual([]);
    const save = { ...cmd, reviewDigest: review.reviewDigest };
    expect(unwrapOk(await run(save)).stale).toBe(false);
    expect(unwrapOk(await run(save)).stale).toBe(false);
    expect(store.get(holiday)).toMatchObject({
      locationId: shop.id,
      localDate,
      writeOperationId: operationId,
    });
    expect(store.get(location)).toEqual({
      ...bodyOf(shop),
      writeOperationId: operationId,
    });
    const rows = auditRowsOf(tx.plans);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      resourceId: location,
      governedFields: ['closedDates'],
      auditOperationId: operationId,
      ...Actor.forCaller(owner, [Role.Admin]),
    });
    const reopen = {
      ...cmd,
      closedDates: [],
      expectedClosedDates: [FIXTURE_TODAY],
      operationId: OperationId.of('owner-reopen-0123456789ab'),
    };
    const again = unwrapOk(await run(reopen));
    expect(again.affected).toEqual([]);
    expect(
      unwrapOk(await run({ ...reopen, reviewDigest: again.reviewDigest }))
        .stale,
    ).toBe(false);
    expect(store.has(holiday)).toBe(false);
    expect(store.get(visit)).toEqual(bodyOf(appointment));
    expect(auditRowsOf(tx.plans)).toHaveLength(2);
  });

  it('requires another review for a new desk visit entirely outside the published hours', async () => {
    const { run, store } = rig();
    const first = unwrapOk(await run(cmd));
    const late = {
      ...appointment,
      startMinutes: at(22),
      endMinutes: until(23),
    };
    store.set(visit, bodyOf(late));
    expect(
      unwrapOk(await run({ ...cmd, reviewDigest: first.reviewDigest })).stale,
    ).toBe(true);
    expect(store.has(holiday)).toBe(false);
    const fresh = unwrapOk(await run(cmd));
    expect(fresh.affected).toEqual([
      {
        id: appointment.id,
        localDate: FIXTURE_TODAY,
        startMinutes: at(22),
        endMinutes: until(23),
      },
    ]);
    expect(
      unwrapOk(await run({ ...cmd, reviewDigest: fresh.reviewDigest })).stale,
    ).toBe(false);
    expect(store.get(visit)).toEqual(bodyOf(late));
  });

  it('requires another review when a visit arrives, the draft changes or another owner saves first', async () => {
    const { run, store, tx } = rig();
    const { reviewDigest } = unwrapOk(await run(cmd));
    const save = { ...cmd, reviewDigest };
    expect(
      unwrapOk(await run({ ...save, closedDates: [localDate('2026-09-29')] }))
        .stale,
    ).toBe(true);
    store.set(visit, bodyOf(appointment));
    expect(unwrapOk(await run(save)).stale).toBe(true);
    const fresh = unwrapOk(await run(cmd));
    store.set(location, {
      ...bodyOf(shop),
      openingHours: Array(7).fill(DayHours.open(at(10), until(12))),
    });
    expect(
      unwrapOk(await run({ ...cmd, reviewDigest: fresh.reviewDigest })).stale,
    ).toBe(true);
    expect(auditRowsOf(tx.plans)).toEqual([]);
    expect(store.has(holiday)).toBe(false);
  });

  it('saves weekly hours while preserving location data and every existing booking', async () => {
    const { run, store, tx } = rig();
    store.set(visit, bodyOf(appointment));
    const week = [DayHours.closed(), ...shop.openingHours.slice(1)];
    const request = { ...cmd, closedDates: [], openingHours: week };
    const preview = unwrapOk(await run(request));
    expect(preview.affected).toHaveLength(1);
    expect(
      unwrapOk(await run({ ...request, reviewDigest: preview.reviewDigest }))
        .stale,
    ).toBe(false);
    expect(store.get(location)).toEqual({
      ...bodyOf(shop),
      openingHours: week,
      writeOperationId: operationId,
    });
    expect(store.get(visit)).toEqual(bodyOf(appointment));
    expect(auditRowsOf(tx.plans)[0]).toMatchObject({
      governedFields: ['openingHours'],
    });
  });

  it('refuses past or invalid edits and validates both claims and stored roles before returning a review', async () => {
    const { run, store, tx } = rig();
    expect(
      (await run({ ...cmd, closedDates: [localDate('2026-09-27')] })).ok,
    ).toBe(false);
    expect((await run({ ...cmd, openingHours: [] })).ok).toBe(false);
    expect((await run({ ...cmd, adminUserId: null })).ok).toBe(false);
    expect((await run({ ...cmd, adminRoles: [Role.Barber] })).ok).toBe(false);
    const { reviewDigest } = unwrapOk(await run(cmd));
    store.set(
      'users/' + owner,
      bodyOf(registeredUserFixture({ id: owner, roles: [Role.Barber] })),
    );
    expect((await run(cmd)).ok).toBe(false);
    expect((await run({ ...cmd, reviewDigest })).ok).toBe(false);
    expect(auditRowsOf(tx.plans)).toEqual([]);
    expect(store.has(holiday)).toBe(false);
  });
});

it('previews room conflicts without names, refuses overbooking and rebuilds occupied days on an approved change', async () => {
  const { run, store } = rig();
  const service = serviceFixture();
  const request = {
    ...cmd,
    closedDates: [],
    sharedResources: [{ label: 'Room', units: 1, serviceIds: [service.id] }],
  };
  expect((await run(request)).ok).toBe(false);
  store.set(Collections.Services + '/' + service.id, bodyOf(service));
  store.set(visit, bodyOf(appointment));
  const preview = unwrapOk(await run(request));
  expect(preview.reviewDigest).toBeTruthy();
  const id = AppointmentId.of('another-visit');
  store.set(
    Collections.Appointments + '/' + id,
    bodyOf({ ...appointment, id }),
  );
  const conflict = unwrapOk(
    await run({ ...request, reviewDigest: preview.reviewDigest }),
  );
  expect(conflict.stale).toBe(true);
  expect(conflict.reviewDigest).toBeNull();
  expect(conflict.affected).toHaveLength(2);
  expect(conflict.affected[0]).not.toHaveProperty('seats');
  expect(store.get(location)?.['sharedResources']).toEqual([]);
  const enough = {
    ...request,
    sharedResources: request.sharedResources.map((group) => ({
      ...group,
      units: 2,
    })),
  };
  const fresh = unwrapOk(await run(enough));
  expect(
    unwrapOk(await run({ ...enough, reviewDigest: fresh.reviewDigest })).stale,
  ).toBe(false);
  expect(store.get(location)?.['resourceRevision']).toBe(1);
  const projected = store.get(
    Collections.ResourceDays +
      '/' +
      ResourceDayId.forDay(shop.id, appointment.localDate),
  );
  expect(projected?.['blocks']).toHaveLength(2);
  expect(unwrapOk(await run(request)).stale).toBe(true);
});
