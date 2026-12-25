import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/*
 * The app's REAL catalogue, for the client list's specs — what the page
 * prints is what the shop reads (the Team screens' specs read it the same
 * way). Specs only: `tsconfig.lib.json` excludes it, and nothing in a page
 * imports it.
 */

type Catalogue = Record<string, unknown>;

/** The whole catalogue of one language — also what a spec loads into Transloco. */
export function catalogueOf(lang: 'bg' | 'en'): Catalogue {
  return JSON.parse(
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
    readFileSync(
      resolve(
        __dirname,
        `../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
      ),
      'utf8',
    ),
  ) as Catalogue;
}
