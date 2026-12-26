import type { Locale } from '@creativo/domains/foundation/primitives';
import { ENDONYM } from '../catalogue-form';

/**
 * Languages, each under its own name: «English», «Български, English» — the
 * translations a row holds, and the ones a save still misses.
 */
export function languageNames(locales: readonly Locale[]): string {
  return locales.map((locale) => ENDONYM[locale]).join(', ');
}
