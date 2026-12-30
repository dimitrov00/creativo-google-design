import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  DepositCall,
  DepositProvider,
  SeatOutcome,
  TillAction,
  TillShift,
  type TillCall,
} from '@creativo/domains/booking/components';
import type { DepositRecord } from '@creativo/domains/booking/entities';
import { DepositSystem, TillSystem } from '@creativo/domains/booking/systems';
import {
  appointmentFixture,
  cents,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  bodyOf,
  FIXTURE_NOW_UTC_MS as now,
  memoryStore,
  memoryTxPorts,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  CustomerId,
  OperationId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { reviewTill } from './review-till.pipeline';

const callerUserId = UserId.of('desk');
const visit = appointmentFixture({
  lifecycle: BookingLifecycle.complete(now),
  seats: [seatFixture({ outcome: SeatOutcome.worked(now) })],
});
const op = (number: number) =>
  unwrapOk(ClientOperationId.parse('operation-till-000' + number));
const sale = {
  ...TillSystem.price(visit)!,
  tillAction: TillAction.Card,
  previousId: null,
  operationId: op(1),
};
function rig(stored: Role = Role.Receptionist) {
  const store = memoryStore([
    {
      path: [Collections.Locations, visit.locationId],
      body: bodyOf(locationFixture({ id: visit.locationId })),
    },
    { path: [Collections.Appointments, visit.id], body: bodyOf(visit) },
    {
      path: [Collections.Users, callerUserId],
      body: bodyOf(
        registeredUserFixture({ id: callerUserId, roles: [stored] }),
      ),
    },
  ]);
  const run = reviewTill(memoryTxPorts(store));
  return (input: TillCall, claimed: Role = Role.Receptionist) =>
    run({ input, callerUserId, callerRoles: [claimed] });
}

describe('reviewTill', () => {
  it('enforces access and the latest drawer revision for cash separate from tender', async () => {
    const run = rig();
    const opening: TillCall.Move = {
      tillAction: TillAction.Move,
      locationId: sale.locationId,
      currency: sale.currency,
      operationId: op(8),
      revision: 0,
      cashReason: TillShift.movement.Float,
      amountCents: cents(1000),
    };
    expect((await run(opening, Role.Barber)).ok).toBe(false);
    expect((await rig(Role.Barber)(opening)).ok).toBe(false);
    const start = unwrapOk(await run(opening));
    expect(start.shift).toMatchObject({
      cashCents: 0,
      revision: 1,
      cashMovements: [{ recordedBy: callerUserId, amountCents: 1000 }],
    });
    expect(unwrapOk(await run(opening))).toEqual(start);
    expect((await run({ ...opening, amountCents: cents(3000) })).ok).toBe(
      false,
    );
    const expense = {
      ...opening,
      cashReason: TillShift.movement.Expense,
      operationId: op(9),
      amountCents: cents(110),
    };
    expect((await run(expense)).ok).toBe(false);
    const paid = unwrapOk(await run({ ...expense, revision: 1 }));
    expect(paid.shift).toMatchObject({
      changes: 2,
      cashCents: 0,
      cardCents: 0,
    });
    expect(unwrapOk(await run(opening))).toEqual(paid);
    expect(
      (await run({ ...opening, locationId: locationFixture().id, revision: 2 }))
        .ok,
    ).toBe(false);
  });

  it('holds unresolved or mismatched deposits and invalidates a quote after a partial refund', async () => {
    const worked = appointmentFixture({
      seats: [
        {
          ...seatFixture({ outcome: SeatOutcome.worked(now) }),
          priceCents: cents(1000),
        },
      ],
      lifecycle: BookingLifecycle.complete(now),
    });
    const terms = DepositSystem.quote(worked);
    if (!terms) throw new Error('Expected an eligible account');
    const deposit: DepositRecord = {
      ...terms,
      id: worked.id,
      depositProvider: DepositProvider.Simulator,
      revision: 1,
      sessionId: OperationId.of('private-session'),
      attemptId: op(11),
      depositState: DepositCall.state.Paid,
      paidCents: terms.amountCents,
      refundedCents: cents(0),
      refundTargetCents: cents(0),
      expiresAtUtcMs: UtcEpochMs.plusMs(worked.utcEpochMs, -1000),
      paidAtUtcMs: UtcEpochMs.plusMs(worked.utcEpochMs, -2000),
      updatedAtUtcMs: now,
      pendingAction: null,
      requestId: op(12),
      requestedAction: DepositCall.action.Pay,
      requestedBy: worked.ownerUserId,
      requestedRefundCents: null,
    };
    const store = memoryStore([
      { path: [Collections.Appointments, worked.id], body: bodyOf(worked) },
      {
        path: [Collections.Users, callerUserId],
        body: bodyOf(
          registeredUserFixture({
            id: callerUserId,
            roles: [Role.Receptionist],
          }),
        ),
      },
    ]);
    const path = Collections.Deposits + '/' + worked.id;
    const command = reviewTill(memoryTxPorts(store));
    const run = (input: TillCall) =>
      command({ input, callerUserId, callerRoles: [Role.Receptionist] });
    const inspect = {
      tillAction: TillAction.Check,
      appointmentIds: [worked.id],
      operationId: op(20),
    } as const;
    const full = { ...sale, ...TillSystem.price(worked)! };
    for (const mismatch of [
      { holderCustomerId: CustomerId.of('other') },
      { pendingAction: DepositCall.action.Refund },
      { depositState: DepositCall.state.Disputed },
      { paidAtUtcMs: worked.utcEpochMs },
    ]) {
      store.set(path, bodyOf({ ...deposit, ...mismatch }));
      expect(unwrapOk(await run(inspect)).credits[0]?.depositCents).toBeNull();
      expect((await run(full)).ok).toBe(false);
    }
    store.set(path, bodyOf(deposit));
    const quoted = unwrapOk(await run(inspect));
    expect(quoted.credits[0]?.depositCents).toBe(200);
    expect((await run(full)).ok).toBe(false);
    const remaining = {
      ...full,
      balanceDueCents: cents(800),
      depositCents: cents(200),
    };
    store.set(
      path,
      bodyOf({
        ...deposit,
        depositState: DepositCall.state.PartiallyRefunded,
        refundedCents: cents(100),
      }),
    );
    expect((await run(remaining)).ok).toBe(false);
    const updated = {
      ...full,
      balanceDueCents: cents(900),
      depositCents: cents(100),
    };
    const receipt = unwrapOk(await run(updated));
    expect(unwrapOk(await run(updated))).toEqual(receipt);
    expect(receipt.entries[0]).toMatchObject({
      balanceDueCents: 900,
      depositCents: 100,
    });
    expect(unwrapOk(await run(inspect))).toEqual(receipt);
    expect(JSON.stringify(receipt)).not.toContain('private-session');
    expect(JSON.stringify(receipt)).not.toContain(deposit.holderCustomerId);
  });

  it('reads the immutable chain newest first across a correction, with same-time events and fresh role checks', async () => {
    const run = rig();
    const history: TillCall.History = {
      tillAction: TillAction.History,
      appointmentId: visit.id,
      operationId: op(8),
    };
    expect(unwrapOk(await run(history)).entries).toEqual([]);
    expect((await run(history, Role.Barber)).ok).toBe(false);
    expect((await rig(Role.Sysadmin)(history)).ok).toBe(false);
    unwrapOk(await run(sale));
    unwrapOk(
      await run({
        ...sale,
        tillAction: TillAction.WrongTender,
        previousId: op(1),
        operationId: op(6),
      }),
    );
    unwrapOk(
      await run({
        ...sale,
        tillAction: TillAction.Cash,
        previousId: op(6),
        operationId: op(3),
      }),
    );
    const trail = unwrapOk(await run(history)).entries;
    expect(trail.map((entry) => entry.tillAction)).toEqual([
      TillAction.Cash,
      TillAction.WrongTender,
      TillAction.Card,
    ]);
    expect(trail.map((entry) => entry.operationId)).toEqual([
      op(3),
      op(6),
      op(1),
    ]);
    const events = trail.map((entry) => ({ ...entry, id: entry.operationId }));
    const head = trail.at(0)!;
    expect(TillSystem.history(visit.id, head, events.slice(0, 2))).toBeNull();
    expect(
      TillSystem.history(visit.id, head, [...events, ...events]),
    ).toBeNull();
    expect(
      TillSystem.history(
        visit.id,
        head,
        events.map((event) => ({ ...event, id: op(9) })),
      ),
    ).toBeNull();
  });

  it('rechecks both role sources, including when reading', async () => {
    expect((await rig(Role.Admin)(sale, Role.Admin)).ok).toBe(true);
    expect((await rig(Role.Sysadmin)(sale, Role.Sysadmin)).ok).toBe(false);
    expect((await rig()(sale, Role.Sysadmin)).ok).toBe(false);
    expect((await rig(Role.Sysadmin)(sale)).ok).toBe(false);
    expect((await rig()(sale, Role.Barber)).ok).toBe(false);
    expect((await rig(Role.Barber)(sale)).ok).toBe(false);
    expect(
      (
        await rig(Role.Barber)({
          tillAction: TillAction.Check,
          appointmentIds: [visit.id],
          operationId: op(0),
        })
      ).ok,
    ).toBe(false);
  });

  it('replays a committed operation, refuses competing desks and restores unpaid once', async () => {
    const run = rig();
    const check = () =>
      run({
        tillAction: TillAction.Check,
        appointmentIds: [visit.id],
        operationId: op(0),
      });
    expect(unwrapOk(await check()).entries).toEqual([]);
    const saved = unwrapOk(await run(sale));
    expect(unwrapOk(await run(sale))).toEqual(saved);
    expect((await run({ ...sale, previousId: op(8) })).ok).toBe(false);
    expect((await run({ ...sale, tipsCents: cents(101) })).ok).toBe(false);
    expect((await run({ ...sale, discountCents: cents(101) })).ok).toBe(false);
    expect((await run({ ...sale, tillAction: TillAction.Cash })).ok).toBe(
      false,
    );
    expect(unwrapOk(await check())).toEqual(saved);
    expect((await run({ ...sale, operationId: op(2) })).ok).toBe(false);
    const undo = {
      ...sale,
      tillAction: TillAction.WrongTender,
      previousId: op(1),
      operationId: op(3),
    };
    const reversed = unwrapOk(await run(undo));
    expect(unwrapOk(await run(undo))).toEqual(reversed);
    expect((await run({ ...undo, operationId: op(4) })).ok).toBe(false);
    expect((await run(sale)).ok).toBe(false);
    expect(
      unwrapOk(
        await run({
          ...sale,
          previousId: op(3),
          operationId: op(5),
          tillAction: TillAction.Cash,
        }),
      ).entries[0]?.tillAction,
    ).toBe(TillAction.Cash);
  });
});
