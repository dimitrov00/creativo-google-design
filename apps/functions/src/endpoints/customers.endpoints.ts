import { onCall } from 'firebase-functions/v2/https';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  visitFeedback as visitFeedbackPipeline,
  readServiceRatings as readServiceRatingsPipeline,
  importClients as importClientsPipeline,
  reportClientIssues as reportClientIssuesPipeline,
  setPhotoConsent as setPhotoConsentPipeline,
} from '@creativo/domains/customers/pipelines';
import { Result } from '@creativo/domains/foundation/primitives';
import {
  decodeVisitFeedback,
  decodeReadServiceRatings,
} from '../wire/feedback.wire';
import { throttledCallable, tokenBucket } from '../edge';
import { replayProtectedOptions } from '../lib/app-check';
import { decodeImportClients } from '../wire/import-clients.wire';
import {
  LOG_DIGEST_SECRETS,
  WALK_IN_SECRETS,
  nowUtcMs,
  issueThrottle,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import {
  REPORT_CLIENT_ISSUES_TIMEOUT_SECONDS,
  decodeReportClientIssues,
} from '../wire/client-issue.wire';
import { decodeSetPhotoConsent } from '../wire/service-gallery.wire';
import type { WireAnswer } from '../wire/wire-answer';
import { refusalOf } from '../wire/wire-read';

export function createCustomersEndpoints() {
  const visitFeedback = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.VisitFeedback, null),
      root.ports,
      decodeVisitFeedback,
      (ports, cmd) => visitFeedbackPipeline(ports)(cmd),
      refusalOf,
    ),
  );
  const readServiceRatings = onCall(
    { ...LOG_DIGEST_SECRETS, maxInstances: 2 },
    throttledCallable(
      tokenBucket({ capacity: 20, refillMsPerCall: 500 }, nowUtcMs),
      wiredCallable(
        plain(Callables.ReadServiceRatings, null),
        root.ports,
        decodeReadServiceRatings,
        (ports, cmd) => readServiceRatingsPipeline(ports)(cmd),
        refusalOf,
      ),
    ),
  );
  const importClients = onCall(
    { ...WALK_IN_SECRETS, ...replayProtectedOptions(Callables.ImportClients) },
    wiredCallable(
      plain(Callables.ImportClients, null),
      root.walkIns,
      decodeImportClients,
      (ports, cmd) => importClientsPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A client's answer on their own record, or staff's on a client's
   * («Agreed in person»): the record's consent fields and its
   * `PRIVACY_PHOTO_CONSENT_SET` row, in one commit.
   */
  const setPhotoConsent = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetPhotoConsent, null),
      root.ports,
      decodeSetPhotoConsent,
      (ports, cmd) => setPhotoConsentPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * The web's issues into Cloud Logging, one line each — over the telemetry
   * alone: it reads nothing and writes no document, so it never builds the
   * server ports or touches the Admin SDK. It binds no secret and logs no
   * outcome line (untraced, RU-24). Any device may dial it, signed in
   * or not, so a call first passes the instance's bucket; the batch is
   * admitted whole or refused (`client-issue.wire.ts`).
   */
  const reportClientIssues = onCall(
    {
      maxInstances: 2,
      concurrency: 80,
      memory: '256MiB',
      timeoutSeconds: REPORT_CLIENT_ISSUES_TIMEOUT_SECONDS,
    },
    throttledCallable(
      issueThrottle,
      wiredCallable(
        {
          callable: Callables.ReportClientIssues,
          failureCode: null,
          timeoutSeconds: REPORT_CLIENT_ISSUES_TIMEOUT_SECONDS,
          // Untraced (RU-24): no scope, no outcome line, no key — OR-34's
          // privacy by shape (no uid) and the throttle's "no line of ours".
          traced: false,
        },
        () => root.telemetry,
        (request) => decodeReportClientIssues(request, root.telemetry.log),
        async (
          ports,
          cmd,
        ): Promise<
          Result<WireAnswer<typeof Callables.ReportClientIssues>, never>
        > => Result.ok(await reportClientIssuesPipeline(ports)(cmd)),
        refusalOf,
      ),
    ),
  );

  return {
    visitFeedback,
    readServiceRatings,
    importClients,
    setPhotoConsent,
    reportClientIssues,
  };
}
