import { describe, it, expect } from 'vitest';
import { RebookAction } from '@creativo/domains/analytics/components';
import { SeatOutcome } from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  bodyOf,
  fixtureHash,
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  memoryStore,
  memoryTxPorts,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { rebookReminder, readRebookReport } from './rebook-trial.pipeline';

function setup(roles: readonly Role[] = [Role.Admin]) {
  const owner = UserId.of('shop-owner');
  let time = now;
  const previous = UtcEpochMs.plusDays(now, -49);
  const visit = appointmentFixture({
    utcEpochMs: previous,
    seats: [seatFixture({ outcome: SeatOutcome.worked(previous) })],
  });
  const store = memoryStore([
    {
      path: [Collections.Users, owner],
      body: bodyOf(registeredUserFixture({ id: owner, roles })),
    },
    {
      path: [Collections.Users, ids.client],
      body: bodyOf(
        registeredUserFixture({ id: ids.client, roles: [Role.Client] }),
      ),
    },
    {
      path: [Collections.Customers, ids.customer],
      body: bodyOf(customerFixture({ id: ids.customer, userId: ids.client })),
    },
    { path: [Collections.Appointments, visit.id], body: bodyOf(visit) },
  ]);
  const ports = {
    ...memoryTxPorts(store, { nowUtcMs: () => time }),
    hash: (v: string) =>
      v.startsWith('rebook/') ? '00000001' : fixtureHash(v),
  };
  const call = (rebookAction: RebookAction, revision = 0) =>
    rebookReminder(ports)({ callerUserId: ids.client, rebookAction, revision });
  const report = (callerUserId = owner) =>
    readRebookReport(ports)({ callerUserId });
  return {
    call,
    report,
    store,
    advance: () => {
      time = UtcEpochMs.plusDays(now, 42);
    },
  };
}
describe('rebook reminder', () => {
  it('requires explicit consent, protects withdrawal from replay and offers only once', async () => {
    const { call, store } = setup();
    expect(unwrapOk(await call(RebookAction.Check)).offer).toBe(false);
    expect(store.has(Collections.RebookTrials + '/' + ids.customer)).toBe(
      false,
    );
    expect(unwrapOk(await call(RebookAction.Enable)).revision).toBe(1);
    expect(unwrapOk(await call(RebookAction.Disable, 1)).reminderEnabled).toBe(
      false,
    );
    expect((await call(RebookAction.Enable)).ok).toBe(false);
    expect(unwrapOk(await call(RebookAction.Enable, 2)).revision).toBe(3);
    expect(unwrapOk(await call(RebookAction.Check)).offer).toBe(true);
    expect(unwrapOk(await call(RebookAction.Check)).offer).toBe(false);
    expect(unwrapOk(await call(RebookAction.Disable, 3)).reminderEnabled).toBe(
      false,
    );
    expect((await call(RebookAction.Enable, 4)).ok).toBe(false);
  });
  it('closes the aggregate report to mixed support and shop roles', async () => {
    const { report } = setup([Role.Sysadmin, Role.Admin]);
    expect((await report()).ok).toBe(false);
  });
  it('rechecks authority and reads worked seats for an aggregate only', async () => {
    const { call, report, advance, store } = setup();
    await call(RebookAction.Enable);
    await call(RebookAction.Check);
    expect((await report(ids.client)).ok).toBe(false);
    expect(unwrapOk(await report()).pending).toBe(1);
    const id = AppointmentId.of('another');
    const start = UtcEpochMs.plusDays(now, 2);
    store.set(
      Collections.Appointments + '/' + id,
      bodyOf(
        appointmentFixture({
          id,
          utcEpochMs: start,
          bookedAtUtcMs: now,
          seats: [seatFixture({ outcome: SeatOutcome.worked(start) })],
        }),
      ),
    );
    advance();
    expect(unwrapOk(await report())).toEqual({
      immediate: 1,
      immediateWorked: 1,
      delayed: 0,
      delayedWorked: 0,
      pending: 0,
      excluded: 0,
      limited: false,
    });
    await call(RebookAction.Disable, 1);
    expect(unwrapOk(await report()).excluded).toBe(1);
  });
});
