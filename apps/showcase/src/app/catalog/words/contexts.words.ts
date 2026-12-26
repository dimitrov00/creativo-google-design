import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the Contexts page (`/foundations/contexts`). `[bg, en]`.
 *
 * Words the page shares with earlier ones are not said again: «Добави»,
 * «Отказ», «Още», «Услуги», «Посещения» and «Профил» (`common.words.ts` and
 * the navigation's), «Добави услуга», «Подстригване», «Брада», «Действия»
 * and «Основна навигация» (the cards', patterns' and navigation's tables).
 * The fields, toggles, pickers and menus section reuses «Име», «мин»,
 * «Начало», «Иван», «Ден», «Седмица», «Изглед», «Бръснар», «Последен ден»,
 * «Търсене», «Времетраене», «Промени» and «Изтрий» from those tables too.
 */
export const CONTEXTS_WORDS: readonly WordPair[] = [
  // ── The alert's cell ──────────────────────────────────────────────────
  ['Покажи', 'Show'],
  ['Добави услугата?', 'Add the service?'],

  // ── A notice's fact (the button's in-context example) ────────────────
  ['Още няма услуги.', 'No services yet.'],

  // ── Fields, toggles, pickers and menus ────────────────────────────────
  ['Напомняния', 'Reminders'],
  ['Стефан', 'Stefan'],
];
