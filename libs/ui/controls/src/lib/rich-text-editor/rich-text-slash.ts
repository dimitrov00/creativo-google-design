/*
 * THE «/» MENU'S RULES — plain functions over strings, so the editor
 * library and the element share them and a spec can read them as rules:
 * where a typed `/` may open the menu, what the words typed after it find,
 * and when those words close it again.
 */

/** What the menu searches a row by: its word, and the Markdown or short names it also answers to. */
export type UiRichSlashSearchable = {
  readonly label: string;
  readonly aliases: readonly string[];
};

/** Any white space: a space, a no-break space, a line break inside the block. */
const SPACE = /\s/u;
const ENDS_IN_SPACE = /\s$/u;
const STARTS_WITH_SPACE = /^\s/u;

/**
 * A `/` typed after `before` — the words of its line before the caret —
 * may open the menu: at the start of a line or after a space, never inside
 * a word or an address (`a/b`, `https://`).
 */
export function slashMayOpen(before: string): boolean {
  return before.length === 0 || ENDS_IN_SPACE.test(before);
}

/**
 * The words typed after the `/` close the menu, leaving them as text: a
 * space straight after the `/` (it was a slash, not a command), or a space
 * once nothing matches (the words go on, and are no command).
 */
export function slashCloses(query: string, matches: number): boolean {
  return STARTS_WITH_SPACE.test(query) || (matches === 0 && SPACE.test(query));
}

/** Lower case, one space between words, none at the end. */
function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, ' ').trimEnd();
}

/**
 * How well a row answers the query — lower is better, `null` not at all:
 * its word begins with it; each word typed begins a word of it; one of
 * its aliases begins with it; its word holds it somewhere.
 */
function rankOf(row: UiRichSlashSearchable, query: string): number | null {
  const label = normalize(row.label);
  if (label.startsWith(query)) return 0;
  const words = label.split(' ');
  const typed = query.split(' ');
  if (typed.every((part) => words.some((word) => word.startsWith(part)))) {
    return 1;
  }
  if (row.aliases.some((alias) => normalize(alias).startsWith(query))) {
    return 2;
  }
  return label.includes(query) ? 3 : null;
}

/**
 * The rows the words typed after the `/` find, best first — the rows'
 * own order among equals. Case does not count; an empty query finds every
 * row, in its order.
 */
export function slashMatches<Row extends UiRichSlashSearchable>(
  rows: readonly Row[],
  query: string,
): Row[] {
  const wanted = normalize(query);
  if (wanted.length === 0) return [...rows];
  const ranked: { readonly row: Row; readonly rank: number }[] = [];
  for (const row of rows) {
    const rank = rankOf(row, wanted);
    if (rank !== null) ranked.push({ row, rank });
  }
  // A stable sort: rows of one rank keep the menu's own order.
  ranked.sort((a, b) => a.rank - b.rank);
  return ranked.map(({ row }) => row);
}
