import {
  onDocumentCreated,
  onDocumentWritten,
} from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  deliverNotice,
  noticeAppointmentWrite,
  sweepReminders,
} from '@creativo/domains/notifications/pipelines';
import { logRefusal } from '../adapters/firestore-tx.adapter';
import { retryingTrigger } from '../edge';
import { CRON_TIME_ZONE } from '../lib/cron-zone';
import {
  APPOINTMENT_DOC,
  NOTICE_DELIVERY_SECRETS,
  NOTIFICATION_DOC,
  root,
} from '../runtime';
import {
  decodeDeliverNoticeEvent,
  decodeNoticeAppointmentWriteEvent,
  type DocumentCreateEvent,
  type DocumentWriteEvent,
  failOnRefusal,
} from '../wire/triggers.wire';

const NOTICE_APPOINTMENT_FN = 'noticeAppointmentWrite';
const DELIVER_NOTICE_FN = 'deliverNotice';

/** A trigger side the read-time guard refused, logged where it was refused. */
const logRefusedSide = (error: RepositoryError): void =>
  logRefusal(root.edge.log, error);

/**
 * The notices (`docs/designs/notifications.md`): who hears about an
 * appointment write, the clients' reminders, and the delivery of every
 * inbox notice to its reader's devices and e-mail (instantiated after
 * global options).
 */
export function createNoticeEndpoints() {
  /**
   * Every appointment write is weighed for news — a booking, a move, a
   * restaff, a cancellation — and each person it concerns, other than the
   * one who made it, gets a notice in their inbox. Retried: each notice's
   * id is the event's, so a redelivery writes nothing twice.
   */
  const noticeAppointmentWrite_ = onDocumentWritten(
    { document: APPOINTMENT_DOC, retry: true },
    retryingTrigger(
      { fn: NOTICE_APPOINTMENT_FN, timeoutSeconds: null },
      root.edge,
      async (event: DocumentWriteEvent<{ readonly appointmentId: string }>) => {
        failOnRefusal(
          await noticeAppointmentWrite(root.notices())(
            decodeNoticeAppointmentWriteEvent(event, logRefusedSide),
          ),
        );
      },
    ),
  );

  /**
   * Every quarter hour, the confirmed visits that entered the reminder
   * horizon since the last run (an hour before the free-cancellation
   * window closes, a day ahead at least) each get one reminder. The cursor
   * lives in the run's own transaction, so a missed run is caught up by
   * the next and a retried one reminds nobody twice.
   */
  const sweepRemindersEvery15Min = onSchedule(
    { schedule: 'every 15 minutes', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      failOnRefusal(await sweepReminders(root.notices())());
    },
  );

  /**
   * A new inbox notice goes to every device its reader subscribed, and a
   * client's own visit to their e-mail too. Never retried: a push that
   * went out must not go out twice; the inbox keeps the notice whatever
   * happens here.
   */
  const deliverNotice_ = onDocumentCreated(
    { document: NOTIFICATION_DOC, retry: false, ...NOTICE_DELIVERY_SECRETS },
    retryingTrigger(
      { fn: DELIVER_NOTICE_FN, timeoutSeconds: null },
      root.edge,
      async (
        event: DocumentCreateEvent<{
          readonly userId: string;
          readonly notificationId: string;
        }>,
      ) => {
        const cmd = decodeDeliverNoticeEvent(event);
        if (cmd === null) return;
        failOnRefusal(await deliverNotice(root.delivery())(cmd));
      },
    ),
  );

  return {
    noticeAppointmentWrite: noticeAppointmentWrite_,
    sweepRemindersEvery15Min,
    deliverNotice: deliverNotice_,
  };
}
