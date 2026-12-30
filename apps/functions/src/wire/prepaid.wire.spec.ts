import { describe, expect, it } from 'vitest';
import {
  PrepaidAction,
  PrepaidProduct,
  TillAction,
} from '@creativo/domains/booking/components';
import { FIXTURE_IDS as ids } from '@creativo/domains/contracts/testing';
import { Currency } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { decodeManagePrepaid } from './prepaid.wire';

const auth = { uid: 'desk', token: { roles: [Role.Receptionist] } };
const op = 'operation-prepaid-0001';
const sale = {
  prepaidAction: PrepaidAction.Sell,
  customerId: ids.customer,
  operationId: op,
  receipt: 'ABC-001',
  recordedExternally: true,
  prepaidProduct: PrepaidProduct.Gift,
  prepaidServiceId: null,
  prepaidUnits: null,
  prepaidLocationId: ids.location,
  prepaidTender: TillAction.Cash,
  initialValueCents: 500,
  currency: Currency.EUR,
  expiresLocalDate: null,
};
describe('decodeManagePrepaid', () => {
  it('binds the actor and roles exclusively to the authenticated session', () => {
    expect(decodeManagePrepaid({ data: sale }).ok).toBe(false);
    expect(decodeManagePrepaid({ auth, data: sale })).toMatchObject({
      ok: true,
      value: {
        callerUserId: auth.uid,
        callerRoles: auth.token.roles,
        input: sale,
      },
    });
    for (const extra of [
      { callerRoles: [Role.Admin] },
      { code: 'PP-00000000000000000000' },
      { recordedExternally: false },
      { receipt: '1234567890123456' },
      { receipt: 'a@b.test' },
      { initialValueCents: 0 },
      { initialValueCents: 0.1 },
      { prepaidUnits: 1 },
      { expiresLocalDate: 'today' },
      { holderUserId: ids.client },
      { prepaidAction: 'AUTO_RENEW' },
    ]) {
      expect(
        decodeManagePrepaid({ auth, data: { ...sale, ...extra } }).ok,
      ).toBe(false);
    }
  });
  it('restricts lookup to one typed code and appointment, never a customer search', () => {
    const request = {
      prepaidAction: PrepaidAction.Resolve,
      customerId: null,
      operationId: op,
      appointmentId: ids.appointment,
      code: 'PP-01234567890123456789',
    };
    expect(decodeManagePrepaid({ auth, data: request }).ok).toBe(true);
    for (const extra of [
      { appointmentId: null },
      { customerId: ids.customer },
      { code: 'HELD-AAAA' },
      { operationId: null },
    ]) {
      expect(
        decodeManagePrepaid({ auth, data: { ...request, ...extra } }).ok,
      ).toBe(false);
    }
  });
});
