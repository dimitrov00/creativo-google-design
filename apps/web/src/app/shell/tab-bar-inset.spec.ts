/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/*
 * THE INSET IS THE BAR'S TOP EDGE (≙ the safe area a `TabView`'s bar adds
 * to its pages). The app's `--cr-tab-bar-inset` (this app's `styles.css`)
 * is what pages pad their end by and what the toast's clearance is cut
 * from, so it must be the bar's own height over the floor the shell stands
 * it on — with no home indicator and with one. A flat 4.5rem plus the safe
 * area counted the compact floor where the safe area replaces it: 2px high
 * without one, 10px with a 34px one.
 *
 * Here, in the app that owns the inset, and not beside the shell's bar:
 * this project's test reads its own `styles.css` and, through its
 * dependencies, the shell's and the design system's `tab-bar.css`, so a
 * change to any of the three re-runs it, and a change to the bar's figures
 * fails here until the inset follows.
 */

// `test` rather than `it`: apps/web lints with eslint-plugin-playwright (see
// view-transition-skip.spec.ts).
describe('the app’s tab bar inset', () => {
  const ROOT = resolve(__dirname, '../../../../..');
  const sheet = (path: string) =>
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed paths to the repo's own sheets.
    readFileSync(resolve(ROOT, path), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\( /g, '(')
      .replace(/ \)/g, ')');
  /** The body of the first rule whose selector is exactly `selector`. */
  const rule = (css: string, selector: string): string => {
    const at = css.indexOf(`${selector} {`);
    if (at < 0) throw new Error(`no rule ${selector}`);
    const open = css.indexOf('{', at);
    return css.slice(open + 1, css.indexOf('}', open));
  };
  /** The value of the first `property:` declared in `css`. */
  const declared = (css: string, property: string): string => {
    const at = css
      .split(/[;{}]/)
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${property}:`));
    if (at === undefined) throw new Error(`no ${property}`);
    return at.slice(property.length + 1).trim();
  };

  test('is the bar’s height over the floor the shell stands it on', () => {
    const bar = sheet('libs/ui/controls/src/lib/tab-bar/tab-bar.css');
    const capsule = rule(bar, '.ui-tab-bar');
    const tab = declared(rule(bar, '.ui-tab-bar__tab'), 'min-block-size');
    const padding = declared(capsule, '--ui-tab-bar-inset');
    expect(declared(capsule, 'padding')).toBe('var(--ui-tab-bar-inset)');
    const hairline = /^(\d+px) solid /.exec(declared(capsule, 'border'))?.[1];
    expect(hairline).toBeDefined();

    const host = sheet(
      'libs/features/shared/shell/src/lib/tab-bar/tab-bar.css',
    );
    const floor = declared(
      host.slice(host.indexOf('@media (max-width: 760px)')),
      'inset-block-end',
    );

    const app = sheet('apps/web/src/styles.css');
    const tabs = app.slice(app.indexOf(':root:has(cr-tab-bar) {'));
    expect(declared(tabs, '--cr-tab-bar-inset')).toBe(
      `calc(${tab} + 2 * ${padding} + 2 * ${hairline} + ${floor})`,
    );
    // The toast stands on the safe-area strip itself (toast.css), so its
    // clearance is the inset without it: the bar's height and its floor
    // above the strip, the same distance under the bar on every phone.
    expect(declared(tabs, '--ui-toast-clearance')).toBe(
      'max(0px, var(--cr-tab-bar-inset, 0px) - env(safe-area-inset-bottom, 0px))',
    );
  });
});
