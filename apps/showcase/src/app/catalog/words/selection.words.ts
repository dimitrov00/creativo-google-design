import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the Switch, Choice menu and Choice tiles pages, as the
 * product says them (`admin.team.*`, `admin.programs.*`, `admin.rhythm.*`,
 * `staff.block.*`, `staff.day.*`, `staff.visit.*`, `staffAnalytics.scope.*`).
 * `[bg, en]`.
 *
 * Words these pages share with earlier ones are not said again: the people
 * and the team's rows (`team.words.ts`), the shops and the views
 * (`basics.words.ts`), «Повтаряне», «Никога», «Отстъпка», «Бакшиш» and
 * «Без» (`patterns.words.ts`).
 */
export const SELECTION_WORDS: readonly WordPair[] = [
  // ── Switch ────────────────────────────────────────────────────────────
  ['Активна', 'Active'],
  [
    'Неактивна позиция не се показва в „Кариери“.',
    'An inactive role is not shown on the careers page.',
  ],
  ['Автоматични защити', 'Automatic protections'],
  [
    'Първа защита с първото посещение',
    'A first protection with the first visit',
  ],

  // ── Choice menu ───────────────────────────────────────────────────────
  // A value's trigger says its label and its answer in one name.
  ['Всеки ден', 'Every day'],
  ['Всяка седмица', 'Every week'],
  ['Всеки месец', 'Every month'],
  ['Повтаряне: Никога', 'Repeats: Never'],
  ['Повтаряне: Всеки ден', 'Repeats: Every day'],
  ['Повтаряне: Всяка седмица', 'Repeats: Every week'],
  ['Повтаряне: Всеки месец', 'Repeats: Every month'],

  // Disabled: the copy waits while the sheet saves.
  ['Запазва се', 'Saving'],

  // As a row's label: how the row's value is entered.
  ['Времетраене или край', 'Duration or end time'],
  ['Времетраене или край: Времетраене', 'Duration or end time: Duration'],
  ['Времетраене или край: Край', 'Duration or end time: End'],

  ['Всички бръснари', 'All barbers'],
  ['Бръснар: Всички бръснари', 'Barber: All barbers'],
  ['Бръснар: Иван Петров', 'Barber: Ivan Petrov'],
  ['Бръснар: Георги Димов', 'Barber: Georgi Dimov'],

  ['3 дни', '3 days'],
  ['Настройки', 'Settings'],
  ['Изглед: Списък', 'View: List'],
  ['Изглед: Ден', 'View: Day'],
  ['Изглед: 3 дни', 'View: 3 days'],
  ['Изглед: Седмица', 'View: Week'],

  ['Промо код', 'Promo code'],
  ['Кодовете на салона', 'The shop’s codes'],
  ['Ваучер / Купон', 'Voucher / Coupon'],
  [
    'Код от ваучер или купон — въведен или сканиран',
    'A voucher’s or coupon’s code, typed or scanned',
  ],
  ['Сума', 'Amount'],
  ['Отстъпка за целия час', 'Discount on the whole visit'],
  ['Вид: Промо код', 'Kind: Promo code'],
  ['Вид: Ваучер / Купон', 'Kind: Voucher / Coupon'],
  ['Вид: Процент', 'Kind: Percent'],
  ['Вид: Сума', 'Kind: Amount'],

  ['Отстъпка: {n} %', 'Discount: {n}%'],
  // A sum with cents is paired whole: the bare «{n} €» pattern of the
  // charts would carry its decimal point across.
  ['1,40 €', '€1.40'],
  ['2,80 €', '€2.80'],
  ['4,20 €', '€4.20'],
  ['5,60 €', '€5.60'],

  ['Чии данни', 'Whose figures'],
  ['Салони', 'Shops'],
  ['Чии данни: Creativo · Център', 'Whose figures: Creativo · Center'],
  ['Чии данни: Creativo · Младост', 'Whose figures: Creativo · Mladost'],
  ['Чии данни: Иван Петров', 'Whose figures: Ivan Petrov'],
  ['Чии данни: Георги Димов', 'Whose figures: Georgi Dimov'],
  ['Чии данни: Мартин Колев', 'Whose figures: Martin Kolev'],

  ['Всички салони', 'All shops'],
  ['Целият екип', 'Whole team'],
  ['{n} салона', '{n} shops'],
  ['{n} бръснари', '{n} barbers'],

  // ── Choice tiles ──────────────────────────────────────────────────────
  // A round-up's second line: the total it rounds the bill to.
  ['Друга сума', 'Other amount'],
  ['общо 28,00 €', '€28.00 in total'],
  ['общо 30,00 €', '€30.00 in total'],
  ['0,50 €', '€0.50'],
  ['1,00 €', '€1.00'],
  ['2,00 €', '€2.00'],
  ['2,50 €', '€2.50'],
  ['5,00 €', '€5.00'],
];
