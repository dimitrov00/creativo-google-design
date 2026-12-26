import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the Modifiers page, as the product says them
 * (`auth.identify.legal`, `auth.identify.terms`, `auth.identify.privacy`,
 * `auth.identify.lede`, `auth.code.sentTo`, `admin.programs.order.handle`).
 * `[bg, en]`.
 *
 * Words the page shares with earlier ones are not said again: «Запази час»,
 * «Промени», «Услуги» and «{n} мин» (`common.words.ts`), the shop
 * (`basics.words.ts`), the services, «Фейд», «Потвърден» and «Не дойде»
 * (`patterns.words.ts`), «Клиент от», «май 2025 г.» and «Злато»
 * (`client-card.words.ts`), «Повтори» for «Replay» (`standing.words.ts`),
 * the refused booking's sentence (`presentation.words.ts`), the three
 * courses (`actions.words.ts`) and «Затваря в {n}» (`status.words.ts`).
 * Sums and shares need no pair.
 */
export const MODIFIERS_WORDS: readonly WordPair[] = [
  // ── Wrapped lines ─────────────────────────────────────────────────────
  [
    'Записвай и управлявай часовете си в салона.',
    'Book and manage your salon appointments.',
  ],

  // ── Inline link ───────────────────────────────────────────────────────
  // The legal sentence is cut at its links, one pair per run: «Продължавайки,
  // приемаш {terms} и {privacy}.»
  ['Продължавайки, приемаш', 'By continuing you agree to the'],
  ['Общите условия', 'Terms'],
  ['и', 'and'],
  ['Политиката за поверителност', 'Privacy Policy'],
  ['Изпратихме 6-цифрен код на', 'We sent a 6-digit code to'],

  // ── Line limit ────────────────────────────────────────────────────────
  // A person's name over their part of the bag (`booking-bag-sheet`).
  ['Мария Иванова-Петрова', 'Maria Ivanova-Petrova'],

  // ── Reordering ────────────────────────────────────────────────────────
  // A handle's name is the verb and the row it moves.
  ['Премести „Основи на бръснарството“', 'Move “Barbering fundamentals”'],
  ['Премести „Майсторски клас: фейд“', 'Move “Fade masterclass”'],
  ['Премести „Брада и бръснач“', 'Move “Beard and razor”'],
];
