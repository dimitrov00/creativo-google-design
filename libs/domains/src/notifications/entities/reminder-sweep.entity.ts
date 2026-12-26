import type {
  ReminderSweepId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * `backfillJobs/appointmentReminders` — how far the reminder sweep has
 * reached (`docs/designs/notifications.md` §3): every `CONFIRMED` visit
 * starting at or before `remindedThroughUtcMs` has had its chance to be
 * reminded. The sweep reads it, reminds the visits starting after it up to
 * `now + lead`, and moves it — in one transaction, so two runs never remind
 * one window twice. Server-only (the collection has no client rule).
 */
export type ReminderSweep = {
  readonly id: ReminderSweepId;
  readonly remindedThroughUtcMs: UtcEpochMs;
  readonly updatedAtUtcMs: UtcEpochMs;
};
