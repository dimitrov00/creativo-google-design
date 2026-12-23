import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Translation } from '@jsverse/transloco';

/** The app's own Bulgarian catalogue, for a spec that reads finished words. */
export const BG_CATALOGUE = JSON.parse(
  readFileSync(
    resolve(
      __dirname,
      '../../../../../infrastructure/i18n/src/assets/i18n/bg.json',
    ),
    'utf8',
  ),
) as Translation;

/** One key of it with its parameters filled in, as the app looks it up; a key it lacks fails the spec. */
export function bgWords(
  key: string,
  params: Readonly<Record<string, string | number>> = {},
): string {
  const found = key
    .split('.')
    .reduce<unknown>(
      (at, part) => (at as Record<string, unknown> | undefined)?.[part],
      BG_CATALOGUE,
    );
  if (typeof found !== 'string') throw new Error(`no words for ${key}`);
  return found.replace(
    /\{\{(\w+)\}\}/g,
    (_, name: string) => `${params[name]}`,
  );
}
