/**
 * Which sheets the two stylesheet rules judge, by path — shared by
 * `stylesheet-scope.mjs` (the stylelint rules) and `feature-sheets-only.mjs`
 * (the ESLint rule that keeps a component's styles in those sheets), so the
 * two cannot disagree on where a feature's sheet may live. A module of its
 * own because the ESLint rule must not load stylelint.
 */
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The context sheet: it names elements on purpose, and its own spec holds
 *  it (`libs/ui/support/tokens/theme-contexts.spec.ts`). */
export const CONTEXT_SHEET = 'libs/ui/support/tokens/theme-contexts.css';

/**
 * The web app's global stylesheet (`apps/web/project.json`, the build's
 * `styles`; `stylesheet-scope.spec.mjs` holds the two equal). It is the
 * document's sheet, not a component's: it composes the design system's
 * global sheets (tokens, schemes, the context sheet, modifiers) and the
 * fonts by `@import`, so its imports are the composition, not a reach. Its
 * own selectors are judged like any feature sheet's.
 */
export const APP_STYLESHEETS = new Set(['apps/web/src/styles.css']);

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

/**
 * Whether a sheet named by `url` from the file `from` (a component's
 * `styleUrl`, a feature sheet's `@import`) is a `.css` file the feature
 * rule judges: no scheme (`data:`, `https:`), and inside `libs/features` or
 * `apps/web` once resolved. A file with no path (stdin) has nowhere to
 * resolve from, so only the first test applies.
 */
export function judgedSheet(url, from) {
  if (!url.endsWith('.css') || /^[a-z][a-z0-9+.-]*:/i.test(url)) return false;
  if (!isAbsolute(from)) return true;
  return scopeOf(sheetPath(resolve(dirname(from), url))) === 'features';
}
