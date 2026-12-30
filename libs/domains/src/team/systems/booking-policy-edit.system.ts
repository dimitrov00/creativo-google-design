import { BookingPolicy } from '@creativo/domains/booking/components';
import { Result } from '@creativo/domains/foundation/primitives';
import { SchedulingError } from '@creativo/domains/scheduling/errors';
import type { BookingPolicyCall } from '@creativo/domains/team/components';

/** Conservative bounds for edits made from the public booking calendar.
 * The underlying policy also supports larger deployments provisioned elsewhere.
 */
const LIMITS = {
  maxPartySize: 12,
  minLeadMinutes: 1440,
  horizonMonths: 12,
  cancellationWindowHours: 168,
} as const;

export const BookingPolicyEditSystem = {
  LIMITS,

  /** Drafts and server commands both pass through the same admission rule.
   * The window is agreed at creation, so no existing visit takes this edit.
   */
  preview(
    current: BookingPolicy,
    input: {
      readonly cancellationWindowHours: number;
      readonly maxPartySize: number;
      readonly minLeadMinutes: number;
      readonly horizonMonths: number;
    },
  ): Result<BookingPolicy, SchedulingError> {
    for (const field of [
      'maxPartySize',
      'minLeadMinutes',
      'horizonMonths',
      'cancellationWindowHours',
    ] as const) {
      if (input[field] > LIMITS[field]) {
        return Result.err(
          SchedulingError.bookingPolicyInvalid(field, input[field]),
        );
      }
    }
    const next = BookingPolicy.create({
      ...current,
      cancellationWindowHours: input.cancellationWindowHours,
      maxPartySize: input.maxPartySize,
      minLeadMinutes: input.minLeadMinutes,
      horizonMonths: input.horizonMonths,
    });
    if (!next.ok) return Result.err(next.error[0] as SchedulingError);
    return next;
  },

  plan(current: BookingPolicy, cmd: BookingPolicyCall) {
    const next = BookingPolicyEditSystem.preview(current, cmd);
    if (!next.ok) return next;
    const fields: string[] = [];
    if (current.maxPartySize !== next.value.maxPartySize)
      fields.push('maxPartySize');
    if (current.minLeadMinutes !== next.value.minLeadMinutes)
      fields.push('minLeadMinutes');
    if (current.horizonMonths !== next.value.horizonMonths)
      fields.push('horizonMonths');
    if (current.cancellationWindowHours !== next.value.cancellationWindowHours)
      fields.push('cancellationWindowHours');
    const stale =
      fields.length > 0 &&
      (current.maxPartySize !== cmd.expectedMaxPartySize ||
        current.minLeadMinutes !== cmd.expectedMinLeadMinutes ||
        current.cancellationWindowHours !==
          cmd.expectedCancellationWindowHours ||
        current.horizonMonths !== cmd.expectedHorizonMonths);
    return Result.ok({ policy: next.value, fields, stale });
  },
} as const;
