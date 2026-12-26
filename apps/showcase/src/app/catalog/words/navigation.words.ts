import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the tab bar's page (2026-12-15), as the product's own
 * `tabs.*` words say them. `[bg, en]`. Last in the table: «Начало» is a time
 * field's «Start» first, and the tab bar's «Home» only from English.
 */
export const NAVIGATION_WORDS: readonly WordPair[] = [
  ['Основна навигация', 'Main navigation'],
  ['Начало', 'Home'],
  ['Анализи, {n} за решаване', 'Analytics, {n} to decide'],
];
