import {
  type AppointmentId,
  NotificationId,
  Result,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { WriteOp } from '@creativo/domains/contracts/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  Collections,
  QueryOp,
  REMINDER_SWEEP_DOC,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type {
  InboxNotification,
  ReminderSweep,
} from '@creativo/domains/notifications/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  LogPorts,
  QuerySpec,
} from '@creativo/domains/contracts/ports';
import {
  ReminderSystem,
  type ReminderWindow,
} from '@creativo/domains/notifications/systems';

/** How often the sweep runs — the scheduler's step, and the first run's look-back. */
export const REMINDER_SWEEP_STEP_MS = 15 * 60_000;

export type SweepRemindersAnswer = {
  /** Reminders written this run. */
  readonly reminded: number;
  /** Where the cursor stopped; `null` when nothing was due (the cursor stays). */
  readonly remindedThroughUtcMs: UtcEpochMs | null;
};

export type SweepRemindersPorts = CommitPorts &
  HashPorts &
  ClockPorts &
  LogPorts;

/** The deterministic id of a visit's reminder — a moved visit is reminded again at its new start. */
export function reminderNotificationId(
  appointmentId: AppointmentId,
  utcEpochMs: UtcEpochMs,
  hash: (input: string) => string,
): NotificationId {
  return NotificationId.of(hash(`reminder${appointmentId}${utcEpochMs}`));
}

/**
 * The visits one run reads: `CONFIRMED`, reminder due inside the window,
 * earliest first, one page — on the `appointments (bookingStatus ASC,
 * reminderDueUtcMs ASC)` composite of `firestore.indexes.json`.
 */
export function reminderQuery(window: ReminderWindow): QuerySpec {
  const query: QuerySpec = {
    collection: [Collections.Appointments],
    where: [
      {
        field: 'bookingStatus',
        op: QueryOp.Eq,
        value: BookingStatus.Confirmed,
      },
      {
        field: 'reminderDueUtcMs',
        op: window.afterAppointmentId === null ? QueryOp.Gt : QueryOp.Gte,
        value: window.afterUtcMs,
      },
      {
        field: 'reminderDueUtcMs',
        op: QueryOp.Lte,
        value: window.throughUtcMs,
      },
    ],
    orderBy: [{ field: 'reminderDueUtcMs', descending: false }],
    limit: ReminderSystem.PAGE_SIZE,
  };
  return window.afterAppointmentId === null
    ? query
    : { ...query, startAfter: [window.afterUtcMs, window.afterAppointmentId] };
}

const SWEEP_PATH = [Collections.BackfillJobs, REMINDER_SWEEP_DOC];

/** What the transaction read: the window, the visits and the visits already reminded. */
type SweepRead = {
  readonly window: ReminderWindow | null;
  readonly visits: readonly Appointment[];
  readonly reminded: ReadonlySet<AppointmentId>;
};

/**
 * `sweepReminders` — the client's day-before reminder
 * (`docs/designs/notifications.md` §3, the rule is `ReminderSystem`). Every
 * 15 minutes, in ONE transaction: read the cursor
 * (`backfillJobs/appointmentReminders`), one page of confirmed visits
 * whose reminders fell due since the cursor through now, and the reminder
 * each would get under its deterministic id. Write the reminders still
 * missing and move the cursor.
 * Two runs never remind one window twice: the second reads the first's
 * cursor. The delivery rides each reminder's creation (`deliverNotice`).
 */
export const sweepReminders =
  (ports: SweepRemindersPorts) =>
  async (): Promise<Result<SweepRemindersAnswer, RepositoryError>> => {
    const nowUtcMs = ports.nowUtcMs();

    const committed = await ports.commit(
      async (tx): Promise<SweepRead> => {
        const sweep = await tx.get<ReminderSweep>(SWEEP_PATH);
        const window = ReminderSystem.window(
          sweep,
          nowUtcMs,
          REMINDER_SWEEP_STEP_MS,
        );
        if (window === null) {
          return { window, visits: [], reminded: new Set<AppointmentId>() };
        }
        const visits = await tx.query<Appointment>(reminderQuery(window));
        // Only a visit with a client account can have a reminder.
        const owned: Appointment[] = [];
        const paths: (readonly string[])[] = [];
        for (const visit of visits) {
          if (visit.ownerUserId === null) continue;
          owned.push(visit);
          paths.push([
            Collections.Users,
            visit.ownerUserId,
            Subcollections.Notifications,
            reminderNotificationId(visit.id, visit.utcEpochMs, ports.hash),
          ]);
        }
        const found = await tx.getAll<InboxNotification>(paths);
        const reminded = new Set<AppointmentId>();
        for (let i = 0; i < owned.length; i++) {
          if (found[i] !== null) reminded.add((owned[i] as Appointment).id);
        }
        return { window, visits, reminded };
      },
      (
        read,
      ): Result<
        SweepRemindersAnswer & { readonly writes: readonly WriteOp[] },
        never
      > => {
        if (read.window === null) {
          return Result.ok({
            reminded: 0,
            remindedThroughUtcMs: null,
            writes: [],
          });
        }
        const run = ReminderSystem.run(read.window, read.visits);
        const writes: WriteOp[] = [];
        for (const reminder of run.reminders) {
          if (read.reminded.has(reminder.appointment.id)) continue;
          const notification: InboxNotification = {
            id: reminderNotificationId(
              reminder.appointment.id,
              reminder.appointment.utcEpochMs,
              ports.hash,
            ),
            sentAtUtcMs: nowUtcMs,
            readAtUtcMs: null,
            ...reminder.payload,
          };
          const { id, ...body } = notification;
          writes.push(
            WriteOp.create(
              [
                Collections.Users,
                reminder.recipientUserId,
                Subcollections.Notifications,
                id,
              ],
              body,
            ),
          );
        }
        writes.push(
          WriteOp.set(SWEEP_PATH, {
            remindedThroughUtcMs: run.remindedThroughUtcMs,
            remindedThroughAppointmentId: run.remindedThroughAppointmentId,
            updatedAtUtcMs: nowUtcMs,
          }),
        );
        return Result.ok({
          reminded: writes.length - 1,
          remindedThroughUtcMs: run.remindedThroughUtcMs,
          writes,
        });
      },
    );
    if (!committed.ok) return committed;
    ports.log('info', LogEvent.RemindersSwept, {
      reminded: committed.value.reminded,
      remindedThroughUtcMs: committed.value.remindedThroughUtcMs,
    });
    return Result.ok(committed.value);
  };
