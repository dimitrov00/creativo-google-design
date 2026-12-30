import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  type AppointmentId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { NotificationPayload } from '@creativo/domains/notifications/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { ReminderSweep } from '@creativo/domains/notifications/entities';
import type { NoticePlan } from './appointment-notice.system';

/** The visits one sweep run reminds at most — a longer run carries on next time. */
const PAGE_SIZE = 200;

/** The visits a run reads: reminders due after `afterUtcMs`, up to and at `throughUtcMs`. */
export type ReminderWindow = {
  readonly afterUtcMs: UtcEpochMs;
  readonly afterAppointmentId: AppointmentId | null;
  readonly throughUtcMs: UtcEpochMs;
};

/** One run's decision: the reminders to write and where the cursor stops. */
export type ReminderRun = {
  readonly reminders: readonly (NoticePlan & {
    readonly appointment: Appointment;
  })[];
  readonly remindedThroughUtcMs: UtcEpochMs;
  readonly remindedThroughAppointmentId: AppointmentId | null;
};

/**
 * A visit's indexed due instant follows the notice agreed when booked,
 * even after a policy change. A single cursor orders all due instants
 * regardless of how many different windows are still in effect.
 */
export const ReminderSystem = {
  PAGE_SIZE,

  /** Start one tick back at first launch. A missed run catches up
   * one bounded page at a time, excluding visits already underway. */
  window(
    sweep: ReminderSweep | null,
    nowUtcMs: UtcEpochMs,
    stepMs: number,
  ): ReminderWindow | null {
    const throughUtcMs = nowUtcMs;
    const afterUtcMs =
      sweep?.remindedThroughUtcMs ?? UtcEpochMs.plusMs(nowUtcMs, -stepMs);
    const afterAppointmentId = sweep?.remindedThroughAppointmentId ?? null;
    const span = UtcEpochMs.compare(afterUtcMs, throughUtcMs);
    return span < 0 || (span === 0 && afterAppointmentId !== null)
      ? { afterUtcMs, afterAppointmentId, throughUtcMs }
      : null;
  },

  /**
   * One run over the visits the window read (sorted by `reminderDueUtcMs`, at
   * most {@link PAGE_SIZE}): a reminder for each `CONFIRMED` visit with a
   * client account, due inside the window. A full page stops the
   * cursor at its last due instant, so the next run reads on from there;
   * otherwise the cursor reaches the window's end.
   */
  run(window: ReminderWindow, visits: readonly Appointment[]): ReminderRun {
    const reminders: (NoticePlan & { readonly appointment: Appointment })[] =
      [];
    for (let i = 0; i < visits.length; i++) {
      const visit = visits[i] as Appointment;
      const lower = UtcEpochMs.compare(
        visit.reminderDueUtcMs,
        window.afterUtcMs,
      );
      if (
        visit.bookingStatus !== BookingStatus.Confirmed ||
        visit.ownerUserId === null ||
        UtcEpochMs.compare(visit.utcEpochMs, window.throughUtcMs) <= 0 ||
        lower < 0 ||
        (lower === 0 &&
          (window.afterAppointmentId === null ||
            visit.id <= window.afterAppointmentId)) ||
        UtcEpochMs.compare(visit.reminderDueUtcMs, window.throughUtcMs) > 0 ||
        (visit.bookedAtUtcMs !== null &&
          UtcEpochMs.compare(visit.bookedAtUtcMs, visit.reminderDueUtcMs) > 0)
      ) {
        continue;
      }
      reminders.push({
        recipientUserId: visit.ownerUserId,
        payload: NotificationPayload.appointmentReminder(
          visit.id,
          visit.localDate,
          visit.startMinutes,
        ),
        appointment: visit,
      });
    }
    // Advance past the last row read, even when it needed no notification.
    const last = visits.length >= PAGE_SIZE ? visits.at(-1) : null;
    return {
      reminders,
      remindedThroughUtcMs: last?.reminderDueUtcMs ?? window.throughUtcMs,
      remindedThroughAppointmentId: last?.id ?? null,
    };
  },
} as const;
