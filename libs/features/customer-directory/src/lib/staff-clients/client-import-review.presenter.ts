import type { LocalDate } from '@creativo/domains/foundation/primitives';
import { intlLocaleOf } from '@creativo/infrastructure/i18n';
import { formatWallClock } from '@creativo/ui/foundations/formatting';

/** The year matters when comparing old client records. */
export function importReviewDay(day: LocalDate, language: string): string {
  return formatWallClock(day, null, intlLocaleOf(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
