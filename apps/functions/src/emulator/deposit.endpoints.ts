import { onCall, onRequest } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import {
  manageDeposit as manage,
  reconcileDepositEvent,
  reconcileVisitDeposit,
} from '@creativo/domains/booking/pipelines';
import {
  RepositoryError,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import { AppointmentId, Result } from '@creativo/domains/foundation/primitives';
import {
  makeDepositProvider,
  verifyStripeWebhook,
} from '../adapters/stripe.adapter';
import { retryingTrigger } from '../edge';
import { adminFirestore } from '../lib/firebase-admin';
import {
  APPOINTMENT_DOC,
  LOG_DIGEST_SECRETS,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import { decodeManageDeposit } from '../wire/deposit.wire';
import {
  type decodeRebuildBusyEvent,
  projectionReport,
  settleAttempt,
} from '../wire/triggers.wire';
import { isStoreFailure, refusalOf } from '../wire/wire-read';

// The emulator entry imports main first to inherit its region and runtime options.
function ports() {
  const provider = makeDepositProvider(adminFirestore());
  return provider && { ...root.ports(), ...provider };
}

export const manageDeposit = onCall(
  LOG_DIGEST_SECRETS,
  wiredCallable(
    plain(Callables.ManageDeposit, null),
    ports,
    decodeManageDeposit,
    async (p, cmd) =>
      p ? manage(p)(cmd) : Result.err(RepositoryError.unavailable()),
    refusalOf,
  ),
);

// No event payload, checkout URL or signature is echoed or written to logs.
export const stripeTestWebhook = onRequest(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).end();
    return;
  }
  const verified = await verifyStripeWebhook(
    req.rawBody,
    req.get('stripe-signature') ?? '',
  );
  if (!verified.ok) {
    res
      .status(
        verified.error.errorCode === RepositoryErrorCode.Unavailable
          ? 503
          : 400,
      )
      .end();
    return;
  }
  if (!verified.value) {
    res.status(204).end();
    return;
  }
  const p = ports();
  const result =
    p && (await reconcileDepositEvent(p)(verified.value.attemptId));
  res.status(result?.ok ? 204 : 503).end();
});

const fn = 'reconcileDepositOnAppointmentChange';
export const reconcileDepositOnAppointmentChange = onDocumentWritten(
  { document: APPOINTMENT_DOC, retry: true },
  retryingTrigger(
    { fn, timeoutSeconds: null },
    root.edge,
    async (event: Parameters<typeof decodeRebuildBusyEvent>[0]) => {
      if (!event.data?.before?.exists) return;
      const id = AppointmentId.parse(event.params.appointmentId);
      const p = ports();
      if (!id.ok || !p) return;
      const result = await reconcileVisitDeposit(p)(id.value);
      if (!result.ok) {
        const error = isStoreFailure(result.error)
          ? result.error
          : RepositoryError.malformed(null, 'deposit');
        settleAttempt(
          fn,
          event,
          projectionReport(Result.err(error)),
          root.edge,
        );
      }
    },
  ),
);
