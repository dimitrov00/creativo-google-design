import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RetailCall } from '@creativo/domains/booking/components';
import { cents, locationFixture } from '@creativo/domains/booking/testing';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  Currency,
  Result,
  RetailCode,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { CatalogWording } from '@creativo/features/catalog-browser';
import { GATEWAY_PORTS, ID_PORTS } from '@creativo/infrastructure/ports';
import { RetailStock } from './retail-stock';

const { action } = RetailCall;
const shop = locationFixture();
const scope = { locationId: shop.id, currency: Currency.EUR };
const code = RetailCode.of('BALM');
const operationId = unwrapOk(ClientOperationId.parse('retail-ui-operation-01'));
const receipt = {
  ...scope,
  retailAction: action.Receive,
  code,
  units: 3,
  operationId,
  expectedRevision: 0,
  unitCents: cents(1250),
} as const;

async function open(sales: boolean, inventory: boolean, refunds: boolean) {
  const call = vi.fn(async (_input: RetailCall) =>
    Result.ok({ ...scope, products: [], movements: [], stockRevision: 0 }),
  );
  TestBed.configureTestingModule({
    providers: [
      { provide: CatalogWording, useValue: { text: () => 'Shop' } },
      { provide: TranslocoService, useValue: { getActiveLang: () => 'en' } },
      { provide: GATEWAY_PORTS, useValue: { callableClient: () => call } },
      { provide: ID_PORTS, useValue: { nextId: () => operationId } },
    ],
  });
  TestBed.overrideComponent(RetailStock, {
    set: { template: '', imports: [] },
  });
  const fixture = TestBed.createComponent(RetailStock);
  const stock = fixture.componentInstance;
  for (const [key, value] of Object.entries({
    operator: UserId.of('desk'),
    registers: [{ shop, scope }],
    visits: [],
    sales,
    inventory,
    refunds,
  }))
    fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  await fixture.whenStable();
  const modes = () =>
    stock['filterModes'](
      Object.values(action)
        .filter((id) => id !== action.Inspect)
        .map((id) => ({ id, label: id })),
    ).map((option) => option.id);
  return { fixture, stock, call, modes };
}

afterEach(() => TestBed.resetTestingModule());

describe('Retail stock permissions', () => {
  it('lets a barber receive products without offering payment, return or receipt lookup', async () => {
    const { stock, call, modes } = await open(false, true, false);
    expect(modes()).toEqual([
      action.Receive,
      action.Adjust,
      action.Count,
      action.Levels,
      action.Order,
      action.Deliver,
      action.CancelOrder,
      action.Transfer,
    ]);
    stock['useSale'](operationId);
    stock['switchMode'](action.Sell);
    expect(stock['mode']()).toBe(action.Receive);
    expect(stock['saleId']()).toBe('');
    await stock['send']({
      ...scope,
      operationId,
      retailAction: action.Inspect,
      saleId: operationId,
    });
    expect(call).toHaveBeenCalledTimes(1);
    await stock['send'](receipt);
    expect(call).toHaveBeenLastCalledWith(receipt);
  });

  it('withdraws an open stock confirmation without replaying it on regrant and preserves selling', async () => {
    const { fixture, stock, call, modes } = await open(true, true, false);
    stock['code'].set(code);
    stock['units'].set('3');
    stock['price'].set('12.50');
    stock['ask']();
    expect(stock['question']()?.command).toEqual(receipt);
    fixture.componentRef.setInput('inventory', false);
    fixture.detectChanges();
    expect(modes()).toEqual([action.Sell]);
    expect(stock['mode']()).toBe(action.Sell);
    expect(stock['question']()).toBeNull();
    await stock['send'](receipt);
    fixture.componentRef.setInput('inventory', true);
    fixture.detectChanges();
    stock['confirm']('apply');
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('withdraws a return in progress and refuses a stale return request', async () => {
    const { fixture, stock, call, modes } = await open(true, false, true);
    expect(modes()).toEqual([action.Sell, action.Return]);
    stock['useSale'](operationId);
    expect(stock['mode']()).toBe(action.Return);
    fixture.componentRef.setInput('refunds', false);
    fixture.detectChanges();
    expect(stock['saleId']()).toBe('');
    expect(modes()).toEqual([action.Sell]);
    await stock['send']({
      ...scope,
      retailAction: action.Return,
      code,
      units: 1,
      operationId,
      expectedRevision: 2,
      saleId: unwrapOk(ClientOperationId.parse('retail-ui-sale-id-001')),
    });
    expect(call).toHaveBeenCalledTimes(1);
  });
});
