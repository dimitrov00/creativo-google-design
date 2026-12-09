/**
 * The pages of the showcase that are still written by hand, and the
 * elements each documents — `legacy-pages.json`, the list that only
 * shrinks.
 *
 * An element's documentation is a docs file beside it (`<slug>.docs.ts`,
 * `build-element-docs.mjs`). The pages that existed before that rule are
 * listed here until each is converted: an element on the list is waived
 * from the rules a docs file brings (a description on every public member,
 * slot and custom property), and owes them the day its page is converted.
 * `build-element-docs.mjs` keeps the list exact — an entry whose page is
 * gone fails, and so does a hand-written page that is not on it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const LEGACY = 'tools/ui-index/legacy-pages.json';

const EMPTY = { pages: {}, withoutPage: [] };

/** The list as data; empty once the file is deleted with its last entry. */
export function readLegacy(root) {
  const file = join(root, LEGACY);
  if (!existsSync(file)) return EMPTY;
  const { pages = {}, withoutPage = [] } = JSON.parse(
    readFileSync(file, 'utf8'),
  );
  return { pages, withoutPage };
}

/** Every element name the list names, on a page or without one. */
export function legacyNames(legacy) {
  return new Set([
    ...Object.values(legacy.pages).flat(),
    ...legacy.withoutPage,
  ]);
}
