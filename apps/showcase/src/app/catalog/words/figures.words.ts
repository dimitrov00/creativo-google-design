import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the Unit field, Amount field, Time field and Code field
 * pages, as the product says them (`admin.team.offerings.*`,
 * `admin.rhythm.counts.*`, `staff.block.*`, `staff.visit.*`). `[bg, en]`.
 *
 * Words these pages share with earlier ones are not said again: «Цена» and
 * «Времетраене» (`common.words.ts`), «От», «До», «Отстъпка» and «Бакшиш»
 * (`patterns.words.ts`), «Процент», «Изчисти» and «седмици»
 * (`cards.words.ts`), «Сума», «Друга сума», «Промо код» and «Ваучер / Купон»
 * (`selection.words.ts`).
 *
 * The amount field's two steps have no pair. The product names them «Намали»
 * and «Увеличи», «Less» and «More» (`staff.visit.tipStepDown` / `tipStepUp`),
 * and «More» already stands for «Още» in `common.words.ts`; the page says
 * them itself, in the samples' language (`amount-field.page.ts`).
 */
export const FIGURES_WORDS: readonly WordPair[] = [
  // ── Unit field ────────────────────────────────────────────────────────
  // A unit alone, after its figure: `admin.team.offerings.minutes`, and the
  // day count of `admin.rhythm.counts.holdDays`.
  ['мин', 'min'],
  ['дни', 'days'],
  ['На всеки', 'Every'],
  ['До колко дни след срока', 'Up to how many days past due'],

  // ── Time field ────────────────────────────────────────────────────────
  // `staff.visit.start` and `staff.visit.end`.
  ['Начало', 'Start'],
  ['Край', 'End'],

  // ── Code field ────────────────────────────────────────────────────────
  // `staff.visit.voucherCodePlaceholder`, `staff.visit.scan` and
  // `staff.visit.discountUnknownCode`.
  ['напр. GIFT2025', 'e.g. GIFT2025'],
  ['Сканирай', 'Scan'],
  ['Няма такъв код.', 'No such code.'],
];
