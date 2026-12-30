import { describe, expect, it } from 'vitest';
import {
  BookingPolicy,
  WalkInCall,
} from '@creativo/domains/booking/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  locationFixture,
  barberFixture,
  barberScheduleFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  bodyOf,
  FIXTURE_IDS,
  localDate,
  fixtureWalkInHash,
  memoryStore,
  memoryTxPorts,
  recordingTelemetry,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Actor, Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import { manageWalkInQueue } from './walk-in-queue.pipeline';

const { action, state } = WalkInCall;
const callerUserId = UserId.of('desk');
const now = utcMs('2026-09-29T10:00:00+03:00');
const day = localDate('2026-09-29');
const locationId = FIXTURE_IDS.location;
const op = (id: number) =>
  unwrapOk(ClientOperationId.parse('ticket-000000000000' + id));
const add = {
  locationId,
  localDate: day,
  operationId: op(1),
  queueAction: action.Add,
} as const;
const call = {
  ...add,
  operationId: op(2),
  queueAction: action.Call,
  ticketNumber: 1,
  ticketRevision: 0,
} as const;
const seat = {
  ...call,
  queueAction: action.Seat,
  ticketRevision: 1,
  operationId: op(3),
  barberId: FIXTURE_IDS.barber,
  serviceId: FIXTURE_IDS.service,
  variantId: null,
} as const;
const boardPath = Collections.WalkInQueues + '/' + locationId;
const visitPath = Collections.Appointments + '/' + seat.operationId;
const guest = bodyOf(
  registeredUserFixture({ id: callerUserId, roles: [Role.Client] }),
);

function rig(stored: Role = Role.Receptionist, hideDuringPlacement = false) {
  const store = memoryStore([
    {
      path: [Collections.Locations, locationId],
      body: bodyOf(locationFixture()),
    },
    {
      path: [Collections.Services, FIXTURE_IDS.service],
      body: bodyOf(serviceFixture()),
    },
    {
      path: [Collections.Barbers, FIXTURE_IDS.barber],
      body: bodyOf(barberFixture()),
    },
    {
      path: [Collections.BarberSchedules, FIXTURE_IDS.barber],
      body: bodyOf(barberScheduleFixture()),
    },
    {
      path: [Collections.Users, callerUserId],
      body: bodyOf(
        registeredUserFixture({ id: callerUserId, roles: [stored] }),
      ),
    },
  ]);
  const tx = memoryTxPorts(store, { nowUtcMs: () => now });
  const exec = manageWalkInQueue({
    ...tx,
    ...recordingTelemetry(),
    walkInHash: fixtureWalkInHash,
    loadPolicy: async () => {
      if (hideDuringPlacement) {
        store.set(
          Collections.Locations + '/' + locationId,
          bodyOf(locationFixture({ locationStatus: LocationStatus.Hidden })),
        );
      }
      return Result.ok(BookingPolicy.DEFAULT);
    },
    loadAccountContacts: async () => Result.ok(new Map()),
  });
  const run = (input: WalkInCall, role: Role = Role.Receptionist) =>
    exec({
      input,
      callerUserId,
      callerRoles: [role],
      actor: Actor.staff(callerUserId, [role]),
    });
  return { store, run, tx };
}

describe('manageWalkInQueue', () => {
  it('only replays a call against the original ticket and preceding revision', async () => {
    const { store, run } = rig();
    unwrapOk(await run(add));
    unwrapOk(await run({ ...add, operationId: op(4) }));
    const original = unwrapOk(await run(call));
    const before = store.get(boardPath);
    expect(unwrapOk(await run(call))).toEqual(original);
    expect((await run({ ...call, ticketNumber: 2 })).ok).toBe(false);
    expect((await run({ ...call, ticketRevision: 1 })).ok).toBe(false);
    expect(store.get(boardPath)).toEqual(before);
    const second = unwrapOk(
      await run({ ...call, ticketNumber: 2, operationId: op(5) }),
    );
    expect(second.tickets[1]?.ticketState).toBe(state.Called);
  });
  it('refuses to read or issue tickets at a hidden location', async () => {
    const { store, run } = rig();
    store.set(
      Collections.Locations + '/' + locationId,
      bodyOf(locationFixture({ locationStatus: LocationStatus.Hidden })),
    );
    expect(
      (await run({ queueAction: action.Read, locationId, operationId: op(8) }))
        .ok,
    ).toBe(false);
    expect((await run(add)).ok).toBe(false);
    expect(store.has(boardPath)).toBe(false);
  });
  it('rechecks the location if hidden between the queue check and final chair claim', async () => {
    const { store, run } = rig(Role.Receptionist, true);
    unwrapOk(await run(add));
    unwrapOk(await run(call));
    const previous = store.get(boardPath);
    expect((await run(seat)).ok).toBe(false);
    expect(store.get(boardPath)).toEqual(previous);
    expect(store.has(visitPath)).toBe(false);
    expect(
      [...store.keys()].some((key) =>
        key.startsWith(Collections.BarberBusy + '/'),
      ),
    ).toBe(false);
  });
  it('checks both the current user and token, even on a read, and rejects revoked desks', async () => {
    const read = {
      locationId,
      queueAction: action.Read,
      operationId: op(4),
    } as const;
    expect((await rig(Role.Client).run(read)).ok).toBe(false);
    expect((await rig().run(read, Role.Client)).ok).toBe(false);
    const { store, run } = rig();
    unwrapOk(await run(add));
    unwrapOk(await run(call));
    store.set(Collections.Users + '/' + callerUserId, guest);
    expect((await run(seat)).ok).toBe(false);
    expect(store.has(visitPath)).toBe(false);
  });
  it('recalls a skipped ticket, refuses a stale seat and preserves the original number on retry', async () => {
    const { store, run } = rig();
    expect(unwrapOk(await run(add)).affectedNumber).toBe(1);
    expect((await run(seat)).ok).toBe(false);
    unwrapOk(await run(call));
    const skip = {
      ...call,
      ticketRevision: 1,
      operationId: op(4),
      queueAction: action.Skip,
    } as const;
    expect(unwrapOk(await run(skip)).tickets[0]?.ticketState).toBe(
      state.Skipped,
    );
    const again = unwrapOk(
      await run({ ...call, operationId: op(5), ticketRevision: 2 }),
    );
    expect(again.tickets[0]?.ticketState).toBe(state.Called);
    expect((await run(seat)).ok).toBe(false);
    expect(unwrapOk(await run(add)).tickets).toEqual(again.tickets);
    expect(JSON.stringify(store.get(boardPath))).not.toContain(add.operationId);
  });
  it('checks availability without writing, books and marks arrival once with no customer record', async () => {
    const { store, run } = rig();
    unwrapOk(await run(add));
    unwrapOk(await run(call));
    const before = [...store.entries()];
    const check = unwrapOk(
      await run({ ...seat, queueAction: action.Check, operationId: op(4) }),
    );
    expect(check.available).toBe(true);
    expect([...store.entries()]).toEqual(before);
    const saved = unwrapOk(await run(seat));
    expect(saved.tickets[0]?.ticketState).toBe(state.Seated);
    expect(store.get(visitPath)).toMatchObject({
      startMinutes: 600,
      localDate: day,
      arrivedAtUtcMs: now,
      ownerUserId: null,
      ownerCustomerId: null,
      bookingStatus: BookingStatus.Confirmed,
      contactPhone: null,
      contactEmail: null,
      seats: [
        {
          serviceId: seat.serviceId,
          barberId: seat.barberId,
          guestLabel: '№ 1',
        },
      ],
    });
    const keys = [...store.keys()];
    expect(
      keys.filter((key) => key.startsWith(Collections.Customers + '/')),
    ).toHaveLength(0);
    expect(
      keys.filter((key) => key.startsWith(Collections.BarberBusy + '/')),
    ).toHaveLength(1);
    const after = [...store.entries()];
    expect(unwrapOk(await run(seat))).toEqual(saved);
    expect((await run({ ...seat, operationId: op(5) })).ok).toBe(false);
    expect([...store.entries()]).toEqual(after);
  });
  it('protects another visit from the second ticket even after a successful check', async () => {
    const { store, run } = rig();
    unwrapOk(await run(add));
    unwrapOk(await run(call));
    unwrapOk(await run({ ...add, operationId: op(4) }));
    unwrapOk(await run({ ...call, ticketNumber: 2, operationId: op(5) }));
    const second = { ...seat, ticketNumber: 2, operationId: op(6) };
    const before = await run({
      ...second,
      queueAction: action.Check,
      operationId: op(7),
    });
    expect(unwrapOk(before).available).toBe(true);
    unwrapOk(await run(seat));
    const saved = [...store.entries()];
    expect((await run(second)).ok).toBe(false);
    expect(
      unwrapOk(
        await run({ ...second, queueAction: action.Check, operationId: op(8) }),
      ).available,
    ).toBe(false);
    expect([...store.entries()]).toEqual(saved);
  });
  it('never uses the normal desk out-of-shift override', async () => {
    const { store, run } = rig();
    store.delete(Collections.BarberSchedules + '/' + seat.barberId);
    unwrapOk(await run(add));
    unwrapOk(await run(call));
    expect(
      unwrapOk(await run({ ...seat, queueAction: action.Check })).available,
    ).toBe(false);
    expect((await run(seat)).ok).toBe(false);
    expect(store.has(visitPath)).toBe(false);
  });
});
