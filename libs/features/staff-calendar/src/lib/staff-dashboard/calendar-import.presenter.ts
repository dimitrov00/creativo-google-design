import type { DayExceptionsRequest } from '@creativo/domains/scheduling/components';
import {
  ClockClosing,
  formatClock,
  formatWallClock,
} from '@creativo/ui/foundations/formatting';

export function calendarLabel(
  row: DayExceptionsRequest.CalendarRange,
  locale: string,
) {
  const day = formatWallClock(row.localDate, null, locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return (
    day +
    ' · ' +
    formatClock(row.startMinutes, ClockClosing.EndOfDay) +
    '–' +
    formatClock(row.endMinutes, ClockClosing.EndOfDay)
  );
}
