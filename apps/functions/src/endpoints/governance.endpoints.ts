import {
  onDocumentWritten,
  onDocumentWrittenWithAuthContext,
} from 'firebase-functions/v2/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { Callables } from '@creativo/domains/contracts/ports';
import { GovernedChangeSystem } from '@creativo/domains/governance/audit';
import { GovernedCollection } from '@creativo/domains/governance/components';
import {
  auditDocumentChange,
  continuePolicyRecompute,
  endImpersonation as endImpersonationPipeline,
  eraseClient as eraseClientPipeline,
  exportClientData as exportClientDataPipeline,
  previewClientErasure as previewClientErasurePipeline,
  runBackfill as runBackfillPipeline,
  startImpersonation as startImpersonationPipeline,
  startPolicyRecompute,
  sweepPolicyRecompute,
} from '@creativo/domains/governance/pipelines';
import { retryingTrigger } from '../edge';
import { replayProtectedOptions } from '../lib/app-check';
import { CRON_TIME_ZONE } from '../lib/cron-zone';
import {
  LARGE_MEMORY,
  LOG_DIGEST_SECRETS,
  POLICY_RECOMPUTE_JOB_DOC,
  SETTINGS_DOC,
  WALK_IN_SECRETS,
  plain,
  readAsPorts,
  root,
  wiredCallable,
} from '../runtime';
import {
  decodeEndImpersonation,
  decodeStartImpersonation,
} from '../wire/governance.wire';
import {
  RUN_BACKFILL_TIMEOUT_SECONDS,
  decodeRunBackfill,
} from '../wire/ops.wire';
import {
  ERASE_CLIENT_TIMEOUT_SECONDS,
  decodeClientPrivacyCall,
} from '../wire/privacy.wire';
import {
  POLICY_STEP_TIMEOUT_SECONDS,
  decodeDocumentChangeEvent,
  decodePolicyRecomputeEvent,
  decodePolicyStepEvent,
  decodePolicySweepRun,
  documentAuditReport,
  failOnRefusal,
  settleAttempt,
} from '../wire/triggers.wire';
import { refusalOf } from '../wire/wire-read';

/**
 * THE ONE audit trigger (audit-hardening WS-3, RU-40), behind all fourteen
 * `audit…Changes` exports: every write of a governed collection's
 * `<path>/{docId}` — `users` and the thirteen of `GovernedCollection` —
 * becomes at most one audit row, whatever wrote it, named by the auth
 * context (`decodeDocumentChangeEvent` → `auditDocumentChange`); an owner's
 * edit `updateProfile` already audited writes none. Each deploys with the
 * retry flag on and runs through `retryingTrigger`: the row's id is keyed by
 * the event id, so a redelivery writes nothing new, and only a transient
 * failure is rethrown. One export per collection, on its own path — never
 * a `{collection}/{docId}` wildcard.
 */
function documentAuditTrigger(
  fn: string,
  governedCollection: GovernedCollection,
) {
  const document =
    `${GovernedChangeSystem.pathOf(governedCollection)}/{docId}` as const;
  return onDocumentWrittenWithAuthContext(
    { document, retry: true },
    retryingTrigger(
      { fn, timeoutSeconds: null },
      root.edge,
      async (event: Parameters<typeof decodeDocumentChangeEvent>[1]) => {
        const answer = await auditDocumentChange(root.ports())(
          decodeDocumentChangeEvent(governedCollection, event),
        );
        settleAttempt(fn, event, documentAuditReport(answer), root.edge);
      },
    ),
  );
}

const POLICY_START_FN = 'recomputeClientStatsOnPolicyChange';

const POLICY_STEP_FN = 'continueClientStatsPolicyRecompute';

const POLICY_SWEEP_FN = 'sweepClientStatsPolicyDaily';

export function createGovernanceEndpoints() {
  /**
   * Every profile change becomes an audit row — whatever wrote it, named by
   * the auth context — but an owner's edit `updateProfile` already audited.
   * The name is a deployed function's, kept; its path param is `{docId}`.
   */
  const auditProfileChanges = documentAuditTrigger(
    'auditProfileChanges',
    GovernedCollection.Users,
  );

  const auditSettingsChanges = documentAuditTrigger(
    'auditSettingsChanges',
    GovernedCollection.Settings,
  );

  const auditServicesChanges = documentAuditTrigger(
    'auditServicesChanges',
    GovernedCollection.Services,
  );

  const auditBarbersChanges = documentAuditTrigger(
    'auditBarbersChanges',
    GovernedCollection.Barbers,
  );

  const auditLocationsChanges = documentAuditTrigger(
    'auditLocationsChanges',
    GovernedCollection.Locations,
  );

  const auditBarberSchedulesChanges = documentAuditTrigger(
    'auditBarberSchedulesChanges',
    GovernedCollection.BarberSchedules,
  );

  const auditScheduleExceptionsChanges = documentAuditTrigger(
    'auditScheduleExceptionsChanges',
    GovernedCollection.ScheduleExceptions,
  );

  const auditCouponsChanges = documentAuditTrigger(
    'auditCouponsChanges',
    GovernedCollection.Coupons,
  );

  const auditPositionsChanges = documentAuditTrigger(
    'auditPositionsChanges',
    GovernedCollection.Positions,
  );

  const auditCoursesChanges = documentAuditTrigger(
    'auditCoursesChanges',
    GovernedCollection.Courses,
  );

  const auditEventsChanges = documentAuditTrigger(
    'auditEventsChanges',
    GovernedCollection.Events,
  );

  const auditCustomersChanges = documentAuditTrigger(
    'auditCustomersChanges',
    GovernedCollection.Customers,
  );

  const auditAppointmentNotesChanges = documentAuditTrigger(
    'auditAppointmentNotesChanges',
    GovernedCollection.AppointmentNotes,
  );

  const auditAppointmentPhotosChanges = documentAuditTrigger(
    'auditAppointmentPhotosChanges',
    GovernedCollection.AppointmentPhotos,
  );

  /** A settings write that moved the late line (re)starts the policy pass — one transaction. */
  const recomputeClientStatsOnPolicyChange = onDocumentWritten(
    { document: SETTINGS_DOC, retry: true },
    retryingTrigger(
      { fn: POLICY_START_FN, timeoutSeconds: null },
      root.edge,
      async (event: Parameters<typeof decodePolicyRecomputeEvent>[0]) => {
        failOnRefusal(
          await startPolicyRecompute(root.ports())(
            decodePolicyRecomputeEvent(event),
          ),
        );
      },
    ),
  );

  /** The pass itself, a budgeted step per write of its job document. */
  const continueClientStatsPolicyRecompute = onDocumentWritten(
    {
      document: POLICY_RECOMPUTE_JOB_DOC,
      retry: true,
      timeoutSeconds: POLICY_STEP_TIMEOUT_SECONDS,
      memory: LARGE_MEMORY,
    },
    retryingTrigger(
      { fn: POLICY_STEP_FN, timeoutSeconds: POLICY_STEP_TIMEOUT_SECONDS },
      root.edge,
      async (event: Parameters<typeof decodePolicyStepEvent>[0], budget) => {
        const step = await continuePolicyRecompute(root.ports())(
          decodePolicyStepEvent(event),
          budget,
        );
        if (step.ok)
          settleAttempt(POLICY_STEP_FN, event, step.value, root.edge);
      },
    ),
  );

  /** 03:30 — between the capacity sweep and the lead-time sample: a dropped start started, a stalled pass nudged. */
  const sweepClientStatsPolicyDaily = onSchedule(
    { schedule: 'every day 03:30', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    (tick) =>
      retryingTrigger(
        { fn: POLICY_SWEEP_FN, timeoutSeconds: null },
        root.edge,
        async (run) => {
          const swept = await sweepPolicyRecompute(root.ports())();
          if (swept.ok)
            settleAttempt(POLICY_SWEEP_FN, run, swept.value, root.edge);
        },
      )(decodePolicySweepRun(tick, POLICY_SWEEP_FN)),
  );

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

  return {
    auditProfileChanges,
    auditSettingsChanges,
    auditServicesChanges,
    auditBarbersChanges,
    auditLocationsChanges,
    auditBarberSchedulesChanges,
    auditScheduleExceptionsChanges,
    auditCouponsChanges,
    auditPositionsChanges,
    auditCoursesChanges,
    auditEventsChanges,
    auditCustomersChanges,
    auditAppointmentNotesChanges,
    auditAppointmentPhotosChanges,
    recomputeClientStatsOnPolicyChange,
    continueClientStatsPolicyRecompute,
    sweepClientStatsPolicyDaily,
    runBackfill,
    startImpersonation,
    endImpersonation,
    exportClientData,
    previewClientErasure,
    eraseClient,
  };
}
