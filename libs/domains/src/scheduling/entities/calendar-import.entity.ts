import type { BarberId } from '@creativo/domains/foundation/primitives';
import type { DayExceptionsRequest } from '@creativo/domains/scheduling/components';

/** One bounded, private ownership record per chair. No external IDs, account, reasons or file. */
export type CalendarImport = { readonly id: BarberId } & {
  readonly calendarRanges: readonly DayExceptionsRequest.CalendarRange[];
};
