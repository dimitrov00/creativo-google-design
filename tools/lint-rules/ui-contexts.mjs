/**
 * Where an element stands, read from a template — the model the template
 * census (`tools/ui-index/contexts-census.mjs`) and the
 * `creativo/contextual-defaults` lint share (docs/designs/contextual-styling.md
 * § 6.1, § 6.2).
 *
 * At run time a design-system container provides its content's environment
 * through Angular's injector (`@creativo/ui/foundations`). DI follows the
 * declaration tree, so in one template the nearest container written around
 * an element is the one it reads; this module walks a parsed template
 * (`@angular/compiler`'s `parseTemplate`, the same nodes angular-eslint's
 * template parser hands a rule) and says, for each element, every
 * environment it can stand in. Bound values that pick a context (a toolbar's
 * `[uiPlacement]`, a `[uiBackdrop]`) count every value they can take.
 *
 * Each element's own table and resolver are read from its `*.context.ts`
 * itself (`button.context.ts`, `label.context.ts`, and the files
 * `ELEMENT_CONTEXTS` names), so neither tool keeps a copy that could drift
 * from what the element does.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import vm from 'node:vm';

export const BUTTON_CONTEXT_FILE =
  'libs/ui/components/menus-and-actions/buttons/button.context.ts';

export const LABEL_CONTEXT_FILE =
  'libs/ui/components/layout-and-organization/labels/label.context.ts';

/** What an element reads where no container stands above it. */
export const DEFAULT_ENVIRONMENT = Object.freeze({
  context: 'content',
  backdrop: 'surface',
  headerProminence: undefined,
  buttonStyle: undefined,
  controlSize: undefined,
  labelStyle: undefined,
  tint: undefined,
  badgeProminence: undefined,
  imageScale: undefined,
  symbolVariant: undefined,
  // The model's own, beside what the element reads: whether the bar it
  // stands in lays its items in a column (`bottom toolbar[uiStacked]`,
  // the Setup-Assistant anatomy), where they share no row and so no rung.
  stacked: undefined,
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
    headerProminence: values.headerProminence ?? base.headerProminence,
    buttonStyle: pick('buttonStyle'),
    controlSize: pick('controlSize'),
    labelStyle: pick('labelStyle'),
    tint: pick('tint'),
    badgeProminence: pick('badgeProminence'),
    imageScale: pick('imageScale'),
    symbolVariant: pick('symbolVariant'),
    // A container that gives a place says whether its items stand in a
    // column; a modifier, which gives none, keeps the one around it.
    stacked: values.context !== undefined ? values.stacked : base.stacked,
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

/**
 * The other elements that read where they stand, by the name each one's
 * context table registers in `UiLooks`: the element's selector, as a test on
 * a parsed element (contextual-styling Phase 5, §§ 5.3, 5.9–5.11, and
 * Phase 6, §§ 5.4–5.7).
 */
export const CONTEXTUAL_ELEMENTS = Object.freeze({
  badge: (element) => element.name === 'span' && carries(element, 'uiBadge'),
  avatar: (element) => element.name === 'ui-avatar',
  progressView: (element) => element.name === 'ui-progress-view',
  sectionHeader: (element) => element.name === 'ui-section-header',
  textField: (element) =>
    ['input', 'textarea'].includes(element.name) &&
    carries(element, 'uiTextField'),
  searchField: (element) => element.name === 'ui-search-field',
  unitField: (element) => element.name === 'ui-unit-field',
  timeField: (element) => element.name === 'ui-time-field',
  switch: (element) =>
    element.name === 'button' && carries(element, 'uiSwitch'),
  chip: (element) => element.name === 'button' && carries(element, 'uiChip'),
  segmentedControl: (element) => element.name === 'ui-segmented-control',
  choiceMenu: (element) => element.name === 'ui-choice-menu',
  datePill: (element) => element.name === 'ui-date-pill',
  dateRow: (element) => element.name === 'ui-date-row',
  menu: (element) => element.name === 'ui-menu',
  menuItem: (element) => carries(element, 'uiMenuItem'),
});

/** The name of the contextual element `element` is, or null. */
export function contextualElementOf(element) {
  if (isButton(element)) return 'button';
  for (const [name, test] of Object.entries(CONTEXTUAL_ELEMENTS)) {
    if (test(element)) return name;
  }
  return null;
}

/**
 * A control that gives what it holds its size and nothing else (a button
 * its own, a chip one rung under its own, an avatar group its own): what it
 * holds stands where the control stands. Which size depends on the
 * control's own resolution, so here it is a size this model cannot know
 * (`SET_AROUND`): a face inside keeps the size it wrote.
 */
export function givesSizeOnly(element) {
  return (
    isButton(element) ||
    (element.name === 'button' && carries(element, 'uiChip')) ||
    element.name === 'ui-avatar-group'
  );
}

/** The values a container gives its content, one per value a binding can
 *  pick; null for an element that is no container. */
export function containerValues(element) {
  const name = element.name;
  if (givesSizeOnly(element)) return [{ controlSize: SET_AROUND }];
  if (name === 'ui-toolbar') {
    const placement = valueOf(element, 'uiPlacement');
    const background = valueOf(element, 'uiToolbarBackground');
    const values = [];
    if (!placement || placement.bound || placement.value === 'top') {
      if (!background || background.bound || background.value !== 'hidden')
        values.push({ context: 'topBar', backdrop: 'surface' });
      if (background?.bound || background?.value === 'hidden')
        values.push({ context: 'topBar', backdrop: undefined });
    }
    if (placement?.bound || placement?.value === 'bottom') {
      if (background?.bound || background?.value === 'solid')
        values.push({ context: 'bottomBar', backdrop: 'surface' });
      if (!background || background.bound || background.value !== 'solid')
        for (const stacked of stackedValues(element))
          values.push({ context: 'floatingBar', stacked });
    }
    return values;
  }
  if (name === 'ui-sheet-header')
    return [{ context: 'topBar', backdrop: 'surface' }];
  if (name === 'ui-sheet-action-bar') {
    return stackedValues(element).map((stacked) => ({
      context: 'floatingBar',
      stacked,
    }));
  }
  if (name === 'ui-section-header') return [{ context: 'sectionHeader' }];
  if (
    name === 'ui-card' ||
    (['a', 'button'].includes(name) && carries(element, 'uiCard'))
  ) {
    // A muted card's grey is the segment grey (`surfaceSecondary`).
    const tone = valueOf(element, 'uiTone');
    const backdrops =
      tone === null
        ? ['surface']
        : tone.bound
          ? ['surface', 'surfaceSecondary']
          : [tone.value === 'muted' ? 'surfaceSecondary' : 'surface'];
    return backdrops.map((backdrop) => ({ context: 'card', backdrop }));
  }
  if (name === 'ui-list-group')
    return [{ context: 'list', backdrop: 'surfaceSecondary' }];
  if (
    name === 'ui-list-row' ||
    (['a', 'button', 'li'].includes(name) && carries(element, 'uiListRow'))
  ) {
    return [{ context: 'listRow' }];
  }
  // No context: SwiftUI has no notice, so it writes its action's style once
  // inside itself, as a custom view would, and stands wherever it is put:
  // the accent's bordered button at 44 (`notice.ts`, owner ruling R11).
  if (name === 'ui-notice') {
    return [
      { buttonStyle: 'bordered', tint: 'accent', controlSize: 'regular' },
    ];
  }
  if (name === 'form' && carries(element, 'uiForm')) {
    return [{ context: 'form' }];
  }
  if (name === 'ui-menu' || name === 'ui-choice-menu') {
    return [{ context: 'menu', backdrop: 'material' }];
  }
  if (name === 'ui-alert') return [{ context: 'alert', backdrop: 'material' }];
  if (name === 'nav' && carries(element, 'uiTabBar')) {
    return [{ context: 'tabBar', backdrop: 'material' }];
  }
  if (name === 'ui-modal-sheet' || name === 'ui-detail-sheet') {
    return [
      { context: 'content', backdrop: 'surface', headerProminence: 'standard' },
    ];
  }
  // Everything in a media card stands on its picture.
  if (name === 'ui-media-card') return [{ backdrop: 'media' }];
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

/** The slots drawn on a photograph or a solid field: each gives what
 *  stands in it the media behind it (`patterns/media-slot`). */
const MEDIA_SLOTS = ['uiHeadlinePlate', 'uiPassBadge', 'uiOccasionDetail'];

/** The values the environment modifiers on an element set for it and its
 *  subtree, one per value a binding can pick (the sheets' slot markers, the
 *  media slots, a style modifier on anything but a button, a label style on
 *  anything but a label, `uiBadgeProminence`, `uiHeaderProminence` on
 *  anything but a section header, and `uiBackdrop` unless `ownBackdrop` is
 *  false). */
export function modifierValues(element, { ownBackdrop = true } = {}) {
  let values = [{}];
  // On a contextual element its own input by the same name is what it
  // means (a button's or an avatar's `uiControlSize`).
  const named = contextualElementOf(element);
  const own =
    named === null
      ? []
      : named === 'button'
        ? BUTTON_STYLE_INPUTS
        : Object.keys(ELEMENT_CONTEXTS[named]?.inputs ?? {});
  for (const name of BUTTON_STYLE_INPUTS) {
    if (!own.includes(name) && carries(element, name)) {
      values = values.map((value) => ({
        ...value,
        [FIELD_OF[name]]: SET_AROUND,
      }));
    }
  }
  // Modifiers no element takes as an input of its own: a static value is
  // the value, a bound one a value this model cannot know.
  const prominences = [['uiBadgeProminence', 'badgeProminence']];
  if (element.name !== 'ui-section-header') {
    prominences.push(['uiHeaderProminence', 'headerProminence']);
  }
  for (const [name, field] of prominences) {
    const set = valueOf(element, name);
    if (set === null) continue;
    values = values.map((value) => ({
      ...value,
      [field]: set.bound ? SET_AROUND : set.value,
    }));
  }
  if (!isLabel(element) && carries(element, 'uiLabelStyle')) {
    values = values.map((value) => ({ ...value, labelStyle: SET_AROUND }));
  }
  if (staticAttribute(element, 'sheet-leading') !== null) {
    values = values.map((value) => ({ ...value, context: 'topBar' }));
  }
  if (
    staticAttribute(element, 'sheet-actions') !== null ||
    staticAttribute(element, 'uiPageActions') !== null
  ) {
    values = values.map((value) => ({ ...value, context: 'floatingBar' }));
  }
  if (staticAttribute(element, 'uiSearchDropdown') !== null) {
    values = values.map((value) => ({
      ...value,
      context: 'menu',
      backdrop: 'material',
    }));
  }
  if (MEDIA_SLOTS.some((slot) => staticAttribute(element, slot) !== null)) {
    values = values.map((value) => ({ ...value, backdrop: 'media' }));
  }
  const backdrop = ownBackdrop ? valueOf(element, 'uiBackdrop') : null;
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
          : givesSizeOnly(node)
            ? {
                // A size, not a place: what it holds stands where it does.
                environments: applyAll(standing, container),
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
      const descend = visit(node, {
        standing,
        above: standsIn,
        ...inner,
        placed,
      });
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

/**
 * A static `uiBackdrop="media"` that says what the element already stands
 * on: in every place this template can put it (`above`, what it stands in
 * before its own modifiers), its slot or a container gives it the media
 * behind it without the attribute.
 */
export function backdropRedundant(element, above) {
  const written = valueOf(element, 'uiBackdrop');
  if (written === null || written.bound || written.value !== 'media') {
    return false;
  }
  return applyAll(above, modifierValues(element, { ownBackdrop: false })).every(
    (environment) => environment.backdrop === 'media',
  );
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

const modules = new Map();

/**
 * A context file's exports, read from the file itself (it imports types
 * only, so it runs once transpiled): the table and the resolver the element
 * reads, so neither tool keeps a copy that could drift.
 */
export function loadContextModule(root, file) {
  const key = join(root, file);
  const known = modules.get(key);
  if (known !== undefined) return known;
  const require = createRequire(join(root, 'package.json'));
  const ts = require('typescript');
  const source = readFileSync(key, 'utf8');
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
  modules.set(key, module.exports);
  return module.exports;
}

/**
 * The button's table and resolver, read from `button.context.ts`:
 * `{ BUTTON_LOOKS, resolveButtonLook }`.
 */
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

// ── The other contextual elements ────────────────────────────────────

/** A static boolean attribute: present (or `true`) is on. */
const asBoolean = (value) => value !== 'false';

/**
 * What a value field (`ui-unit-field`, `ui-time-field`) draws round its value
 * when `uiValueFieldStyle` is unset: the capsule, `bordered`, in every place
 * (≙ the capsule a compact `DatePicker` draws round its value wherever it
 * stands; R18). Its element's own default (`unit-field.ts`, `time-field.ts`;
 * the spec pins the two together): no context picks it, so a written
 * `bordered` restates the field everywhere and only `plain` differs.
 */
export const VALUE_FIELD_STYLE_UNSET = 'bordered';

/**
 * A value field's entry: its rung from the table where it stands, and its
 * style, which no place changes (`VALUE_FIELD_STYLE_UNSET`, the same before
 * Phase 6 and after) — so a written `bordered` restates the field even where
 * the template does not say where it stands (`placeless`).
 */
function valueFieldContext(label) {
  return {
    label,
    file: `libs/ui/components/selection-and-input/text-fields/unit-field/unit-field.context.ts`,
    table: 'VALUE_FIELD_LOOKS',
    inputs: {
      uiControlSize: 'controlSize',
      uiValueFieldStyle: 'valueFieldStyle',
    },
    unset: { valueFieldStyle: VALUE_FIELD_STYLE_UNSET },
    placeless: { uiValueFieldStyle: VALUE_FIELD_STYLE_UNSET },
    resolve: (m, inputs, environment, look) => ({
      ...m.resolveValueFieldLook(inputs.controlSize, environment, look),
      valueFieldStyle: inputs.valueFieldStyle,
    }),
    before: {
      controlSize: 'regular',
      valueFieldStyle: VALUE_FIELD_STYLE_UNSET,
    },
  };
}

/**
 * How each contextual element but the button resolves its look, from its own
 * `*.context.ts`:
 * - `table` and `resolve`, the table and the resolver it exports: a name,
 *   called `(inputs, environment, look)`, or a function
 *   `(module, inputs, environment, look)` for a resolver of another shape;
 * - `inputs`, the inputs that choose a look (as the element names them, and
 *   the resolver's field for each), with `unset` (a field's value when
 *   nothing is written) and `parse` (a static attribute's value as the
 *   field takes it); the codemod deletes only `inputs`;
 * - `placeless`, the inputs whose look no place changes, each with the
 *   value it takes unset: written as that value, the input restates the
 *   element wherever it stands, a place the template does not set
 *   included (a value field's `uiValueFieldStyle="bordered"`);
 * - `flags`, what is no look but steers it (a badge's `uiCorner`);
 * - `instead`, the contexts it is not drawn in and what stands there (an
 *   element with no look of its own, the switch and the date row, has only
 *   this);
 * - `before`, the look an unset input drew before the element read where it
 *   stands (Phase 6), and `beforeInputs`, the attributes that set it by
 *   hand then.
 */
export const ELEMENT_CONTEXTS = Object.freeze({
  badge: {
    file: 'libs/ui/components/status/badges/badge.context.ts',
    table: 'BADGE_LOOKS',
    resolve: 'resolveBadgeLook',
    inputs: { uiProminence: 'prominence', uiTone: 'tone' },
    flags: (element) => ({ corner: carries(element, 'uiCorner') }),
  },
  avatar: {
    file: 'libs/ui/components/content/avatars/avatar/avatar.context.ts',
    table: 'AVATAR_LOOKS',
    resolve: 'resolveAvatarLook',
    inputs: { uiControlSize: 'controlSize', uiDisplaySize: 'displaySize' },
    flags: () => ({}),
  },
  progressView: {
    file: 'libs/ui/components/status/progress-indicators/progress-view/progress-view.context.ts',
    table: 'PROGRESS_VIEW_LOOKS',
    resolve: 'resolveProgressViewLook',
    inputs: { uiControlSize: 'controlSize' },
    flags: () => ({}),
  },
  sectionHeader: {
    file: 'libs/ui/components/layout-and-organization/sections/section-header.context.ts',
    table: 'SECTION_HEADER_LOOKS',
    resolve: 'resolveSectionHeaderLook',
    inputs: { uiHeaderProminence: 'headerProminence' },
    flags: () => ({}),
  },
  textField: {
    label: 'uiTextField',
    file: `libs/ui/components/selection-and-input/text-fields/text-field/text-field.context.ts`,
    table: 'TEXT_FIELD_LOOKS',
    inputs: {
      uiTextFieldStyle: 'textFieldStyle',
      uiControlSize: 'controlSize',
    },
    unset: { textFieldStyle: 'automatic' },
    resolve: 'resolveTextFieldLook',
    before: { textFieldStyle: 'roundedBorder', controlSize: 'regular' },
  },
  searchField: {
    label: 'ui-search-field',
    file: `libs/ui/components/navigation-and-search/search-fields/search-field.context.ts`,
    table: 'SEARCH_FIELD_LOOKS',
    inputs: { uiControlSize: 'controlSize', uiFill: 'fill' },
    parse: { fill: asBoolean },
    resolve: 'resolveSearchFieldLook',
    // The glass has no input (the place's alone, as SwiftUI's toolbar
    // search): before it read where it stood, no field stood on glass.
    before: { controlSize: 'regular', fill: false, glass: false },
  },
  unitField: valueFieldContext('ui-unit-field'),
  timeField: valueFieldContext('ui-time-field'),
  switch: {
    label: 'uiSwitch',
    file: `libs/ui/components/selection-and-input/toggles/switch.context.ts`,
    instead: 'SWITCH_INSTEAD',
  },
  chip: {
    label: 'uiChip',
    file: `libs/ui/components/selection-and-input/chips/chip.context.ts`,
    table: 'CHIP_LOOKS',
    inputs: { uiControlSize: 'controlSize', uiTint: 'tint' },
    resolve: 'resolveChipLook',
    before: { controlSize: 'regular', tint: 'neutral' },
    beforeInputs: { 'data-tint': 'tint' },
  },
  segmentedControl: {
    label: 'ui-segmented-control',
    file: `libs/ui/components/selection-and-input/segmented-controls/segmented-control.context.ts`,
    table: 'SEGMENTED_CONTROL_LOOKS',
    instead: 'SEGMENTED_CONTROL_INSTEAD',
    inputs: { uiControlSize: 'controlSize' },
    resolve: 'resolveSegmentedControlLook',
    before: { controlSize: 'small' },
  },
  choiceMenu: {
    label: 'ui-choice-menu',
    file: `libs/ui/components/selection-and-input/pickers/choice-menu/choice-menu.context.ts`,
    table: 'CHOICE_MENU_LOOKS',
    instead: 'CHOICE_MENU_INSTEAD',
    inputs: { uiAlignment: 'alignment' },
    resolve: (m, inputs, _environment, look) =>
      m.resolveChoiceMenuLook(inputs, look),
    before: { alignment: 'leading' },
  },
  datePill: {
    label: 'ui-date-pill',
    file: `libs/ui/components/selection-and-input/date-pickers/date-pill/date-pill.context.ts`,
    table: 'DATE_PILL_LOOKS',
    instead: 'DATE_PILL_INSTEAD',
    inputs: { uiControlSize: 'controlSize', uiAlignment: 'alignment' },
    resolve: 'resolveDatePillLook',
    before: { controlSize: 'regular', alignment: 'leading' },
  },
  dateRow: {
    label: 'ui-date-row',
    file: `libs/ui/components/selection-and-input/date-pickers/date-row/date-row.context.ts`,
    instead: 'DATE_ROW_INSTEAD',
  },
  menu: {
    label: 'ui-menu',
    file: 'libs/ui/components/menus-and-actions/menus/menu.context.ts',
    table: 'MENU_LOOKS',
    inputs: { uiPlacement: 'placement', uiControlSize: 'controlSize' },
    resolve: (m, inputs, _environment, look) => m.resolveMenuLook(inputs, look),
    before: { placement: 'automatic', controlSize: 'regular' },
  },
});

/** What a caller wrote on a contextual element: per look input its static
 *  value, `bound`, or null. */
export function elementInputsOf(name, element) {
  const written = {};
  for (const input of Object.keys(ELEMENT_CONTEXTS[name].inputs ?? {})) {
    written[input] = valueOf(element, input);
  }
  return written;
}

/**
 * The look an element resolves to in each environment, with the inputs in
 * `omit` taken away; null when a remaining input is bound (its value is not
 * known here), or the element has no look table.
 */
export function resolveElementEverywhere(
  root,
  name,
  element,
  environments,
  written,
  omit = new Set(),
) {
  const spec = ELEMENT_CONTEXTS[name];
  if (spec.table === undefined) return null;
  const module = loadContextModule(root, spec.file);
  const inputs = { ...(spec.flags?.(element) ?? {}) };
  for (const [input, field] of Object.entries(spec.inputs)) {
    inputs[field] = spec.unset?.[field];
    const value = written[input];
    if (value === null || value === undefined || omit.has(input)) continue;
    if (value.bound) return null;
    const parse = spec.parse?.[field];
    inputs[field] = parse ? parse(value.value) : value.value;
  }
  return environments.map((environment) => {
    const look = module[spec.table][environment.context];
    return typeof spec.resolve === 'function'
      ? spec.resolve(module, inputs, environment, look)
      : module[spec.resolve](inputs, environment, look);
  });
}

const sameResolved = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The static look inputs of a contextual element that can go: deleting them
 * leaves the look the same in every environment it can stand in. All
 * together first, then one by one, in the order the element names them.
 */
export function redundantElementInputs(
  root,
  name,
  element,
  environments,
  written,
) {
  const kept = resolveElementEverywhere(
    root,
    name,
    element,
    environments,
    written,
  );
  if (kept === null) return [];
  const omit = new Set();
  const candidates = Object.keys(ELEMENT_CONTEXTS[name].inputs ?? {}).filter(
    (input) =>
      written[input] !== null &&
      written[input] !== undefined &&
      !written[input].bound,
  );
  const tryOmit = (inputs) => {
    const next = new Set([...omit, ...inputs]);
    const looks = resolveElementEverywhere(
      root,
      name,
      element,
      environments,
      written,
      next,
    );
    if (looks === null) return false;
    if (!looks.every((look, index) => sameResolved(look, kept[index]))) {
      return false;
    }
    for (const input of inputs) omit.add(input);
    return true;
  };
  if (!tryOmit(candidates)) {
    for (const input of candidates) tryOmit([input]);
  }
  return candidates.filter((input) => omit.has(input));
}

// ── A bar's controls share its rung ──────────────────────────────────

/** Whether an action bar stacks its items (`uiStacked`), one value per
 *  value its binding can take: a literal binding is read as written. */
function stackedValues(element) {
  const written = valueOf(element, 'uiStacked');
  if (written === null) return [undefined];
  const source = written.bound
    ? written.input.value?.source?.trim()
    : written.value;
  if (source === 'false') return [undefined];
  if (!written.bound || source === 'true') return [true];
  return [true, undefined];
}

/**
 * The places where every control stands as tall as its neighbours: a bar's
 * items share one rung (≙ the items of a SwiftUI toolbar, one height
 * across; the owner reads a shorter control beside the others as a defect,
 * 2026-12-17). The rung each element takes there is its own table's, and
 * the tables agree (the segmented control's and the chip's bar rows are
 * pinned to `BUTTON_LOOKS` by their specs).
 */
export const BAR_CONTEXTS = Object.freeze([
  'topBar',
  'bottomBar',
  'floatingBar',
]);

/** The controls that stand on a bar's rung through `uiControlSize`. */
export const RUNG_CONTROLS = Object.freeze([
  'button',
  'chip',
  'segmentedControl',
  'searchField',
  'textField',
  'datePill',
]);

/**
 * A static `uiControlSize` that stands a control in a bar off the rung the
 * bar gives it: `{ attribute, rung, context }` for the first bar where the
 * written size differs from the one the element takes unset, or null — not
 * a rung control, no bar where it stands, no static size, or a look a bound
 * input leaves unknown.
 */
export function offRung(root, button, name, element, environments) {
  if (!RUNG_CONTROLS.includes(name)) return null;
  // A stacked bar's column shares no row: its quiet way out under the
  // primary is small on purpose (`bottom toolbar`, owner 2026-07-27).
  const bars = environments.filter(
    (environment) =>
      BAR_CONTEXTS.includes(environment.context) &&
      environment.stacked !== true,
  );
  if (bars.length === 0) return null;
  const attribute = staticAttribute(element, 'uiControlSize');
  if (attribute === null) return null;
  const unset = new Set(['uiControlSize']);
  let looks;
  if (name === 'button') {
    const { written, primaries } = buttonInputsOf(element);
    looks = resolveEverywhere(button, bars, written, primaries, unset);
  } else {
    looks = resolveElementEverywhere(
      root,
      name,
      element,
      bars,
      elementInputsOf(name, element),
      unset,
    );
  }
  if (looks === null) return null;
  // A button resolves once per primary value, each over every bar.
  for (const [index, look] of looks.entries()) {
    if (look.controlSize === attribute.value) continue;
    return {
      attribute,
      rung: look.controlSize,
      context: bars[index % bars.length].context,
    };
  }
  return null;
}

/**
 * The contexts among `environments` an element is not drawn in, each with
 * what stands there instead (its `*_INSTEAD` table; the button's is
 * `BUTTON_INSTEAD`, beside its looks).
 */
export function misplacedContexts(root, kind, environments) {
  const spec =
    kind === 'button'
      ? { file: BUTTON_CONTEXT_FILE, instead: 'BUTTON_INSTEAD' }
      : ELEMENT_CONTEXTS[kind];
  if (spec?.instead === undefined) return [];
  const instead = loadContextModule(root, spec.file)[spec.instead];
  const found = new Map();
  for (const { context } of environments) {
    const words = instead[context];
    if (words !== null && words !== undefined) found.set(context, words);
  }
  return [...found].map(([context, words]) => ({ context, instead: words }));
}

/**
 * The look a Phase 6 element drew before it read where it stands: its
 * written inputs over the old defaults (`before`), with the attributes
 * that set a look by hand then (`beforeInputs`); null when bound or when the
 * element has no `before`.
 */
export function elementLookBefore(kind, element) {
  const spec = ELEMENT_CONTEXTS[kind];
  if (spec.before === undefined) return null;
  const look = { ...spec.before };
  const sources = {
    ...(spec.beforeInputs ?? {}),
    ...spec.inputs,
  };
  for (const [name, field] of Object.entries(sources)) {
    const value = valueOf(element, name);
    if (value === null) continue;
    if (value.bound) return null;
    const parse = spec.parse?.[field];
    const parsed = parse ? parse(value.value) : value.value;
    if (parsed === 'automatic' && field === 'textFieldStyle') continue;
    look[field] = parsed;
  }
  return look;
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
