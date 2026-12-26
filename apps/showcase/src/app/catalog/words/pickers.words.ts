import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the Weekday picker, Person tile, Calendar scroller and
 * Page control pages, and of the date pill on the Month picker page, as the
 * product says them (`staff.block.repeatWeekdaysLabel`, `staff.hours.copyTo`,
 * `clientCard.roles.barberLabel`, `booking.schedule.*`,
 * `staffAnalytics.customRange.choose`). `[bg, en]`.
 *
 * Words these pages share with earlier ones are not said again: the people
 * and their initials (`team.words.ts`), «Бръснари», «Назад», «Напред»,
 * «Днес» and «Утре» (`common.words.ts`), the periods (`basics.words.ts`),
 * «Оборот» and «Оборот · {n} €» (`standing.words.ts`), the month's two steps
 * and «Октомври 2026 г.» (`patterns.words.ts`).
 *
 * The weekdays on a circle, a month's label and the day a capsule names are
 * not here: the elements format them in the samples' locale.
 */
export const PICKERS_WORDS: readonly WordPair[] = [
  // ── Weekday picker ────────────────────────────────────────────────────
  ['Дни от седмицата', 'Days of the week'],
  ['Същите часове и за', 'Same hours on'],

  // ── Person tile ───────────────────────────────────────────────────────
  ['Кой бръснар е', 'Which barber'],

  // ── Calendar scroller ─────────────────────────────────────────────────
  ['Кога ти е удобно?', 'When suits you?'],
  [
    'Избери ден, после час — показваме само това, което наистина е свободно.',
    'Pick a day, then a time — we only show what is genuinely free.',
  ],
  ['Обратно към днес', 'Back to today'],
  // The thumbnail's second month; the first is already paired.
  ['Ноември 2026 г.', 'November 2026'],

  // ── Page control ──────────────────────────────────────────────────────
  // The element's own example of a named control (its docblock).
  ['Страница {n} от {n}', 'Page {n} of {n}'],

  // ── Date pill (Month picker page) ─────────────────────────────────────
  ['Избери', 'Choose'],
];
