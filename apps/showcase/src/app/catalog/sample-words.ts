/**
 * The words the samples say, in the product's two languages.
 *
 * A sample is written once, in whichever language its page was written in,
 * exactly as a developer would write it: plain text, no pipe and no key. A
 * pair here says the same thing in the other language, and the site swaps
 * the words on the page (`SampleLanguage`). The documentation around a
 * sample is English and is never touched.
 *
 * A pair is `[bg, en]`. `{n}` in both halves stands for a figure the sample
 * computes («{n} избрани» ↔ «{n} selected»). A pair whose halves are equal
 * says the words are the same in both (a brand, a code).
 *
 * Money and shares need no pair: a sum in euro and a percentage are
 * rewritten the way the language writes them («1 760,50 €» ↔ «€1,760.50»,
 * «7,1 %» ↔ «7.1%»), wherever they stand in the words.
 */
export type SampleLanguageCode = 'bg' | 'en';

export type WordPair = readonly [bg: string, en: string];

type Pattern = {
  readonly test: RegExp;
  readonly parts: readonly string[];
};

export type SampleWordTable = {
  readonly bg: ReadonlyMap<string, string>;
  readonly en: ReadonlyMap<string, string>;
  readonly bgPatterns: readonly Pattern[];
  readonly enPatterns: readonly Pattern[];
};

const SLOT = '{n}';
/** What a slot holds: a figure with its own separators («1 240», «4,5»). */
const FIGURE = '(\\d[\\d\\s.,:]*?)';

const squeezed = (text: string): string => text.replace(/\s+/g, ' ').trim();

const escaped = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const patternOf = (from: string, to: string): Pattern => ({
  test: new RegExp(`^${from.split(SLOT).map(escaped).join(FIGURE)}$`),
  parts: to.split(SLOT),
});

const filled = (pattern: Pattern, figures: readonly string[]): string => {
  let out = pattern.parts[0] ?? '';
  for (let index = 1; index < pattern.parts.length; index += 1) {
    out += (figures.at(index - 1) ?? '') + (pattern.parts.at(index) ?? '');
  }
  return out;
};

const grouped = (digits: string, mark: string, from: number): string =>
  digits.length < from ? digits : digits.replace(/\B(?=(\d{3})+$)/g, mark);

const GAP = '[ \\u00a0\\u202f]';
/** A sum as Bulgarian writes it («1 760,50 €») and as English does («€1,760.50»). */
const SUM_BG = new RegExp(
  `(\\d{1,3}(?:[,\\s\\u00a0]\\d{3})+|\\d+)(?:,(\\d{1,2})(?!\\d))?${GAP}?€`,
  'g',
);
const SUM_EN = new RegExp(
  `€(\\d{1,3}(?:[,\\s\\u00a0]\\d{3})+|\\d+)(?:[.,](\\d{1,2})(?!\\d))?`,
  'g',
);
/** A share as each writes it: «7,1 %» and «7.1%». */
const SHARE_BG = new RegExp(`(\\d+)(?:,(\\d+))?${GAP}%`, 'g');
const SHARE_EN = /(\d+)(?:\.(\d+))?%/g;

const sum = (
  whole: string,
  cents: string | undefined,
  language: SampleLanguageCode,
): string => {
  const digits = whole.replace(/\D/g, '');
  return language === 'en'
    ? `€${grouped(digits, ',', 4)}${cents === undefined ? '' : `.${cents}`}`
    : `${grouped(digits, '\u00a0', 5)}${cents === undefined ? '' : `,${cents}`}\u00a0€`;
};

/**
 * Sums in euro and shares, written the way `language` writes them. A sum
 * is read in either shape, so one a pair has already moved across («€1 760»
 * out of «{n} €») is set right too.
 */
const figures = (words: string, language: SampleLanguageCode): string => {
  const asSum = (_: string, whole: string, cents: string | undefined): string =>
    sum(whole, cents, language);
  const sums = words.replace(SUM_BG, asSum).replace(SUM_EN, asSum);
  return language === 'en'
    ? sums.replace(
        SHARE_BG,
        (_, whole: string, part: string | undefined) =>
          `${whole}${part === undefined ? '' : `.${part}`}%`,
      )
    : sums.replace(
        SHARE_EN,
        (_, whole: string, part: string | undefined) =>
          `${whole}${part === undefined ? '' : `,${part}`}\u00a0%`,
      );
};

/** The words in `language`, or `null` when the table has none for them. */
const looked = (
  table: SampleWordTable,
  words: string,
  language: SampleLanguageCode,
): string | null => {
  const exact = (language === 'bg' ? table.bg : table.en).get(words);
  if (exact !== undefined) return exact;
  const patterns = language === 'bg' ? table.bgPatterns : table.enPatterns;
  for (const pattern of patterns) {
    const match = pattern.test.exec(words);
    if (match !== null) return filled(pattern, match.slice(1));
  }
  return null;
};

export const SampleWords = {
  /** The lookup both ways. A later pair never replaces an earlier one. */
  table(pairs: readonly WordPair[]): SampleWordTable {
    const bg = new Map<string, string>();
    const en = new Map<string, string>();
    const bgPatterns: Pattern[] = [];
    const enPatterns: Pattern[] = [];
    for (const [inBg, inEn] of pairs) {
      const bgWords = squeezed(inBg);
      const enWords = squeezed(inEn);
      if (bgWords.includes(SLOT) && enWords.includes(SLOT)) {
        bgPatterns.push(patternOf(enWords, bgWords));
        enPatterns.push(patternOf(bgWords, enWords));
        continue;
      }
      if (!bg.has(enWords)) bg.set(enWords, bgWords);
      if (!en.has(bgWords)) en.set(bgWords, enWords);
    }
    return { bg, en, bgPatterns, enPatterns };
  },

  /**
   * `text` in `language`, with the white space around it kept as it was;
   * `null` when the table does not know the words (they stay as written).
   */
  say(
    table: SampleWordTable,
    text: string,
    language: SampleLanguageCode,
  ): string | null {
    const words = squeezed(text);
    if (words === '') return null;
    const found = figures(looked(table, words, language) ?? words, language);
    if (found === words) return null;
    const lead = /^\s*/.exec(text)?.[0] ?? '';
    const trail = /\s*$/.exec(text)?.[0] ?? '';
    return lead + found + trail;
  },

  /**
   * A demo's markup with its words in `language`: the text between tags and
   * the plain values of attributes, where the table knows them. Bindings,
   * names and everything the table does not know stay as written.
   */
  inCode(
    table: SampleWordTable,
    source: string,
    language: SampleLanguageCode,
  ): string {
    const said = (text: string): string =>
      SampleWords.say(table, text, language) ?? text;
    return source
      .replace(/>([^<>{}]+)</g, (_, text: string) => `>${said(text)}<`)
      .replace(
        /(\s[\w.-]+=")([^"{}]+)(")/g,
        (_, open: string, value: string, close: string) =>
          open + said(value) + close,
      )
      .replace(
        /(\[[\w.-]+\]="')([^'"{}]+)('")/g,
        (_, open: string, value: string, close: string) =>
          open + said(value) + close,
      );
  },

  /**
   * The pairs that would never be reached: words that already stand for
   * something else in the same direction. One thing has one name.
   */
  clashes(pairs: readonly WordPair[]): readonly string[] {
    const bg = new Map<string, string>();
    const en = new Map<string, string>();
    const found: string[] = [];
    for (const [inBg, inEn] of pairs) {
      const bgWords = squeezed(inBg);
      const enWords = squeezed(inEn);
      // A capital is not a second name: «понеделник» in a row and
      // «Понеделник» on its own line are the same word.
      const same = (a: string, b: string): boolean =>
        a.toLocaleLowerCase() === b.toLocaleLowerCase();
      const earlierBg = bg.get(enWords);
      if (earlierBg !== undefined && !same(earlierBg, bgWords)) {
        found.push(`«${enWords}» is «${earlierBg}» and «${bgWords}»`);
      }
      const earlierEn = en.get(bgWords);
      if (earlierEn !== undefined && !same(earlierEn, enWords)) {
        found.push(`«${bgWords}» is «${earlierEn}» and «${enWords}»`);
      }
      if (earlierBg === undefined) bg.set(enWords, bgWords);
      if (earlierEn === undefined) en.set(bgWords, enWords);
    }
    return found;
  },
} as const;
