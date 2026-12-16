/**
 * Where a stylesheet may reach — two stylelint rules, and the analysis the
 * ratchet check (`./stylesheet-ratchet.mjs`) shares with them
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
 *   another element's class (`.ui-icon`, `.ui-list-row__label`) or tag
 *   (`ui-sheet`), the popover's `[data-popover-surface]` outside the two
 *   elements that stamp it, or when its subject is what stands around the
 *   element (`:has(> .ui-own)`).
 * - `creativo/feature-sheet-scope` (`libs/features/**`, `apps/web/**`): no
 *   selector names a design-system element — its class, its tag, a `[ui…]`
 *   directive or input attribute, or a look it stamps (`data-button-style`,
 *   `data-ui-context`, …). A feature says what it means with the element's
 *   inputs and lets the place decide the look; a one-off value goes through
 *   a custom property the element documents, set on the feature's own
 *   element.
 *
 * What either rule finds today is listed in `stylesheet-ratchet.json`, the
 * list that only shrinks (as `tools/ui-index/legacy-pages.json` does for
 * hand-written pages): a listed selector is waived, a new one is an error,
 * and a listed one the sheet no longer has is an error too, so the list stays
 * exact. `stylesheet-ratchet.mjs --check` adds what one sheet cannot see: a
 * listed sheet that is gone, and an entry the base branch's list did not
 * have (the list grew).
 *
 * Each rule decides its scope from the sheet's path, not a config glob, so
 * one plugin entry in `.stylelintrc.json` covers both and the showcase (which
 * demonstrates the elements) stays out.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import stylelint from 'stylelint';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RATCHET = 'tools/lint-rules/stylesheet-ratchet.json';

/** The context sheet: it names elements on purpose, and its own spec holds
 *  it (`libs/ui/tokens/src/lib/theme-contexts.spec.ts`). */
const CONTEXT_SHEET = 'libs/ui/tokens/theme-contexts.css';

// stylelint's own parser, so the plugin needs no dependency of its own.
const fromStylelint = createRequire(
  fileURLToPath(import.meta.resolve('stylelint')),
);
const selectorParser = fromStylelint('postcss-selector-parser');
const postcss = fromStylelint('postcss');

const posix = (path) => path.split(sep).join('/');

/** The repo-relative path of a sheet stylelint hands a rule. */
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

/** Whitespace as one space, none inside parentheses: the ratchet's key. */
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
 *  or through the modal shell's alias class). */
const STAMPED_BY = {
  'data-popover-surface': ['ui-menu', 'ui-search-field'],
  'data-holds-list': ['ui-menu', 'ui-search-field'],
  'data-ui-sheet-stacked': ['ui-sheet'],
  'data-presented': ['ui-sheet', 'ui-alert', 'ui-toast'],
  'data-presentation-sizing': ['ui-sheet', 'ui-modal-sheet'],
  'data-anchor': ['ui-page-action-bar', 'ui-sheet-action-bar'],
  'data-collapsed': ['ui-sheet-header', 'ui-modal-sheet'],
  'data-page': ['ui-sheet-header'],
  'data-pinned': ['ui-section-header', 'ui-search-field'],
};

/**
 * What a design-system element stamps to say how it looks: a feature sheet
 * that keys on it restyles the element by its resolved look. Attributes a
 * feature's own markup uses too (`data-tone`, `data-selected`, `data-size`,
 * `data-active`) are not listed.
 */
export const LOOK_STAMPS = new Set([
  'data-ui-context',
  'data-ui-provides',
  'data-button-style',
  'data-label-style',
  'data-text-field-style',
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
 * The elements each design-system sheet owns: the one it is named after
 * (`list-row.css` → `ui-list-row`), and any element with no sheet named
 * after it that this sheet alone styles (`ui-quick-action` in
 * `quick-actions.css`, `ui-page-actions` in `page-action-bar.css`).
 */
export function ownersOf(root = ROOT) {
  const known = homes.get(root);
  if (known !== undefined) return known;
  const sheets = designSystemSheets(root).filter(
    (path) => path !== CONTEXT_SHEET,
  );
  const named = new Map(
    sheets.map((path) => [`ui-${basename(path, '.css')}`, path]),
  );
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
            mentions.get(block).add(path);
          });
      }
    });
  }
  const owners = new Map(sheets.map((path) => [path, new Set()]));
  for (const [block, path] of named) owners.get(path).add(block);
  for (const [block, paths] of mentions) {
    if (paths.size === 1) owners.get([...paths][0]).add(block);
  }
  homes.set(root, owners);
  return owners;
}

// ── Reading one selector ─────────────────────────────────────────────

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
      const by = STAMPED_BY[node.attribute];
      if (by !== undefined && !by.some((block) => own.has(block))) {
        reached.add(`[${node.attribute}]`);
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

/** Whether a node is the argument of `:host()`: the feature component's
 *  own host, whatever it stamps. */
function onHost(node) {
  for (let up = node.parent; up; up = up.parent) {
    if (up.type === 'pseudo' && /^:host(-context)?$/.test(up.value)) {
      return true;
    }
  }
  return false;
}

/**
 * What a feature selector names of the design system, as words (`.ui-list-row`,
 * `ui-toolbar`, `[uiprimaryaction]`, `[data-button-style]`); empty when it
 * names none.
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
      if (node.type === 'attribute' && !onHost(node)) {
        const name = node.attribute.toLowerCase();
        if (/^ui[a-z]/.test(name) || LOOK_STAMPS.has(name)) {
          reached.add(`[${node.attribute}]`);
        }
      }
    });
  return [...reached];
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

/** The same, for a sheet on disk (the ratchet check). */
export function reachesOfFile(path, root = ROOT) {
  const scope = scopeOf(path);
  if (scope === null) return [];
  const css = postcss.parse(readFileSync(join(root, path), 'utf8'));
  return reachesOf(css, path, scope, root);
}

// ── The list that only shrinks ───────────────────────────────────────

const EMPTY = { designSystem: {}, features: {} };

/** The ratchet as data: `{ designSystem, features }`, each sheet → its
 *  waived selectors. */
export function readRatchet(root = ROOT) {
  let text;
  try {
    text = readFileSync(join(root, RATCHET), 'utf8');
  } catch {
    return EMPTY;
  }
  const { designSystem = {}, features = {} } = JSON.parse(text);
  return { designSystem, features };
}

// ── The rules ────────────────────────────────────────────────────────

const SECTION = 'docs/styling-conventions.md «Theming by context»';

function scopeRule(scope, name, says) {
  const ruleName = `creativo/${name}`;
  const messages = stylelint.utils.ruleMessages(ruleName, {
    reaches: (selector, reached) => says(selector, reached),
    stale: (selector) =>
      `${RATCHET} still waives "${selector}", which this sheet no longer has: delete the entry (the list only shrinks).`,
  });
  /**
   * Primary option `true`. Secondary `{ ratchet }`: the list to read instead
   * of the file (the specs').
   */
  const rule = (enabled, options) => (root, result) => {
    if (!enabled) return;
    const file = root.source?.input?.file;
    if (file === undefined) return;
    const path = sheetPath(file);
    if (scopeOf(path) !== scope) return;
    const ratchet = options?.ratchet ?? readRatchet()[scope];
    const waived = new Set(ratchet[path] ?? []);
    const seen = new Set();
    for (const { selector, reached, rule: node } of reachesOf(
      root,
      path,
      scope,
    )) {
      seen.add(selector);
      if (waived.has(selector)) continue;
      stylelint.utils.report({
        ruleName,
        result,
        node,
        message: messages.reaches(selector, reached.join(', ')),
      });
    }
    for (const selector of waived) {
      if (seen.has(selector)) continue;
      stylelint.utils.report({
        ruleName,
        result,
        node: root,
        message: messages.stale(selector),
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
    `"${selector}" styles a design-system element (${reached}): say it with the element's inputs and let its place decide the look, or set a custom property the element documents on your own element (${SECTION}).`,
);

export default [dsSheetScope, featureSheetScope];
