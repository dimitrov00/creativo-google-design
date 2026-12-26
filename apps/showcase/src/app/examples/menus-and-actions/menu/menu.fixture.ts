import { LocalDate } from '@creativo/domains/foundation/primitives';
import { formatWallClock } from '@creativo/ui/foundations/formatting';

/**
 * A fixed today, so an example draws the same month on every visit — a real
 * day by construction (civil arithmetic on 2026-10-06, nothing to refuse).
 */
export const TODAY = LocalDate.fromEpochDay(LocalDate.epochDayOf(2026, 10, 6));

/**
 * `вт, 6.10` — the day pill's grammar, as Intl writes it for the samples'
 * language,
 * through the shared wall-clock face (no `Date`, a cached formatter).
 */
export function dayPill(day: LocalDate, locale: string): string {
  return formatWallClock(day, null, locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}
