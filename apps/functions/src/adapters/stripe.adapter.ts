import Stripe from 'stripe';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  DepositCheckout,
  type DepositLookup,
  type DepositObservation,
  DepositProvider as Provider,
  DepositProviderState as State,
} from '@creativo/domains/booking/components';
import type { DepositProviderPorts } from '@creativo/domains/booking/ports';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  ClientOperationId,
  Currency,
  OperationId,
  PriceCents,
  Result,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { localDepositConfig } from './stripe-local.adapter';
import { simulatedDeposits } from './stripe-simulator.adapter';

const invalid = () => Result.err(RepositoryError.malformed(null, 'deposit'));
const unavailable = () => Result.err(RepositoryError.unavailable());
type Reading = Result<DepositObservation, RepositoryError>;
type Inspection = Result<
  {
    readonly observation: DepositObservation;
    readonly chargeId: OperationId | null;
    readonly failedRetry: string | null;
  },
  RepositoryError
>;
type Signature = Result<
  {
    readonly eventId: OperationId;
    readonly attemptId: ClientOperationId;
  } | null,
  RepositoryError
>;
const mode = Provider.StripeTest;
const prefix = 'creativo-deposit-v1-';
const toleranceSeconds = 300;
const now = () => Timestamp.now().toMillis();
const seconds = (ms: UtcEpochMs) => Math.floor(ms / 1000);
const validSession = (id: unknown): id is OperationId =>
  OperationId.is(id) && /^cs_test_[a-zA-Z0-9_]{1,240}$/.test(id);
const validIntent = (id: unknown): id is string =>
  typeof id === 'string' && /^pi_[a-zA-Z0-9]{1,240}$/.test(id);
const idOf = (value: { readonly id: string } | string | null): string | null =>
  typeof value === 'string' ? value : (value?.id ?? null);

function sdk(apiKey: string) {
  return new Stripe(apiKey, {
    telemetry: false,
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 1,
    timeout: 6000,
  });
}
function metadata(input: DepositCheckout) {
  return {
    creativoAttempt: input.attemptId,
    creativoExpires: String(input.expiresAtUtcMs),
  };
}
function bound(meta: Stripe.Metadata | null, terms: DepositCheckout): boolean {
  return (
    meta?.['creativoAttempt'] === terms.attemptId &&
    meta['creativoExpires'] === String(terms.expiresAtUtcMs)
  );
}
function verifiedCheckout(
  session: Stripe.Checkout.Session,
  terms: DepositCheckout,
): DepositLookup | null {
  const { attemptId, amountCents, currency, expiresAtUtcMs } = terms;
  if (
    !validSession(session.id) ||
    session.livemode !== false ||
    session.mode !== 'payment' ||
    session.object !== 'checkout.session' ||
    session.client_reference_id !== attemptId ||
    !bound(session.metadata, terms) ||
    session.currency !== currency.toLowerCase() ||
    session.amount_total !== amountCents ||
    (session.status === 'open' &&
      session.expires_at !== seconds(expiresAtUtcMs))
  )
    return null;
  return {
    attemptId,
    amountCents,
    currency,
    expiresAtUtcMs,
    depositProvider: mode,
    sessionId: session.id,
  };
}
function checkoutLink(url: string | null, sessionId: OperationId): boolean {
  return (
    !!url &&
    !/[\s\\]/.test(url) &&
    (url.startsWith('https://checkout.stripe.com/c/pay/' + sessionId + '#') ||
      url === 'https://checkout.stripe.com/c/pay/' + sessionId)
  );
}
function unpaid(
  key: DepositLookup,
  state: State,
  url: string | null = null,
): Inspection {
  if (state === State.Open && !checkoutLink(url, key.sessionId))
    return invalid();
  return Result.ok({
    observation: {
      ...key,
      providerState: state,
      checkoutUrl: url,
      paidAtUtcMs: null,
      paidCents: PriceCents.ZERO,
      refundedCents: PriceCents.ZERO,
    },
    chargeId: null,
    failedRetry: null,
  });
}

/** All paid observations come from the provider's current captured charge.
 * Even a signed event payload can be older than a refund or dispute. */
async function settled(
  stripe: Stripe,
  key: DepositLookup,
  intent: Stripe.PaymentIntent,
): Promise<Inspection> {
  const charge = intent.latest_charge;
  if (
    !charge ||
    typeof charge !== 'object' ||
    charge.object !== 'charge' ||
    !/^ch_[a-zA-Z0-9]+$/.test(charge.id) ||
    charge.livemode !== false ||
    idOf(charge.payment_intent) !== intent.id ||
    charge.status !== 'succeeded' ||
    charge.paid !== true ||
    charge.captured !== true ||
    typeof charge.disputed !== 'boolean' ||
    charge.amount_captured !== key.amountCents ||
    charge.amount !== key.amountCents ||
    intent.amount_received !== key.amountCents ||
    charge.currency !== intent.currency ||
    !PriceCents.is(charge.amount_refunded) ||
    charge.amount_refunded > key.amountCents
  )
    return invalid();
  const chargeId = OperationId.parse(charge.id);
  if (!chargeId.ok) return invalid();
  const paidAt = UtcEpochMs.of(charge.created * 1000);
  if (
    !paidAt.ok ||
    !Number.isSafeInteger(charge.created) ||
    charge.created <= 0 ||
    charge.created > Math.floor(now() / 1000) + toleranceSeconds
  )
    return invalid();
  // Bounded reads. Incomplete pages cannot safely authorize another refund.
  const [refunds, disputes] = await Promise.all([
    stripe.refunds.list({ charge: charge.id, limit: 100 }),
    stripe.disputes.list({ charge: charge.id, limit: 100 }),
  ]);
  if (refunds.has_more !== false || disputes.has_more !== false)
    return invalid();
  let disputed = charge.disputed && disputes.data.length === 0;
  for (const dispute of disputes.data) {
    if (
      dispute.object !== 'dispute' ||
      dispute.livemode !== false ||
      idOf(dispute.charge) !== charge.id ||
      idOf(dispute.payment_intent) !== intent.id
    )
      return invalid();
    if (!['won', 'warning_closed', 'prevented'].includes(dispute.status))
      disputed = true;
  }
  let refundedCents = PriceCents.ZERO,
    pending = false;
  let failed = false;
  let failedRetry: string | null = null;
  const seen = new Set<string>();
  for (const refund of refunds.data) {
    if (
      refund.object !== 'refund' ||
      idOf(refund.charge) !== charge.id ||
      idOf(refund.payment_intent) !== intent.id ||
      refund.currency !== charge.currency ||
      !PriceCents.is(refund.amount) ||
      refund.amount === 0 ||
      !/^re_[a-zA-Z0-9_]{1,100}$/.test(refund.id) ||
      seen.has(refund.id)
    )
      return invalid();
    seen.add(refund.id);
    switch (refund.status) {
      case 'succeeded':
        refundedCents = PriceCents.add(refundedCents, refund.amount);
        break;
      case 'pending':
      case 'requires_action':
        pending = true;
        break;
      case 'failed':
      case 'canceled': {
        // Stripe returns newest first. A successful replacement supersedes
        // its previous failure, while simultaneous retries share one key.
        if (seen.size === 1) {
          failed = true;
          failedRetry = refund.metadata?.['creativoRefundRetry'] ?? null;
        }
        break;
      }
      default:
        return invalid();
    }
    if (refundedCents > key.amountCents) return invalid();
  }
  if (!pending && refundedCents !== charge.amount_refunded)
    return unavailable();
  const providerState = disputed
    ? State.Disputed
    : pending
      ? State.RefundPending
      : refundedCents === key.amountCents
        ? State.Refunded
        : failed
          ? State.RefundFailed
          : refundedCents > 0
            ? State.PartiallyRefunded
            : State.Paid;
  return Result.ok({
    observation: {
      ...key,
      providerState,
      checkoutUrl: null,
      paidCents: key.amountCents,
      refundedCents,
      paidAtUtcMs: paidAt.value,
    },
    chargeId: chargeId.value,
    failedRetry,
  });
}
function validLookup(input: DepositLookup): boolean {
  return (
    DepositCheckout.is(input) &&
    input.currency === Currency.EUR &&
    input.depositProvider === mode &&
    validSession(input.sessionId)
  );
}
async function current(stripe: Stripe, input: DepositLookup): Promise<Reading> {
  const snapshot = await inspect(stripe, input);
  return snapshot.ok ? Result.ok(snapshot.value.observation) : snapshot;
}
async function inspect(
  stripe: Stripe,
  input: DepositLookup,
): Promise<Inspection> {
  if (!validLookup(input)) return invalid();
  try {
    const session = await stripe.checkout.sessions.retrieve(input.sessionId, {
      expand: ['payment_intent.latest_charge'],
    });
    const key = verifiedCheckout(session, input);
    if (!key || key.sessionId !== input.sessionId) return invalid();
    const intent = session.payment_intent;
    if (intent !== null) {
      if (
        !intent ||
        typeof intent !== 'object' ||
        intent.object !== 'payment_intent' ||
        !validIntent(intent.id) ||
        intent.livemode !== false ||
        !bound(intent.metadata, key) ||
        intent.amount !== key.amountCents ||
        intent.currency !== key.currency.toLowerCase()
      )
        return invalid();
      if (intent.status === 'succeeded')
        return await settled(stripe, key, intent);
      if (session.payment_status !== 'unpaid' || intent.amount_received !== 0)
        return unavailable();
      if (
        intent.status === 'processing' ||
        intent.status === 'requires_capture'
      )
        return unpaid(key, State.Pending);
    }
    if (session.payment_status !== 'unpaid') return invalid();
    if (session.status === 'expired') return unpaid(key, State.Expired);
    if (session.status === 'open') return unpaid(key, State.Open, session.url);
    if (session.status !== 'complete') return invalid();
    return unpaid(
      key,
      intent?.status === 'canceled' ||
        intent?.status === 'requires_payment_method'
        ? State.Failed
        : State.Pending,
    );
  } catch {
    return unavailable();
  }
}

async function create(
  stripe: Stripe,
  returnUrl: string,
  input: DepositCheckout,
): Promise<Reading> {
  const stamp = UtcEpochMs.of(now());
  if (
    !stamp.ok ||
    !DepositCheckout.is(input) ||
    input.currency !== Currency.EUR ||
    // Checkout terms last one hour. Reuse an existing response for up to
    // 24 hours from reservation, keeping the original absolute expiry.
    UtcEpochMs.compare(
      stamp.value,
      UtcEpochMs.plusHours(input.expiresAtUtcMs, 23),
    ) >= 0 ||
    UtcEpochMs.compare(
      input.expiresAtUtcMs,
      UtcEpochMs.plusMs(stamp.value, 86_400_000),
    ) > 0
  )
    return invalid();
  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        allowed_payment_method_types: ['card'],
        client_reference_id: input.attemptId,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'eur',
              unit_amount: input.amountCents,
              product_data: { name: 'Appointment deposit' },
            },
          },
        ],
        success_url: returnUrl,
        cancel_url: returnUrl,
        expires_at: seconds(input.expiresAtUtcMs),
        metadata: metadata(input),
        payment_intent_data: {
          metadata: metadata(input),
          capture_method: 'automatic',
        },
      },
      { idempotencyKey: prefix + 'start-' + input.attemptId },
    );
    const key = verifiedCheckout(session, input);
    // On replay the create response is the original response, even if a customer has since paid.
    if (!key) return invalid();
    const seen = await current(stripe, key);
    if (
      seen.ok &&
      seen.value.providerState === State.Open &&
      UtcEpochMs.compare(input.expiresAtUtcMs, stamp.value) <= 0
    )
      return unavailable();
    return seen;
  } catch {
    return unavailable();
  }
}
async function expire(stripe: Stripe, input: DepositLookup): Promise<Reading> {
  const before = await current(stripe, input);
  if (!before.ok || before.value.providerState !== State.Open) return before;
  try {
    await stripe.checkout.sessions.expire(
      input.sessionId,
      {},
      { idempotencyKey: prefix + 'expire-' + input.attemptId },
    );
  } catch {
    /* A payment can win the race or the response can be lost. Read again. */
  }
  const after = await current(stripe, input);
  return after.ok && after.value.providerState === State.Open
    ? unavailable()
    : after;
}
async function refund(
  stripe: Stripe,
  input: DepositLookup,
  target: PriceCents,
  retryRevision: number | null,
): Promise<Reading> {
  if (
    retryRevision !== null &&
    (!Number.isSafeInteger(retryRevision) || retryRevision <= 0)
  )
    return invalid();
  if (!PriceCents.is(target) || target === 0 || target > input.amountCents)
    return invalid();
  const snapshot = await inspect(stripe, input);
  if (!snapshot.ok) return snapshot;
  const { observation: before, chargeId, failedRetry } = snapshot.value;
  // A failure discovered by reconciliation is evidence, not permission
  // to make another request. A manual retry has its own durable revision.
  if (
    before.providerState === State.RefundFailed &&
    (retryRevision === null || failedRetry === String(retryRevision))
  )
    return Result.ok(before);
  if (
    !chargeId ||
    before.refundedCents >= target ||
    (before.providerState !== State.Paid &&
      before.providerState !== State.PartiallyRefunded &&
      before.providerState !== State.RefundFailed)
  )
    return Result.ok(before);
  try {
    await stripe.refunds.create(
      {
        charge: chargeId,
        amount: PriceCents.sub(target, before.refundedCents),
        metadata: {
          ...metadata(input),
          creativoRefundTarget: String(target),
          ...(retryRevision === null
            ? {}
            : { creativoRefundRetry: String(retryRevision) }),
        },
      },
      {
        idempotencyKey:
          prefix +
          'refund-' +
          input.attemptId +
          '-' +
          target +
          (retryRevision === null ? '' : '-retry-' + retryRevision),
      },
    );
  } catch {
    /* Do not infer settlement from the POST, even if the request timed out. */
  }
  const after = await inspect(stripe, input);
  if (!after.ok) return after;
  const seen = after.value.observation;
  // The old failure is not proof of the new request's outcome. Keep its
  // reservation and key if the provider has yet to publish a fresh result.
  if (
    seen.refundedCents < target &&
    (seen.providerState === State.Paid ||
      seen.providerState === State.PartiallyRefunded ||
      (seen.providerState === State.RefundFailed &&
        retryRevision !== null &&
        after.value.failedRetry !== String(retryRevision)))
  )
    return unavailable();
  return Result.ok(seen);
}

export function makeDepositProvider(
  db: Firestore,
): DepositProviderPorts | null {
  const config = localDepositConfig();
  if (!config) return null;
  if (config.mode === Provider.Simulator) return simulatedDeposits(db);
  const stripe = sdk(config.apiKey);
  return {
    depositProvider: mode,
    createDepositCheckout: (input) => create(stripe, config.returnUrl, input),
    readDepositCheckout: (input) => current(stripe, input),
    expireDepositCheckout: (input) => expire(stripe, input),
    refundDeposit: (input, target, retryRevision) =>
      refund(stripe, input, target, retryRevision),
    simulateDeposit: async () => invalid(),
  };
}

const notifications = new Map<string, string>([
  ['checkout.session.completed', 'checkout.session'],
  ['checkout.session.expired', 'checkout.session'],
  ['checkout.session.async_payment_succeeded', 'checkout.session'],
  ['checkout.session.async_payment_failed', 'checkout.session'],
  ['payment_intent.succeeded', 'payment_intent'],
  ['payment_intent.processing', 'payment_intent'],
  ['payment_intent.payment_failed', 'payment_intent'],
  ['payment_intent.canceled', 'payment_intent'],
  ['charge.refunded', 'charge'],
  ['charge.succeeded', 'charge'],
  ['refund.created', 'refund'],
  ['refund.updated', 'refund'],
  ['refund.failed', 'refund'],
  ['charge.refund.updated', 'refund'],
  ['charge.dispute.created', 'dispute'],
  ['charge.dispute.updated', 'dispute'],
  ['charge.dispute.closed', 'dispute'],
  ['charge.dispute.funds_withdrawn', 'dispute'],
  ['charge.dispute.funds_reinstated', 'dispute'],
]);
/** A signed notice nominates a checkout for reconciliation. It never sets
 * financial state. Replays fetch current evidence again. Settlement checks
 * the current attempt and revision and skips unchanged observations. */
export async function verifyStripeWebhook(
  raw: Buffer,
  signature: string,
): Promise<Signature> {
  const config = localDepositConfig();
  if (!config || config.mode !== mode || !Buffer.isBuffer(raw) || !signature)
    return invalid();
  const stripe = sdk(config.apiKey);
  let event: Stripe.Event;
  try {
    const timestamps = signature
      .split(',')
      .filter((part) => part.startsWith('t='));
    const stamp = Number(timestamps[0]?.slice(2));
    if (
      timestamps.length !== 1 ||
      !Number.isSafeInteger(stamp) ||
      Math.abs(Math.floor(now() / 1000) - stamp) > toleranceSeconds
    )
      return invalid();
    event = stripe.webhooks.constructEvent(
      raw,
      signature,
      config.secret,
      toleranceSeconds,
    );
  } catch {
    return invalid();
  }
  if (
    !event ||
    event.livemode !== false ||
    event.object !== 'event' ||
    !/^evt_[a-zA-Z0-9_]{1,240}$/.test(event.id) ||
    event.account ||
    event.context
  )
    return invalid();
  const eventId = OperationId.parse(event.id);
  if (!eventId.ok) return invalid();
  const expected = notifications.get(event.type);
  if (!expected) return Result.ok(null);
  const object = event.data?.object;
  if (
    !object ||
    object.object !== expected ||
    ('livemode' in object && object.livemode !== false)
  )
    return invalid();
  let token: unknown;
  if (object.object === 'checkout.session') {
    token = object.metadata?.['creativoAttempt'];
    if (
      !validSession(object.id) ||
      object.mode !== 'payment' ||
      token !== object.client_reference_id
    )
      return invalid();
  } else if (object.object === 'payment_intent') {
    if (!validIntent(object.id)) return invalid();
    token = object.metadata?.['creativoAttempt'];
  } else if (
    object.object === 'dispute' ||
    object.object === 'refund' ||
    object.object === 'charge'
  ) {
    const intentId = idOf(object.payment_intent);
    if (!validIntent(intentId)) return invalid();
    try {
      const intent = await stripe.paymentIntents.retrieve(intentId);
      if (
        intent.livemode !== false ||
        intent.object !== 'payment_intent' ||
        intent.id !== intentId
      )
        return invalid();
      token = intent.metadata?.['creativoAttempt'];
    } catch {
      return unavailable();
    }
  } else return invalid();
  if (!ClientOperationId.is(token)) return invalid();
  return Result.ok({ eventId: eventId.value, attemptId: token });
}
