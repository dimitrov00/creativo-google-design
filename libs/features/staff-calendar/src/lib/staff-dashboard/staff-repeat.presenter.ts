import type { BookingCall } from '@creativo/domains/booking/components';
import {
  RepeatState,
  type RepeatVisit,
  type RepeatProgress,
} from '@creativo/domains/booking/systems';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import type {
  LocalDate,
  MinuteOfDay,
} from '@creativo/domains/foundation/primitives';
import { formatWallClock } from '@creativo/ui/foundations/formatting';

const stateWords = {
  [RepeatState.Checking]: 'staff.repeat.checking',
  [RepeatState.Available]: 'staff.repeat.available',
  [RepeatState.Unavailable]: 'staff.repeat.unavailable',
  [RepeatState.Unchecked]: 'staff.repeat.unchecked',
  [RepeatState.Saving]: 'staff.repeat.saving',
  [RepeatState.Saved]: 'staff.repeat.saved',
  [RepeatState.Retry]: 'staff.repeat.unknown',
} as const;

export function repeatLabel(
  request: Omit<BookingCall, 'attemptId'>,
  locale: string,
) {
  return repeatTime(
    {
      localDate: request.localDate,
      startMinutes: request.seats[0]?.startMinutes ?? null,
    },
    locale,
  );
}

export function repeatTime(
  request: {
    readonly localDate: LocalDate;
    readonly startMinutes: MinuteOfDay | null;
  },
  locale: string,
) {
  return formatWallClock(request.localDate, request.startMinutes, locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function repeatWord(row: RepeatProgress) {
  const refusal =
    row.repeatFailure === PipelineErrorCode.Unauthenticated
      ? 'staff.repeat.signIn'
      : row.repeatFailure === PipelineErrorCode.CatalogChanged
        ? 'staff.repeat.changed'
        : row.repeatFailure === PipelineErrorCode.InvalidRequest
          ? 'staff.repeat.invalidVisit'
          : stateWords[RepeatState.Unavailable];
  return row.repeatState === RepeatState.Available && !row.included
    ? 'staff.repeat.skipped'
    : row.repeatState === RepeatState.Unavailable
      ? refusal
      : stateWords[row.repeatState];
}

export function repeatDay(row: RepeatVisit, locale: string) {
  return { row, label: repeatLabel(row, locale), word: repeatWord(row) };
}
