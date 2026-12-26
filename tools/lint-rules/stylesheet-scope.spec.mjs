import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import stylelint from 'stylelint';
import { APP_STYLESHEETS } from './stylesheet-paths.mjs';
import {
  LOOK_STAMPS,
  ROOT,
  STAMPED_BY,
  designSystemReach,
  elementOfSheet,
  featureReach,
  importedSheet,
  ownersOf,
} from './stylesheet-scope.mjs';

/**
 * `creativo/ds-sheet-scope` and `creativo/feature-sheet-scope`: what each
 * reports and what each lets through. The sheets are linted as code at a
 * path inside the workspace, since the path decides which rule judges a
 * sheet.
 */

const PLUGIN = join(ROOT, 'tools/lint-rules/stylesheet-scope.mjs');

async function reports(path, code) {
  const { results } = await stylelint.lint({
    code,
    codeFilename: join(ROOT, path),
    config: {
      plugins: [PLUGIN],
      rules: {
        'creativo/ds-sheet-scope': true,
        'creativo/feature-sheet-scope': true,
      },
    },
  });
  return results[0].warnings.map(({ rule, text }) => ({ rule, text }));
}

const LIST_ROW =
  'libs/ui/components/layout-and-organization/lists/list-row/list-row.css';
const FEATURE = 'libs/features/customer-booking/src/lib/bag-sheet/__spec__.css';

describe('creativo/ds-sheet-scope', () => {
  it('lets a sheet style its own element, its parts and what it stamps', async () => {
    expect(
      await reports(
        LIST_ROW,
        `@layer sys-components {
          .ui-list-row { color: var(--sys-color-label); }
          .ui-list-row > .ui-list-row__label { min-inline-size: 0; }
          .ui-list-row[data-ui-context='list']:has(> [uitrailing]) { gap: 0; }
          .ui-list-row { & > [uitrailing] { color: inherit; } }
          @keyframes ui-list-row-in { from { opacity: 0; } }
        }`,
      ),
    ).toEqual([]);
  });

  /*
   * An element whose styles outgrew one sheet (the per-sheet
   * `anyComponentStyle` budget) keeps the rest in `<element>.<part>.css`
   * beside the first, listed after it in `styleUrls`: each of its sheets
   * owns the element, and only the element.
   */
  it('lets a second sheet of an element style that element, and no other', async () => {
    const PLACEMENT =
      'libs/ui/components/menus-and-actions/buttons/button.placement.css';
    expect(
      elementOfSheet('libs/ui/components/menus-and-actions/buttons/button.css'),
    ).toBe('ui-button');
    expect(elementOfSheet(PLACEMENT)).toBe('ui-button');
    const owners = ownersOf();
    expect([...(owners.get(PLACEMENT) ?? [])]).toEqual(['ui-button']);
    expect(
      owners.get(
        'libs/ui/components/menus-and-actions/buttons/button.file-picker.css',
      ),
    ).toEqual(
      owners.get('libs/ui/components/menus-and-actions/buttons/button.css'),
    );
    expect(
      await reports(
        PLACEMENT,
        `@layer sys-components {
          .ui-button[data-ui-context='alert'] { display: grid; }
        }`,
      ),
    ).toEqual([]);
    const found = await reports(
      PLACEMENT,
      `.ui-button .ui-icon { color: red; }`,
    );
    expect(found.map(({ rule }) => rule)).toEqual(['creativo/ds-sheet-scope']);
    expect(found[0].text).toContain('.ui-icon');
  });

  it('reports another element named by its class or its tag', async () => {
    const found = await reports(
      LIST_ROW,
      `.ui-list-row .ui-icon { color: red; }
       ui-sheet .ui-list-row { color: red; }
       .ui-list-row { & .ui-badge { color: red; } }`,
    );
    expect(
      found.map(({ text }) => text.split(' reaches ')[1].split(':')[0]),
    ).toEqual(['.ui-icon', 'ui-sheet', '.ui-badge']);
    expect(found.every(({ rule }) => rule === 'creativo/ds-sheet-scope')).toBe(
      true,
    );
  });

  it('reports a rule whose subject is what stands around its element', () => {
    const own = new Set(['ui-list-row']);
    expect(designSystemReach('li:has(> .ui-list-row)', own)).toEqual([
      'what stands around it',
    ]);
    expect(designSystemReach(':is(li, div):has(.ui-list-row)', own)).toEqual([
      'what stands around it',
    ]);
    expect(
      designSystemReach('.ui-list-row:has(> .ui-list-row__label)', own),
    ).toEqual([]);
  });

  it('reports the popover surface outside the elements that stamp it', () => {
    expect(
      designSystemReach('[data-popover-surface] .x', new Set(['ui-list-row'])),
    ).toEqual(['[data-popover-surface]']);
    expect(
      designSystemReach('.ui-menu[data-popover-surface]', new Set(['ui-menu'])),
    ).toEqual([]);
  });

  it('reports the surface that holds a run outside the elements that stamp it', () => {
    expect(
      designSystemReach('[data-holds-list] .x', new Set(['ui-list-group'])),
    ).toEqual(['[data-holds-list]']);
    expect(
      designSystemReach(
        '.ui-search-field__dropdown[data-holds-list]',
        new Set(['ui-search-field']),
      ),
    ).toEqual([]);
  });

  it('reports a sheet, a header, a bar or a heading stamp read outside the elements that stamp it', () => {
    // The modal sheet stamps its own `data-presentation-sizing` and
    // `data-collapsed` as well, so only its reach into the others is one.
    for (const [attribute, stampedBy, modalSheetStampsIt] of [
      ['data-ui-sheet-stacked', 'ui-sheet', false],
      ['data-presented', 'ui-sheet', false],
      ['data-presentation-sizing', 'ui-modal-sheet', true],
      ['data-anchor', 'ui-sheet-action-bar', false],
      ['data-collapsed', 'ui-sheet-header', true],
      ['data-page', 'ui-sheet-header', false],
      ['data-pinned', 'ui-section-header', false],
    ]) {
      // A retired reach comes back without the other element's class…
      expect(
        designSystemReach(
          `[${attribute}] > .modal-sheet__scroll`,
          new Set(['ui-modal-sheet']),
        ),
      ).toEqual(modalSheetStampsIt ? [] : [`[${attribute}]`]);
      // …while the element that stamps it keys on its own stamp freely.
      expect(
        designSystemReach(`.x[${attribute}]`, new Set([stampedBy])),
      ).toEqual([]);
    }
  });

  /*
   * A glyph's intent is `ui-icon`'s stamp (`data-name`): a row's sheet that
   * inked its chevron by it reached into the glyph, and the bare attribute
   * passed where `.ui-icon[data-name]` was refused (2026-12-17). The row
   * says a knob the glyph reads instead (`--ui-disclosure-ink`).
   */
  it("reports a glyph's intent keyed outside the glyph's own sheet", async () => {
    const row = new Set(['ui-list-row']);
    expect(STAMPED_BY['data-name']).toEqual(['ui-icon']);
    for (const selector of [
      ".ui-list-row > [uitrailing] > [data-name='nav.disclosure']",
      ":where(.ui-list-row > [uitrailing])[data-name='nav.disclosure']",
      '.ui-list-row [data-name]',
      ".ui-list-row [DATA-NAME='status.check']",
    ]) {
      expect(designSystemReach(selector, row)).toEqual([
        expect.stringMatching(/^\[data-name\]$/i),
      ]);
    }
    // The glyph keys its own intent freely: its bearing, its disclosure ink.
    const glyph = new Set(['ui-icon']);
    expect(
      designSystemReach(
        ".ui-icon[data-name='nav.disclosure'] > .ui-icon__glyph",
        glyph,
      ),
    ).toEqual([]);
    expect(
      designSystemReach(
        "ui-icon:where([data-name='nav.disclosure']):not(svg)",
        glyph,
      ),
    ).toEqual([]);
    const found = await reports(
      LIST_ROW,
      `.ui-list-row > [uitrailing] > [data-name='nav.disclosure'] { color: red; }`,
    );
    expect(found.map(({ rule }) => rule)).toEqual(['creativo/ds-sheet-scope']);
    expect(found[0].text).toContain('reaches [data-name]');
    expect(
      await reports(
        'libs/ui/foundations/icons/icon/icon.css',
        `ui-icon:where([data-name='nav.disclosure']):not(svg) { color: red; }`,
      ),
    ).toEqual([]);
  });

  /*
   * An `@scope` prelude matches elements as a selector does: its root is
   * styled itself (`:scope`, a declaration directly inside) and its limit
   * keys what bounds it, so each is read as a selector of its own.
   */
  it('reads an @scope prelude, its root and its limit, as selectors of their own', async () => {
    const found = await reports(
      LIST_ROW,
      `@layer sys-components {
        @scope (.ui-list-row) to (.ui-list-row__label) { :scope { gap: 0; } }
        .ui-list-row { @scope (&) { :scope { gap: 0; } } }
        @scope (.ui-icon) { :scope { color: red; } }
        @scope (.ui-list-row) to ([data-popover-surface]) { gap: 0; }
        @scope (li:has(> .ui-list-row)) { :scope { gap: 0; } }
      }`,
    );
    expect(found.map(({ rule }) => rule)).toEqual(
      Array(3).fill('creativo/ds-sheet-scope'),
    );
    expect(
      found.map(({ text }) => text.split(' reaches ')[1].split(':')[0]),
    ).toEqual(['.ui-icon', '[data-popover-surface]', 'what stands around it']);
    expect(
      await reports(
        'libs/ui/foundations/icons/icon/icon.css',
        `@scope (ui-icon[data-name='nav.disclosure']) { :scope { color: red; } }`,
      ),
    ).toEqual([]);
  });

  it('reads a class attribute selector as the classes it matches', () => {
    const own = new Set(['ui-list-row']);
    expect(designSystemReach(".ui-list-row [class~='ui-icon']", own)).toEqual([
      '.ui-icon',
    ]);
    expect(
      designSystemReach(".ui-list-row > [class*='ui-badge__']", own),
    ).toEqual(["[class*='ui-badge__']"]);
    // Its own parts, by a fragment, are its own.
    expect(
      designSystemReach(".ui-list-row > [class*='ui-list-row__']", own),
    ).toEqual([]);
  });

  it('leaves the context sheet and the showcase alone', async () => {
    expect(
      await reports(
        'libs/ui/support/tokens/theme-contexts.css',
        `.ui-button[data-ui-context='topBar'] { --ui-button-x: 0; }`,
      ),
    ).toEqual([]);
    expect(
      await reports(
        'apps/showcase/src/app/__spec__.css',
        `.demo .ui-button { color: red; }`,
      ),
    ).toEqual([]);
  });
});

describe('creativo/feature-sheet-scope', () => {
  it('reports a design-system class, tag, directive or stamped look', async () => {
    const found = await reports(
      FEATURE,
      `.bag .ui-button { color: red; }
       .bag ui-toolbar { color: red; }
       .bag > [uiPrimaryAction] { margin: 0; }
       .bag [data-button-style='plain'] { color: red; }
       .bag-line > .ui-list-row__label { gap: 0; }`,
    );
    expect(found).toHaveLength(5);
    expect(
      found.every(({ rule }) => rule === 'creativo/feature-sheet-scope'),
    ).toBe(true);
  });

  it("lets a sheet style its own elements and its own host's inputs", async () => {
    expect(
      await reports(
        FEATURE,
        `.bag__actions { padding-inline: 0; }
         .bag__total[data-selected] { color: var(--sys-color-label); }
         :host([data-header-prominence='increased']) .bag__title { gap: 0; }
         .bag { --ui-list-row-fill: var(--sys-color-fill); }`,
      ),
    ).toEqual([]);
  });

  it('names what a selector reaches', () => {
    expect(featureReach('.x > .ui-list-row[data-row-background]')).toEqual([
      '.ui-list-row',
      '[data-row-background]',
    ]);
    expect(featureReach('.x [data-tone="accent"]')).toEqual([]);
  });

  it('names the looks the packets stamp: a lift, an item style, a ground, a fold', () => {
    for (const stamp of [
      'data-over-state-layer',
      'data-menu-item-style',
      'data-day-layout',
      'data-count-hidden',
      'data-holds-list',
      'data-backdrop',
      'data-trailing-drops',
      'data-drag-indicator',
      'data-background-visibility',
      'data-title-display-mode',
      'data-presentation-sizing',
      'data-presentation-background',
    ]) {
      expect(featureReach(`.x [${stamp}]`)).toEqual([`[${stamp}]`]);
    }
  });

  it("names the row's wrap stamps and the header's hidden bar", () => {
    for (const stamp of [
      'data-trailing-wraps',
      'data-label-wraps',
      'data-toolbar-visibility',
    ]) {
      expect(featureReach(`.x [${stamp}]`)).toEqual([`[${stamp}]`]);
    }
    expect(
      featureReach(
        ".x ui-sheet-header[data-toolbar-visibility='hidden'] + .x__body",
      ),
    ).toEqual(['ui-sheet-header', '[data-toolbar-visibility]']);
  });

  it("names the value fields' capsule (A.3): a feature never keys on the look they draw", async () => {
    expect(featureReach(".x [data-value-field-style='bordered']")).toEqual([
      '[data-value-field-style]',
    ]);
    const found = await reports(
      FEATURE,
      `.bag__price[data-value-field-style='bordered'] { background: none; }`,
    );
    expect(found.map(({ rule }) => rule)).toEqual([
      'creativo/feature-sheet-scope',
    ]);
  });

  it('refuses a feature sheet keyed on `data-active`: only the elements stamp it', async () => {
    // A list row the keyboard is on (`uiActive`), `ui-map`'s chosen pin and
    // its chip, the search field's open token. The landing's map pins were
    // the last feature markup to stamp it, before they became `ui-map`'s.
    expect(STAMPED_BY['data-active']).toEqual([
      'ui-list-row',
      'ui-map',
      'ui-search-field',
    ]);
    expect(featureReach('.x__pin[data-active] .x__head')).toEqual([
      '[data-active]',
    ]);
    const found = await reports(
      FEATURE,
      `.landing-map__pin[data-active] { background: var(--sys-color-accent); }`,
    );
    expect(found.map(({ rule }) => rule)).toEqual([
      'creativo/feature-sheet-scope',
    ]);
    // Its own host's attribute is still the feature's to key.
    expect(featureReach(':host([data-active]) .x__head')).toEqual([]);
  });

  /*
   * `data-name` is `ui-icon`'s stamp, a glyph's registry key
   * (`nav.disclosure`). Until 2026-12-17 the staff time grid wrote its own
   * `data-name` on its column names, which left a feature sheet the bare
   * attribute (every glyph) and its own whole names; its spans say
   * `data-length` now, and a feature sheet keys `data-name` in no form —
   * bare, a whole value, any part of one, any case — but on its own host.
   */
  it("refuses a feature sheet keyed on a glyph's name in any form", async () => {
    expect(STAMPED_BY['data-name']).toEqual(['ui-icon']);
    for (const selector of [
      '.staff-grid__column-name > [data-name]',
      ".staff-grid__column-name > [data-name='full']",
      ".x__row > [data-name='nav.disclosure']",
      ".x__row > [data-name='NAV.disclosure' i]",
      ".x__row [data-name^='nav.']",
      ".x__row [data-name~='field.popUp']",
      ".bag-line > [data-name$='.disclosure']",
      "[data-name*='disclosure']",
      "[data-name^='nav']",
      "[data-name|='nav']",
      "[data-name$='full']",
      // What the host holds, and what stands around it, are not its own.
      ':host(:has([data-name])) .x',
      ":host-context([data-name='nav.disclosure'])",
    ]) {
      expect(featureReach(selector)).toEqual(['[data-name]']);
    }
    expect(featureReach('.x__row > [DATA-NAME]')).toEqual(['[DATA-NAME]']);
    for (const selector of [
      ':host([data-name])',
      ":host([data-name='nav.disclosure'])",
      ":host([data-name$='.disclosure'])",
      ":host(:is([data-name='full'])) .x",
      // The time grid's own word for which length of a name a span holds.
      ".staff-grid__column-name > [data-length='full']",
      '.staff-grid__column-name > [data-length]',
    ]) {
      expect(featureReach(selector)).toEqual([]);
    }
    const found = await reports(
      FEATURE,
      `.bag-line > [data-name='nav.disclosure'] { color: red; }
       .bag-line > [data-name$='.disclosure'] { color: red; }
       [data-name*='disclosure'] { color: red; }
       [data-name^='nav'] { color: red; }
       .bag-line > [data-name='short'] { display: none; }
       .bag-line > [data-name] { display: none; }
       :host([data-name]) .bag-line { display: none; }
       .bag-line > [data-length='short'] { display: none; }`,
    );
    expect(found.map(({ rule }) => rule)).toEqual(
      Array(6).fill('creativo/feature-sheet-scope'),
    );
    expect(found.map(({ text }) => text.split('"')[1])).toEqual([
      ".bag-line > [data-name='nav.disclosure']",
      ".bag-line > [data-name$='.disclosure']",
      "[data-name*='disclosure']",
      "[data-name^='nav']",
      ".bag-line > [data-name='short']",
      '.bag-line > [data-name]',
    ]);
  });

  /*
   * Angular's emulated encapsulation scopes the rules inside an `@scope`,
   * never its prelude: `@scope (.ui-icon) { :scope { … } }` would style
   * every glyph of the feature's template, and `@scope ([data-name])` every
   * glyph by its name. The prelude's root and limit are read as selectors
   * of their own, nested ones resolved, in any case.
   */
  it('reads an @scope prelude, its root and its limit, as selectors of their own', async () => {
    const found = await reports(
      FEATURE,
      `@scope ([data-name]) { :scope { color: red; } }
       @scope (.ui-icon) { :scope { color: red; } }
       @scope (.bag) to (.ui-list-row__label) { .bag__line { color: red; } }
       @SCOPE (.bag__x, .bag [DATA-NAME='full']) { color: red; }
       .bag { @scope ([data-name^='nav']) { :scope { color: red; } } }
       @media (width > 40rem) { @scope ([data-collapsed]) { color: red; } }
       @scope (.bag) to (.bag__end) { :scope { color: red; } }
       @scope (:host([data-name])) { :scope { color: red; } }
       :host([data-name]) { @scope (&) { :scope { color: red; } } }
       @scope (.bag[title=')( .ui-icon']) { color: red; }
       @scope { .bag__y { color: red; } }`,
    );
    expect(found.map(({ rule }) => rule)).toEqual(
      Array(6).fill('creativo/feature-sheet-scope'),
    );
    expect(found.map(({ text }) => text.split('"')[1])).toEqual([
      '[data-name]',
      '.ui-icon',
      '.ui-list-row__label',
      ".bag [DATA-NAME='full']",
      ".bag [data-name^='nav']",
      '[data-collapsed]',
    ]);
  });

  it('leaves `data-expanded` to the features that stamp it on their own markup', () => {
    // The disclosure group's open state shares its name with the visit and
    // block editors' full-screen frame (`.staff-frame`) and the gallery's
    // own fold (`:host([data-expanded])`).
    expect(STAMPED_BY['data-expanded']).toBeUndefined();
    expect(featureReach('.x__frame[data-expanded] .x__body')).toEqual([]);
  });

  it("names the looks wave 1 stamps: a button's shape and hidden chrome, a glyph's alignment, a group's ground", () => {
    for (const stamp of [
      'data-border-shape',
      'data-shared-background',
      'data-tint',
      'data-trailing-prominence',
      'data-alignment',
      'data-group-background',
      'data-toolbar-background',
      'data-eyebrow-tone',
      'data-headline-style',
    ]) {
      expect(LOOK_STAMPS.has(stamp)).toBe(true);
      expect(featureReach(`.x [${stamp}]`)).toEqual([`[${stamp}]`]);
    }
  });

  it('names a state only design-system elements stamp, wherever it is keyed', () => {
    for (const attribute of Object.keys(STAMPED_BY)) {
      expect(featureReach(`.x[${attribute}] .x__y`)).toEqual([
        `[${attribute}]`,
      ]);
    }
    // The two keys D.2 found: a feature's own bar keyed on the sheet
    // header's landed state, and a feature's own page on the name the
    // sheet header stamps for a page.
    expect(
      featureReach(
        '.analytics-card__bar[data-collapsed] .analytics-card__views',
      ),
    ).toEqual(['[data-collapsed]']);
    expect(featureReach(".staff-visit__page[data-page='photo']")).toEqual([
      '[data-page]',
    ]);
    // The toast over a sheet and the selection mark's refusal (wave 1).
    expect(STAMPED_BY['data-over-sheet']).toEqual(['ui-toast']);
    expect(STAMPED_BY['data-unavailable']).toContain('ui-selection-mark');
  });

  it("lets a feature key its own host on any name, but not the host's surroundings", () => {
    expect(featureReach(":host([data-page='photo']) .x")).toEqual([]);
    expect(featureReach(':host([data-collapsed])')).toEqual([]);
    expect(featureReach(":host([data-ui-context='list']) .x")).toEqual([]);
    // `:host-context()` picks the host by what stands around it: that is
    // the place deciding the look, which only the element itself may do.
    expect(featureReach(':host-context([data-collapsed]) .x')).toEqual([
      '[data-collapsed]',
    ]);
    expect(featureReach(":host-context([data-button-style='plain'])")).toEqual([
      '[data-button-style]',
    ]);
  });

  it('keys the host only on what the host itself carries, not on what it holds', () => {
    // `:host(:has(…))` keys what stands inside the host: the analytics bar's
    // `ui-sheet-header` by its landed state, the sheet header by its page.
    expect(
      featureReach(
        ':host(:has(.analytics-card__bar[data-collapsed])) .analytics-card__views',
      ),
    ).toEqual(['[data-collapsed]']);
    expect(featureReach(':host(:has([data-page])) .staff-visit__x')).toEqual([
      '[data-page]',
    ]);
    expect(
      featureReach(":host(:is(.x, :has([data-button-style='plain']))) .y"),
    ).toEqual(['[data-button-style]']);
    // An ancestor's attribute is not the host's either.
    expect(featureReach(':host([data-collapsed] .y) .x')).toEqual([
      '[data-collapsed]',
    ]);
    // `:is()`, `:where()` and `:not()` inside `:host()` still describe it.
    expect(featureReach(':host(:not([data-ui-context])) .x')).toEqual([]);
    expect(featureReach(":host(:is([data-page='photo'])) .x")).toEqual([]);
    expect(featureReach(':host(:where([data-collapsed]))')).toEqual([]);
  });

  it('reads a class attribute selector as the classes it matches', () => {
    // A whole name is the class it names.
    expect(featureReach(".x [class~='ui-button']")).toEqual(['.ui-button']);
    expect(featureReach('.x [class="box ui-icon"]')).toEqual(['.ui-icon']);
    // A prefix or a fragment that matches a design-system class, with or
    // without its `ui-`.
    expect(featureReach(".x [class*='ui-list-row__']")).toEqual([
      "[class*='ui-list-row__']",
    ]);
    expect(featureReach(".x [class$='row__label']")).toEqual([
      "[class$='row__label']",
    ]);
    expect(featureReach('.x [class|=ui]')).toEqual(["[class|='ui']"]);
    expect(featureReach(".x > [class^='ui-']")).toEqual(["[class^='ui-']"]);
    // Named in a `:not()`, an element is still keyed on, as `.ui-button` is.
    expect(featureReach("a:not([class~='ui-button'])")).toEqual(['.ui-button']);
    // The bare prefix in a `:not()` keeps a rule off every design-system
    // element and singles none out (the web app's prose-link default).
    expect(
      featureReach(
        "a:not([class^='ui-'], [class*=' ui-']):not([data-foreground-style])",
      ),
    ).toEqual([]);
    expect(featureReach("a:not(:not([class^='ui-']))")).toEqual([
      "[class^='ui-']",
    ]);
    // A feature's own classes, and a class attribute with no value.
    expect(featureReach(".x [class*='staff-visit__']")).toEqual([]);
    expect(featureReach('.x [class]')).toEqual([]);
  });

  it("refuses an @import of a sheet the rule does not read, but not the app's global sheet", async () => {
    const found = await reports(
      FEATURE,
      `@import '../shared/bag-line.css';
       @import url('./bag-sheet.rows.css') layer(rows);
       @import '../../../../../ui/components/layout-and-organization/lists/list-row/list-row.css';
       @import url(data:text/css,.ui-button{color:red});
       @import '@fontsource/dm-sans/400.css';
       @import 'bag-sheet.rows.css';
       @import url('https://example.com/x.css');`,
    );
    expect(found.map(({ text }) => text.split('"')[1])).toEqual([
      '@import ../../../../../ui/components/layout-and-organization/lists/list-row/list-row.css',
      '@import data:text/css,.ui-button{color:red}',
      '@import @fontsource/dm-sans/400.css',
      '@import bag-sheet.rows.css',
      '@import https://example.com/x.css',
    ]);
    expect(
      found.every(({ rule }) => rule === 'creativo/feature-sheet-scope'),
    ).toBe(true);
    // The global stylesheet composes the design system's global sheets.
    expect(
      await reports(
        'apps/web/src/styles.css',
        `@import '../../../libs/ui/support/tokens/theme-contexts.css';
         @import '@fontsource/dm-sans/400.css';`,
      ),
    ).toEqual([]);
    expect(importedSheet(" url( '../x.css' ) layer(a)")).toBe('../x.css');
    expect(importedSheet('"./y.css" screen')).toBe('./y.css');
  });

  it("names the web app's build stylesheets as its global ones", () => {
    const project = JSON.parse(
      readFileSync(join(ROOT, 'apps/web/project.json'), 'utf8'),
    );
    expect([...APP_STYLESHEETS]).toEqual(project.targets.build.options.styles);
  });

  it('reports a feature sheet keyed on a stamped state through stylelint', async () => {
    const found = await reports(
      FEATURE,
      `.bag__bar[data-collapsed] { grid-template-columns: 1fr; }
       .bag__page[data-page='photo'] { padding: 0; }
       :host([data-page='photo']) .bag__page { padding: 0; }`,
    );
    expect(found.map(({ rule }) => rule)).toEqual([
      'creativo/feature-sheet-scope',
      'creativo/feature-sheet-scope',
    ]);
    expect(found[0].text).toContain('[data-collapsed]');
    expect(found[1].text).toContain('[data-page]');
  });
});

describe('no waiver', () => {
  it('reports every reach, in either scope, whatever the sheet', async () => {
    expect(
      (await reports(FEATURE, `.bag .ui-button { color: red; }`)).map(
        ({ rule }) => rule,
      ),
    ).toEqual(['creativo/feature-sheet-scope']);
    expect(
      (
        await reports(
          LIST_ROW,
          `@layer sys-components { .ui-list-row .ui-icon { color: red; } }`,
        )
      ).map(({ rule }) => rule),
    ).toEqual(['creativo/ds-sheet-scope']);
  });

  // The retired ratchet's check read sheets past every disable comment; the
  // workspace config does the same job: a comment that would hide a reach is
  // itself the error.
  it('refuses, in the workspace config, a disable comment that would hide a reach', async () => {
    async function linted(path, code) {
      const { results } = await stylelint.lint({
        code,
        codeFilename: join(ROOT, path),
        configFile: join(ROOT, '.stylelintrc.json'),
      });
      return results[0].warnings.map(({ rule, text }) => ({ rule, text }));
    }
    expect(
      await linted(
        FEATURE,
        `/* stylelint-disable-next-line creativo/feature-sheet-scope */
         .bag .ui-button { color: red; }`,
      ),
    ).toEqual([
      {
        rule: 'reportDisables',
        text: 'Rule "creativo/feature-sheet-scope" may not be disabled',
      },
    ]);
    expect(
      await linted(
        LIST_ROW,
        `/* stylelint-disable creativo/ds-sheet-scope */
         @layer sys-components { .ui-list-row .ui-icon { color: red; } }`,
      ),
    ).toEqual([
      {
        rule: 'reportDisables',
        text: 'Rule "creativo/ds-sheet-scope" may not be disabled',
      },
    ]);
    // A comment that names no rule disables these two as well.
    expect(
      (
        await linted(
          FEATURE,
          `/* stylelint-disable */
           .bag .ui-button { color: red; }`,
        )
      ).map(({ rule }) => rule),
    ).toEqual(['--report-unscoped-disables']);
  });
});
