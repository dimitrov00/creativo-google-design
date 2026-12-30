import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  HourCount,
  MinuteCount,
  Result,
  StoredFields,
} from '@creativo/domains/foundation/primitives';
import type { BookingPolicy } from '@creativo/domains/booking/components';

/** Only the fields the owner can change, plus the values they reviewed. */
export type BookingPolicyCall = {
  readonly cancellationWindowHours: HourCount;
  readonly expectedCancellationWindowHours: HourCount;
  readonly maxPartySize: number;
  readonly minLeadMinutes: MinuteCount;
  readonly horizonMonths: number;
  readonly expectedMaxPartySize: number;
  readonly expectedMinLeadMinutes: MinuteCount;
  readonly expectedHorizonMonths: number;
};

export const BookingPolicyCall = {
  request(before: BookingPolicy, after: BookingPolicy): BookingPolicyCall {
    return {
      cancellationWindowHours: after.cancellationWindowHours,
      expectedCancellationWindowHours: before.cancellationWindowHours,
      maxPartySize: after.maxPartySize,
      minLeadMinutes: after.minLeadMinutes,
      horizonMonths: after.horizonMonths,
      expectedMaxPartySize: before.maxPartySize,
      expectedMinLeadMinutes: before.minLeadMinutes,
      expectedHorizonMonths: before.horizonMonths,
    };
  },

  read(raw: unknown): BookingPolicyCall | null {
    const cancellationWindowHours = StoredFields.field(
      raw,
      'cancellationWindowHours',
    );
    const expectedCancellationWindowHours = StoredFields.field(
      raw,
      'expectedCancellationWindowHours',
    );
    const maxPartySize = StoredFields.field(raw, 'maxPartySize');
    const minLeadMinutes = StoredFields.field(raw, 'minLeadMinutes');
    const horizonMonths = StoredFields.field(raw, 'horizonMonths');
    const expectedMaxPartySize = StoredFields.field(
      raw,
      'expectedMaxPartySize',
    );
    const expectedMinLeadMinutes = StoredFields.field(
      raw,
      'expectedMinLeadMinutes',
    );
    const expectedHorizonMonths = StoredFields.field(
      raw,
      'expectedHorizonMonths',
    );
    if (
      !HourCount.is(cancellationWindowHours) ||
      !HourCount.is(expectedCancellationWindowHours) ||
      typeof maxPartySize !== 'number' ||
      !Number.isSafeInteger(maxPartySize) ||
      !MinuteCount.is(minLeadMinutes) ||
      typeof horizonMonths !== 'number' ||
      !Number.isSafeInteger(horizonMonths) ||
      typeof expectedMaxPartySize !== 'number' ||
      !Number.isSafeInteger(expectedMaxPartySize) ||
      !MinuteCount.is(expectedMinLeadMinutes) ||
      typeof expectedHorizonMonths !== 'number' ||
      !Number.isSafeInteger(expectedHorizonMonths)
    )
      return null;
    return {
      cancellationWindowHours,
      expectedCancellationWindowHours,
      maxPartySize,
      minLeadMinutes,
      horizonMonths,
      expectedMaxPartySize,
      expectedMinLeadMinutes,
      expectedHorizonMonths,
    };
  },

  decodeSaved(raw: unknown): Result<BookingPolicyCall.Saved, PipelineError> {
    const answer = CallAnswer.read(raw);
    const stale = StoredFields.field(answer, 'stale');
    return typeof stale === 'boolean'
      ? Result.ok({ stale })
      : CallAnswer.unusable();
  },
} as const;

export namespace BookingPolicyCall {
  /** A concurrent edit leaves the document untouched and requires a fresh preview. */
  export type Saved = { readonly stale: boolean };
}
