import { BookingStatus } from '@creativo/domains/booking/primitives';
import { UtcEpochMs } from '@creativo/domains/foundation/primitives';
import type { BookingPolicy } from '@creativo/domains/booking/components';
import { NotificationPayload } from '@creativo/domains/notifications/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { ReminderSweep } from '@creativo/domains/notifications/entities';
import type { NoticePlan } from './appointment-notice.system';

const MS_PER_HOUR = 3_600_000;

/** Never less than a day ahead (`docs/designs/notifications.md` §3). */
const LEAD_FLOOR_HOURS = 24;

/** How long before the free-cancellation window closes the reminder lands. */
const LEAD_MARGIN_HOURS = 1;

/** The visits one sweep run reminds at most — a longer run carries on next time. */
const PAGE_SIZE = 200;

/** The visits a run reads: those starting after `afterUtcMs`, up to and at `throughUtcMs`. */
export type ReminderWindow = {
  readonly afterUtcMs: UtcEpochMs;
  readonly throughUtcMs: UtcEpochMs;
};

/** One run's decision: the reminders to write and where the cursor stops. */
export type ReminderRun = {
  readonly reminders: readonly (NoticePlan & {
    readonly appointment: Appointment;
  })[];
  readonly remindedThroughUtcMs: UtcEpochMs;
};

/**
 * The client's day-before reminder (`docs/designs/notifications.md` §3):
 * one per visit, an hour before the free-cancellation window closes and
 * never less than a day ahead — `max(24 h, window) + 1 h` — so it arrives
 * while a change is still free and, visits sitting in opening hours, at an
 * hour nobody is asleep. A sweep walks a cursor through visit starts; a
 * visit booked inside its own lead is behind the cursor already and is not
 * reminded (its booking screen just said when). Elapsed-time rules on
 * stamps (Law 7.3): `UtcEpochMs` only.
 */
export const ReminderSystem = {
  PAGE_SIZE,

  /** How long before a visit its reminder is due, in ms. */
  leadMs(policy: BookingPolicy): number {
    const windowHours = policy.cancellationWindowHours as number;
    return (
      (Math.max(LEAD_FLOOR_HOURS, windowHours) + LEAD_MARGIN_HOURS) *
      MS_PER_HOUR
    );
  },

  /**
   * The starts this run reminds: after the cursor (or after `now`, if the
   * cursor fell behind — a visit already begun is never reminded) through
   * `now + lead`. The first run ever starts one step back, so it reminds
   * only what fell due since the previous tick would have run. `null` when
   * nothing is due (a cursor ahead of the horizon after a lead was cut).
   */
  window(
    sweep: ReminderSweep | null,
    nowUtcMs: UtcEpochMs,
    leadMs: number,
    stepMs: number,
  ): ReminderWindow | null {
    const throughUtcMs = UtcEpochMs.plusMs(nowUtcMs, leadMs);
    const floor =
      sweep === null
        ? UtcEpochMs.plusMs(throughUtcMs, -stepMs)
        : sweep.remindedThroughUtcMs;
    const afterUtcMs =
      UtcEpochMs.compare(floor, nowUtcMs) < 0 ? nowUtcMs : floor;
    return UtcEpochMs.compare(afterUtcMs, throughUtcMs) < 0
      ? { afterUtcMs, throughUtcMs }
      : null;
  },

  /**
   * One run over the visits the window read (sorted by `utcEpochMs`, at
   * most {@link PAGE_SIZE}): a reminder for each `CONFIRMED` visit with a
   * client account, starting inside the window. A full page stops the
   * cursor at its last start, so the next run reads on from there;
   * otherwise the cursor reaches the window's end.
   */
  run(window: ReminderWindow, visits: readonly Appointment[]): ReminderRun {
    const reminders: (NoticePlan & { readonly appointment: Appointment })[] =
      [];
    let last: UtcEpochMs | null = null;
    for (let i = 0; i < visits.length; i++) {
      const visit = visits[i] as Appointment;
      last = visit.utcEpochMs;
      if (
        visit.bookingStatus !== BookingStatus.Confirmed ||
        visit.ownerUserId === null ||
        UtcEpochMs.compare(visit.utcEpochMs, window.afterUtcMs) <= 0 ||
        UtcEpochMs.compare(visit.utcEpochMs, window.throughUtcMs) > 0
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
    const remindedThroughUtcMs =
      visits.length >= PAGE_SIZE && last !== null ? last : window.throughUtcMs;
    return { reminders, remindedThroughUtcMs };
  },
} as const;
