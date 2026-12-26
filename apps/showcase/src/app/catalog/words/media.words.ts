import type { WordPair } from '@creativo/showcase/catalog/sample-words';

/**
 * Sample words of the Map, Media card, Ambient video and Progress ring
 * pages. `[bg, en]`.
 *
 * The words are the product's own (`bg.json` / `en.json`): the shop step's
 * row (`booking.location.any.title`), an edge chip's name
 * (`landing.location.showOnMap`), the landing's hero (`landing.hero.*`)
 * and its bundle tell (`landing.services.bundle`), and the sign-in code's
 * countdown (`auth.code.resendIn`). The two addresses are the demo shops'
 * own (`libs/features/public-home/src/testing/landing-catalog.ts`).
 * «Пусни» and the film's name are this site's: the product draws no pause
 * control and names no film yet.
 *
 * Words these pages share with earlier ones are not said again: the shops
 * and «Салони» (`basics.words.ts`, `actions.words.ts`), the services and
 * their durations (`cards.words.ts`, `patterns.words.ts`, `common.words.ts`),
 * «Пауза» (`patterns.words.ts`), the photo tiles (`basics.words.ts`), the
 * profile's ring (`client-card.words.ts`), «Назад» and «Напред»
 * (`common.words.ts`).
 */
export const MEDIA_WORDS: readonly WordPair[] = [
  // ── Map ───────────────────────────────────────────────────────────────
  [
    'бул. „Цар Симеон Велики“ 120, Стара Загора',
    '120 Tsar Simeon Veliki Blvd, Stara Zagora',
  ],
  [
    'ул. „Армейска“ 14, Младост, Стара Загора',
    '14 Armeyska St, Mladost, Stara Zagora',
  ],
  ['Всеки салон', 'Any shop'],
  ['Покажи Creativo · Център на картата', 'Show Creativo · Center on the map'],
  [
    'Покажи Creativo · Младост на картата',
    'Show Creativo · Mladost on the map',
  ],

  // ── Media card ────────────────────────────────────────────────────────
  ['Пакет', 'Bundle'],

  // ── Ambient video ─────────────────────────────────────────────────────
  ['Часът, който си заслужава.', 'Time well taken.'],
  [
    'Резервираш за секунди. Идваш точно навреме. Излизаш друг човек.',
    'Book in seconds. Walk in on time. Walk out a new man.',
  ],
  ['Пусни', 'Play'],
  ['Бръснар оформя врата с машинка', 'A barber trims a neckline with clippers'],

  // ── Progress ring ─────────────────────────────────────────────────────
  ['Нов код след {n} сек', 'Resend code in {n}s'],
];
