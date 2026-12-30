import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import {
  AnalyticsDaySource,
  writeAnalyticsDay,
} from '@creativo/domains/analytics/pipelines';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { projectClientStats } from '@creativo/domains/customers/pipelines';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { AppointmentId } from '@creativo/domains/foundation/primitives';
import {
  reconcileVisitPoints,
  trackReferrals,
} from '@creativo/domains/loyalty/pipelines';
import { rebuildBusy } from '@creativo/domains/scheduling/pipelines';
import { logRefusal } from '../adapters/firestore-tx.adapter';
import { retryingTrigger } from '../edge';
import { APPOINTMENT_DOC, root } from '../runtime';
import {
  combinedReport,
  decodeDispatchProjectionsEvent,
  decodeRebuildBusyEvent,
  projectionReport,
  settleAttempt,
} from '../wire/triggers.wire';

const REBUILD_BUSY_FN = 'rebuildBusyOnAppointmentChange';

/**
 * A trigger side the read-time guard refused, logged where it was refused
 * (edge-hardening D-4) under the one phrase every functions read site uses
 * (`logRefusal`, `'malformed document refused'`): its path and the
 * offending field — what the attempt line, which carries codes only, never
 * names.
 */
const logRefusedSide = (error: RepositoryError): void =>
  logRefusal(root.edge.log, error);

const DISPATCH_FN = 'dispatchClientProjections';

export function createProjectionsEndpoints() {
  /**
   * Both sides of an appointment write re-derive the busy days they touch (a
   * reschedule frees one, fills another) — and, since staff analytics v2,
   * the stored figures of every PAST day they touch (`writeAnalyticsDay`,
   * the same decoded sides as its `'APPOINTMENT'` command; the writer runs
   * whatever the busy rebuild answered). The two answers settle as one
   * attempt (`combinedReport`): transient when either is, each idempotent.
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
        // Only a completed side can earn or unwind an award. The event
        // selects the visit. The transaction verifies its current occupants,
        // service outcomes and terms, even on a late or duplicate delivery.
        const id = AppointmentId.parse(event.params.appointmentId);
        const completed =
          event.data?.before?.data()?.['bookingStatus'] ===
            BookingStatus.Completed ||
          event.data?.after?.data()?.['bookingStatus'] ===
            BookingStatus.Completed;
        const awards =
          completed && id.ok
            ? await reconcileVisitPoints(ports)(id.value)
            : null;
        settleAttempt(
          DISPATCH_FN,
          event,
          combinedReport(stats, referrals, awards),
          root.edge,
        );
      },
    ),
  );

  return { rebuildBusyOnAppointmentChange, dispatchClientProjections };
}
