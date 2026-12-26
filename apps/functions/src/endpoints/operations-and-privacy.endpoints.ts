import { onCall } from 'firebase-functions/v2/https';
import { Result } from '@creativo/domains/foundation/primitives';
import { StreakPublishErrorCode } from '@creativo/domains/loyalty/errors';
import type { StreakPublishCall } from '@creativo/domains/loyalty/components';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  endImpersonation as endImpersonationPipeline,
  eraseClient as eraseClientPipeline,
  exportClientData as exportClientDataPipeline,
  previewClientErasure as previewClientErasurePipeline,
  runBackfill as runBackfillPipeline,
  startImpersonation as startImpersonationPipeline,
} from '@creativo/domains/governance/pipelines';
import {
  createInvitation as createInvitationPipeline,
  redeemInvitation as redeemInvitationPipeline,
  setRoles as setRolesPipeline,
  setStaffPermissions as setStaffPermissionsPipeline,
} from '@creativo/domains/team/pipelines';
import { reportClientIssues as reportClientIssuesPipeline } from '@creativo/domains/customers/pipelines';
import { callableEdge, throttledCallable } from '../edge';
import { replayProtectedOptions } from '../lib/app-check';
import {
  issueThrottle,
  LARGE_MEMORY,
  LOG_DIGEST_SECRETS,
  noteDigest,
  plain,
  readAsPorts,
  root,
  WALK_IN_SECRETS,
  wiredCallable,
} from '../runtime';
import {
  decodeReportClientIssues,
  REPORT_CLIENT_ISSUES_TIMEOUT_SECONDS,
} from '../wire/client-issue.wire';
import {
  decodeEndImpersonation,
  decodeSetRoles,
  decodeSetStaffPermissions,
  decodeStartImpersonation,
} from '../wire/governance.wire';
import {
  decodeCreateInvitation,
  decodeRedeemInvitation,
} from '../wire/invitation.wire';
import { answerStreakPublish } from '../wire/loyalty.wire';
import {
  decodeRunBackfill,
  RUN_BACKFILL_TIMEOUT_SECONDS,
} from '../wire/ops.wire';
import {
  decodeClientPrivacyCall,
  ERASE_CLIENT_TIMEOUT_SECONDS,
} from '../wire/privacy.wire';
import type { WireAnswer } from '../wire/wire-answer';
import { refusalOf } from '../wire/wire-read';

/** Operations, loyalty publishing, governance, GDPR privacy, and telemetry sink callables (instantiated after global options). */
export function createOperationsAndPrivacyEndpoints() {
  const runBackfill = onCall(
    {
      timeoutSeconds: RUN_BACKFILL_TIMEOUT_SECONDS,
      memory: LARGE_MEMORY,
      ...LOG_DIGEST_SECRETS,
    },
    wiredCallable(
      {
        callable: Callables.RunBackfill,
        failureCode: null,
        timeoutSeconds: RUN_BACKFILL_TIMEOUT_SECONDS,
        traced: true,
      },
      root.ports,
      decodeRunBackfill,
      (ports, cmd, budget) => runBackfillPipeline(ports)(cmd, budget),
      refusalOf,
    ),
  );

  /**
   * The rhythm's rule, published or called off: the request read in order
   * (the caller, then the envelope), the act's pipeline
   * (`publishStreakDefinition` / `withdrawStreakDefinition`) run over the
   * streak ports, its answer or refusal on the wire — `loyalty.wire.ts`.
   * Behind no feature flag of its own.
   */
  const publishStreakDefinition = onCall(
    LOG_DIGEST_SECRETS,
    callableEdge<unknown, StreakPublishCall.Answer>(
      {
        callable: Callables.PublishStreakDefinition,
        failureCode: StreakPublishErrorCode.StoreFailed,
        timeoutSeconds: null,
        traced: true,
      },
      root.edge,
      // Calls `callableEdge` directly: it notes its digest after its own decode.
      (request, _budget, trace) =>
        answerStreakPublish(
          request,
          root.streak,
          root.telemetry,
          noteDigest(trace),
        ),
    ),
  );

  /**
   * Support opens a read-as (4A-3 (4); OR-24, docs/designs/support-read-as.md)
   * — the only writer of `impersonationSessions` since the rules refused the
   * direct write, and the only mint of a read-as token.
   */
  const startImpersonation = onCall(
    {
      ...LOG_DIGEST_SECRETS,
      ...replayProtectedOptions(Callables.StartImpersonation),
    },
    wiredCallable(
      plain(Callables.StartImpersonation, null),
      readAsPorts,
      decodeStartImpersonation,
      (ports, cmd) => startImpersonationPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /** Support, or the read-as session itself, ends a read-as — ONE `Set` of the ended body (4A-3 (4); OR-24). */
  const endImpersonation = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.EndImpersonation, null),
      root.ports,
      decodeEndImpersonation,
      (ports, cmd) => endImpersonationPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /** A registered client's own invitation to share — made the first time, answered as it is after. */
  const createInvitation = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.CreateInvitation, null),
      root.referral,
      decodeCreateInvitation,
      (ports, cmd) => createInvitationPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /** A signed-in user accepts an invitation (4A-3 (5)) — the only writer of its count and of a new referral. */
  const redeemInvitation = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.RedeemInvitation, null),
      root.referral,
      decodeRedeemInvitation,
      (ports, cmd) => redeemInvitationPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * An admin changes one account's roles (security hardening S-WS-E) —
   * `users.roles` and its `PROFILE_ROLES_CHANGED` row in one commit, then the
   * target's sessions revoked so their next token is minted from the written
   * roles (S-RU-10). The only callable that writes `users.roles`.
   */
  const setRoles = onCall(
    { ...LOG_DIGEST_SECRETS, ...replayProtectedOptions(Callables.SetRoles) },
    wiredCallable(
      plain(Callables.SetRoles, null),
      root.roles,
      decodeSetRoles,
      (ports, cmd) => setRolesPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * The owner changes what a staff level may do (staff permissions P6) —
   * `settings/staffPermissions` SET whole and its `TEAM_PERMISSIONS_CHANGED`
   * row in one commit. The document's only writer. Every converted callable
   * reads it inside its own transaction, so a changed cell applies to the
   * next call and nobody is signed out.
   */
  const setStaffPermissions = onCall(
    {
      ...LOG_DIGEST_SECRETS,
      ...replayProtectedOptions(Callables.SetStaffPermissions),
    },
    wiredCallable(
      plain(Callables.SetStaffPermissions, null),
      root.ports,
      decodeSetStaffPermissions,
      (ports, cmd) => setStaffPermissionsPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * An admin exports one client's data (WS-C, GDPR Art. 15 / 20): ONE
   * canonical JSON bundle of every document holding the person's data, and
   * one `PRIVACY_CLIENT_EXPORTED` row. The larger instance: the bundle may
   * reach its 4 MiB cap.
   */
  const exportClientData = onCall(
    {
      memory: LARGE_MEMORY,
      ...WALK_IN_SECRETS,
      ...replayProtectedOptions(Callables.ExportClientData),
    },
    wiredCallable(
      plain(Callables.ExportClientData, null),
      root.privacy,
      decodeClientPrivacyCall,
      (ports, cmd) => exportClientDataPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * An admin previews an erasure (WS-D, P3-L-17): read-only — the record's
   * tag, the census of the person's footprint and the sibling walk-in records
   * the card's ONE alert words in figures; it refuses as the erasure would.
   * No row, no write.
   */
  const previewClientErasure = onCall(
    {
      ...WALK_IN_SECRETS,
      ...replayProtectedOptions(Callables.PreviewClientErasure),
    },
    wiredCallable(
      plain(Callables.PreviewClientErasure, null),
      root.erasurePreview,
      decodeClientPrivacyCall,
      (ports, cmd) => previewClientErasurePipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * An admin erases one client (WS-D, GDPR Art. 17 — "pseudonymize, keep
   * records"): ONE resumable call — the stamp, the paged units, the avatar
   * and the Auth user, the completion — its work budgeted by its timeout
   * (the `runBackfill` idiom); the browser calls again with the same act
   * until it answers `erasureDone`.
   */
  const eraseClient = onCall(
    {
      timeoutSeconds: ERASE_CLIENT_TIMEOUT_SECONDS,
      memory: LARGE_MEMORY,
      ...WALK_IN_SECRETS,
      ...replayProtectedOptions(Callables.EraseClient),
    },
    wiredCallable(
      {
        callable: Callables.EraseClient,
        failureCode: null,
        timeoutSeconds: ERASE_CLIENT_TIMEOUT_SECONDS,
        traced: true,
      },
      root.erasure,
      decodeClientPrivacyCall,
      (ports, cmd, budget) => eraseClientPipeline(ports)(cmd, budget),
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
    runBackfill,
    publishStreakDefinition,
    startImpersonation,
    endImpersonation,
    createInvitation,
    redeemInvitation,
    setRoles,
    setStaffPermissions,
    exportClientData,
    previewClientErasure,
    eraseClient,
    reportClientIssues,
  };
}
