import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  AppointmentId,
  EndMinute,
  LocalDate,
  LocationId,
  MinuteOfDay,
  Result,
  StoredFields,
} from '@creativo/domains/foundation/primitives';
import {
  DayHours,
  OpeningState,
  SharedResource,
} from '@creativo/domains/scheduling/components';

/** A null review asks the server for a preview. Saving carries the exact
 * draft and server fingerprint of the owner, settings and affected visits. */
export type LocationHoursCall = {
  readonly locationId: LocationId;
  readonly sharedResources: readonly SharedResource[];
  readonly expectedResourceRevision: number;
  readonly openingHours: readonly DayHours[];
  readonly expectedOpeningHours: readonly DayHours[];
  readonly closedDates: readonly LocalDate[];
  readonly expectedClosedDates: readonly LocalDate[];
  readonly reviewDigest: string | null;
};

function readWeek(raw: unknown): readonly DayHours[] | null {
  if (!Array.isArray(raw) || raw.length !== 7) return null;
  const week: DayHours[] = [];
  for (const entry of raw) {
    const state = StoredFields.field(entry, 'openingState');
    if (state === OpeningState.Closed) {
      week.push(DayHours.closed());
      continue;
    }
    const start = StoredFields.field(entry, 'openMinutes');
    const end = StoredFields.field(entry, 'closeMinutes');
    if (
      state !== OpeningState.Open ||
      !MinuteOfDay.is(start) ||
      !EndMinute.is(end) ||
      start >= end
    )
      return null;
    week.push(DayHours.open(start, end));
  }
  return week;
}

function readDates(raw: unknown): readonly LocalDate[] | null {
  if (!Array.isArray(raw) || raw.length > 366 || !raw.every(LocalDate.is)) {
    return null;
  }
  const sorted = [...raw].sort();
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i] === sorted[i - 1]) return null;
  return sorted;
}

function validDigest(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128;
}

export const LocationHoursCall = {
  read(raw: unknown): LocationHoursCall | null {
    const locationId = StoredFields.field(raw, 'locationId');
    const sharedResources = SharedResource.read(
      StoredFields.field(raw, 'sharedResources'),
    );
    const expectedResourceRevision = StoredFields.field(
      raw,
      'expectedResourceRevision',
    );
    if (!sharedResources || !StoredFields.isCount(expectedResourceRevision))
      return null;
    const openingHours = readWeek(StoredFields.field(raw, 'openingHours'));
    const expectedOpeningHours = readWeek(
      StoredFields.field(raw, 'expectedOpeningHours'),
    );
    const closedDates = readDates(StoredFields.field(raw, 'closedDates'));
    const expectedClosedDates = readDates(
      StoredFields.field(raw, 'expectedClosedDates'),
    );
    const reviewDigest = StoredFields.field(raw, 'reviewDigest');
    if (
      !LocationId.is(locationId) ||
      !openingHours ||
      !expectedOpeningHours ||
      !closedDates ||
      !expectedClosedDates ||
      (reviewDigest !== null && !validDigest(reviewDigest))
    )
      return null;
    return {
      locationId,
      sharedResources,
      expectedResourceRevision,
      openingHours,
      expectedOpeningHours,
      closedDates,
      expectedClosedDates,
      reviewDigest,
    };
  },

  decode(raw: unknown): Result<LocationHoursCall.Answer, PipelineError> {
    const data = CallAnswer.read(raw);
    const stale = StoredFields.field(data, 'stale');
    const reviewDigest = StoredFields.field(data, 'reviewDigest');
    const rows = StoredFields.field(data, 'affected');
    if (
      typeof stale !== 'boolean' ||
      !Array.isArray(rows) ||
      (reviewDigest !== null && !validDigest(reviewDigest))
    )
      return CallAnswer.unusable();
    const affected: LocationHoursCall.Affected[] = [];
    for (const row of rows) {
      const id = StoredFields.field(row, 'id');
      const localDate = StoredFields.field(row, 'localDate');
      const startMinutes = StoredFields.field(row, 'startMinutes');
      const endMinutes = StoredFields.field(row, 'endMinutes');
      if (
        !AppointmentId.is(id) ||
        !LocalDate.is(localDate) ||
        !MinuteOfDay.is(startMinutes) ||
        !EndMinute.is(endMinutes) ||
        startMinutes >= endMinutes
      )
        return CallAnswer.unusable();
      affected.push({ id, localDate, startMinutes, endMinutes });
    }
    return Result.ok({ stale, reviewDigest, affected });
  },
} as const;

export namespace LocationHoursCall {
  /** Names and contact details never travel with an hours review. */
  export type Affected = {
    readonly id: AppointmentId;
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay;
    readonly endMinutes: EndMinute;
  };
  export type Answer = {
    readonly stale: boolean;
    readonly reviewDigest: string | null;
    readonly affected: readonly Affected[];
  };
}
