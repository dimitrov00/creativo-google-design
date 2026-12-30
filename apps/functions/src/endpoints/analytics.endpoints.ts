import {
  decodeRebookReminder,
  decodeReadRebookReport,
} from '../wire/rebook-trial.wire';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import {
  continueAnalyticsRecompute,
  rebookReminder as rebookReminderPipeline,
  readRebookReport as readRebookReportPipeline,
  trackBookingLink as trackBookingLinkPipeline,
  readBookingLinkReport as readBookingLinkReportPipeline,
  readTillMonth as readTillMonthPipeline,
  sampleLeadTime,
  setAnalyticsGoal as setAnalyticsGoalPipeline,
  staffAnalytics as staffAnalyticsPipeline,
  startAnalyticsRecompute,
  writeAnalyticsDay,
} from '@creativo/domains/analytics/pipelines';
import { Callables } from '@creativo/domains/contracts/ports';
import { retryingTrigger, throttledCallable, tokenBucket } from '../edge';
import {
  decodeTrackBookingLink,
  decodeReadBookingLinkReport,
} from '../wire/booking-link.wire';
import { decodeReadTillMonth } from '../wire/till-month.wire';
import { CRON_TIME_ZONE } from '../lib/cron-zone';
import {
  ANALYTICS_RECOMPUTE_JOB_DOC,
  EXCEPTION_DOC,
  LARGE_MEMORY,
  LOG_DIGEST_SECRETS,
  nowUtcMs,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import {
  decodeSetAnalyticsGoal,
  decodeStaffAnalytics,
} from '../wire/analytics.wire';
import {
  POLICY_STEP_TIMEOUT_SECONDS,
  decodeAnalyticsDayEvent,
  decodeAnalyticsStepEvent,
  decodePolicySweepRun,
  failOnRefusal,
  projectionReport,
  settleAttempt,
} from '../wire/triggers.wire';
import { refusalOf } from '../wire/wire-read';

const WRITE_DAY_ON_EXCEPTION_FN = 'writeAnalyticsDayOnExceptionChange';

const ANALYTICS_STEP_FN = 'continueAnalyticsRecomputeOnJobWrite';

const ANALYTICS_SWEEP_FN = 'sweepAnalyticsDaysDaily';

export function createAnalyticsEndpoints() {
  // Before any database read. Standard App Check, session revision and
  // read-as checks remain at the shared callable boundary.
  const trackBookingLink = onCall(
    { ...LOG_DIGEST_SECRETS, maxInstances: 2 },
    throttledCallable(
      tokenBucket({ capacity: 20, refillMsPerCall: 500 }, nowUtcMs),
      wiredCallable(
        plain(Callables.TrackBookingLink, null),
        root.ports,
        decodeTrackBookingLink,
        (ports, cmd) => trackBookingLinkPipeline(ports)(cmd),
        refusalOf,
      ),
    ),
  );
  const rebookReminder = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.RebookReminder, null),
      root.ports,
      decodeRebookReminder,
      (ports, cmd) => rebookReminderPipeline(ports)(cmd),
      refusalOf,
    ),
  );
  const readRebookReport = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ReadRebookReport, null),
      root.ports,
      decodeReadRebookReport,
      (ports, cmd) => readRebookReportPipeline(ports)(cmd),
      refusalOf,
    ),
  );
  const readTillMonth = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ReadTillMonth, null),
      root.ports,
      decodeReadTillMonth,
      (ports, cmd) => readTillMonthPipeline(ports)(cmd),
      refusalOf,
    ),
  );
  const readBookingLinkReport = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ReadBookingLinkReport, null),
      root.ports,
      decodeReadBookingLinkReport,
      (ports, cmd) => readBookingLinkReportPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A staff analytics report (`docs/designs/staff-analytics-v2.md`) —
   * read-only: the caller's stored record, the shop's rosters, departures,
   * the period's stored day documents (with `analytics.storedDays` on) and
   * the live days' visits read and computed into one report; nothing is
   * written. On the larger instance: a shop-year reads ~5,000 documents. Its
   * store failure leaves as the platform's bare INTERNAL (`failureCode:
   * null`): the analytics codes name no repository failure, and the screen
   * words every unexpected failure alike.
   */
  const staffAnalytics = onCall(
    { ...LOG_DIGEST_SECRETS, memory: LARGE_MEMORY },
    wiredCallable(
      plain(Callables.StaffAnalytics, null),
      root.analytics,
      decodeStaffAnalytics,
      (ports, cmd) => staffAnalyticsPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A scope's takings goal for a month (staff analytics v2 PR 6, CUJ 6): the
   * barber's own, or the admin's shop goal — `analyticsGoals/{key}` and its
   * `ANALYTICS_GOAL_SET` row in one commit, on the report's ports (the same
   * bundle: the caller, the records and shops for the scope and the clock,
   * and the commit).
   */
  const setAnalyticsGoal = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetAnalyticsGoal, null),
      root.analytics,
      decodeSetAnalyticsGoal,
      (ports, cmd) => setAnalyticsGoalPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /** 04:00 — an hour after the capacity sweep, so it samples a repaired rollup. */
  const sampleBarberLeadTimeDaily = onSchedule(
    { schedule: 'every day 04:00', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      failOnRefusal(await sampleLeadTime(root.ports())());
    },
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
    staffAnalytics,
    rebookReminder,
    readRebookReport,
    trackBookingLink,
    readBookingLinkReport,
    readTillMonth,
    setAnalyticsGoal,
    sampleBarberLeadTimeDaily,
    writeAnalyticsDayOnExceptionChange,
    continueAnalyticsRecomputeOnJobWrite,
    sweepAnalyticsDaysDaily,
  };
}
