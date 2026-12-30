import { describe, it, expect } from 'vitest';
import {
  RetailCall,
  BookingLifecycle,
  SeatOutcome,
  TillAction,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  seatFixture,
  locationFixture,
} from '@creativo/domains/booking/testing';
import {
  Collections,
  STAFF_PERMISSIONS_DOC,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import { StaffEditError } from '@creativo/domains/booking/errors';
import { StaffPermissions } from '@creativo/domains/team/components';
import { AccessScope } from '@creativo/domains/team/primitives';
import {
  bodyOf,
  memoryStore,
  memoryTxPorts,
  FIXTURE_NOW_UTC_MS as now,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  Currency,
  LocationId,
  RetailCode,
  PriceCents,
  UtcEpochMs,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { manageRetail } from './retail.pipeline';

const { action, reason } = RetailCall;
const op = (id: number) =>
  unwrapOk(ClientOperationId.parse('stock-operation-000' + id));
const callerUserId = UserId.of('desk');
const visit = appointmentFixture({
  lifecycle: BookingLifecycle.complete(now),
  seats: [seatFixture({ outcome: SeatOutcome.worked(now) })],
});
const scope = { locationId: visit.locationId, currency: Currency.EUR };
const other = LocationId.of('other-shop');
const code = RetailCode.of('OIL');
const drawer = [
  Collections.TillShifts,
  scope.locationId,
  Subcollections.TillDrawers,
  scope.currency,
].join('/');
const read = {
  ...scope,
  operationId: op(0),
  retailAction: action.Inspect,
  saleId: null,
} as const;
const receive = {
  ...scope,
  code,
  expectedRevision: 0,
  units: 5,
  retailAction: action.Receive,
  unitCents: unwrapOk(PriceCents.of(1400)),
  operationId: op(1),
} as const;
const sell = {
  ...scope,
  code,
  expectedRevision: 1,
  units: 3,
  retailAction: action.Sell,
  operationId: op(2),
  retailTender: TillAction.Card,
  appointmentId: visit.id,
  visitRevision: visit.revision,
  visitWriteOperationId: visit.writeOperationId,
} as const;
const back = {
  ...scope,
  code,
  expectedRevision: 2,
  units: 1,
  retailAction: action.Return,
  saleId: op(2),
  operationId: op(3),
} as const;
function rig(stored: Role = Role.Receptionist) {
  const store = memoryStore([
    {
      path: [Collections.Users, callerUserId],
      body: bodyOf(
        registeredUserFixture({ id: callerUserId, roles: [stored] }),
      ),
    },
    { path: [Collections.Appointments, visit.id], body: bodyOf(visit) },
    {
      path: [Collections.Locations, visit.locationId],
      body: bodyOf(locationFixture({ id: visit.locationId })),
    },
    {
      path: [Collections.Locations, other],
      body: bodyOf(locationFixture({ id: other })),
    },
  ]);
  const command = manageRetail(memoryTxPorts(store));
  return {
    store,
    run: (input: RetailCall, role: Role = Role.Receptionist) =>
      command({ input, callerUserId, callerRoles: [role] }),
  };
}

describe('Retail stock and external sales', () => {
  it('scopes corrections and returns independently, rechecking personal overrides even on retries', async () => {
    const { run, store } = rig();
    const settings = [Collections.Settings, STAFF_PERMISSIONS_DOC].join('/');
    const member = [settings, Collections.MemberScopes, callerUserId].join('/');
    const forbidden = { ok: false, error: StaffEditError.forbidden() };
    store.set(settings, {
      ...StaffPermissions.UNSET,
      receptionistInventoryScope: AccessScope.None,
      receptionistRefundsScope: AccessScope.None,
    });
    expect(await run(receive)).toEqual(forbidden);
    store.set(member, {
      ...StaffPermissions.UNSET,
      receptionistInventoryScope: AccessScope.All,
    });
    unwrapOk(await run(receive));
    store.delete(member);
    expect(await run(receive)).toEqual(forbidden);
    const sold = unwrapOk(await run(sell));
    const paid = store.get(drawer);
    expect(await run({ ...read, saleId: sell.operationId })).toEqual(forbidden);
    expect(await run(back)).toEqual(forbidden);
    expect(unwrapOk(await run(read))).toEqual(sold);
    expect(store.get(drawer)).toEqual(paid);
    store.set(member, {
      ...StaffPermissions.UNSET,
      receptionistRefundsScope: AccessScope.All,
    });
    expect(unwrapOk(await run(back)).products[0]?.onHand).toBe(3);
    store.set(member, {
      ...StaffPermissions.UNSET,
      receptionistRefundsScope: AccessScope.None,
    });
    expect(await run(back)).toEqual(forbidden);
  });
  it('allows stock-only staff to count goods while withholding payment history, lookup and tills', async () => {
    const { run, store } = rig();
    unwrapOk(await run(receive));
    unwrapOk(await run(sell));
    unwrapOk(await run(back));
    store.set(
      [Collections.Users, callerUserId].join('/'),
      bodyOf(registeredUserFixture({ id: callerUserId, roles: [Role.Barber] })),
    );
    const barber = (input: RetailCall) => run(input, Role.Barber);
    const shelf = unwrapOk(await barber(read));
    expect(shelf.movements.map((m) => m.operationId)).toEqual([
      receive.operationId,
    ]);
    expect(JSON.stringify(shelf)).not.toContain(sell.operationId);
    expect(await barber(sell)).toEqual({
      ok: false,
      error: StaffEditError.forbidden(),
    });
    expect((await barber(back)).ok).toBe(false);
    expect((await barber({ ...read, saleId: sell.operationId })).ok).toBe(
      false,
    );
    const counted = unwrapOk(
      await barber({
        ...scope,
        code,
        units: 2,
        operationId: op(7),
        expectedRevision: 3,
        retailAction: action.Count,
      }),
    );
    expect(counted.products[0]?.onHand).toBe(2);
    expect(counted.movements.map((m) => m.retailAction)).toEqual([
      action.Count,
      action.Receive,
    ]);
    store.set(
      [
        Collections.Settings,
        STAFF_PERMISSIONS_DOC,
        Collections.MemberScopes,
        callerUserId,
      ].join('/'),
      { ...StaffPermissions.UNSET, barberInventoryScope: AccessScope.None },
    );
    expect((await barber(read)).ok).toBe(false);
    expect((await barber(receive)).ok).toBe(false);
  });
  it('preserves levels, prevents double ordering and receives only the outstanding units', async () => {
    const { run, store } = rig();
    unwrapOk(await run(receive));
    const base = { ...scope, code, units: 5 };
    const levels = {
      ...base,
      operationId: op(11),
      expectedRevision: 1,
      retailAction: action.Levels,
      reorderAt: 5,
      units: 10,
    } as const;
    expect((await run({ ...levels, units: 5 })).ok).toBe(false);
    unwrapOk(await run(levels));
    const order = {
      ...base,
      operationId: op(12),
      expectedRevision: 2,
      retailAction: action.Order,
    } as const;
    const opened = unwrapOk(await run(order));
    expect(unwrapOk(await run(order))).toEqual(opened);
    expect(RetailCall.decode(opened).ok).toBe(true);
    expect(opened.products[0]).toMatchObject({
      onHand: 5,
      onOrder: 5,
      orderId: op(12),
    });
    expect(
      (await run({ ...order, operationId: op(13), expectedRevision: 3 })).ok,
    ).toBe(false);
    expect(
      (await run({ ...receive, operationId: op(13), expectedRevision: 3 })).ok,
    ).toBe(false);
    expect(
      (
        await run({
          ...base,
          units: 99995,
          operationId: op(19),
          retailAction: action.Count,
          expectedRevision: 3,
        })
      ).ok,
    ).toBe(false);
    const delivery = {
      ...base,
      units: 2,
      orderId: op(12),
      operationId: op(13),
      expectedRevision: 3,
      retailAction: action.Deliver,
    } as const;
    expect((await run({ ...delivery, units: 6 })).ok).toBe(false);
    expect((await run({ ...delivery, orderId: op(14) })).ok).toBe(false);
    const part = unwrapOk(await run(delivery));
    expect(unwrapOk(await run(delivery))).toEqual(part);
    expect(part.products[0]).toMatchObject({
      onHand: 7,
      onOrder: 3,
      reorderAt: 5,
      targetUnits: 10,
    });
    const cancel = {
      ...delivery,
      operationId: op(14),
      expectedRevision: 4,
      retailAction: action.CancelOrder,
    } as const;
    expect((await run(cancel)).ok).toBe(false);
    const cancelled = unwrapOk(await run({ ...cancel, units: 3 }));
    expect(cancelled.products[0]).toMatchObject({
      onHand: 7,
      onOrder: 0,
      orderId: null,
    });
    expect(cancelled.movements[0]).toMatchObject({
      orderId: op(12),
      stockReason: reason.CancelOrder,
    });
    expect(RetailCall.decode(cancelled).ok).toBe(true);
    expect(store.has(drawer)).toBe(false);
  });
  it('pairs transfer references and keeps stock, open orders and selling prices local', async () => {
    const { run, store } = rig();
    unwrapOk(await run(receive));
    const move = {
      ...scope,
      code,
      units: 3,
      operationId: op(21),
      retailAction: action.Transfer,
      destinationId: other,
      expectedRevision: 1,
    } as const;
    expect((await run({ ...move, destinationId: scope.locationId })).ok).toBe(
      false,
    );
    expect(
      (await run({ ...move, destinationId: LocationId.of('missing') })).ok,
    ).toBe(false);
    expect((await run({ ...move, units: 6 })).ok).toBe(false);
    expect((await run(move, Role.Barber)).ok).toBe(false);
    const sent = unwrapOk(await run(move));
    expect(unwrapOk(await run(move))).toEqual(sent);
    expect(sent.products[0]?.onHand).toBe(2);
    expect(sent.movements[0]).toMatchObject({
      stockReason: reason.Outgoing,
      otherLocationId: other,
    });
    const incoming = unwrapOk(await run({ ...read, locationId: other }));
    expect(incoming.products[0]).toMatchObject({ onHand: 3, unitCents: 1400 });
    expect(incoming.movements[0]).toMatchObject({
      operationId: move.operationId,
      stockReason: reason.Incoming,
      otherLocationId: scope.locationId,
    });
    expect(RetailCall.decode(incoming).ok).toBe(true);
    unwrapOk(
      await run({
        ...receive,
        locationId: other,
        expectedRevision: 1,
        unitCents: unwrapOk(PriceCents.of(2200)),
        operationId: op(22),
      }),
    );
    unwrapOk(
      await run({
        ...scope,
        locationId: other,
        code,
        units: 2,
        retailAction: action.Order,
        operationId: op(23),
        expectedRevision: 2,
      }),
    );
    unwrapOk(
      await run({
        ...move,
        operationId: op(24),
        units: 1,
        expectedRevision: 2,
      }),
    );
    const current = unwrapOk(await run({ ...read, locationId: other }));
    expect(current.products[0]).toMatchObject({
      onHand: 9,
      unitCents: 2200,
      onOrder: 2,
      orderId: op(23),
    });
    expect(store.has(drawer)).toBe(false);
  });
  it('refuses reserved movement and receipt paths before starting work', () => {
    const reserved = '__operation_id__';
    expect(RetailCall.accepts({ ...receive, operationId: reserved })).toBe(
      false,
    );
    expect(RetailCall.accepts({ ...read, saleId: reserved })).toBe(false);
    expect(RetailCall.accepts({ ...back, saleId: reserved })).toBe(false);
  });
  it('finds and returns a sale older than the bounded movement history', async () => {
    const { run } = rig();
    unwrapOk(await run(receive));
    const sold = unwrapOk(await run(sell));
    for (let i = 0; i < RetailCall.recent; i++) {
      unwrapOk(
        await run({
          ...scope,
          code,
          units: 2,
          retailAction: action.Count,
          operationId: op(100 + i),
          expectedRevision: 2 + i,
        }),
      );
    }
    const current = unwrapOk(await run(read));
    expect(current.movements).toHaveLength(RetailCall.recent);
    expect(
      current.movements.some((row) => row.operationId === sell.operationId),
    ).toBe(false);
    const found = unwrapOk(await run({ ...read, saleId: sell.operationId }));
    expect(found.movements).toEqual([sold.movements[0]]);
    const returned = unwrapOk(
      await run({ ...back, expectedRevision: found.stockRevision }),
    );
    expect(returned.products[0]?.onHand).toBe(3);
  });
  it('rolls back stock and the return counter when the drawer just closed', async () => {
    const { store, run } = rig();
    unwrapOk(await run(receive));
    const sold = unwrapOk(await run(sell));
    const original = store.get(drawer);
    if (!original) throw new Error('Missing test drawer');
    store.set(drawer, {
      ...original,
      openedAtUtcMs: UtcEpochMs.plusMs(now, 1),
    });
    expect((await run(back)).ok).toBe(false);
    expect(unwrapOk(await run(read))).toEqual(sold);
    store.set(drawer, original);
    const returned = unwrapOk(await run({ ...back, units: 3 }));
    expect(returned.products[0]?.onHand).toBe(5);
  });
  it('checks both role sources and rejects a stale visit, stale shelf and different shop', async () => {
    expect((await rig(Role.Barber).run(read)).ok).toBe(false);
    const { run } = rig();
    expect((await run(read, Role.Barber)).ok).toBe(false);
    unwrapOk(await run(receive));
    expect((await run({ ...sell, visitRevision: 42 })).ok).toBe(false);
    expect((await run({ ...sell, expectedRevision: 0 })).ok).toBe(false);
    expect((await run({ ...sell, units: 6 })).ok).toBe(false);
    expect(
      unwrapOk(await run({ ...read, locationId: other })).products,
    ).toEqual([]);
    unwrapOk(await run({ ...receive, locationId: other }));
    expect((await run({ ...sell, locationId: other })).ok).toBe(false);
    expect(unwrapOk(await run(read)).products[0]?.onHand).toBe(5);
  });
  it('only registers active locations and tradable currency', async () => {
    const { store, run } = rig();
    expect((await run({ ...receive, currency: Currency.BGN })).ok).toBe(false);
    store.set(
      Collections.Locations + '/' + scope.locationId,
      bodyOf(
        locationFixture({
          id: scope.locationId,
          locationStatus: LocationStatus.Hidden,
        }),
      ),
    );
    expect((await run(receive)).ok).toBe(false);
    expect(store.has(drawer)).toBe(false);
  });
  it('records a sale exactly once and preserves the original price and tender for partial returns', async () => {
    const { store, run } = rig();
    unwrapOk(await run(receive));
    const sold = unwrapOk(await run(sell));
    const movements = [
      Collections.TillShifts,
      scope.locationId,
      Subcollections.RetailStock,
      scope.currency,
      Subcollections.RetailMovements,
    ].join('/');
    expect(store.get(movements + '/' + receive.operationId)).toHaveProperty(
      'drawerRevision',
      null,
    );
    expect(store.get(movements + '/' + sell.operationId)).toHaveProperty(
      'drawerRevision',
      1,
    );
    expect(sold.movements[0]).not.toHaveProperty('drawerRevision');
    expect(sold.products[0]?.onHand).toBe(2);
    expect(unwrapOk(await run(sell))).toEqual(sold);
    expect(store.get(drawer)).toMatchObject({
      cashCents: 0,
      cardCents: 4200,
      revision: 1,
      changes: 1,
    });
    expect((await run({ ...sell, units: 1 })).ok).toBe(false);
    expect(RetailCall.decode(sold).ok).toBe(true);
    expect(unwrapOk(await run(back)).products[0]?.onHand).toBe(3);
    expect(unwrapOk(await run(back)).products[0]?.onHand).toBe(3);
    expect(store.get(drawer)).toMatchObject({
      cashCents: 0,
      cardCents: 2800,
      revision: 2,
      changes: 2,
    });
    expect(
      unwrapOk(await run({ ...read, saleId: sell.operationId })).movements,
    ).toEqual([sold.movements[0]]);
    expect((await run({ ...read, saleId: back.operationId })).ok).toBe(false);
    expect(
      (
        await run({
          ...back,
          units: 3,
          expectedRevision: 3,
          operationId: op(4),
        })
      ).ok,
    ).toBe(false);
    unwrapOk(
      await run({
        ...receive,
        units: 1,
        expectedRevision: 3,
        operationId: op(4),
        unitCents: unwrapOk(PriceCents.of(1900)),
      }),
    );
    const restored = unwrapOk(
      await run({ ...back, units: 2, expectedRevision: 4, operationId: op(5) }),
    );
    expect(restored.products[0]).toMatchObject({ onHand: 6, unitCents: 1900 });
    expect(restored.movements[0]).toMatchObject({
      before: 4,
      after: 6,
      unitCents: 1400,
    });
    expect(unwrapOk(await run(sell))).toEqual(restored);
    expect(store.get(drawer)).toMatchObject({
      cashCents: 0,
      cardCents: 0,
      revision: 3,
      changes: 3,
    });
    expect(
      (await run({ ...back, expectedRevision: 5, operationId: op(6) })).ok,
    ).toBe(false);
    expect(store.get(Collections.Appointments + '/' + visit.id)).toEqual(
      bodyOf(visit),
    );
    expect(
      [...store.keys()].some((key) =>
        key.startsWith(Collections.TillRecords + '/'),
      ),
    ).toBe(false);
    for (const [key, value] of store) {
      if (!key.startsWith(Collections.TillShifts + '/')) continue;
      expect(value).not.toHaveProperty('appointmentId');
      expect(value).not.toHaveProperty('recordedBy');
    }
    expect(JSON.stringify(restored)).not.toContain('intentDigest');
  });
  it('refuses a second tender on replay and keeps mixed tender balances independent', async () => {
    const { store, run } = rig();
    unwrapOk(await run(receive));
    unwrapOk(await run(sell));
    expect((await run({ ...sell, retailTender: TillAction.Cash })).ok).toBe(
      false,
    );
    unwrapOk(
      await run({
        ...sell,
        operationId: op(4),
        expectedRevision: 2,
        units: 1,
        retailTender: TillAction.Cash,
      }),
    );
    unwrapOk(await run({ ...back, expectedRevision: 3 }));
    expect(store.get(drawer)).toMatchObject({
      cashCents: 1400,
      cardCents: 2800,
      revision: 3,
    });
    expect(RetailCall.accepts({ ...back, retailTender: TillAction.Cash })).toBe(
      false,
    );
    expect(RetailCall.accepts({ ...sell, retailTender: 'OTHER' })).toBe(false);
  });
  it('requires a correction reason and records a zero count as a physical check', async () => {
    const { run } = rig();
    unwrapOk(await run(receive));
    const change = {
      ...scope,
      code,
      units: -2,
      operationId: op(7),
      retailAction: action.Adjust,
      stockReason: reason.Damage,
      expectedRevision: 1,
    } as const;
    expect(unwrapOk(await run(change)).products[0]?.onHand).toBe(3);
    expect(
      (
        await run({
          ...change,
          operationId: op(8),
          units: -4,
          expectedRevision: 2,
        })
      ).ok,
    ).toBe(false);
    const counted = unwrapOk(
      await run({
        ...scope,
        code,
        units: 0,
        operationId: op(8),
        retailAction: action.Count,
        expectedRevision: 2,
      }),
    );
    expect(counted.movements[0]).toMatchObject({
      before: 3,
      after: 0,
      stockReason: reason.Count,
    });
    expect(counted.products[0]?.onHand).toBe(0);
  });
});
