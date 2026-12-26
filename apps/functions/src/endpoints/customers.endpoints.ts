import { onCall } from 'firebase-functions/v2/https';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  reportClientIssues as reportClientIssuesPipeline,
  setPhotoConsent as setPhotoConsentPipeline,
} from '@creativo/domains/customers/pipelines';
import { Result } from '@creativo/domains/foundation/primitives';
import { throttledCallable } from '../edge';
import {
  LOG_DIGEST_SECRETS,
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

  return { setPhotoConsent, reportClientIssues };
}
