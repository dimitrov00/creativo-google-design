import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  cancelWaitlist as cancelWaitlistPipeline,
  expireWaitlistOffers,
  matchWaitlist,
  requestWaitlist as requestWaitlistPipeline,
} from '@creativo/domains/waitlist/pipelines';
import { retryingTrigger } from '../edge';
import { CRON_TIME_ZONE } from '../lib/cron-zone';
import { WAITLIST_TIMED_OFFERS } from '../lib/flags';
import {
  BUSY_DOC,
  LOG_DIGEST_SECRETS,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import {
  decodeMatchWaitlistEvent,
  projectionReport,
  settleAttempt,
} from '../wire/triggers.wire';
import {
  decodeCancelWaitlist,
  decodeRequestWaitlist,
} from '../wire/waitlist.wire';
import { refusalOf } from '../wire/wire-read';

const MATCH_WAITLIST_FN = 'matchWaitlistOnBusyChange';

export function createWaitlistEndpoints() {
  const requestWaitlist = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.RequestWaitlist, null),
      root.ports,
      decodeRequestWaitlist,
      (ports, cmd) => requestWaitlistPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  const cancelWaitlist = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.CancelWaitlist, null),
      root.ports,
      decodeCancelWaitlist,
      (ports, cmd) => cancelWaitlistPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /** A busy day freed (or deleted — the strongest freeing) wakes the people watching it. */
  const matchWaitlistOnBusyChange = onDocumentWritten(
    { document: BUSY_DOC, retry: true },
    retryingTrigger(
      { fn: MATCH_WAITLIST_FN, timeoutSeconds: null },
      root.edge,
      async (event: Parameters<typeof decodeMatchWaitlistEvent>[0]) => {
        if (!WAITLIST_TIMED_OFFERS.value()) return;
        const cmd = decodeMatchWaitlistEvent(event);
        if (cmd === null) return;
        settleAttempt(
          MATCH_WAITLIST_FN,
          event,
          projectionReport(await matchWaitlist(root.ports())(cmd)),
          root.edge,
        );
      },
    ),
  );

  // Keep releasing any existing holds after disabling matching. Each release
  // wakes the gated trigger above, which cannot make a replacement offer.
  const sweepWaitlistOffers = onSchedule(
    { schedule: 'every 1 minutes', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      const result = await expireWaitlistOffers(root.ports())();
      if (!result.ok) throw result.error;
    },
  );

  return {
    requestWaitlist,
    cancelWaitlist,
    matchWaitlistOnBusyChange,
    sweepWaitlistOffers,
  };
}
