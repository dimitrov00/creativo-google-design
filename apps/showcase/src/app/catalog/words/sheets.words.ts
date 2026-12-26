import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the Detail sheet, Detent sheet, Page action bar and Reward
 * moment pages. `[bg, en]`.
 *
 * The words are the product's own (`bg.json` / `en.json`): the service sheet
 * (`landing.services.bundle`, `.includesLabel`, `.from`, `.savings`), the
 * booking's shop step (`booking.location.*`), its confirmation
 * (`booking.confirmed.*`), the sign-in title (`auth.identify.title`) and the
 * programmes' reorder mark (`admin.programs.order.start`). The three
 * services' names and descriptions are the seeded catalogue's
 * (`tools/seed/fixtures/catalog.fixtures.ts`).
 *
 * A pair another file already holds is read from there and not repeated:
 * «Запази час», «Затвори», «Продължи», «Назад», «Запази», «Готово», «Добави»
 * and the durations (`common.words.ts`), the services and «Класическа
 * подстрижка», «Търсене», «Изчисти търсенето», «Филтри» and «Повтори»
 * (`basics.words.ts`, `patterns.words.ts`, `cards.words.ts`,
 * `standing.words.ts`), and the shops (`team.words.ts`, `actions.words.ts`).
 */
export const SHEETS_WORDS: readonly WordPair[] = [
  // ── Detail sheet ──────────────────────────────────────────────────────
  ['Пълна грижа', 'Full care'],
  [
    'Прецизна подстрижка с машинка и ножица, оформена по формата на главата — завършва с измиване и стайлинг.',
    'A precise clipper-and-scissor cut shaped to your head, finished with a wash and styling.',
  ],
  [
    'Контуриране и оформяне на брадата с гореща кърпа и грижа за кожата под нея.',
    'Beard contouring and shaping with a hot towel and skincare underneath.',
  ],
  [
    'Подстрижка и оформяне на брада в един час — цялата визия, завършена наведнъж.',
    'A cut and a beard shape in one sitting — the whole look, finished at once.',
  ],
  ['Пакет', 'Bundle'],
  ['Включва', "What's included"],
  // A sum with cents is paired whole, as the choice tiles' sums are.
  ['от 10,00 €', 'from €10.00'],
  ['от 15,00 €', 'from €15.00'],
  ['от 23,00 €', 'from €23.00'],
  ['Спестяваш 2,00 €', 'Save €2.00'],

  // ── Detent sheet ──────────────────────────────────────────────────────
  ['Кой салон?', 'Which shop?'],
  ['Всеки салон', 'Any shop'],
  ['Където се освободи най-скоро', 'Wherever is soonest'],
  ['Промени височината на списъка', 'Resize the list'],
  ['Напред с всеки салон', 'Continue with any shop'],

  // ── Page action bar ───────────────────────────────────────────────────
  ['Вход или регистрация', 'Log in or sign up'],
  ['Подреди', 'Reorder'],
  ['Виж резервациите си', 'See your appointments'],

  // ── Reward moment ─────────────────────────────────────────────────────
  ['Готово!', "You're booked!"],
  [
    'Запазихме ти мястото. Ще ти пратим напомняне преди часа.',
    "Your chair is saved. We'll remind you before it's time.",
  ],
];
