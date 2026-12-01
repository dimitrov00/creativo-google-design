import {
  slashCloses,
  slashMatches,
  slashMayOpen,
  type UiRichSlashSearchable,
} from './rich-text-slash';

/** The editor's rows as the menu searches them, in its order. */
const ROWS: readonly UiRichSlashSearchable[] = [
  { label: 'Text', aliases: ['p'] },
  { label: 'Heading', aliases: ['h1', '#'] },
  { label: 'Subheading', aliases: ['h2', '##'] },
  { label: 'Bulleted list', aliases: ['ul', '-', '*'] },
  { label: 'Numbered list', aliases: ['ol', '1.'] },
  { label: 'Quote', aliases: ['>'] },
  { label: 'Link', aliases: ['url'] },
];

const labels = (query: string, rows = ROWS): string[] =>
  slashMatches(rows, query).map((row) => row.label);

describe('slashMayOpen', () => {
  it('opens at the start of a line and after any space', () => {
    expect(slashMayOpen('')).toBe(true);
    expect(slashMayOpen('Fades and ')).toBe(true);
    expect(slashMayOpen('Fades ')).toBe(true);
    // After a line break inside the block (Shift+Return).
    expect(slashMayOpen('Fades\n')).toBe(true);
  });

  it('never opens inside a word or an address', () => {
    expect(slashMayOpen('a')).toBe(false);
    expect(slashMayOpen('and/or')).toBe(false);
    expect(slashMayOpen('https:')).toBe(false);
    expect(slashMayOpen('https:/')).toBe(false);
    expect(slashMayOpen('see (')).toBe(false);
  });
});

describe('slashCloses', () => {
  it('closes on a space straight after the slash: it was a slash', () => {
    expect(slashCloses(' ', 7)).toBe(true);
    expect(slashCloses(' head', 2)).toBe(true);
  });

  it('closes on a space once nothing matches, and not before', () => {
    expect(slashCloses('xyz', 0)).toBe(false);
    expect(slashCloses('xyz ', 0)).toBe(true);
    expect(slashCloses('xyz ', 0)).toBe(true);
  });

  it('stays open while the words still find a row, spaces and all', () => {
    expect(slashCloses('', 7)).toBe(false);
    expect(slashCloses('bulleted ', 1)).toBe(false);
    expect(slashCloses('bulleted l', 1)).toBe(false);
  });
});

describe('slashMatches', () => {
  it('finds every row, in order, before anything is typed', () => {
    expect(labels('')).toEqual(ROWS.map((row) => row.label));
  });

  it('ignores case', () => {
    expect(labels('HEAD')).toEqual(['Heading', 'Subheading']);
    expect(labels('qUoTe')).toEqual(['Quote']);
  });

  it('puts a row whose word begins with the query first, then a word inside it, then an alias, then anywhere', () => {
    expect(labels('l')).toEqual(['Link', 'Bulleted list', 'Numbered list']);
    expect(labels('head')).toEqual(['Heading', 'Subheading']);
    expect(labels('list')).toEqual(['Bulleted list', 'Numbered list']);
  });

  it('reads each word typed as the start of a word of the row', () => {
    expect(labels('num l')).toEqual(['Numbered list']);
    expect(labels('bulleted list ')).toEqual(['Bulleted list']);
    expect(labels('bulleted  li')).toEqual(['Bulleted list']);
  });

  it('answers to the Markdown that makes the same block', () => {
    expect(labels('#')).toEqual(['Heading', 'Subheading']);
    expect(labels('##')).toEqual(['Subheading']);
    expect(labels('h2')).toEqual(['Subheading']);
    expect(labels('-')).toEqual(['Bulleted list']);
    expect(labels('1.')).toEqual(['Numbered list']);
    expect(labels('>')).toEqual(['Quote']);
  });

  it('reads Cyrillic as well', () => {
    const rows: readonly UiRichSlashSearchable[] = [
      { label: 'Списък с точки', aliases: ['-'] },
      { label: 'Номериран списък', aliases: ['1.'] },
      { label: 'Цитат', aliases: ['>'] },
    ];
    expect(labels('СПИ', rows)).toEqual(['Списък с точки', 'Номериран списък']);
    expect(labels('точ', rows)).toEqual(['Списък с точки']);
  });

  it('finds nothing for words no row holds', () => {
    expect(labels('xyz')).toEqual([]);
    expect(labels('table')).toEqual([]);
  });

  it('changes nothing it is handed', () => {
    const rows = ROWS.map((row) => ({ ...row, aliases: [...row.aliases] }));
    const before = JSON.stringify(rows);

    const first = slashMatches(rows, 'l');
    const second = slashMatches(rows, 'l');

    expect(JSON.stringify(rows)).toBe(before);
    expect(second).toEqual(first);
    expect(slashMatches(rows, '')).not.toBe(rows);
  });
});
