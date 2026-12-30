import { describe, expect, it } from 'vitest';
import { DepositCall as Call } from './deposit-call.data';

describe('deposit response boundary', () => {
  it('admits only a hosted open checkout, no lookalike or simulator redirect', () => {
    const raw = {
      depositState: Call.state.Open,
      revision: 1,
      amountCents: 100,
      paidCents: 0,
      refundedCents: 0,
      refundableCents: 0,
      dueCents: 500,
      simulated: false,
      fullRefundOnly: false,
      canStart: false,
      canRefund: false,
      canAbandon: true,
      checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_example#123',
    };
    expect(Call.decode(raw).ok).toBe(true);
    for (const patch of [
      { checkoutUrl: 'https://checkout.stripe.com@example.org/card' },
      { checkoutUrl: 'http://checkout.stripe.com/a' },
      { checkoutUrl: 'https://checkout.stripe.com.demo/a' },
      { simulated: true },
      { depositState: Call.state.Paid },
      { refundableCents: 1 },
      { refundedCents: 1 },
      { paidCents: 101 },
      { revision: -1 },
      { sessionId: 'secret' },
    ])
      expect(Call.decode({ ...raw, ...patch }).ok).toBe(false);
    expect(Call.decode(null).ok).toBe(false);
  });
});
