/**
 * Where an element stands, read from a template — the model the template
 * census (`tools/ui-index/contexts-census.mjs`) and the
 * `creativo/contextual-defaults` lint share (docs/designs/contextual-styling.md
 * § 6.1, § 6.2).
 *
 * At run time a design-system container provides its content's environment
 * through Angular's injector (`@creativo/ui/environment`). DI follows the
 * declaration tree, so in one template the nearest container written around
 * an element is the one it reads; this module walks a parsed template
 * (`@angular/compiler`'s `parseTemplate`, the same nodes angular-eslint's
 * template parser hands a rule) and says, for each element, every
 * environment it can stand in. Bound values that pick a context (a toolbar's
 * `[uiPlacement]`, a `[uiBackdrop]`) count every value they can take.
 *
 * The button's and the label's own tables and resolvers are read from
 * their `*.context.ts` files themselves (`button.context.ts`,
 * `label.context.ts`), so neither tool keeps a copy that could drift from
 * what the element does.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import vm from 'node:vm';

export const BUTTON_CONTEXT_FILE =
  'libs/ui/button/src/lib/button/button.context.ts';

export const LABEL_CONTEXT_FILE =
  'libs/ui/icons/src/lib/label/label.context.ts';

/** What an element reads where no container stands above it. */
export const DEFAULT_ENVIRONMENT = Object.freeze({
  context: 'content',
  backdrop: 'surface',
  buttonStyle: undefined,
  controlSize: undefined,
  labelStyle: undefined,
  tint: undefined,
});

/** The contexts that clear a caller's styles (`UI_CONTEXT_RESETS_STYLES`). */
const RESETS_STYLES = new Set(['menu', 'alert', 'tabBar']);

/** `values` over `base`, as `mergeUiEnvironment` merges them. */
export function mergeEnvironment(base, values) {
  const reset =
    values.context !== undefined && RESETS_STYLES.has(values.context);
  const pick = (key) => values[key] ?? (reset ? undefined : base[key]);
  return {
    context: values.context ?? base.context,
    backdrop: values.backdrop ?? base.backdrop,
    buttonStyle: pick('buttonStyle'),
    controlSize: pick('controlSize'),
    labelStyle: pick('labelStyle'),
    tint: pick('tint'),
  };
}

const keyOf = (environment) => JSON.stringify(environment);

/** The distinct environments of a list, in order. */
export function distinct(environments) {
  const seen = new Map();
  for (const environment of environments) {
    seen.set(keyOf(environment), environment);
  }
  return [...seen.values()];
}

// ── Reading an element ───────────────────────────────────────────────

const lower = (name) => name.toLowerCase();

/** A static attribute by name (the parser keeps the author's case). */
export function staticAttribute(element, name) {
  return (
    (element.attributes ?? []).find(
      (attribute) => lower(attribute.name) === lower(name),
    ) ?? null
  );
}

/** A bound input or attribute (`[name]`, `[attr.name]`) by name. */
export function boundInput(element, name) {
  return (
    (element.inputs ?? []).find((input) => lower(input.name) === lower(name)) ??
    null
  );
}

/** Whether the element carries `name`, written statically or bound. */
export function carries(element, name) {
  return (
    staticAttribute(element, name) !== null ||
    boundInput(element, name) !== null
  );
}

/** A value an element sets: `{ value }` static, `{ bound }` bound, null unset. */
export function valueOf(element, name) {
  const attribute = staticAttribute(element, name);
  if (attribute !== null) return { value: attribute.value };
  const input = boundInput(element, name);
  if (input !== null) return { bound: true, input };
  return null;
}

export const isElement = (node) =>
  node !== null &&
  typeof node === 'object' &&
  typeof node.name === 'string' &&
  Array.isArray(node.attributes) &&
  Array.isArray(node.inputs) &&
  Array.isArray(node.children) &&
  !('tagName' in node) &&
  !('selector' in node);

/** `ui-label`. */
export const isLabel = (element) => element.name === 'ui-label';

/** `button[uiButton]`, `a[uiButton]`, `span[uiButton]`. */
export const isButton = (element) =>
  ['button', 'a', 'span'].includes(element.name) &&
  carries(element, 'uiButton');

/** The values a container gives its content, one per value a binding can
 *  pick; null for an element that is no container. */
export function containerValues(element) {
  const name = element.name;
  if (name === 'ui-toolbar') {
    const placement = valueOf(element, 'uiPlacement');
    const background = valueOf(element, 'uiToolbarBackground');
    const contexts =
      placement === null
        ? ['topBar']
        : placement.bound
          ? ['topBar', 'bottomBar']
          : [placement.value === 'bottom' ? 'bottomBar' : 'topBar'];
    const backdrops =
      background === null
        ? ['surface']
        : background.bound
          ? ['surface', undefined]
          : [background.value === 'hidden' ? undefined : 'surface'];
    return contexts.flatMap((context) =>
      backdrops.map((backdrop) => ({ context, backdrop })),
    );
  }
  if (name === 'ui-sheet-header')
    return [{ context: 'topBar', backdrop: 'surface' }];
  if (name === 'ui-page-action-bar' || name === 'ui-sheet-action-bar') {
    return [{ context: 'floatingBar' }];
  }
  if (name === 'ui-section-header') return [{ context: 'sectionHeader' }];
  if (
    name === 'ui-card' ||
    (['a', 'button'].includes(name) && carries(element, 'uiCard'))
  ) {
    return [{ context: 'card', backdrop: 'surface' }];
  }
  if (name === 'ui-list-group')
    return [{ context: 'list', backdrop: 'surface' }];
  if (
    name === 'ui-list-row' ||
    (['a', 'button', 'li'].includes(name) && carries(element, 'uiListRow'))
  ) {
    return [{ context: 'listRow' }];
  }
  if (name === 'ui-notice') return [{ context: 'notice' }];
  if (name === 'ui-menu' || name === 'ui-choice-menu') {
    return [{ context: 'menu', backdrop: 'material' }];
  }
  if (name === 'ui-alert') return [{ context: 'alert', backdrop: 'material' }];
  if (name === 'nav' && carries(element, 'uiTabBar')) {
    return [{ context: 'tabBar', backdrop: 'material' }];
  }
  if (name === 'ui-modal-sheet' || name === 'ui-detail-sheet') {
    return [{ context: 'content', backdrop: 'surface' }];
  }
  return null;
}

/**
 * What a style modifier (`uiButtonStyle`, `uiControlSize`, `uiTint`) set
 * around a button stands for here: not its value. Whether the attribute on
 * an element that is no button reaches the buttons inside depends on what
 * the component imports, which a template does not say — so it stands for
 * a look this model cannot know, and a button under it keeps every input it
 * wrote.
 */
export const SET_AROUND = '(set around it)';

/** The values the environment modifiers on an element set for it and its
 *  subtree, one per value a binding can pick (the sheets' slot markers, a
 *  style modifier on anything but a button, a label style on anything but
 *  a label, and `uiBackdrop`). */
export function modifierValues(element) {
  let values = [{}];
  if (!isButton(element)) {
    for (const name of BUTTON_STYLE_INPUTS) {
      if (carries(element, name)) {
        values = values.map((value) => ({
          ...value,
          [FIELD_OF[name]]: SET_AROUND,
        }));
      }
    }
  }
  if (!isLabel(element) && carries(element, 'uiLabelStyle')) {
    values = values.map((value) => ({ ...value, labelStyle: SET_AROUND }));
  }
  if (staticAttribute(element, 'sheet-leading') !== null) {
    values = values.map((value) => ({ ...value, context: 'topBar' }));
  }
  if (staticAttribute(element, 'sheet-actions') !== null) {
    values = values.map((value) => ({ ...value, context: 'floatingBar' }));
  }
  const backdrop = valueOf(element, 'uiBackdrop');
  if (backdrop !== null) {
    values = backdrop.bound
      ? values.flatMap((value) => [value, { ...value, backdrop: 'media' }])
      : values.map((value) => ({ ...value, backdrop: backdrop.value }));
  }
  return values;
}

const applyAll = (environments, valueSets) =>
  distinct(
    environments.flatMap((environment) =>
      valueSets.map((values) => mergeEnvironment(environment, values)),
    ),
  );

// ── Walking a template ───────────────────────────────────────────────

const BLOCK_KEYS = [
  'children',
  'branches',
  'cases',
  'groups',
  'placeholder',
  'loading',
  'error',
  'empty',
];

/**
 * Walks `nodes` and calls `visit(element, place)` for every element, where
 * `place` is `{ environments, outer, standing, placed }`: `standing` the
 * environments the element itself reads (a `uiMenuTrigger` reads where its
 * menu stands), `environments` what its content reads, and `placed` whether
 * this template itself says where the element stands (a container or a slot
 * marker above it, or on it) — an element it does not place stands wherever
 * its component's host is written. `frame` is where the template's root
 * stands: `{ environments, outer }`. `visit` may return a value to stop at
 * the element's subtree (`false`).
 */
export function walkTemplate(nodes, frame, visit) {
  for (const node of nodes ?? []) {
    if (node === null || typeof node !== 'object') continue;
    if (isElement(node)) {
      const trigger = carries(node, 'uiMenuTrigger');
      const standsIn = trigger ? frame.outer : frame.environments;
      const modifiers = modifierValues(node);
      const standing = applyAll(standsIn, modifiers);
      const placed =
        (trigger ? frame.outerPlaced : frame.placed) === true ||
        modifiers.some((values) => values.context !== undefined);
      const container = containerValues(node);
      const inner =
        container === null
          ? {
              environments: standing,
              outer: frame.outer,
              placed,
              outerPlaced: frame.outerPlaced,
            }
          : {
              environments: applyAll(standing, container),
              outer: standing,
              placed: true,
              outerPlaced: placed,
            };
      const descend = visit(node, { standing, ...inner, placed });
      if (descend !== false) walkTemplate(node.children, inner, visit);
      continue;
    }
    // An `ng-template`, a structural template, a control-flow block and its
    // branches are transparent: what they hold stands where they do.
    for (const key of BLOCK_KEYS) {
      const value = node[key];
      if (value === undefined || value === null) continue;
      walkTemplate(Array.isArray(value) ? value : [value], frame, visit);
    }
  }
}

/** The root frame of a template that stands in plain content. */
export const CONTENT_FRAME = Object.freeze({
  environments: [DEFAULT_ENVIRONMENT],
  outer: [DEFAULT_ENVIRONMENT],
});

// ── The button ───────────────────────────────────────────────────────

/** The style inputs a button's look is resolved from, as the button names
 *  them; the codemod deletes only these. */
export const BUTTON_STYLE_INPUTS = ['uiButtonStyle', 'uiControlSize', 'uiTint'];

const FIELD_OF = {
  uiButtonStyle: 'buttonStyle',
  uiControlSize: 'controlSize',
  uiTint: 'tint',
};

/**
 * What a button's caller wrote, for the resolver: per style input its
 * static value, or `bound` when a binding sets it, or unset; and whether it
 * is (or may be) the action its place is for.
 */
export function buttonInputsOf(element) {
  const written = {};
  for (const name of BUTTON_STYLE_INPUTS) {
    written[name] = valueOf(element, name);
  }
  const role = valueOf(element, 'uiRole');
  const primary = valueOf(element, 'uiPrimaryAction');
  const primaries =
    primary !== null && primary.bound
      ? [false, true]
      : role !== null && role.bound
        ? [false, true]
        : [primary !== null || role?.value === 'confirm'];
  return { written, primaries };
}

/** The resolver's inputs with `omit` taken away; null when a remaining
 *  input is bound (its value is not known here). */
export function resolverInputs(written, primaryAction, omit = new Set()) {
  const inputs = {
    buttonStyle: 'automatic',
    controlSize: undefined,
    tint: undefined,
    primaryAction,
  };
  for (const name of BUTTON_STYLE_INPUTS) {
    const value = written[name];
    if (value === null || omit.has(name)) continue;
    if (value.bound) return null;
    inputs[FIELD_OF[name]] = value.value;
  }
  return inputs;
}

const cache = new Map();

/**
 * An element's table and resolver, read from its `*.context.ts` (types
 * only, so it runs once transpiled).
 */
function loadContextModule(root, file) {
  const key = `${root}\0${file}`;
  if (cache.has(key)) return cache.get(key);
  const require = createRequire(join(root, 'package.json'));
  const ts = require('typescript');
  const source = readFileSync(join(root, file), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const module = { exports: {} };
  vm.runInNewContext(outputText, {
    module,
    exports: module.exports,
    require: (name) => {
      throw new Error(`${file} must import types only (it imported ${name})`);
    },
  });
  cache.set(key, module.exports);
  return module.exports;
}

/** The button's table and resolver: `{ BUTTON_LOOKS, resolveButtonLook }`. */
export function loadButtonContext(root) {
  return loadContextModule(root, BUTTON_CONTEXT_FILE);
}

const sameLook = (a, b) =>
  a.buttonStyle === b.buttonStyle &&
  a.tint === b.tint &&
  a.controlSize === b.controlSize &&
  a.onMedia === b.onMedia;

/** The look a button resolves to in each environment, for each primary
 *  value; null when a bound input leaves it unknown. */
export function resolveEverywhere(
  button,
  environments,
  written,
  primaries,
  omit,
) {
  const looks = [];
  for (const primary of primaries) {
    const inputs = resolverInputs(written, primary, omit);
    if (inputs === null) return null;
    for (const environment of environments) {
      looks.push(
        button.resolveButtonLook(
          inputs,
          environment,
          button.BUTTON_LOOKS[environment.context],
        ),
      );
    }
  }
  return looks;
}

/**
 * The static style inputs that can go: deleting them leaves the look the
 * same in every environment the button can stand in. Greedy, in the order
 * the button names its inputs, so a pair that only goes together (a style
 * and the tint the context brings with it) goes together.
 */
export function redundantInputs(button, environments, written, primaries) {
  const kept = resolveEverywhere(button, environments, written, primaries);
  if (kept === null) return [];
  const omit = new Set();
  const candidates = BUTTON_STYLE_INPUTS.filter(
    (name) => written[name] !== null && !written[name].bound,
  );
  // All together first (the style and the tint it implies), then one by one.
  const tryOmit = (names) => {
    const next = new Set([...omit, ...names]);
    const looks = resolveEverywhere(
      button,
      environments,
      written,
      primaries,
      next,
    );
    if (looks === null) return false;
    if (!looks.every((look, index) => sameLook(look, kept[index])))
      return false;
    for (const name of names) omit.add(name);
    return true;
  };
  if (!tryOmit(candidates)) {
    for (const name of candidates) tryOmit([name]);
  }
  return candidates.filter((name) => omit.has(name));
}

// ── The label ────────────────────────────────────────────────────────

/** The label's table and resolver: `{ LABEL_LOOKS, resolveLabelLook }`. */
export function loadLabelContext(root) {
  return loadContextModule(root, LABEL_CONTEXT_FILE);
}

/**
 * The style a label resolves to in each environment, given what it wrote
 * (`valueOf(element, 'uiLabelStyle')`, or null); null when that is bound, or
 * when the label asks its place and a label style set around it stands for
 * a value this model cannot know (`SET_AROUND`).
 */
export function resolveLabelEverywhere(label, environments, written) {
  if (written !== null && written.bound) return null;
  const labelStyle = written?.value ?? 'automatic';
  const styles = [];
  for (const environment of environments) {
    if (labelStyle === 'automatic' && environment.labelStyle === SET_AROUND) {
      return null;
    }
    styles.push(
      label.resolveLabelLook(
        { labelStyle },
        environment,
        label.LABEL_LOOKS[environment.context],
      ).labelStyle,
    );
  }
  return styles;
}

/**
 * Whether a label's static `uiLabelStyle` can go: without it the label
 * shows the same everywhere it can stand. `automatic`, the default, always
 * can.
 */
export function labelStyleRedundant(label, environments, written) {
  if (written === null || written.bound) return false;
  if (written.value === 'automatic') return true;
  const without = resolveLabelEverywhere(label, environments, null);
  return without !== null && without.every((style) => style === written.value);
}
