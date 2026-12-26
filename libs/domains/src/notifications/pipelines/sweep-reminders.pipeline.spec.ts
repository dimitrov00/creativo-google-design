import { describe, expect, it } from 'vitest';
import { BookingPolicy } from '@creativo/domains/booking/components';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import {
  AppointmentId,
  Result,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { appointmentFixture } from '@creativo/domains/booking/testing';
import {
  bodyOf,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  fixtureHash,
  memoryStore,
  memoryTxPorts,
  recordingTelemetry,
} from '@creativo/domains/contracts/testing';
import {
  REMINDER_SWEEP_STEP_MS,
  reminderNotificationId,
  sweepReminders,
} from './sweep-reminders.pipeline';

const HOUR_MS = 3_600_000;
const NOW = FIXTURE_NOW_UTC_MS;
const at = (hoursFromNow: number) =>
  UtcEpochMs.plusMs(NOW, hoursFromNow * HOUR_MS);
const SWEEP_KEY = 'backfillJobs/appointmentReminders';

const visitAt = (hoursFromNow: number, id: string) =>
  appointmentFixture({
    id: AppointmentId.of(id),
    utcEpochMs: at(hoursFromNow),
  });

function rig(
  visits: readonly ReturnType<typeof visitAt>[],
  cursorHours: number | null,
) {
  const store = memoryStore(
    visits.map((visit) => ({
      path: ['appointments', visit.id],
      body: bodyOf(visit),
    })),
  );
  if (cursorHours !== null) {
    store.set(SWEEP_KEY, {
      remindedThroughUtcMs: at(cursorHours),
      updatedAtUtcMs: NOW,
    });
  }
  const tx = memoryTxPorts(store);
  const run = sweepReminders({
    ...tx,
    loadPolicy: async () => Result.ok(BookingPolicy.DEFAULT),
    log: recordingTelemetry().log,
  });
  return { store, tx, run };
}

const reminderKey = (visit: ReturnType<typeof visitAt>) =>
  `users/${FIXTURE_IDS.client}/notifications/${reminderNotificationId(
    visit.id,
    visit.utcEpochMs,
    fixtureHash,
  )}`;

describe('sweepReminders', () => {
  it('reminds the visits starting after the cursor through now + 25 h, and moves it', async () => {
    const due = visitAt(24.9, 'due');
    const early = visitAt(24.5, 'early');
    const late = visitAt(25.5, 'late');
    const { store, run } = rig([due, early, late], 24.75);
    expect(await run()).toEqual(
      Result.ok({ reminded: 1, remindedThroughUtcMs: at(25) }),
    );
    expect(store.get(reminderKey(due))).toEqual({
      sentAtUtcMs: NOW,
      readAtUtcMs: null,
      notificationTopic: NotificationTopic.AppointmentReminder,
      appointmentId: due.id,
      localDate: due.localDate,
      startMinutes: due.startMinutes,
    });
    expect(store.has(reminderKey(early))).toBe(false);
    expect(store.has(reminderKey(late))).toBe(false);
    expect(store.get(SWEEP_KEY)).toEqual({
      remindedThroughUtcMs: at(25),
      updatedAtUtcMs: NOW,
    });
  });

  it('looks one step back on its first run', async () => {
    const due = visitAt(25 - REMINDER_SWEEP_STEP_MS / HOUR_MS / 2, 'due');
    const { store, run } = rig([due], null);
    await run();
    expect(store.has(reminderKey(due))).toBe(true);
  });

  it('never reminds one visit twice', async () => {
    const due = visitAt(24.9, 'due');
    const { store, tx, run } = rig([due], 24.75);
    store.set(reminderKey(due), { notificationTopic: 'APPOINTMENT_REMINDER' });
    expect(await run()).toEqual(
      Result.ok({ reminded: 0, remindedThroughUtcMs: at(25) }),
    );
    expect(tx.plans).toHaveLength(1);
  });

  it('writes nothing while the cursor is ahead of the horizon', async () => {
    const { tx, run } = rig([visitAt(24.9, 'due')], 30);
    expect(await run()).toEqual(
      Result.ok({ reminded: 0, remindedThroughUtcMs: null }),
    );
    expect(tx.plans).toEqual([[]]);
  });
});
