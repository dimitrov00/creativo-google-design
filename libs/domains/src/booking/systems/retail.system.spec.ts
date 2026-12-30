import { describe, it, expect } from 'vitest';
import { RetailCall } from '@creativo/domains/booking/components';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS as now,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  Currency,
  RetailCode,
  PriceCents,
} from '@creativo/domains/foundation/primitives';
import { RetailSystem } from './retail.system';
import { Role, Roles } from '@creativo/domains/identity/components';
import { StaffCapability } from '@creativo/domains/team/primitives';
const { action, reason } = RetailCall;
const receive = {
  locationId: FIXTURE_IDS.location,
  currency: Currency.EUR,
  code: RetailCode.of('WAX-1'),
  operationId: unwrapOk(ClientOperationId.parse('product-operation-000001')),
  expectedRevision: 0,
  retailAction: action.Receive,
  units: 10,
  unitCents: unwrapOk(PriceCents.of(1200)),
} as const;
const start = RetailSystem.empty(receive);

describe('Retail counts', () => {
  it('distinguishes shop stock from sales and payment returns for every command', () => {
    const roles = deepFreeze([Role.Barber]);
    expect(Roles.stockOnly(roles)).toBe(true);
    expect(Roles.stockOnly(roles)).toBe(true);
    expect(Roles.stockOnly([Role.Barber, Role.Sysadmin])).toBe(false);
    expect(Roles.stockOnly([Role.Barber, Role.Receptionist])).toBe(false);
    expect(Roles.stockOnly([Role.ContentManager])).toBe(false);
    expect(RetailSystem.capability(action.Inspect)).toBeNull();
    expect(RetailSystem.capability(action.Inspect, false, true)).toBe(
      StaffCapability.Inventory,
    );
    expect(RetailSystem.capability(action.Inspect, true)).toBe(
      StaffCapability.Refunds,
    );
    expect(RetailSystem.capability(action.Sell)).toBeNull();
    expect(RetailSystem.capability(action.Return)).toBe(
      StaffCapability.Refunds,
    );
    for (const id of [
      action.Receive,
      action.Adjust,
      action.Count,
      action.Transfer,
      action.Order,
      action.Levels,
      action.Deliver,
      action.CancelOrder,
    ]) {
      expect(RetailSystem.capability(id)).toBe(StaffCapability.Inventory);
    }
  });
  it('issues a deterministic inventory movement and preserves both frozen inputs', () => {
    const apply = () =>
      RetailSystem.decide(
        deepFreeze(start),
        deepFreeze(receive),
        null,
        null,
        0,
        now,
      );
    expect(apply()).toEqual(apply());
    expect(apply()).toMatchObject({
      stock: { products: [{ onHand: 10 }], stockRevision: 1 },
      movement: { before: 0, after: 10, stockReason: reason.Supply },
    });
    expect(start.products).toEqual([]);
    expect(Object.keys(receive)).toHaveLength(8);
  });
  it('suggests the target gap at the threshold and never reorders open orders', () => {
    const product = deepFreeze({
      code: receive.code,
      onHand: 3,
      unitCents: receive.unitCents,
      reorderAt: 3,
      targetUnits: 8,
      onOrder: 0,
      orderId: null,
    });
    const products = deepFreeze([product, { ...product, onHand: 4 }]);
    const once = RetailSystem.replenishment(products);
    expect(once).toEqual([{ ...product, suggested: 5 }]);
    expect(RetailSystem.replenishment(products)).toEqual(once);
    expect(
      RetailSystem.suggested({
        ...product,
        onOrder: 2,
        orderId: receive.operationId,
      }),
    ).toBe(0);
    expect(
      RetailSystem.suggested({
        ...product,
        onHand: 0,
        reorderAt: 0,
        targetUnits: 0,
      }),
    ).toBe(0);
    expect(
      RetailCall.stock({ ...start, products: [{ ...product, onOrder: 1 }] }),
    ).toBe(false);
    expect(
      RetailCall.stock({
        ...start,
        products: [{ ...product, targetUnits: 3 }],
      }),
    ).toBe(false);
    expect(RetailCall.stock({ ...start, products: [product] })).toBe(true);
  });
  it('refuses decimal units, negative receipts, missing reasons and unbounded product codes', () => {
    for (const units of [0, -1, 0.5, NaN, Infinity, 100000])
      expect(RetailCall.accepts({ ...receive, units })).toBe(false);
    expect(RetailCall.accepts({ ...receive, code: 'free text' })).toBe(false);
    expect(RetailCall.accepts({ ...receive, code: 'X'.repeat(33) })).toBe(
      false,
    );
    const { unitCents: _price, ...base } = receive;
    expect(RetailCall.accepts({ ...base, retailAction: action.Adjust })).toBe(
      false,
    );
    expect(
      RetailCall.accepts({
        ...base,
        retailAction: action.Adjust,
        stockReason: reason.Loss,
      }),
    ).toBe(false);
    expect(
      RetailCall.accepts({
        ...base,
        retailAction: action.Adjust,
        units: -2,
        stockReason: reason.Loss,
      }),
    ).toBe(true);
    expect(
      RetailCall.accepts({ ...base, retailAction: action.Count, units: 0 }),
    ).toBe(true);
    expect(
      RetailCall.accepts({ ...base, retailAction: action.Count, units: -1 }),
    ).toBe(false);
  });
});
