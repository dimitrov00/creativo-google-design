/**
 * Where a stylesheet may reach — two stylelint rules
 * (docs/designs/contextual-styling.md § 6.2; docs/styling-conventions.md
 * «Theming by context»).
 *
 * An element takes its look from where it stands: its container provides
 * the place through Angular DI, the element resolves its look and stamps it
 * on its own `data-*` attributes, and its own sheet draws those. So no sheet
 * restyles an element by what stands around it.
 *
 * - `creativo/ds-sheet-scope` (`libs/ui/**`): a design-system sheet's
 *   selectors name only its own element and its parts. Another element is
 *   reached through an inherited custom property (what stands behind it, as
 *   `--ui-control-backdrop` or a card's `--ui-card-edge-radius`) or through
 *   the context sheet, `libs/ui/tokens/theme-contexts.css` (how it looks in a
 *   place, keyed on its own `data-ui-context`; `theme-contexts.spec.ts` holds
 *   that sheet, so this rule skips it). A selector reaches out when it names
 *   another element's class (`.ui-icon`, `.ui-list-row__label`, or by a
 *   class attribute selector, `[class~='ui-icon']`) or tag (`ui-sheet`), an
 *   attribute only other elements stamp (`STAMPED_BY`: the popover's
 *   `[data-popover-surface]` outside the two elements that stamp it), an
 *   attribute another element stamps that features stamp too
 *   (`DESIGN_SYSTEM_STAMPED_BY`: `ui-icon`'s `[data-name]` outside its own
 *   sheet), or when its subject is what stands around the element
 *   (`:has(> .ui-own)`).
 * - `creativo/feature-sheet-scope` (`libs/features/**`, `apps/web/**`): no
 *   selector names a design-system element — its class (by name, or by a
 *   `[class…]` selector that matches it), its tag, a `[ui…]` directive or
 *   input attribute, a look it stamps (`LOOK_STAMPS`: `data-button-style`,
 *   `data-ui-context`, …), a state only design-system elements stamp
 *   (`STAMPED_BY`: `data-collapsed`, `data-presented`, …) or a glyph's
 *   intent (`[data-name='nav.disclosure']`, a registry key, or any part of
 *   one: `[data-name$='.disclosure']`, `*=`, `^=`) — except an
 *   attribute the feature component's own host carries (`:host([data-…])`,
 *   its own inputs; not `:host(:has(…))`, which keys what the host holds,
 *   nor `:host-context()`, which keys what stands around it). And no
 *   `@import` brings into a feature sheet a sheet this rule does not read
 *   (the web app's global stylesheet, which composes the design system's
 *   global sheets, aside: `APP_STYLESHEETS`). A feature says what it means
 *   with the element's inputs and lets the place decide the look; a one-off
 *   value goes through a custom property the element documents, set on the
 *   feature's own element.
 *
 * Either rule waives nothing: every selector it finds is an error, and the
 * workspace config (`reportDisables` on both, `reportUnscopedDisables`)
 * makes a disable comment that would hide one an error too. (The waiver
 * list the two rules started with, `stylesheet-ratchet.json`, shrank to
 * empty and is retired with its check, 2026-12-16.) Stylelint reads `.css`
 * files only, so `creativo/feature-sheets-only` (`feature-sheets-only.mjs`,
 * ESLint, 2026-12-17) keeps a feature or web component's styles in such a
 * file: no inline `styles:`, no `<style>` (an inline `<svg>`'s included) or
 * stylesheet `<link>` in a template, no `styleUrl` outside this rule's scope.
 *
 * What the two rules judge is what a selector names. What stays review's: a
 * selector that names no element (`*`, `:nth-child()`, `:not(.own)`), which
 * matches whatever stands there, design-system elements included; a style
 * set on one element itself (a `style` attribute or binding, a script); and
 * a template's own stamps — a feature sheet keyed on a name in `STAMPED_BY`
 * is refused, so a feature's own markup has no use for those names, but
 * nothing lints the markup that stamps them. The names features stamp too
 * (`data-selected`, `data-tone`, `data-expanded`) are on neither list.
 *
 * Each rule decides its scope from the sheet's path, not a config glob
 * (`stylesheet-paths.mjs`, shared with the ESLint rule), so one plugin entry
 * in `.stylelintrc.json` covers both and the showcase (which demonstrates
 * the elements) stays out.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import stylelint from 'stylelint';
import {
  APP_STYLESHEETS,
  CONTEXT_SHEET,
  ROOT,
  judgedSheet,
  scopeOf,
  sheetPath,
} from './stylesheet-paths.mjs';

export { ROOT, scopeOf, sheetPath };

// stylelint's own parser, so the plugin needs no dependency of its own.
const fromStylelint = createRequire(
  fileURLToPath(import.meta.resolve('stylelint')),
);
const selectorParser = fromStylelint('postcss-selector-parser');
const postcss = fromStylelint('postcss');

/** Whitespace as one space, none inside parentheses: one selector, one
 *  spelling, so each is reported once. */
export const normalize = (selector) =>
  selector
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')')
    .trim();

/**
 * The complex selectors a rule matches, with every `&` of native nesting
 * replaced by its parent (each parent of a list in turn), normalized. A rule
 * inside `@keyframes` matches no element and yields none.
 */
export function resolvedSelectors(rule) {
  let selectors = rule.selectors;
  for (let parent = rule.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && /keyframes$/i.test(parent.name)) return [];
    if (parent.type !== 'rule') continue;
    const outer = parent.selectors;
    selectors = outer.flatMap((above) =>
      selectors.map((selector) =>
        selector.includes('&')
          ? selector.replaceAll('&', above)
          : `${above} ${selector}`,
      ),
    );
  }
  return selectors.map(normalize);
}

// ── Which element a name belongs to ──────────────────────────────────

/**
 * Class names a design-system element still carries without the `ui-`
 * prefix: the modal sheet's host and parts (`.modal-sheet`,
 * `.modal-sheet__chrome`).
 */
const CLASS_ALIASES = { 'modal-sheet': 'ui-modal-sheet' };

/** The element a class or tag names, or null: `ui-list-row__label` and
 *  `ui-list-row--x` name `ui-list-row`. */
export function blockOf(name) {
  const block = name.split('__')[0].split('--')[0];
  if (block.startsWith('ui-')) return block;
  return CLASS_ALIASES[block] ?? null;
}

/** An attribute only some elements stamp, and the elements that stamp it:
 *  another element's sheet that keys on it reaches into them (a retired
 *  `.ui-sheet …` reach cannot come back as a bare `[data-ui-sheet-stacked]`
 *  or through the modal shell's alias class), and a feature sheet that keys
 *  on it anywhere but its own host restyles them by their state. A name a
 *  feature's own markup stamps too (`data-expanded`, which the disclosure
 *  group shares with the visit and block editors' full-screen frame and the
 *  gallery's own fold) is not listed. `data-active` is: since the landing's
 *  map pins became `ui-map`'s (2026-12-17), only the elements stamp it —
 *  a list row the keyboard is on (`uiActive`), the map's chosen pin and its
 *  chip, the search field's open token. */
export const STAMPED_BY = {
  'data-popover-surface': ['ui-menu', 'ui-search-field'],
  'data-holds-list': ['ui-menu', 'ui-search-field'],
  'data-ui-sheet-stacked': ['ui-sheet'],
  'data-presented': ['ui-sheet', 'ui-alert', 'ui-toast'],
  'data-presentation-sizing': ['ui-sheet', 'ui-modal-sheet'],
  'data-anchor': ['ui-page-action-bar', 'ui-sheet-action-bar'],
  'data-collapsed': ['ui-sheet-header', 'ui-modal-sheet'],
  'data-page': ['ui-sheet-header'],
  'data-pinned': ['ui-section-header', 'ui-search-field'],
  'data-over-sheet': ['ui-toast'],
  'data-unavailable': ['ui-coupon-card', 'ui-selection-mark'],
  'data-active': ['ui-list-row', 'ui-map', 'ui-search-field'],
};

/**
 * An attribute a design-system element stamps that a feature's own markup
 * stamps too, and the elements that stamp it: only another design-system
 * sheet that keys on it reaches into them. `data-name` is the intent
 * `ui-icon` stamps (icon.css keys a glyph's bearing and the disclosure's ink
 * on it); a row that keyed a chevron by it styled the glyph from outside,
 * where the bare attribute passed and `.ui-icon[data-name]` did not
 * (2026-12-17: the row says `--ui-disclosure-ink` instead, which the glyph
 * reads). The staff time grid writes `data-name` on its own column names,
 * so a feature sheet is refused a glyph's intent and any part of one
 * (`featureReach`, `keysIconIntent`), and keeps the bare attribute and its
 * own whole names (`[data-name='full']`).
 */
export const DESIGN_SYSTEM_STAMPED_BY = {
  'data-name': ['ui-icon'],
};

/**
 * A value `ui-icon` stamps as its `data-name`: a registry key,
 * `domain.intent` (`nav.disclosure`, `field.popUp`). A feature's own names
 * carry no dot. Either case: `[data-name='NAV.disclosure' i]` matches the
 * glyph too.
 */
export const ICON_INTENT = /^[a-z][a-z0-9]*\./i;

/**
 * Whether an attribute selector keys a glyph's intent. Only a whole value,
 * `=`, can be told from a feature's own name (`[data-name='full']` is the
 * time grid's, `[data-name='nav.disclosure']` the glyph's); a part of one
 * (`^=`, `$=`, `*=`, `~=`, `|=`) reaches every glyph whose key holds it
 * (`[data-name$='.disclosure']`, `[data-name*='disclosure']`,
 * `[data-name^='nav']`), so every such operator is refused. The bare
 * `[data-name]` stays the time grid's.
 */
const keysIconIntent = (node) =>
  node.attribute.toLowerCase() === 'data-name' &&
  node.operator !== undefined &&
  (node.operator !== '=' || ICON_INTENT.test(String(node.value ?? '')));

/**
 * What a design-system element stamps to say how it looks: a feature sheet
 * that keys on it restyles the element by its resolved look. Attributes a
 * feature's own markup uses too (`data-tone`, `data-selected`, `data-size`,
 * `data-variant`, `data-placement`) are not listed; `data-active`, a state
 * only design-system elements stamp, is in `STAMPED_BY`.
 */
export const LOOK_STAMPS = new Set([
  'data-ui-context',
  'data-ui-provides',
  'data-button-style',
  'data-label-style',
  'data-text-field-style',
  'data-value-field-style',
  'data-control-size',
  'data-header-prominence',
  'data-row-background',
  'data-row-layout',
  'data-icon-only',
  'data-primary-action',
  'data-on-media',
  'data-over-state-layer',
  'data-menu-item-style',
  'data-day-layout',
  'data-count-hidden',
  'data-holds-list',
  'data-backdrop',
  'data-trailing-drops',
  'data-trailing-wraps',
  'data-label-wraps',
  'data-drag-indicator',
  'data-background-visibility',
  'data-title-display-mode',
  'data-toolbar-visibility',
  'data-presentation-sizing',
  'data-presentation-background',
  // The button's border shape and its hidden chrome
  // (`uiButtonBorderShape`, `uiSharedBackgroundVisibility`), its tint, a
  // row's trailing prominence, a glyph's first-line alignment (`ui-label`;
  // rows, headers and the choice menu stamp theirs too), a disclosure
  // group's ground, a toolbar's background, a header's eyebrow tone and a
  // sheet headline's style.
  'data-border-shape',
  'data-shared-background',
  'data-tint',
  'data-trailing-prominence',
  'data-alignment',
  'data-group-background',
  'data-toolbar-background',
  'data-eyebrow-tone',
  'data-headline-style',
  // The search field's capsule on glass, in a floating bar (2026-12-17).
  'data-glass',
]);

/** Every sheet of `libs/ui`, repo-relative. */
function designSystemSheets(root) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.css')) found.push(path);
    }
  };
  walk('libs/ui');
  return found.sort();
}

const homes = new Map();

/**
 * The element a sheet is named after: `list-row.css` → `ui-list-row`, and
 * a second sheet of the same element, `<element>.<part>.css`, beside its
 * first in the element's `styleUrls` (`button.placement.css` →
 * `ui-button`, split off for the per-sheet `anyComponentStyle` budget).
 */
export function elementOfSheet(path) {
  return `ui-${basename(path, '.css').split('.')[0]}`;
}

/**
 * The elements each design-system sheet owns: the one it is named after
 * (`list-row.css` → `ui-list-row`; every sheet of a split element, as
 * `elementOfSheet` reads its name), and any element with no sheet named
 * after it that this element's sheets alone style (`ui-quick-action` in
 * `quick-actions.css`, `ui-page-actions` in `page-action-bar.css`).
 */
export function ownersOf(root = ROOT) {
  const known = homes.get(root);
  if (known !== undefined) return known;
  const sheets = designSystemSheets(root).filter(
    (path) => path !== CONTEXT_SHEET,
  );
  // An element's sheets, by the element they are named after.
  const named = new Map();
  for (const path of sheets) {
    const element = elementOfSheet(path);
    if (!named.has(element)) named.set(element, []);
    named.get(element).push(path);
  }
  const mentions = new Map();
  for (const path of sheets) {
    const css = postcss.parse(readFileSync(join(root, path), 'utf8'));
    css.walkRules((rule) => {
      for (const selector of resolvedSelectors(rule)) {
        selectorParser()
          .astSync(selector)
          .walkClasses((node) => {
            const block = blockOf(node.value);
            if (block === null || named.has(block)) return;
            if (!mentions.has(block)) mentions.set(block, new Set());
            mentions.get(block).add(elementOfSheet(path));
          });
      }
    });
  }
  const owners = new Map(sheets.map((path) => [path, new Set()]));
  for (const [element, paths] of named) {
    for (const path of paths) owners.get(path).add(element);
  }
  for (const [block, elements] of mentions) {
    if (elements.size !== 1) continue;
    for (const path of named.get([...elements][0])) owners.get(path).add(block);
  }
  homes.set(root, owners);
  return owners;
}

const classLists = new Map();

/** Every class a design-system sheet names (`ui-list-row`,
 *  `ui-list-row__label`, `modal-sheet__chrome`): what a class fragment
 *  (`[class$='__label']`) is matched against. */
export function designSystemClasses(root = ROOT) {
  const known = classLists.get(root);
  if (known !== undefined) return known;
  const found = new Set();
  for (const path of designSystemSheets(root)) {
    const css = postcss.parse(readFileSync(join(root, path), 'utf8'));
    css.walkRules((rule) => {
      for (const selector of resolvedSelectors(rule)) {
        selectorParser()
          .astSync(selector)
          .walkClasses((node) => {
            if (blockOf(node.value) !== null) found.add(node.value);
          });
      }
    });
  }
  classLists.set(root, found);
  return found;
}

// ── Reading one selector ─────────────────────────────────────────────

/** How many `:not()` stand round a node: an odd count turns what it names
 *  into an exclusion. */
function negations(node) {
  let count = 0;
  for (let up = node.parent; up; up = up.parent) {
    if (up.type === 'pseudo' && up.value.toLowerCase() === ':not') count += 1;
  }
  return count;
}

/**
 * The design-system classes a `[class…]` attribute selector matches by —
 * the same reach as naming them (`[class~='ui-button']` is `.ui-button`):
 * `{ classes, word }`, or null when it names none. `classes` are the
 * class names it can match; `word` is how a report names it, the class
 * itself for a whole name (`=`, `~=`) and the selector as written for a
 * prefix or a fragment (`|=`, `^=`, `*=`, `$=`), matched against
 * `designSystemClasses()` and any `ui-…` name the value spells.
 *
 * The bare prefix in an odd number of `:not()` (`a:not([class^='ui-'])`,
 * the web app's prose-link default) keeps a rule off every design-system
 * element and singles none out: it names none. A named class there still
 * does, as `:not(.ui-button)` does: it keys on that element.
 */
export function classAttributeReach(node) {
  if (node.attribute.toLowerCase() !== 'class' || node.operator === undefined) {
    return null;
  }
  const value = String(node.value ?? '').toLowerCase();
  const pieces = value.split(/\s+/).filter(Boolean);
  if (pieces.length === 0) return null;
  const whole = node.operator === '=' || node.operator === '~=';
  if (whole) {
    const classes = pieces.filter((piece) => blockOf(piece) !== null);
    if (classes.length === 0) return null;
    return { classes, word: classes.map((name) => `.${name}`).join(', ') };
  }
  const prefixOnly =
    node.operator === '|=' ? value === 'ui' : pieces.every((p) => p === 'ui-');
  if (prefixOnly && negations(node) % 2 === 1) return null;
  const matches =
    node.operator === '|='
      ? (name) => name === value || name.startsWith(`${value}-`)
      : (name) => pieces.some((piece) => name.includes(piece));
  const classes = [...designSystemClasses()].filter(matches);
  const spelled = pieces
    .map((piece) => piece.slice(Math.max(0, piece.indexOf('ui-'))))
    .filter((piece) => piece.includes('ui-') && blockOf(piece) !== null);
  const all = [...new Set([...classes, ...spelled])];
  if (all.length === 0) return null;
  const quoted = `'${node.value}'${node.insensitive ? ' i' : ''}`;
  return {
    classes: all,
    word: `[${node.attribute}${node.operator}${quoted}]`,
  };
}

/** The compound a complex selector styles: the nodes after its last
 *  combinator. */
function subjectOf(selector) {
  const nodes = selector.nodes;
  let start = 0;
  nodes.forEach((node, index) => {
    if (node.type === 'combinator') start = index + 1;
  });
  return nodes.slice(start);
}

const isOwn = (node, own) =>
  (node.type === 'class' || node.type === 'tag') &&
  own.has(blockOf(node.value));

/** Whether a compound itself names an own element (`.ui-own`, a part,
 *  `:is(.ui-own, …)`). */
function namesOwn(compound, own) {
  return compound.some(
    (node) =>
      isOwn(node, own) ||
      (node.type === 'pseudo' &&
        [':is', ':where'].includes(node.value) &&
        node.nodes.length > 0 &&
        node.nodes.every((inner) => namesOwn(subjectOf(inner), own))),
  );
}

/** Whether a compound picks what stands around an own element:
 *  `:has(> .ui-own)`, also wrapped in `:is()` or `:where()`. */
function pickedThroughHas(compound, own) {
  return compound.some((node) => {
    if (node.type !== 'pseudo') return false;
    if (node.value === ':has') {
      let found = false;
      node.walk((inner) => {
        if (isOwn(inner, own)) found = true;
      });
      return found;
    }
    return (
      [':is', ':where'].includes(node.value) &&
      node.nodes.some((inner) => pickedThroughHas(subjectOf(inner), own))
    );
  });
}

/** Who stamps each attribute another design-system sheet may not key on. */
const STAMPERS = new Map([
  ...Object.entries(STAMPED_BY),
  ...Object.entries(DESIGN_SYSTEM_STAMPED_BY),
]);

/** The elements that stamp an attribute another design-system sheet may
 *  not key on, or undefined (an HTML attribute's name, any case). */
const stampersOf = (attribute) => STAMPERS.get(attribute.toLowerCase());

/**
 * What a design-system selector reaches beyond its own element, as words
 * (`.ui-icon`, `[data-popover-surface]`, `what stands around it`); empty
 * when it keeps to its own.
 */
export function designSystemReach(selector, own) {
  const reached = new Set();
  const ast = selectorParser().astSync(selector);
  ast.walk((node) => {
    if (node.type === 'class' || node.type === 'tag') {
      const block = blockOf(node.value);
      if (block !== null && !own.has(block)) {
        reached.add(node.type === 'class' ? `.${node.value}` : node.value);
      }
    }
    if (node.type === 'attribute') {
      const by = stampersOf(node.attribute);
      if (by !== undefined && !by.some((block) => own.has(block))) {
        reached.add(`[${node.attribute}]`);
      }
      const named = classAttributeReach(node);
      if (named?.classes.some((name) => !own.has(blockOf(name)))) {
        reached.add(named.word);
      }
    }
  });
  for (const complex of ast.nodes) {
    const subject = subjectOf(complex);
    if (!namesOwn(subject, own) && pickedThroughHas(subject, own)) {
      reached.add('what stands around it');
    }
  }
  return [...reached];
}

/** The pseudo-classes whose argument describes the element they sit on. */
const SAME_ELEMENT = new Set([':is', ':where', ':not', ':matches']);

/**
 * Whether an attribute keys the feature component's own host: it stands in
 * `:host(…)` and describes the host itself — directly, or through `:is()`,
 * `:where()` or `:not()` — in the subject of every selector on the way up.
 * Inside `:has()` it keys what the host holds (`:host(:has([data-collapsed]))`
 * keys a `ui-sheet-header` inside it), and `:host-context()` picks the host
 * by what stands around it: neither is the host's own.
 */
function onHost(node) {
  let inner = node;
  for (let up = node.parent; up; up = up.parent) {
    if (up.type === 'selector') {
      if (!subjectOf(up).includes(inner)) return false;
      continue;
    }
    if (up.type !== 'pseudo') return false;
    const name = up.value.toLowerCase();
    if (name === ':host') return true;
    if (!SAME_ELEMENT.has(name)) return false;
    inner = up;
  }
  return false;
}

/** Whether an attribute is a design-system element's: a `[ui…]` directive
 *  or input, a look it stamps, or a state only design-system elements
 *  stamp. */
const designSystemAttribute = (name) =>
  /^ui[a-z]/.test(name) ||
  LOOK_STAMPS.has(name) ||
  Object.hasOwn(STAMPED_BY, name);

/**
 * What a feature selector names of the design system, as words (`.ui-list-row`,
 * `ui-toolbar`, `[uiprimaryaction]`, `[data-button-style]`,
 * `[data-collapsed]`, `[class*='ui-list-row__']`); empty when it names none.
 */
export function featureReach(selector) {
  const reached = new Set();
  selectorParser()
    .astSync(selector)
    .walk((node) => {
      if (
        (node.type === 'class' || node.type === 'tag') &&
        blockOf(node.value) !== null
      ) {
        reached.add(node.type === 'class' ? `.${node.value}` : node.value);
      }
      if (node.type !== 'attribute') return;
      const named = classAttributeReach(node);
      if (named !== null) reached.add(named.word);
      if (
        !onHost(node) &&
        (designSystemAttribute(node.attribute.toLowerCase()) ||
          keysIconIntent(node))
      ) {
        reached.add(`[${node.attribute}]`);
      }
    });
  return [...reached];
}

/** The sheet an `@import` names (`'x.css'`, `url(x.css)`), or null. */
export function importedSheet(params) {
  const match = /^\s*(?:url\(\s*)?(['"]?)([^'"()\s]+)\1/i.exec(params);
  return match?.[2] ?? null;
}

/**
 * Every `@import` of a feature sheet that brings in a sheet the feature
 * rule does not read: `[{ url, rule }]`. A feature sheet imports another
 * feature sheet by a relative path (`@import '../shared/x.css'`), which is
 * judged as itself; a design-system sheet, a package's, a `data:` URL or a
 * bare name would land in the component's styles unread. The web app's
 * global stylesheet (`APP_STYLESHEETS`) composes the design system's global
 * sheets, so its imports are not read here.
 */
export function importsOutsideScope(root, path, file) {
  if (APP_STYLESHEETS.has(path)) return [];
  const found = [];
  root.walkAtRules(/^import$/i, (rule) => {
    const url = importedSheet(rule.params);
    if (url === null || !/^\.\.?\//.test(url) || !judgedSheet(url, file)) {
      found.push({ url: url ?? rule.params, rule });
    }
  });
  return found;
}

/**
 * Every selector of a sheet that reaches beyond what its scope allows:
 * `[{ selector, reached, rule }]`, in source order, each selector once.
 */
export function reachesOf(root, path, scope, ownerRoot = ROOT) {
  const own =
    scope === 'designSystem'
      ? (ownersOf(ownerRoot).get(path) ?? new Set())
      : null;
  const found = new Map();
  root.walkRules((rule) => {
    for (const selector of resolvedSelectors(rule)) {
      if (found.has(selector)) continue;
      const reached =
        scope === 'designSystem'
          ? designSystemReach(selector, own)
          : featureReach(selector);
      if (reached.length > 0) found.set(selector, { selector, reached, rule });
    }
  });
  return [...found.values()];
}

// ── The rules ────────────────────────────────────────────────────────

const SECTION = 'docs/styling-conventions.md «Theming by context»';

function scopeRule(scope, name, says) {
  const ruleName = `creativo/${name}`;
  const messages = stylelint.utils.ruleMessages(ruleName, {
    reaches: (selector, reached) => says(selector, reached),
    imports: (url) =>
      `"@import ${url}" brings a sheet into a feature's styles that this rule never reads: import only a .css file under libs/features or apps/web, by a relative path (${SECTION}).`,
  });
  /** Primary option `true`; no waiver: every reach is reported. */
  const rule = (enabled) => (root, result) => {
    if (!enabled) return;
    const file = root.source?.input?.file;
    if (file === undefined) return;
    const path = sheetPath(file);
    if (scopeOf(path) !== scope) return;
    for (const { selector, reached, rule: node } of reachesOf(
      root,
      path,
      scope,
    )) {
      stylelint.utils.report({
        ruleName,
        result,
        node,
        message: messages.reaches(selector, reached.join(', ')),
      });
    }
    if (scope !== 'features') return;
    for (const { url, rule: node } of importsOutsideScope(root, path, file)) {
      stylelint.utils.report({
        ruleName,
        result,
        node,
        message: messages.imports(url),
      });
    }
  };
  rule.ruleName = ruleName;
  rule.messages = messages;
  rule.meta = { url: undefined };
  return stylelint.createPlugin(ruleName, rule);
}

export const dsSheetScope = scopeRule(
  'designSystem',
  'ds-sheet-scope',
  (selector, reached) =>
    `"${selector}" reaches ${reached}: a design-system sheet names only its own element and its parts; reach another element through an inherited custom property or the context sheet (${SECTION}).`,
);

export const featureSheetScope = scopeRule(
  'features',
  'feature-sheet-scope',
  (selector, reached) =>
    `"${selector}" styles a design-system element (${reached}): say it with the element's inputs and let its place decide the look, or set a custom property the element documents on your own element; a state of your own markup takes a name no design-system element stamps (${SECTION}).`,
);

export default [dsSheetScope, featureSheetScope];
