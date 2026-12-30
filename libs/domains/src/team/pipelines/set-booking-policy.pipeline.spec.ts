import { describe, expect, it } from 'vitest';
import { BookingPolicy } from '@creativo/domains/booking/components';
import { minuteCount } from '@creativo/domains/booking/testing';
import { BookingPolicyCall } from '@creativo/domains/team/components';
import { Actor, Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { AvailabilitySystem } from '@creativo/domains/scheduling/systems';
import { OperationId, UserId } from '@creativo/domains/foundation/primitives';
import {
  BOOKING_POLICY_DOC,
  Collections,
} from '@creativo/domains/contracts/entities';
import {
  auditRowsOf,
  bodyOf,
  FIXTURE_NOW,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  localDate,
  hourCount,
  minute,
  memoryClockPorts,
  memoryStore,
  memoryTxPorts,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { setBookingPolicy } from './set-booking-policy.pipeline';

const owner = UserId.of('owner');
const operationId = OperationId.of('policy-change-123456');
const current = { ...BookingPolicy.DEFAULT, autoConfirm: false };
const target = { ...current, horizonMonths: 4 };
const cmd = {
  ...BookingPolicyCall.request(current, target),
  adminUserId: owner,
  adminRoles: [Role.Admin],
  operationId,
};
function rig(roles: readonly Role[] = [Role.Admin]) {
  const store = memoryStore([
    {
      path: [Collections.Users, owner],
      body: bodyOf(registeredUserFixture({ id: owner, roles })),
    },
    { path: [Collections.Settings, BOOKING_POLICY_DOC], body: current },
  ]);
  const tx = memoryTxPorts(store);
  return {
    store,
    tx,
    run: setBookingPolicy({ ...tx, ...memoryClockPorts(FIXTURE_NOW_UTC_MS) }),
  };
}

describe('setBookingPolicy', () => {
  it('lets public availability read the new lead time and month boundary', async () => {
    const { run, store } = rig();
    unwrapOk(await run({ ...cmd, minLeadMinutes: minuteCount(30) }));
    const policy = BookingPolicy.withDefaults(
      store.get('settings/bookingPolicy'),
    );
    expect(
      AvailabilitySystem.leadFloor(FIXTURE_NOW, policy, FIXTURE_TODAY),
    ).toBe(minute(570));
    expect(BookingPolicy.horizonEndFrom(policy, FIXTURE_TODAY)).toBe(
      localDate('2027-01-31'),
    );
  });
  it('stores the reviewed values and one owner-attributed row together, including on retry', async () => {
    const { run, tx, store } = rig();
    expect(unwrapOk(await run(cmd))).toEqual({ stale: false });
    expect(store.get('settings/bookingPolicy')).toEqual({
      ...target,
      writeOperationId: operationId,
    });
    expect(unwrapOk(await run(cmd))).toEqual({ stale: false });
    const rows = auditRowsOf(tx.plans);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      resourceId: 'settings/bookingPolicy',
      auditOperationId: operationId,
      governedFields: ['horizonMonths'],
      ...Actor.forCaller(owner, [Role.Admin]),
    });
  });
  it('requires the current notice as reviewed and never shortens it on a stale save', async () => {
    const { run, tx, store } = rig();
    const update = { ...cmd, cancellationWindowHours: hourCount(6) };
    expect(
      unwrapOk(
        await run({ ...update, expectedCancellationWindowHours: hourCount(3) }),
      ).stale,
    ).toBe(true);
    expect(auditRowsOf(tx.plans)).toEqual([]);
    expect(unwrapOk(await run(update)).stale).toBe(false);
    expect(store.get('settings/bookingPolicy')).toMatchObject({
      cancellationWindowHours: 6,
    });
    expect(auditRowsOf(tx.plans)).toHaveLength(1);
  });

  it('refuses stale previews, forged admin claims and invalid changes without writing', async () => {
    const { run, tx, store } = rig();
    expect(unwrapOk(await run({ ...cmd, expectedHorizonMonths: 3 }))).toEqual({
      stale: true,
    });
    expect((await run({ ...cmd, adminUserId: null })).ok).toBe(false);
    expect((await run({ ...cmd, adminRoles: [Role.Barber] })).ok).toBe(false);
    expect((await run({ ...cmd, maxPartySize: 0 })).ok).toBe(false);
    expect(store.get('settings/bookingPolicy')).toEqual(current);
    expect(auditRowsOf(tx.plans)).toEqual([]);
    const former = rig([Role.Barber]);
    expect((await former.run(cmd)).ok).toBe(false);
    expect(former.store.get('settings/bookingPolicy')).toEqual(current);
  });
});
