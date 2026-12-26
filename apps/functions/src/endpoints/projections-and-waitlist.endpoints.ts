import { onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  AnalyticsDaySource,
  continueAnalyticsRecompute,
  sampleLeadTime,
  startAnalyticsRecompute,
  writeAnalyticsDay,
} from '@creativo/domains/analytics/pipelines';
import {
  cancelWaitlist as cancelWaitlistPipeline,
  matchWaitlist,
  expireWaitlistOffers,
  requestWaitlist as requestWaitlistPipeline,
} from '@creativo/domains/waitlist/pipelines';
import { closeEndedPeriods } from '@creativo/domains/team/pipelines';
import { foldServiceChanges } from '@creativo/domains/catalog/pipelines';
import {
  continuePolicyRecompute,
  startPolicyRecompute,
  sweepPolicyRecompute,
} from '@creativo/domains/governance/pipelines';
import { projectClientStats } from '@creativo/domains/customers/pipelines';
import {
  rebuildBusy,
  rebuildCapacity,
} from '@creativo/domains/scheduling/pipelines';
import { sweepOrphanProgramImages } from '@creativo/domains/marketing/pipelines';
import { trackReferrals } from '@creativo/domains/loyalty/pipelines';
import { logRefusal } from '../adapters/firestore-tx.adapter';
import { retryingTrigger } from '../edge';
import { CRON_TIME_ZONE } from '../lib/cron-zone';
import {
  ANALYTICS_RECOMPUTE_JOB_DOC,
  APPOINTMENT_DOC,
  BUSY_DOC,
  EXCEPTION_DOC,
  LARGE_MEMORY,
  LOCATION_DOC,
  LOG_DIGEST_SECRETS,
  plain,
  POLICY_RECOMPUTE_JOB_DOC,
  root,
  SCHEDULE_DOC,
  SETTINGS_DOC,
  wiredCallable,
} from '../runtime';
import {
  CapacitySource,
  combinedReport,
  decodeAnalyticsDayEvent,
  decodeAnalyticsStepEvent,
  decodeCapacityEvent,
  decodeDispatchProjectionsEvent,
  decodeMatchWaitlistEvent,
  decodePolicyRecomputeEvent,
  decodePolicyStepEvent,
  decodePolicySweepRun,
  decodeRebuildBusyEvent,
  type DocumentWriteEvent,
  failOnRefusal,
  POLICY_STEP_TIMEOUT_SECONDS,
  projectionReport,
  settleAttempt,
} from '../wire/triggers.wire';
import {
  decodeCancelWaitlist,
  decodeRequestWaitlist,
} from '../wire/waitlist.wire';
import { refusalOf } from '../wire/wire-read';

const REBUILD_BUSY_FN = 'rebuildBusyOnAppointmentChange';
const REBUILD_CAPACITY_ON_BUSY_FN = 'rebuildCapacityOnBusyChange';
const REBUILD_CAPACITY_ON_EXCEPTION_FN = 'rebuildCapacityOnExceptionChange';
const REBUILD_CAPACITY_ON_ROSTER_FN = 'rebuildCapacityOnRosterChange';
const REBUILD_CAPACITY_ON_LOCATION_FN = 'rebuildCapacityOnLocationChange';
const REBUILD_CAPACITY_ON_SETTINGS_FN = 'rebuildCapacityOnSettingsChange';
const MATCH_WAITLIST_FN = 'matchWaitlistOnBusyChange';
const DISPATCH_FN = 'dispatchClientProjections';
const POLICY_START_FN = 'recomputeClientStatsOnPolicyChange';
const POLICY_STEP_FN = 'continueClientStatsPolicyRecompute';
const POLICY_SWEEP_FN = 'sweepClientStatsPolicyDaily';
const WRITE_DAY_ON_EXCEPTION_FN = 'writeAnalyticsDayOnExceptionChange';
const ANALYTICS_STEP_FN = 'continueAnalyticsRecomputeOnJobWrite';
const ANALYTICS_SWEEP_FN = 'sweepAnalyticsDaysDaily';

/**
 * A trigger side the read-time guard refused, logged where it was refused
 * (edge-hardening D-4) under the one phrase every functions read site uses
 * (`logRefusal`, `'malformed document refused'`): its path and the
 * offending field — what the attempt line, which carries codes only, never
 * names.
 */
const logRefusedSide = (error: RepositoryError): void =>
  logRefusal(root.edge.log, error);

/** One capacity entry point: its write decoded to the rebuild's scope (none: nothing to do). */
async function rebuildCapacityFrom(
  source: CapacitySource,
  params?: { readonly docId?: string; readonly barberId?: string },
): Promise<void> {
  const cmd = decodeCapacityEvent(source, params);
  if (cmd === null) return;
  failOnRefusal(await rebuildCapacity(root.ports())(cmd));
}

/** Busy, capacity, client stats, analytics day projections, sweeps, and waitlist endpoints (instantiated after global options). */
export function createProjectionsAndWaitlistEndpoints() {
  /**
   * Both sides of an appointment write re-derive the busy days they touch (a
   * reschedule frees one, fills another) — and, since staff analytics v2,
   * the stored figures of every PAST day they touch (`writeAnalyticsDay`,
   * the same decoded sides as its `'APPOINTMENT'` command; the writer runs
   * whatever the busy rebuild answered). The two answers settle as one
   * attempt (`combinedReport`): transient when either is, both idempotent.
   */
  const rebuildBusyOnAppointmentChange = onDocumentWritten(
    { document: APPOINTMENT_DOC, retry: true },
    retryingTrigger(
      { fn: REBUILD_BUSY_FN, timeoutSeconds: null },
      root.edge,
      async (event: Parameters<typeof decodeRebuildBusyEvent>[0]) => {
        const cmd = decodeRebuildBusyEvent(event, logRefusedSide);
        const busy = await rebuildBusy(root.ports())(cmd);
        const day = await writeAnalyticsDay(root.ports())({
          analyticsDaySource: AnalyticsDaySource.Appointment,
          ...cmd,
        });
        settleAttempt(
          REBUILD_BUSY_FN,
          event,
          combinedReport(busy, day),
          root.edge,
        );
      },
    ),
  );

  /** A busy day's change re-derives that (barber, day)'s capacity — retried: the month is replaced, never merged. */
  const rebuildCapacityOnBusyChange = onDocumentWritten(
    { document: BUSY_DOC, retry: true },
    retryingTrigger(
      { fn: REBUILD_CAPACITY_ON_BUSY_FN, timeoutSeconds: null },
      root.edge,
      (event: DocumentWriteEvent<{ readonly docId: string }>) =>
        rebuildCapacityFrom(CapacitySource.BusyDay, event.params),
    ),
  );

  /** An exception's change re-derives that (barber, day)'s capacity — retried, as the busy day's (pass E E-1). */
  const rebuildCapacityOnExceptionChange = onDocumentWritten(
    { document: EXCEPTION_DOC, retry: true },
    retryingTrigger(
      { fn: REBUILD_CAPACITY_ON_EXCEPTION_FN, timeoutSeconds: null },
      root.edge,
      (event: DocumentWriteEvent<{ readonly docId: string }>) =>
        rebuildCapacityFrom(CapacitySource.Exception, event.params),
    ),
  );

  /** A roster's change re-derives that barber's horizon — retried: each month is replaced, never merged. */
  const rebuildCapacityOnRosterChange = onDocumentWritten(
    { document: SCHEDULE_DOC, retry: true },
    retryingTrigger(
      { fn: REBUILD_CAPACITY_ON_ROSTER_FN, timeoutSeconds: null },
      root.edge,
      (event: DocumentWriteEvent<{ readonly barberId: string }>) =>
        rebuildCapacityFrom(CapacitySource.Roster, event.params),
    ),
  );

  /**
   * Hours clamp every window: a shop's edit re-sweeps rather than wait for
   * 03:00. Retried for the sweep's own reads (zone, policy, roster list); a
   * barber's failed commit inside the sweep is logged and left to the 03:00
   * sweep, as before (pass E R-1).
   */
  const rebuildCapacityOnLocationChange = onDocumentWritten(
    { document: LOCATION_DOC, retry: true },
    retryingTrigger(
      { fn: REBUILD_CAPACITY_ON_LOCATION_FN, timeoutSeconds: null },
      root.edge,
      () => rebuildCapacityFrom(CapacitySource.Location),
    ),
  );

  /**
   * The policy IS the horizon: its edit re-sweeps too — retried the same way
   * (pass E R-1). Only `settings/bookingPolicy` does: a write of any other
   * settings document — a permissions save — decodes to no rebuild (staff
   * permissions P5).
   */
  const rebuildCapacityOnSettingsChange = onDocumentWritten(
    { document: SETTINGS_DOC, retry: true },
    retryingTrigger(
      { fn: REBUILD_CAPACITY_ON_SETTINGS_FN, timeoutSeconds: null },
      root.edge,
      (event: DocumentWriteEvent<{ readonly docId: string }>) =>
        rebuildCapacityFrom(CapacitySource.Settings, event.params),
    ),
  );

  /** 03:00 on the schedules' clock (`CRON_TIME_ZONE`) — after the shop's day, before anyone books breakfast. */
  const sweepCapacityDaily = onSchedule(
    { schedule: 'every day 03:00', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    () => rebuildCapacityFrom(CapacitySource.Sweep),
  );

  /**
   * 02:30 — before the capacity sweep, so the sweep counts no leaver's
   * chair: every barber whose last working day is behind the shop's today
   * leaves the team (team onboarding D10). A record that could not close is
   * logged and tried again by the next run; the run itself fails only when
   * the shop's clock or the team cannot be read.
   */
  const closeEndedPeriodsDaily = onSchedule(
    { schedule: 'every day 02:30', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      failOnRefusal(await closeEndedPeriods(root.period())());
    },
  );

  /**
   * 00:05 — just past midnight on the schedules' clock: every service's
   * scheduled change whose day has come on every shop's clock is folded
   * into its own fields, with one row each (`docs/designs/catalogue-editor.md`
   * «Drafts and scheduled changes»). Prices never wait for it — booking
   * reads a scheduled change on its day — so the catalogue's own card is
   * what it moves. A second run, or a retry, finds nothing due.
   */
  const foldServiceChangesDaily = onSchedule(
    { schedule: 'every day 00:05', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      failOnRefusal(await foldServiceChanges(root.ports())());
    },
  );

  /**
   * 05:00 — after the other nightly jobs: the pictures no stored
   * description names, a day old or more,
   * removed from every description's folder: those of a role, a course or an
   * event that was never saved, and of an edit that was abandoned (a
   * description's own write sweeps the rest at once). A folder that could
   * not be read or an object that could not be deleted is logged and tried
   * again by the next run; the run itself fails only when the folders cannot
   * be listed.
   */
  const sweepProgramImagesDaily = onSchedule(
    { schedule: 'every day 05:00', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      failOnRefusal(await sweepOrphanProgramImages(root.programImageSweep())());
    },
  );

  /** 04:00 — an hour after the capacity sweep, so it samples a repaired rollup. */
  const sampleBarberLeadTimeDaily = onSchedule(
    { schedule: 'every day 04:00', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      failOnRefusal(await sampleLeadTime(root.ports())());
    },
  );

  const sweepWaitlistOffers = onSchedule(
    { schedule: 'every 1 minutes', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      const result = await expireWaitlistOffers(root.ports())();
      if (!result.ok) throw result.error;
    },
  );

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

  /**
   * The client records follow the appointments: everybody a write moved,
   * re-projected — and their referral with them (`trackReferrals`, off the
   * same decoded people; it reads nothing while the shop offers none). It
   * runs whatever the projection answered, and the two settle as one attempt
   * (`combinedReport`): both idempotent.
   */
  const dispatchClientProjections = onDocumentWritten(
    { document: APPOINTMENT_DOC, retry: true },
    retryingTrigger(
      { fn: DISPATCH_FN, timeoutSeconds: null },
      root.edge,
      async (event: Parameters<typeof decodeDispatchProjectionsEvent>[0]) => {
        const cmd = decodeDispatchProjectionsEvent(event, logRefusedSide);
        if (!cmd.ok) {
          settleAttempt(DISPATCH_FN, event, projectionReport(cmd), root.edge);
          return;
        }
        const ports = root.referral();
        const stats = await projectClientStats(ports)(cmd.value);
        const referrals = await trackReferrals(ports)(cmd.value);
        settleAttempt(
          DISPATCH_FN,
          event,
          combinedReport(stats, referrals),
          root.edge,
        );
      },
    ),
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

  /** A departure's write rewrites its past day's stored figures — retried: the day is recomputed from its source, so a redelivery writes the same document. */
  const writeAnalyticsDayOnExceptionChange = onDocumentWritten(
    { document: EXCEPTION_DOC, retry: true },
    retryingTrigger(
      { fn: WRITE_DAY_ON_EXCEPTION_FN, timeoutSeconds: null },
      root.edge,
      async (event: Parameters<typeof decodeAnalyticsDayEvent>[0]) => {
        const cmd = decodeAnalyticsDayEvent(event);
        if (cmd === null) return;
        settleAttempt(
          WRITE_DAY_ON_EXCEPTION_FN,
          event,
          projectionReport(await writeAnalyticsDay(root.ports())(cmd)),
          root.edge,
        );
      },
    ),
  );

  /** The recompute itself, one page of busy keys per write of its job document — the policy step's timeout and memory. */
  const continueAnalyticsRecomputeOnJobWrite = onDocumentWritten(
    {
      document: ANALYTICS_RECOMPUTE_JOB_DOC,
      retry: true,
      timeoutSeconds: POLICY_STEP_TIMEOUT_SECONDS,
      memory: LARGE_MEMORY,
    },
    retryingTrigger(
      { fn: ANALYTICS_STEP_FN, timeoutSeconds: POLICY_STEP_TIMEOUT_SECONDS },
      root.edge,
      async (event: Parameters<typeof decodeAnalyticsStepEvent>[0]) => {
        const step = await continueAnalyticsRecompute(root.ports())(
          decodeAnalyticsStepEvent(event),
        );
        if (step.ok) {
          settleAttempt(ANALYTICS_STEP_FN, event, step.value, root.edge);
        }
      },
    ),
  );

  /** 04:30 — after the lead-time sample: the night's pass over the eligible stored days started, a stalled one nudged. */
  const sweepAnalyticsDaysDaily = onSchedule(
    { schedule: 'every day 04:30', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    (tick) =>
      retryingTrigger(
        { fn: ANALYTICS_SWEEP_FN, timeoutSeconds: null },
        root.edge,
        async (run) => {
          const swept = await startAnalyticsRecompute(root.ports())();
          if (swept.ok) {
            settleAttempt(ANALYTICS_SWEEP_FN, run, swept.value, root.edge);
          }
        },
      )(decodePolicySweepRun(tick, ANALYTICS_SWEEP_FN)),
  );

  return {
    rebuildBusyOnAppointmentChange,
    rebuildCapacityOnBusyChange,
    rebuildCapacityOnExceptionChange,
    rebuildCapacityOnRosterChange,
    rebuildCapacityOnLocationChange,
    rebuildCapacityOnSettingsChange,
    sweepCapacityDaily,
    closeEndedPeriodsDaily,
    foldServiceChangesDaily,
    sweepProgramImagesDaily,
    sampleBarberLeadTimeDaily,
    requestWaitlist,
    cancelWaitlist,
    matchWaitlistOnBusyChange,
    sweepWaitlistOffers,
    dispatchClientProjections,
    recomputeClientStatsOnPolicyChange,
    continueClientStatsPolicyRecompute,
    sweepClientStatsPolicyDaily,
    writeAnalyticsDayOnExceptionChange,
    continueAnalyticsRecomputeOnJobWrite,
    sweepAnalyticsDaysDaily,
  };
}
