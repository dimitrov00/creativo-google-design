import { describe, expect, it } from 'vitest';
import { ReminderSystem } from '@creativo/domains/notifications/systems';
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
  hourCount,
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
      remindedThroughAppointmentId: null,
      updatedAtUtcMs: NOW,
    });
  }
  const tx = memoryTxPorts(store);
  const run = sweepReminders({
    ...tx,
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
  it('reminds 72 h and 24 h bookings together at their own deadlines after a policy change', async () => {
    const prior = appointmentFixture({
      id: AppointmentId.of('old-terms'),
      agreedCancellationWindowHours: hourCount(72),
      utcEpochMs: at(72.9),
    });
    const recent = visitAt(24.9, 'new-terms');
    const later = visitAt(72.9, 'not-due');
    const { store, run } = rig([prior, recent, later], -0.25);
    expect(await run()).toEqual(
      Result.ok({ reminded: 2, remindedThroughUtcMs: NOW }),
    );
    expect(store.has(reminderKey(prior))).toBe(true);
    expect(store.has(reminderKey(recent))).toBe(true);
    expect(store.has(reminderKey(later))).toBe(false);
    expect(await run()).toEqual(
      Result.ok({ reminded: 0, remindedThroughUtcMs: null }),
    );
  });

  it('reminds visits due after the cursor through now and moves it', async () => {
    const due = visitAt(24.9, 'due');
    const early = visitAt(24.5, 'early');
    const late = visitAt(25.5, 'late');
    const { store, run } = rig([due, early, late], -0.25);
    expect(await run()).toEqual(
      Result.ok({ reminded: 1, remindedThroughUtcMs: NOW }),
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
      remindedThroughUtcMs: NOW,
      remindedThroughAppointmentId: null,
      updatedAtUtcMs: NOW,
    });
  });

  it('pages a tie at the current instant by document id despite deletion of the cursor row', async () => {
    const size = ReminderSystem.PAGE_SIZE;
    const visits = Array.from({ length: 2 * size + 1 }, (_, index) =>
      visitAt(25, 'tie-' + String(index).padStart(3, '0')),
    );
    const { run, store, tx } = rig([...visits].reverse(), null);
    expect(await run()).toEqual(
      Result.ok({ reminded: size, remindedThroughUtcMs: NOW }),
    );
    const last = visits[size - 1];
    if (!last) throw new Error('test page is empty');
    expect(store.get(SWEEP_KEY)).toMatchObject({
      remindedThroughAppointmentId: last.id,
    });
    store.delete('appointments/' + last.id);
    expect(await run()).toEqual(
      Result.ok({ reminded: size, remindedThroughUtcMs: NOW }),
    );
    expect(await run()).toEqual(
      Result.ok({ reminded: 1, remindedThroughUtcMs: NOW }),
    );
    expect(await run()).toEqual(
      Result.ok({ reminded: 0, remindedThroughUtcMs: null }),
    );
    expect(store.get(SWEEP_KEY)).toMatchObject({
      remindedThroughAppointmentId: null,
    });
    expect(
      tx.transactions.flatMap((step) => step.queries.map((q) => q.limit)),
    ).toEqual([size, size, size]);
    for (const visit of visits)
      expect(store.has(reminderKey(visit))).toBe(true);
  });

  it('looks one step back on its first run', async () => {
    const due = visitAt(25 - REMINDER_SWEEP_STEP_MS / HOUR_MS / 2, 'due');
    const { store, run } = rig([due], null);
    await run();
    expect(store.has(reminderKey(due))).toBe(true);
  });

  it('never reminds one visit twice', async () => {
    const due = visitAt(24.9, 'due');
    const { store, tx, run } = rig([due], -0.25);
    store.set(reminderKey(due), { notificationTopic: 'APPOINTMENT_REMINDER' });
    expect(await run()).toEqual(
      Result.ok({ reminded: 0, remindedThroughUtcMs: NOW }),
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
