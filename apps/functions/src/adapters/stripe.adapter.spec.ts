import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Stripe from 'stripe';
import type { Firestore } from 'firebase-admin/firestore';
import {
  DepositProvider as Provider,
  DepositProviderState as State,
  DepositSimulation as Action,
  type DepositCheckout,
  type DepositLookup,
} from '@creativo/domains/booking/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  Currency,
  OperationId,
  PriceCents,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { createProjectionFirestore } from '../test-support/fake-projection-firestore';
import { makeDepositProvider, verifyStripeWebhook } from './stripe.adapter';

const stamp = 1_800_000_000;
const amount = (raw: number) => unwrapOk(PriceCents.of(raw));
const checkout: DepositCheckout = {
  attemptId: unwrapOk(ClientOperationId.parse('deposit-test-001234567')),
  amountCents: amount(500),
  currency: Currency.EUR,
  expiresAtUtcMs: unwrapOk(UtcEpochMs.of((stamp + 3600) * 1000)),
};
const lookup: DepositLookup = {
  ...checkout,
  depositProvider: Provider.StripeTest,
  sessionId: OperationId.of('cs_test_abc123'),
};
const metadata = {
  creativoAttempt: checkout.attemptId,
  creativoExpires: String(checkout.expiresAtUtcMs),
};
const open = {
  id: lookup.sessionId,
  object: 'checkout.session',
  metadata,
  client_reference_id: checkout.attemptId,
  mode: 'payment',
  currency: 'eur',
  amount_total: 500,
  expires_at: stamp + 3600,
  livemode: false,
  status: 'open',
  payment_status: 'unpaid',
  payment_intent: null,
  url: 'https://checkout.stripe.com/c/pay/' + lookup.sessionId + '#fixture',
} satisfies Partial<Stripe.Checkout.Session>;
const charge = {
  id: 'ch_abc123',
  object: 'charge',
  payment_intent: 'pi_abc123',
  livemode: false,
  paid: true,
  captured: true,
  amount: 500,
  amount_captured: 500,
  amount_refunded: 0,
  status: 'succeeded',
  currency: 'eur',
  created: stamp,
  disputed: false,
} satisfies Partial<Stripe.Charge>;
const intent = {
  id: 'pi_abc123',
  object: 'payment_intent',
  livemode: false,
  amount: 500,
  amount_received: 500,
  currency: 'eur',
  status: 'succeeded',
  metadata,
} satisfies Partial<Stripe.PaymentIntent>;
const paid = {
  ...open,
  status: 'complete',
  payment_status: 'paid',
  url: null,
  payment_intent: { ...intent, latest_charge: charge },
};
const secret = 'whsec_' + 'webhook'.repeat(5);
const key = 'sk_test_' + 'dummy'.repeat(6);
const returnBase = 'http://127.0.0.1:4200';
function sandbox() {
  vi.stubEnv('DEPOSIT_PROVIDER', Provider.StripeTest);
  vi.stubEnv('STRIPE_TEST_SECRET_KEY', key);
  vi.stubEnv('STRIPE_TEST_WEBHOOK_SECRET', secret);
  vi.stubEnv('DEPOSIT_RETURN_BASE', returnBase);
}
function signed(data: unknown, at = stamp) {
  const payload = JSON.stringify(data);
  return {
    raw: Buffer.from(payload),
    signature: Stripe.webhooks.generateTestHeaderString({
      payload,
      secret,
      timestamp: at,
    }),
  };
}
const notice = {
  id: 'evt_fixture1',
  object: 'event',
  livemode: false,
  type: 'checkout.session.completed',
  data: { object: paid },
};
const db = () => createProjectionFirestore().db as unknown as Firestore;
function configured(instance: Firestore) {
  const provider = makeDepositProvider(instance);
  if (!provider) throw new Error('Expected the local test provider');
  return provider;
}
const list = (data: readonly unknown[]) => ({
  object: 'list',
  has_more: false,
  data,
});
const reversal = (
  id: string,
  status: string,
  amount: number,
  metadata: Stripe.Metadata = {},
) =>
  ({
    id,
    object: 'refund',
    metadata,
    status,
    amount,
    currency: 'eur',
    payment_intent: intent.id,
    charge: charge.id,
  }) satisfies Partial<Stripe.Refund>;
const dispute = (status: Stripe.Dispute.Status) =>
  ({
    object: 'dispute',
    id: 'dp_abc123',
    livemode: false,
    status,
    charge: charge.id,
    payment_intent: intent.id,
  }) satisfies Partial<Stripe.Dispute>;

/** The actual Node SDK serializes and reads HTTP. Its fetch transport only
 * sees these in-process fixtures. No sockets or payment credentials. */
function fixture() {
  sandbox();
  const state: {
    session: unknown;
    refunds: ReturnType<typeof reversal>[];
    disputes: ReturnType<typeof dispute>[];
    refund: () => void;
    expire: () => void;
    intent: unknown;
    more: boolean;
  } = {
    session: open,
    refunds: [],
    disputes: [],
    refund: () => undefined,
    expire: () => undefined,
    intent,
    more: false,
  };
  const sent: { route: string; key: string | null; body: URLSearchParams }[] =
    [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
    const path = new URL(String(url));
    if (path.origin !== 'https://api.stripe.com')
      throw new Error('Unexpected origin');
    const route = path.pathname;
    if (init?.method === 'POST')
      sent.push({
        route,
        key: new Headers(init.headers).get('idempotency-key'),
        body: new URLSearchParams(String(init.body)),
      });
    let value: unknown;
    switch (route) {
      case '/v1/checkout/sessions':
        value = open;
        break;
      case '/v1/checkout/sessions/' + lookup.sessionId:
        value = state.session;
        break;
      case '/v1/checkout/sessions/' + lookup.sessionId + '/expire':
        state.expire();
        value = state.session;
        break;
      case '/v1/payment_intents/' + intent.id:
        value = state.intent;
        break;
      case '/v1/refunds':
        if (init?.method === 'POST') {
          state.refund();
          value = state.refunds[0];
        } else value = { ...list(state.refunds), has_more: state.more };
        break;
      case '/v1/disputes':
        value = list(state.disputes);
        break;
      default:
        throw new Error('Unexpected API method');
    }
    return new Response(JSON.stringify(value), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetch);
  const ports = configured(db());
  const captured = (refunded: number) => {
    state.session = {
      ...paid,
      payment_intent: {
        ...intent,
        latest_charge: { ...charge, amount_refunded: refunded },
      },
    };
  };
  return { state, ports, fetch, sent, captured };
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(stamp * 1000);
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('No external fetch');
    }),
  );
  vi.stubEnv('GCLOUD_PROJECT', 'demo-stripe-fixture');
  vi.stubEnv('GOOGLE_CLOUD_PROJECT', undefined);
  vi.stubEnv('FIREBASE_CONFIG', undefined);
  vi.stubEnv('FUNCTIONS_EMULATOR', 'true');
  vi.stubEnv('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080');
  vi.stubEnv('DEPOSIT_PROVIDER', undefined);
  vi.stubEnv('DEPOSIT_RETURN_BASE', undefined);
  vi.stubEnv('STRIPE_TEST_SECRET_KEY', undefined);
  vi.stubEnv('STRIPE_TEST_WEBHOOK_SECRET', undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('emulator-only deposit configuration', () => {
  it.each([
    ['GCLOUD_PROJECT', 'example-shop'],
    ['GOOGLE_CLOUD_PROJECT', 'other-project'],
    ['FIREBASE_CONFIG', '{"projectId":"another-project"}'],
    ['FIREBASE_CONFIG', 'bad'],
    ['FUNCTIONS_EMULATOR', 'false'],
    ['FIRESTORE_EMULATOR_HOST', 'localhost.evil:8080'],
    ['FIRESTORE_EMULATOR_HOST', '127.0.0.1:65536'],
    ['DEPOSIT_RETURN_BASE', 'http://localhost:4200@evil.test'],
    ['DEPOSIT_PROVIDER', 'LIVE'],
  ])('refuses %s=%s', (field, value) => {
    vi.stubEnv(field, value);
    expect(makeDepositProvider(db())).toBeNull();
  });
  it('requires explicit test settings, loopback and an exact local origin for the Stripe SDK', () => {
    sandbox();
    expect(makeDepositProvider(db())?.depositProvider).toBe(
      Provider.StripeTest,
    );
    for (const [field, value] of [
      ['STRIPE_TEST_SECRET_KEY', 'sk_live_' + 'x'.repeat(30)],
      ['STRIPE_TEST_WEBHOOK_SECRET', ''],
      ['DEPOSIT_RETURN_BASE', 'http://localhost:4200/redirect'],
      ['DEPOSIT_RETURN_BASE', 'https://checkout.stripe.com'],
      ['DEPOSIT_RETURN_BASE', ''],
      ['FUNCTIONS_EMULATOR', 'false'],
      ['GCLOUD_PROJECT', 'non-demo'],
    ] as const) {
      const prior = Object.entries(process.env).find(
        ([name]) => name === field,
      )?.[1];
      vi.stubEnv(field, value);
      expect(makeDepositProvider(db())).toBeNull();
      vi.stubEnv(field, prior);
    }
  });
  it('persists immutable attempts across Functions workers and never turns expiry, dispute or refund into a fresh payment', async () => {
    const fake = createProjectionFirestore();
    const a = configured(fake.db as unknown as Firestore);
    const b = configured(fake.db as unknown as Firestore);
    expect(a.depositProvider).toBe(Provider.Simulator);
    const started = unwrapOk(await a.createDepositCheckout(checkout));
    expect(started).toMatchObject({
      checkoutUrl: null,
      providerState: State.Open,
    });
    expect(unwrapOk(await b.createDepositCheckout(checkout))).toEqual(started);
    expect(
      (await a.createDepositCheckout({ ...checkout, amountCents: amount(501) }))
        .ok,
    ).toBe(false);
    expect(
      (await a.readDepositCheckout({ ...started, sessionId: lookup.sessionId }))
        .ok,
    ).toBe(false);
    const settled = unwrapOk(await b.simulateDeposit(started, Action.Pay));
    expect(settled).toMatchObject({
      providerState: State.Paid,
      paidCents: 500,
      paidAtUtcMs: stamp * 1000,
    });
    expect(unwrapOk(await a.expireDepositCheckout(started))).toEqual(settled);
    expect(
      unwrapOk(await a.refundDeposit(started, amount(200), null)).refundedCents,
    ).toBe(200);
    expect(
      unwrapOk(await b.refundDeposit(started, amount(200), null)).refundedCents,
    ).toBe(200);
    const contested = unwrapOk(
      await a.simulateDeposit(started, Action.Dispute),
    );
    expect(contested.providerState).toBe(State.Disputed);
    expect(unwrapOk(await b.refundDeposit(started, amount(500), null))).toEqual(
      contested,
    );
    expect(unwrapOk(await b.simulateDeposit(started, Action.Pay))).toEqual(
      contested,
    );
    expect([...fake.docs.keys()]).toEqual([
      Collections.DepositSimulator + '/' + checkout.attemptId,
    ]);
    const second = unwrapOk(
      await a.createDepositCheckout({
        ...checkout,
        attemptId: unwrapOk(ClientOperationId.parse('deposit-test-000002')),
      }),
    );
    expect(
      unwrapOk(await a.simulateDeposit(second, Action.Expire)).providerState,
    ).toBe(State.Expired);
    expect(
      unwrapOk(await b.simulateDeposit(second, Action.Pay)).providerState,
    ).toBe(State.Expired);
    const third = unwrapOk(
      await b.createDepositCheckout({
        ...checkout,
        attemptId: unwrapOk(ClientOperationId.parse('deposit-test-000003')),
      }),
    );
    vi.setSystemTime(checkout.expiresAtUtcMs);
    const late = unwrapOk(
      await a.createDepositCheckout({
        ...checkout,
        attemptId: unwrapOk(ClientOperationId.parse('deposit-test-000004')),
      }),
    );
    expect(late.providerState).toBe(State.Expired);
    expect(unwrapOk(await b.simulateDeposit(late, Action.Pay))).toEqual(late);
    expect(
      unwrapOk(await a.simulateDeposit(third, Action.Pay)).providerState,
    ).toBe(State.Expired);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  it.each([0, 200])(
    'restores a won dispute exactly once after %i cents already returned',
    async (returned) => {
      const shared = db();
      const a = configured(shared),
        b = configured(shared);
      const opened = unwrapOk(await a.createDepositCheckout(checkout));
      expect(unwrapOk(await a.simulateDeposit(opened, Action.Resolve))).toEqual(
        opened,
      );
      const paid = unwrapOk(await a.simulateDeposit(opened, Action.Pay));
      const balance = returned
        ? unwrapOk(await b.refundDeposit(opened, amount(returned), null))
        : paid;
      const held = unwrapOk(await b.simulateDeposit(opened, Action.Dispute));
      expect(held.providerState).toBe(State.Disputed);
      vi.setSystemTime(checkout.expiresAtUtcMs);
      expect(unwrapOk(await a.simulateDeposit(opened, Action.Resolve))).toEqual(
        balance,
      );
      expect(unwrapOk(await b.simulateDeposit(opened, Action.Resolve))).toEqual(
        balance,
      );
      expect(unwrapOk(await a.readDepositCheckout(opened))).toEqual(balance);
      const returnedAll = unwrapOk(
        await b.refundDeposit(opened, amount(500), null),
      );
      expect(returnedAll.providerState).toBe(State.Refunded);
      expect(unwrapOk(await a.simulateDeposit(opened, Action.Resolve))).toEqual(
        returnedAll,
      );
      expect(globalThis.fetch).not.toHaveBeenCalled();
    },
  );
});

describe('test checkout and reconciliation using the Node SDK', () => {
  it('posts one immutable card checkout without client data and re-reads on a replay', async () => {
    const { state, ports, sent } = fixture();
    expect(unwrapOk(await ports.createDepositCheckout(checkout))).toMatchObject(
      { providerState: State.Open, checkoutUrl: open.url },
    );
    state.session = paid;
    expect(unwrapOk(await ports.createDepositCheckout(checkout))).toMatchObject(
      {
        providerState: State.Paid,
        checkoutUrl: null,
        paidCents: 500,
        paidAtUtcMs: stamp * 1000,
      },
    );
    const start = sent[0];
    if (!start) throw new Error('Missing Stripe checkout request');
    expect(start.key).toContain(checkout.attemptId);
    expect(sent[1]?.key).toBe(start.key);
    expect(start.body.get('line_items[0][price_data][unit_amount]')).toBe(
      '500',
    );
    expect(start.body.get('allowed_payment_method_types[0]')).toBe('card');
    expect(start.body.get('success_url')).toBe(
      returnBase + '/account/appointments?deposit=return',
    );
    expect(start.body.get('cancel_url')).toBe(start.body.get('success_url'));
    expect(
      start.body.get('payment_intent_data[metadata][creativoAttempt]'),
    ).toBe(checkout.attemptId);
    expect(start.body.get('metadata[creativoAttempt]')).toBe(
      checkout.attemptId,
    );
    expect(start.body.has('customer_email')).toBe(false);
    expect((await ports.simulateDeposit(lookup, Action.Pay)).ok).toBe(false);
    expect((await ports.simulateDeposit(lookup, Action.Resolve)).ok).toBe(
      false,
    );
  });
  it('recovers delayed creation only from the same Stripe attempt and fails closed on a stale open session', async () => {
    const { state, ports, sent } = fixture();
    unwrapOk(await ports.createDepositCheckout(checkout));
    vi.setSystemTime(checkout.expiresAtUtcMs);
    expect((await ports.createDepositCheckout(checkout)).ok).toBe(false);
    state.session = { ...open, status: 'expired', url: null };
    expect(
      unwrapOk(await ports.createDepositCheckout(checkout)).providerState,
    ).toBe(State.Expired);
    state.session = paid;
    expect(
      unwrapOk(await ports.createDepositCheckout(checkout)).providerState,
    ).toBe(State.Paid);
    expect(new Set(sent.map((x) => x.key)).size).toBe(1);
    expect(new Set(sent.map((x) => x.body.get('expires_at')))).toEqual(
      new Set([String(stamp + 3600)]),
    );
    vi.setSystemTime((stamp + 86400) * 1000);
    expect((await ports.createDepositCheckout(checkout)).ok).toBe(false);
    expect(sent).toHaveLength(4);
  });
  it('rejects mismatched, live or incomplete session, intent, charge, and refund evidence', async () => {
    const { state, ports } = fixture();
    for (const extra of [
      { livemode: true },
      { id: 'cs_live_a' },
      { id: 'cs_test_other' },
      { amount_total: 502 },
      { currency: 'usd' },
      { metadata: {} },
      { client_reference_id: 'not-it' },
      { expires_at: stamp },
      { url: 'https://checkout.stripe.com.evil.test/c/pay/x' },
    ]) {
      state.session = { ...open, ...extra };
      expect((await ports.readDepositCheckout(lookup)).ok).toBe(false);
    }
    for (const extra of [
      { livemode: true },
      { amount_received: 400 },
      { metadata: {} },
      { latest_charge: { ...charge, livemode: true } },
      { latest_charge: { ...charge, captured: false } },
      { latest_charge: { ...charge, created: stamp + 3600 } },
      { latest_charge: { ...charge, disputed: undefined } },
      { latest_charge: { ...charge, payment_intent: 'pi_other' } },
      { latest_charge: { ...charge, amount_captured: 400 } },
    ]) {
      state.session = {
        ...paid,
        payment_intent: { ...paid.payment_intent, ...extra },
      };
      expect((await ports.readDepositCheckout(lookup)).ok).toBe(false);
    }
    state.session = paid;
    state.more = true;
    expect((await ports.refundDeposit(lookup, amount(500), null)).ok).toBe(
      false,
    );
    state.more = false;
    state.refunds = [
      { ...reversal('re_other', 'succeeded', 100), charge: 'ch_other' },
    ];
    expect((await ports.readDepositCheckout(lookup)).ok).toBe(false);
  });
  it('distinguishes abandonment, failed payments, pending collection and a payment winning an expiry race', async () => {
    const { state, ports } = fixture();
    state.expire = () => {
      state.session = { ...open, status: 'expired', url: null };
    };
    expect(
      unwrapOk(await ports.expireDepositCheckout(lookup)).providerState,
    ).toBe(State.Expired);
    for (const [status, expected] of [
      ['processing', State.Pending],
      ['requires_payment_method', State.Failed],
      ['canceled', State.Failed],
    ]) {
      state.session = {
        ...open,
        status: 'complete',
        payment_intent: { ...intent, status, amount_received: 0 },
      };
      expect(
        unwrapOk(await ports.readDepositCheckout(lookup)).providerState,
      ).toBe(expected);
    }
    state.session = open;
    state.expire = () => {
      state.session = paid;
    };
    expect(
      unwrapOk(await ports.expireDepositCheckout(lookup)).providerState,
    ).toBe(State.Paid);
  });
  it('uses the verified charge and refunds the missing amount only, recovering a lost response without a duplicate', async () => {
    const { state, ports, sent, captured } = fixture();
    captured(120);
    state.refunds = [reversal('re_first', 'succeeded', 120)];
    state.refund = () => {
      captured(300);
      state.refunds = [
        reversal('re_second', 'succeeded', 180),
        reversal('re_first', 'succeeded', 120),
      ];
      throw new Error('connection lost after settlement');
    };
    const result = unwrapOk(
      await ports.refundDeposit(lookup, amount(300), null),
    );
    expect(result).toMatchObject({
      providerState: State.PartiallyRefunded,
      refundedCents: 300,
    });
    expect(sent[0]?.body.get('amount')).toBe('180');
    expect(sent[0]?.body.get('charge')).toBe(charge.id);
    expect(
      unwrapOk(await ports.refundDeposit(lookup, amount(300), null)),
    ).toEqual(result);
    expect(new Set(sent.map((x) => x.key)).size).toBe(1);
    state.refund = () => {
      captured(500);
      state.refunds.unshift(reversal('re_third', 'succeeded', 200));
    };
    expect(
      unwrapOk(await ports.refundDeposit(lookup, amount(500), null))
        .providerState,
    ).toBe(State.Refunded);
    expect(sent.at(-1)?.key).not.toBe(sent[0]?.key);
    expect(sent.at(-1)?.body.get('amount')).toBe('200');
  });
  it('does not count pending or failed refunds, and retries only a confirmed failure using a separate stable key', async () => {
    const { state, ports, sent, captured } = fixture();
    captured(0);
    state.refunds = [reversal('re_slow', 'pending', 500)];
    expect(
      unwrapOk(await ports.refundDeposit(lookup, amount(500), null)),
    ).toMatchObject({ providerState: State.RefundPending, refundedCents: 0 });
    expect(sent).toHaveLength(0);
    state.refunds = [reversal('re_slow', 'failed', 500)];
    expect(unwrapOk(await ports.readDepositCheckout(lookup))).toMatchObject({
      providerState: State.RefundFailed,
      refundedCents: 0,
    });
    expect(
      unwrapOk(await ports.refundDeposit(lookup, amount(500), null))
        .providerState,
    ).toBe(State.RefundFailed);
    expect(sent).toHaveLength(0);
    state.refund = () => {
      state.refunds.unshift(
        reversal('re_retryFailed', 'failed', 500, { creativoRefundRetry: '8' }),
      );
    };
    expect(
      unwrapOk(await ports.refundDeposit(lookup, amount(500), 8)).providerState,
    ).toBe(State.RefundFailed);
    expect(
      unwrapOk(await ports.refundDeposit(lookup, amount(500), 8)).providerState,
    ).toBe(State.RefundFailed);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.key).toContain('-retry-8');
    expect(sent[0]?.body.get('metadata[creativoRefundRetry]')).toBe('8');
    state.refund = () => {
      captured(500);
      state.refunds.unshift(reversal('re_retry', 'succeeded', 500));
    };
    expect(
      unwrapOk(await ports.refundDeposit(lookup, amount(500), 10))
        .providerState,
    ).toBe(State.Refunded);
    expect(sent[1]?.key).toContain('-retry-10');
  });
  it('keeps an uncertain manual refund retry on its original request key until current evidence arrives', async () => {
    const { state, ports, sent, captured } = fixture();
    captured(0);
    state.refunds = [reversal('re_old', 'failed', 250)];
    expect((await ports.refundDeposit(lookup, amount(250), 9)).ok).toBe(false);
    state.refund = () => {
      captured(250);
      state.refunds.unshift(
        reversal('re_new', 'succeeded', 250, { creativoRefundRetry: '9' }),
      );
    };
    expect(
      unwrapOk(await ports.refundDeposit(lookup, amount(250), 9)),
    ).toMatchObject({
      providerState: State.PartiallyRefunded,
      refundedCents: 250,
    });
    expect(sent).toHaveLength(2);
    expect(sent[1]?.key).toBe(sent[0]?.key);
  });
  it('blocks new refunds for current disputes and losses and uses a won dispute’s new standing', async () => {
    const { state, ports, sent } = fixture();
    state.session = paid;
    for (const status of ['under_review', 'needs_response', 'lost'] as const) {
      state.disputes = [dispute(status)];
      expect(
        unwrapOk(await ports.refundDeposit(lookup, amount(500), null))
          .providerState,
      ).toBe(State.Disputed);
    }
    expect(sent).toHaveLength(0);
    state.disputes = [dispute('won')];
    expect(
      unwrapOk(await ports.readDepositCheckout(lookup)).providerState,
    ).toBe(State.Paid);
  });
});

describe('raw, signed Stripe events only nominate an attempt', () => {
  it('returns a stable replay key without trusting event financial fields', async () => {
    fixture();
    const event = signed({
      ...notice,
      data: { object: { ...paid, amount_total: 9_999_999 } },
    });
    const expected = { eventId: notice.id, attemptId: checkout.attemptId };
    expect(
      unwrapOk(await verifyStripeWebhook(event.raw, event.signature)),
    ).toEqual(expected);
    expect(
      unwrapOk(await verifyStripeWebhook(event.raw, event.signature)),
    ).toEqual(expected);
    const other = signed({ ...notice, type: 'payout.created' });
    expect(
      unwrapOk(await verifyStripeWebhook(other.raw, other.signature)),
    ).toBeNull();
  });
  it('rejects unsigned, altered, stale or future signed, live, cross-account and malformed events', async () => {
    const event = signed(notice);
    expect((await verifyStripeWebhook(event.raw, event.signature)).ok).toBe(
      false,
    );
    fixture();
    expect((await verifyStripeWebhook(event.raw, '')).ok).toBe(false);
    expect(
      (
        await verifyStripeWebhook(
          Buffer.concat([event.raw, Buffer.from(' ')]),
          event.signature,
        )
      ).ok,
    ).toBe(false);
    for (const at of [stamp - 301, stamp + 301]) {
      const outside = signed(notice, at);
      expect(
        (await verifyStripeWebhook(outside.raw, outside.signature)).ok,
      ).toBe(false);
    }
    for (const extra of [
      { livemode: true },
      { account: 'acct_foreign' },
      { id: 'bad' },
      { data: { object: { ...paid, metadata: {} } } },
      { data: { object: { ...paid, client_reference_id: 'different' } } },
      { data: { object: { ...paid, livemode: true } } },
      { data: { object: charge } },
    ]) {
      const raw = signed({ ...notice, ...extra });
      expect((await verifyStripeWebhook(raw.raw, raw.signature)).ok).toBe(
        false,
      );
    }
  });
  it('follows disputed and refunded charges to the original intent, even for an external refund with no metadata', async () => {
    const { state } = fixture();
    for (const [type, object] of [
      ['refund.failed', reversal('re_123', 'failed', 300)],
      ['charge.dispute.created', dispute('under_review')],
      ['charge.refunded', charge],
    ] as const) {
      const event = signed({ ...notice, type, data: { object } });
      expect(
        unwrapOk(await verifyStripeWebhook(event.raw, event.signature)),
      ).toEqual({ eventId: notice.id, attemptId: checkout.attemptId });
    }
    state.intent = { ...intent, livemode: true };
    const event = signed({
      ...notice,
      type: 'charge.refunded',
      data: { object: charge },
    });
    expect((await verifyStripeWebhook(event.raw, event.signature)).ok).toBe(
      false,
    );
  });
});
