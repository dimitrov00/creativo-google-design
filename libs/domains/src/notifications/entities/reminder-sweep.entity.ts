import type {
  AppointmentId,
  ReminderSweepId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * `backfillJobs/appointmentReminders` — how far the reminder sweep has
 * reached (`docs/designs/notifications.md` §3). It advances atomically with
 * each page of notifications, ordered by due instant then appointment id.
 * Server-only (the collection has no client rule).
 */
export type ReminderSweep = {
  readonly id: ReminderSweepId;
  readonly remindedThroughUtcMs: UtcEpochMs;
  /** A full page ends at this inclusive id. Null completes the entire instant. */
  readonly remindedThroughAppointmentId: AppointmentId | null;
  readonly updatedAtUtcMs: UtcEpochMs;
};
