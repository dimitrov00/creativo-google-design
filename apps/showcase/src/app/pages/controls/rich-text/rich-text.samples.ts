import type { SampleLanguageCode } from '@showcase/catalog/sample-words';

/*
 * The bodies the Rich text page draws: a barber role's description, the
 * kind of text staff write for the careers page. A body is Markdown the
 * element's system parses, so its words cannot be swapped on the page one
 * text node at a time (a sentence is cut wherever a bold word or a link
 * begins). Each is written here in both languages instead, and the page
 * parses the one the samples speak.
 */

/** One text, as each language says it. */
export type Bilingual = Readonly<Record<SampleLanguageCode, string>>;

/** The anatomy's body: one of each piece, short enough for the plate. */
export const ANATOMY_BODY: Bilingual = {
  bg: [
    '# Какво ще правиш',
    '- Подстригване и фейд',
    '- Оформяне на брада',
    '- Съвет за грижа у дома',
    '',
    '> Тук се научих да слушам клиента.',
    '',
    'Пиши ни на [jobs@creativo.bg](mailto:jobs@creativo.bg).',
  ].join('\n'),
  en: [
    '# What you will do',
    '- Haircuts and fades',
    '- Beard trims',
    '- Advice on care at home',
    '',
    '> Here I learned to listen to the client.',
    '',
    'Write to us at [jobs@creativo.bg](mailto:jobs@creativo.bg).',
  ].join('\n'),
};

/** Heading level: both levels over a line, read at two depths. */
export const LEVELS_BODY: Bilingual = {
  bg: [
    '# Как да кандидатстваш',
    '## След пробния ден',
    'Обаждаме се до три дни.',
  ].join('\n'),
  en: [
    '# How to apply',
    '## After the trial day',
    'We call within three days.',
  ].join('\n'),
};

/** Usage: a whole description, as it is stored. */
export const ROLE_BODY: Bilingual = {
  bg: [
    'Търсим бръснар, който обича **чистата линия** и разговора на стола.',
    '',
    '# Какво ще правиш',
    '- Подстригване и фейд',
    '- Оформяне на брада с бръснач',
    '',
    '# Как да кандидатстваш',
    '1. Изпрати ни снимки на твои работи.',
    '2. Ела за пробен ден в салона.',
    '',
    '## След пробния ден',
    'Обаждаме се до *три дни*.',
    '',
    '> Тук се научих да слушам клиента, преди да взема машинката.',
    '',
    'Пиши ни на [jobs@creativo.bg](mailto:jobs@creativo.bg).',
  ].join('\n'),
  en: [
    'We are looking for a barber who loves **a clean line** and the talk in the chair.',
    '',
    '# What you will do',
    '- Haircuts and fades',
    '- Beard trims with a razor',
    '',
    '# How to apply',
    '1. Send us pictures of your work.',
    '2. Come for a trial day at the shop.',
    '',
    '## After the trial day',
    'We call within *three days*.',
    '',
    '> Here I learned to listen to the client before I pick up the clippers.',
    '',
    'Write to us at [jobs@creativo.bg](mailto:jobs@creativo.bg).',
  ].join('\n'),
};

/** One captioned sample: what it is, the Markdown that makes it, its body. */
export interface BodySample {
  readonly id: string;
  readonly caption: string;
  /** The marks, as a figure prints them under the caption. */
  readonly marks: string;
  readonly body: Bilingual;
}

/** Blocks: each kind of block alone. */
export const BLOCK_SAMPLES: readonly BodySample[] = [
  {
    id: 'heading',
    caption: 'Heading',
    marks: '# Heading',
    body: { bg: '# Какво ще правиш', en: '# What you will do' },
  },
  {
    id: 'subheading',
    caption: 'Subheading',
    marks: '## Subheading',
    body: { bg: '## След пробния ден', en: '## After the trial day' },
  },
  {
    id: 'paragraph',
    caption: 'Paragraph',
    marks: 'Words',
    body: {
      bg: 'Работиш в екип от петима в центъра на София.',
      en: 'You work in a team of five in the centre of Sofia.',
    },
  },
  {
    id: 'bulleted',
    caption: 'Bulleted list',
    marks: '- item',
    body: {
      bg: '- Подстригване и фейд\n- Оформяне на брада\n- Грижа у дома',
      en: '- Haircuts and fades\n- Beard trims\n- Care at home',
    },
  },
  {
    id: 'numbered',
    caption: 'Numbered list',
    marks: '1. item',
    body: {
      bg: '1. Изпрати ни снимки.\n2. Ела за пробен ден.\n3. Започни работа.',
      en: '1. Send us pictures.\n2. Come for a trial day.\n3. Start work.',
    },
  },
  {
    id: 'quote',
    caption: 'Quote',
    marks: '> words',
    body: {
      bg: '> Тук се научих да слушам клиента.',
      en: '> Here I learned to listen to the client.',
    },
  },
];

/** Runs: how a run of words inside a block is set. */
export const RUN_SAMPLES: readonly BodySample[] = [
  {
    id: 'bold',
    caption: 'Bold',
    marks: '**words**',
    body: {
      bg: 'Обичаме **чистата линия**.',
      en: 'We love **a clean line**.',
    },
  },
  {
    id: 'italic',
    caption: 'Italic',
    marks: '*words* or _words_',
    body: {
      bg: 'Обаждаме се до *три дни*.',
      en: 'We call within *three days*.',
    },
  },
  {
    id: 'both',
    caption: 'Bold and italic',
    marks: '***words***',
    body: {
      bg: 'Започваш ***веднага***.',
      en: 'You start ***right away***.',
    },
  },
  {
    id: 'break',
    caption: 'A line break',
    marks: 'A new line in the paragraph',
    body: {
      bg: 'ул. „Шипка“ 12\nСофия',
      en: '12 Shipka St\nSofia',
    },
  },
];

/** Links: the four kinds of address a body may carry. */
export const LINK_SAMPLES: readonly BodySample[] = [
  {
    id: 'web',
    caption: 'A web address',
    marks: 'target="_blank" rel="noopener noreferrer"',
    body: {
      bg: 'Виж [creativo.bg](https://creativo.bg).',
      en: 'See [creativo.bg](https://creativo.bg).',
    },
  },
  {
    id: 'path',
    caption: 'A site path',
    marks: 'href="/careers"',
    body: {
      bg: 'Виж [всички роли](/careers).',
      en: 'See [every role](/careers).',
    },
  },
  {
    id: 'mail',
    caption: 'An e-mail',
    marks: 'href="mailto:…"',
    body: {
      bg: 'Пиши на [jobs@creativo.bg](mailto:jobs@creativo.bg).',
      en: 'Write to [jobs@creativo.bg](mailto:jobs@creativo.bg).',
    },
  },
  {
    id: 'phone',
    caption: 'A phone number',
    marks: 'href="tel:…"',
    body: {
      bg: 'Обади се на [+359 88 777 8899](tel:+359887778899).',
      en: 'Call [+359 88 777 8899](tel:+359887778899).',
    },
  },
];

/**
 * A picture of the shop's work, served by this site (`work/modern-cut.jpg`
 * of the product's public folder). Its id ends in its pixel size, as the
 * upload writes it.
 */
export const PICTURE_ID = 'modern-cut_1100x1400';
export const PICTURE_ADDRESS = '/work/modern-cut.jpg';

/** Pictures: a body that names one picture. */
export const PICTURE_BODY: Bilingual = {
  bg: [
    'Работа на екипа от миналия месец.',
    '',
    `![Бръснар оформя прическа с ножица](${PICTURE_ID})`,
  ].join('\n'),
  en: [
    'The team’s work from last month.',
    '',
    `![A barber shapes a haircut with scissors](${PICTURE_ID})`,
  ].join('\n'),
};

/** Outside the subset: what the parser does not read stays the text it is. */
export const OUTSIDE_BODY: Bilingual = {
  bg: [
    '### Трето ниво',
    '',
    '<b>Удебелен с HTML</b>',
    '',
    '`код` и [файлове](ftp://files.creativo.bg)',
  ].join('\n'),
  en: [
    '### A third level',
    '',
    '<b>Bold in HTML</b>',
    '',
    '`code` and [files](ftp://files.creativo.bg)',
  ].join('\n'),
};

/** A search match inside a name, as the do and the don't draw it. */
export const MATCH: Readonly<
  Record<SampleLanguageCode, { readonly hit: string; readonly rest: string }>
> = {
  bg: { hit: 'Класи', rest: 'ческа подстрижка' },
  en: { hit: 'Clas', rest: 'sic cut' },
};
