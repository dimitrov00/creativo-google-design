/**
 * Which sheets the two stylesheet rules judge, by path — shared by
 * `stylesheet-scope.mjs` (the stylelint rules) and `feature-sheets-only.mjs`
 * (the ESLint rule that keeps a component's styles in those sheets), so the
 * two cannot disagree on where a feature's sheet may live. A module of its
 * own because the ESLint rule must not load stylelint.
 */
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The context sheet: it names elements on purpose, and its own spec holds
 *  it (`libs/ui/tokens/src/lib/theme-contexts.spec.ts`). */
export const CONTEXT_SHEET = 'libs/ui/tokens/theme-contexts.css';

const posix = (path) => path.split(sep).join('/');

/** The repo-relative path of a sheet. */
export const sheetPath = (file) => posix(relative(ROOT, file));

/** Which rule judges a sheet: `designSystem`, `features`, or null. */
export function scopeOf(path) {
  if (path === CONTEXT_SHEET) return null;
  if (path.startsWith('libs/ui/')) return 'designSystem';
  if (path.startsWith('libs/features/') || path.startsWith('apps/web/')) {
    return 'features';
  }
  return null;
}
