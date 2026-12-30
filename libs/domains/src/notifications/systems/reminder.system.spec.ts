import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  BookingPolicy,
  CancellationReason,
  CancellationReasonSet,
} from '@creativo/domains/booking/components';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  AppointmentId,
  HourCount,
  ReminderSweepId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { appointmentFixture } from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import { ReminderSystem, type ReminderWindow } from './reminder.system';

const HOUR_MS = 3_600_000;
const STEP_MS = 15 * 60_000;
const NOW = FIXTURE_NOW_UTC_MS;
const at = (hours: number): UtcEpochMs =>
  UtcEpochMs.plusMs(NOW, hours * HOUR_MS);

const visitAt = (
  hours: number,
  id = `appt-${hours}`,
  overrides: Parameters<typeof appointmentFixture>[0] = {},
): Appointment =>
  appointmentFixture({
    id: AppointmentId.of(id),
    utcEpochMs: at(hours),
    ...overrides,
  });

describe('Reminder due instant', () => {
  it.each([
    [0, 25],
    [2, 25],
    [24, 25],
    [48, 49],
    [72, 73],
  ])('uses the agreed %i h notice and a %i h lead', (hours, lead) => {
    const window = HourCount.of(hours);
    if (!window.ok) throw new Error('a broken window');
    expect(BookingPolicy.reminderDueUtcMs(window.value, at(lead))).toBe(NOW);
  });
});

describe('ReminderSystem.window', () => {
  const sweep = (hours: number) => ({
    id: ReminderSweepId.FIXED,
    remindedThroughUtcMs: at(hours),
    remindedThroughAppointmentId: null,
    updatedAtUtcMs: NOW,
  });

  it('reads due reminders from the cursor through now, catching up after downtime', () => {
    expect(ReminderSystem.window(sweep(-30), NOW, STEP_MS)).toEqual({
      afterUtcMs: at(-30),
      afterAppointmentId: null,
      throughUtcMs: NOW,
    });
  });

  it('starts one step back the first time', () => {
    expect(ReminderSystem.window(null, NOW, STEP_MS)).toEqual({
      afterUtcMs: at(-0.25),
      afterAppointmentId: null,
      throughUtcMs: NOW,
    });
  });

  it('is empty when the cursor is at or past the horizon', () => {
    expect(ReminderSystem.window(sweep(0), NOW, STEP_MS)).toBeNull();
    expect(ReminderSystem.window(sweep(1), NOW, STEP_MS)).toBeNull();
  });
});

describe('ReminderSystem.run', () => {
  const window: ReminderWindow = {
    afterUtcMs: at(-0.25),
    afterAppointmentId: null,
    throughUtcMs: NOW,
  };

  it('reminds each confirmed visit with a client account inside the window', () => {
    const run = ReminderSystem.run(window, [visitAt(24.8), visitAt(25)]);
    expect(run.reminders.map((r) => r.payload)).toEqual([
      {
        notificationTopic: NotificationTopic.AppointmentReminder,
        appointmentId: AppointmentId.of('appt-24.8'),
        localDate: visitAt(24.8).localDate,
        startMinutes: visitAt(24.8).startMinutes,
      },
      {
        notificationTopic: NotificationTopic.AppointmentReminder,
        appointmentId: AppointmentId.of('appt-25'),
        localDate: visitAt(25).localDate,
        startMinutes: visitAt(25).startMinutes,
      },
    ]);
    expect(run.reminders.map((r) => r.recipientUserId)).toEqual([
      FIXTURE_IDS.client,
      FIXTURE_IDS.client,
    ]);
    expect(run.remindedThroughUtcMs).toBe(window.throughUtcMs);
  });

  it('skips started visits and those booked after their reminder fell due', () => {
    const run = ReminderSystem.run({ ...window, afterUtcMs: at(-26) }, [
      visitAt(0, 'started', { bookedAtUtcMs: at(-48) }),
      visitAt(24.9, 'last-minute', { bookedAtUtcMs: NOW }),
    ]);
    expect(run.reminders).toEqual([]);
  });

  it('skips a walk-in, a cancelled or pending visit, and the window edges', () => {
    const walkIn = visitAt(24.8, 'walk-in', { ownerUserId: null });
    const pending = visitAt(24.9, 'pending', {
      lifecycle: BookingLifecycle.pending(NOW),
    });
    const gone = visitAt(24.9, 'gone', {
      lifecycle: BookingLifecycle.cancel(
        NOW,
        CancellationReasonSet.of([CancellationReason.ClientUnwell]),
      ),
    });
    const edge = visitAt(24.75, 'edge');
    const beyond = visitAt(25.1, 'beyond');
    const run = ReminderSystem.run(window, [
      edge,
      walkIn,
      pending,
      gone,
      beyond,
    ]);
    expect(run.reminders).toEqual([]);
  });

  it('stops the cursor at the last visit of a full page', () => {
    const page = Array.from({ length: ReminderSystem.PAGE_SIZE }, (_, i) =>
      visitAt(24.76 + i * 0.0001, `appt-${i}`),
    );
    const run = ReminderSystem.run(window, page);
    expect(run.reminders).toHaveLength(ReminderSystem.PAGE_SIZE);
    expect(run.remindedThroughUtcMs).toBe(
      page[page.length - 1]?.reminderDueUtcMs,
    );
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const visits = deepFreeze([visitAt(24.8), visitAt(24.9)]);
    const frozen = deepFreeze(window);
    const once = ReminderSystem.run(frozen, visits);
    expect(ReminderSystem.run(frozen, visits)).toEqual(once);
  });
});
