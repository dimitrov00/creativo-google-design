import { afterEach, describe, expect, it } from 'vitest';
import {
  RetailCall,
  TillAction,
  TillShift,
} from '@creativo/domains/booking/components';
import { cents } from '@creativo/domains/booking/testing';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  Currency,
  LocationId,
  RetailCode,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { registerRecovery } from './register-recovery';

const owner = UserId.of('operator');
const scope = { locationId: LocationId.of('north'), currency: Currency.EUR };
const transfer = {
  ...scope,
  retailAction: RetailCall.action.Transfer,
  code: RetailCode.of('OIL'),
  units: 2,
  destinationId: LocationId.of('south'),
  expectedRevision: 4,
  operationId: unwrapOk(ClientOperationId.parse('stock-012345678901')),
} as const;
const cash = {
  ...scope,
  tillAction: TillAction.Move,
  cashReason: TillShift.movement.Float,
  revision: 0,
  amountCents: cents(2000),
  operationId: unwrapOk(ClientOperationId.parse('float-012345678901')),
} as const;

describe('register recovery', () => {
  afterEach(() => sessionStorage.clear());
  it('isolates cash and transfers by operator and shop and ignores late replies', () => {
    const first = registerRecovery(document, owner, scope);
    first.remember(cash);
    first.remember(transfer);
    const reopened = registerRecovery(document, owner, scope);
    expect(reopened.cash()).toEqual(cash);
    expect(reopened.transfer()).toEqual(transfer);
    expect(
      registerRecovery(document, UserId.of('other'), scope).cash(),
    ).toBeNull();
    expect(
      registerRecovery(document, owner, {
        ...scope,
        locationId: transfer.destinationId,
      }).transfer(),
    ).toBeNull();
    const next = {
      ...cash,
      operationId: unwrapOk(ClientOperationId.parse('float-012345678902')),
    };
    reopened.remember(next);
    first.resolve(cash);
    expect(reopened.cash()).toEqual(next);
    reopened.resolve(next);
    reopened.resolve(transfer);
    expect(sessionStorage.length).toBe(0);
  });

  it('rejects damaged data and commands for a different location', () => {
    const register = registerRecovery(document, owner, scope);
    register.remember(transfer);
    const key = sessionStorage.key(0);
    if (!key) throw new Error('Expected the transfer to be saved');
    for (const raw of [
      '{',
      JSON.stringify(cash),
      JSON.stringify({ ...transfer, locationId: 'west' }),
    ]) {
      sessionStorage.setItem(key, raw);
      expect(register.transfer()).toBeNull();
    }
  });

  it('survives a remount when storage is denied', () => {
    const doc = document.implementation.createHTMLDocument();
    registerRecovery(doc, owner, scope).remember(cash);
    const remount = registerRecovery(doc, owner, scope);
    expect(remount.cash()).toEqual(cash);
    remount.resolve(cash);
    expect(remount.cash()).toBeNull();
  });
});
