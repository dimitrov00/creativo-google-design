import { describe, expect, it } from 'vitest';
import { DepositCall } from '@creativo/domains/booking/components';
import { FIXTURE_IDS } from '@creativo/domains/contracts/testing';
import { Role } from '@creativo/domains/identity/components';
import { decodeManageDeposit } from './deposit.wire';

const auth = { uid: 'owner', token: { roles: [Role.Client] } };
const data = {
  appointmentId: FIXTURE_IDS.appointment,
  operationId: 'operation-deposit-000001',
  revision: 1,
  depositAction: DepositCall.action.Start,
  refundCents: null,
};
describe('deposit command', () => {
  it('derives identity and roles solely from authentication and accepts no payment instructions from the browser', () => {
    expect(decodeManageDeposit({ data }).ok).toBe(false);
    expect(decodeManageDeposit({ auth, data })).toMatchObject({
      ok: true,
      value: {
        callerUserId: auth.uid,
        callerRoles: auth.token.roles,
        input: data,
      },
    });
    for (const patch of [
      { callerUserId: auth.uid },
      { callerRoles: [Role.Admin] },
      { paid: true },
      { amountCents: 100 },
      { currency: 'eur' },
      { sessionId: 'cs_test_x' },
      { checkoutUrl: 'https://example.org' },
      { revision: -1 },
      { appointmentId: 'a/b' },
      { depositAction: 'MARK_PAID' },
      { refundCents: 10 },
      { operationId: 'x' },
      ...[null, 0, -1, 1.1, '1'].map((refundCents) => ({
        depositAction: DepositCall.action.Refund,
        refundCents,
      })),
    ])
      expect(
        decodeManageDeposit({ auth, data: { ...data, ...patch } }).ok,
      ).toBe(false);
    expect(
      decodeManageDeposit({
        auth,
        data: {
          ...data,
          depositAction: DepositCall.action.Refund,
          refundCents: 50,
        },
      }).ok,
    ).toBe(true);
  });
});
