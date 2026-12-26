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

function policyWithWindow(hours: number): BookingPolicy {
  const window = HourCount.of(hours);
  if (!window.ok) throw new Error('a broken window');
  return { ...BookingPolicy.DEFAULT, cancellationWindowHours: window.value };
}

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

describe('ReminderSystem.leadMs', () => {
  it('lands an hour before the free-cancellation window closes', () => {
    expect(ReminderSystem.leadMs(policyWithWindow(24))).toBe(25 * HOUR_MS);
    expect(ReminderSystem.leadMs(policyWithWindow(48))).toBe(49 * HOUR_MS);
  });

  it('is never less than a day ahead', () => {
    expect(ReminderSystem.leadMs(policyWithWindow(0))).toBe(25 * HOUR_MS);
    expect(ReminderSystem.leadMs(policyWithWindow(2))).toBe(25 * HOUR_MS);
  });
});

describe('ReminderSystem.window', () => {
  const lead = 25 * HOUR_MS;
  const sweep = (hours: number) => ({
    id: ReminderSweepId.FIXED,
    remindedThroughUtcMs: at(hours),
    updatedAtUtcMs: NOW,
  });

  it('reads from the cursor through now + lead', () => {
    expect(ReminderSystem.window(sweep(24.75), NOW, lead, STEP_MS)).toEqual({
      afterUtcMs: at(24.75),
      throughUtcMs: at(25),
    });
  });

  it('starts one step back the first time', () => {
    expect(ReminderSystem.window(null, NOW, lead, STEP_MS)).toEqual({
      afterUtcMs: at(24.75),
      throughUtcMs: at(25),
    });
  });

  it('never reminds a visit already begun, after a long outage', () => {
    expect(ReminderSystem.window(sweep(-30), NOW, lead, STEP_MS)).toEqual({
      afterUtcMs: NOW,
      throughUtcMs: at(25),
    });
  });

  it('is empty when the cursor is at or past the horizon', () => {
    expect(ReminderSystem.window(sweep(25), NOW, lead, STEP_MS)).toBeNull();
    expect(ReminderSystem.window(sweep(49), NOW, lead, STEP_MS)).toBeNull();
  });
});

describe('ReminderSystem.run', () => {
  const window: ReminderWindow = {
    afterUtcMs: at(24.75),
    throughUtcMs: at(25),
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
    expect(run.remindedThroughUtcMs).toBe(page[page.length - 1]?.utcEpochMs);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const visits = deepFreeze([visitAt(24.8), visitAt(24.9)]);
    const frozen = deepFreeze(window);
    const once = ReminderSystem.run(frozen, visits);
    expect(ReminderSystem.run(frozen, visits)).toEqual(once);
  });
});
