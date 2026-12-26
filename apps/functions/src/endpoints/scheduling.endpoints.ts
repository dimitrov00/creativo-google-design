import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  amendRosterBreaks as amendRosterBreaksPipeline,
  rebuildCapacity,
  setDayExceptions as setDayExceptionsPipeline,
  setRosterWeek as setRosterWeekPipeline,
} from '@creativo/domains/scheduling/pipelines';
import { retryingTrigger } from '../edge';
import { CRON_TIME_ZONE } from '../lib/cron-zone';
import {
  BUSY_DOC,
  EXCEPTION_DOC,
  LOCATION_DOC,
  LOG_DIGEST_SECRETS,
  SCHEDULE_DOC,
  SETTINGS_DOC,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import {
  decodeAmendRosterBreaks,
  decodeSetDayExceptions,
  decodeSetRosterWeek,
} from '../wire/roster.wire';
import {
  CapacitySource,
  decodeCapacityEvent,
  failOnRefusal,
  type DocumentWriteEvent,
} from '../wire/triggers.wire';
import { refusalOf } from '../wire/wire-read';

const REBUILD_CAPACITY_ON_BUSY_FN = 'rebuildCapacityOnBusyChange';

/** One capacity entry point: its write decoded to the rebuild's scope (none: nothing to do). */
async function rebuildCapacityFrom(
  source: CapacitySource,
  params?: { readonly docId?: string; readonly barberId?: string },
): Promise<void> {
  const cmd = decodeCapacityEvent(source, params);
  if (cmd === null) return;
  failOnRefusal(await rebuildCapacity(root.ports())(cmd));
}

const REBUILD_CAPACITY_ON_EXCEPTION_FN = 'rebuildCapacityOnExceptionChange';

const REBUILD_CAPACITY_ON_ROSTER_FN = 'rebuildCapacityOnRosterChange';

const REBUILD_CAPACITY_ON_LOCATION_FN = 'rebuildCapacityOnLocationChange';

const REBUILD_CAPACITY_ON_SETTINGS_FN = 'rebuildCapacityOnSettingsChange';

export function createSchedulingEndpoints() {
  /**
   * A chair's standing breaks changed «from this day on» (owner, 2026-11-06):
   * one roster write, the roster's one door from the desk. Its capacity
   * rebuild and its audit row ride the roster's own triggers.
   */
  const amendRosterBreaks = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.AmendRosterBreaks, null),
      root.ports,
      decodeAmendRosterBreaks,
      (ports, cmd) => amendRosterBreaksPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A chair's whole week from a day on — the hours editor's save (owner,
   * 2026-11-06): one roster write, its capacity rebuild and audit row on the
   * roster's own triggers.
   */
  const setRosterWeek = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetRosterWeek, null),
      root.ports,
      decodeSetRosterWeek,
      (ports, cmd) => setRosterWeekPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A barber's days off, blocks and one-day breaks, changed as one act — the
   * staff schedule's four pens (team onboarding O4). `scheduleExceptions`
   * has no client writer: the callable judges whose days the caller may
   * change on their stored account, writes the changed days and one
   * `TEAM_DAY_EXCEPTIONS_CHANGED` row per barber in one commit. The capacity
   * rebuild of each day rides the document's own trigger.
   */
  const setDayExceptions = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetDayExceptions, null),
      root.ports,
      decodeSetDayExceptions,
      (ports, cmd) => setDayExceptionsPipeline(ports)(cmd),
      refusalOf,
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

  return {
    amendRosterBreaks,
    setRosterWeek,
    setDayExceptions,
    rebuildCapacityOnBusyChange,
    rebuildCapacityOnExceptionChange,
    rebuildCapacityOnRosterChange,
    rebuildCapacityOnLocationChange,
    rebuildCapacityOnSettingsChange,
    sweepCapacityDaily,
  };
}
