import {
  InjectionToken,
  Injector,
  computed,
  inject,
  signal,
  type Provider,
  type Signal,
  type Type,
} from '@angular/core';

/*
 * THE ENVIRONMENT (≙ SwiftUI `EnvironmentValues`): where an element stands,
 * what is behind it, and any style a caller set for the subtree. Design-system
 * containers provide it through Angular's hierarchical injector; an element
 * reads the nearest one and resolves its `automatic` look from it, its own
 * input first (docs/designs/contextual-styling.md § 3,
 * docs/architecture/decisions/2026-12-15-contextual-styling.md).
 *
 * DI follows the DECLARATION tree, not the DOM: projected content reads the
 * container whose template wrote it, an `ngTemplateOutlet` keeps the injector
 * of the place its template was declared unless it is handed one
 * (`createUiEnvironmentInjector`), and a popover keeps its trigger's.
 *
 * This library imports nothing from `libs/ui`, so every other library can
 * stand on it. It owns the vocabulary the environment carries (the control
 * sizes, button styles and tints, label styles, image scales and symbol
 * variants) for that reason.
 *
 * Every value here mirrors a SwiftUI environment value, and only where
 * SwiftUI itself changes a view by its place does a context change a look;
 * elsewhere a look is an element's own input or a modifier a caller writes
 * (owner rule, 2026-12-16).
 */

/** ≙ SwiftUI `.controlSize(_:)` — small(36) · regular(44) · large(52): the
 *  height tier every control shares. */
export type UiControlSize = 'small' | 'regular' | 'large';

/**
 * ≙ SwiftUI `.buttonStyle(_:)` — the exact SwiftUI vocabulary:
 * `automatic` (the default: the look the context the button stands in asks
 * for, `PrimitiveButtonStyle.automatic`; contextual-styling Phase 3),
 * `borderedProminent` (filled primary), `bordered` (the soft tinted fill —
 * what iOS renders for `.bordered`), `plain` (quiet label), `glass`
 * (the translucent chrome for icon buttons on bars; its hover and press
 * tint mixes into the material. Over media (`uiBackdrop="media"`) it is the
 * white glass film that a small icon button keeps over a photo or a video.
 * That film is the ruled exception to "solid over photos and maps", which
 * governs surfaces (owner, 2026-12-03)). `strokedBorder` is the one house
 * extension (SwiftUI has no outline style; named from `Shape.strokeBorder`).
 * `strokedBorder`'s outline is clearly visible: `currentColor` at 28%, never
 * the separator hairline.
 */
export type UiButtonStyle =
  | 'automatic'
  | 'borderedProminent'
  | 'bordered'
  | 'strokedBorder'
  | 'plain'
  | 'glass';

/** A style a button draws: every `UiButtonStyle` but `automatic`, which
 *  asks the context for one of these. */
export type UiDrawnButtonStyle = Exclude<UiButtonStyle, 'automatic'>;

/** ≙ SwiftUI `.tint(_:)` — `accent` is the app's tint (`.tint(.accentColor)`);
 *  `neutral` renders the gray `.bordered` chip (utility toggles, sheet
 *  chrome) instead of the accent-tinted fill. */
export type UiButtonTint = 'accent' | 'neutral';

/** ≙ SwiftUI `.labelStyle(_:)` — whether a label shows its title, its icon
 *  or both. `automatic` (the default) is the style the context the label
 *  stands in asks for (`LabelStyle.automatic`): its glyph alone in a bar,
 *  its title and its glyph elsewhere. Read by `ui-label` (contextual-styling
 *  Phase 4). */
export type UiLabelStyle =
  'automatic' | 'titleAndIcon' | 'iconOnly' | 'titleOnly';

/** A style a label draws: every `UiLabelStyle` but `automatic`, which asks
 *  the context for one of these. */
export type UiDrawnLabelStyle = Exclude<UiLabelStyle, 'automatic'>;

/**
 * ≙ SwiftUI `.badgeProminence(_:)` — how loudly a badge asks to be noticed.
 * Orthogonal to its tone, which says what it MEANS: the tone picks the
 * colour, prominence picks how much of it you get.
 *
 * - `decreased` — quiet secondary text, no capsule. SwiftUI's own
 *   `.decreased`, and what a plain informational count looks like
 *   ("1,234 photos").
 * - `standard` — the tinted capsule (14% fill, tone ink). The default.
 * - `increased` — the SOLID badge: saturated fill, the ink made for that
 *   fill (white on the red; a near-black on the green and the amber, where
 *   white falls under AA), circular at one digit. This is the iOS
 *   notification badge, and it is the tier for a count someone is meant
 *   to ACT on.
 */
export type UiBadgeProminence = 'decreased' | 'standard' | 'increased';

/**
 * ≙ SwiftUI `.headerProminence(_:)` — SwiftUI's own two values, for a
 * section header inside a sheet or a list. Unset is the landing's
 * eyebrow, title and lede trio.
 *
 * - `increased` — a module heading: the title in the title3 role, an
 *   optional glyph and detail, at most one hugged trailing action.
 * - `standard` — a list-section label: one quiet footnote line, title and
 *   detail, flush with the group's outer edge.
 */
export type UiHeaderProminence = 'standard' | 'increased';

/**
 * ≙ SwiftUI `Image.Scale` (`.imageScale(_:)`): the step a glyph takes on the
 * house's fixed ladder (small 16 · medium 20 · large 24 px). SwiftUI scales
 * an image relative to its font; the house snaps to three absolute steps
 * instead (owner ruling, `icon.ts`), so a scale written on a container gives
 * every glyph inside the same box whatever text it stands beside.
 */
export type UiImageScale = 'small' | 'medium' | 'large';

/**
 * ≙ SwiftUI `SymbolVariants` (`.symbolVariant(_:)`): `fill` draws an intent's
 * filled sibling, `<intent>.fill`, where the vocabulary has one (SF Symbols'
 * `house` / `house.fill`); `none` draws the intent itself.
 */
export type UiSymbolVariant = 'none' | 'fill';

/**
 * Where an element stands. Only design-system containers set it; a page or a
 * sheet's scrolling body is `content`, the default.
 */
export type UiContext =
  /** A page or a sheet's scrolling body (the default). */
  | 'content'
  /** `ui-toolbar` (top), `ui-sheet-header`. */
  | 'topBar'
  /** `ui-toolbar uiPlacement="bottom" uiToolbarBackground="solid"`. */
  | 'bottomBar'
  /** `ui-toolbar uiPlacement="bottom"`, `ui-sheet-action-bar`. */
  | 'floatingBar'
  /** `ui-section-header`'s action and detail. */
  | 'sectionHeader'
  /** `ui-card`. */
  | 'card'
  /** `ui-list-group`: the rows themselves. */
  | 'list'
  /** `ui-list-row`: its leading and trailing accessories. */
  | 'listRow'
  /** `form[uiForm]`: rows that hold fields. */
  | 'form'
  /** `ui-menu`, the surface of `ui-choice-menu` and `ui-date-pill`. */
  | 'menu'
  /** `ui-alert`. */
  | 'alert'
  /** `nav[uiTabBar]`. */
  | 'tabBar';

/** What is behind the element (≙ `backgroundStyle`, Liquid Glass adapting to
 *  what is under it). `surfaceSecondary` is the grey a muted card and a list
 *  group's segments paint (≙ `secondarySystemGroupedBackground`): a page's
 *  surface one step down, where a graphic cut for white loses contrast.
 *  `surfaceElevated` is the elevated surface an elevated card paints,
 *  lighter than the surface in dark (≙ the system background resolved at
 *  `UIUserInterfaceLevel.elevated`): a cut-out painted in the ground takes
 *  that colour there. */
export type UiBackdrop =
  'surface' | 'surfaceSecondary' | 'surfaceElevated' | 'material' | 'media';

export type UiEnvironment = {
  readonly context: UiContext;
  readonly backdrop: UiBackdrop;
  /** ≙ `\.backgroundProminence`: `increased` on a chosen row or an accent
   *  card. */
  readonly backgroundProminence: 'standard' | 'increased';
  /** ≙ `\.headerProminence`: how section headers in the subtree speak. A
   *  sheet's body sets `standard`; a landing leaves it unset. */
  readonly headerProminence?: UiHeaderProminence;
  /** The styles a caller set for the subtree (≙ `.controlSize`,
   *  `.buttonStyle`, `.labelStyle`, `.tint`, `.badgeProminence`,
   *  `.imageScale`, `.symbolVariant` on a container): undefined is not set.
   *  A menu, an alert and the tab bar reset them
   *  (`UI_CONTEXT_RESETS_STYLES`). */
  readonly controlSize?: UiControlSize;
  readonly buttonStyle?: UiDrawnButtonStyle;
  readonly labelStyle?: UiDrawnLabelStyle;
  readonly tint?: UiButtonTint;
  readonly badgeProminence?: UiBadgeProminence;
  /** ≙ `\.imageScale`: the ladder step every glyph inside takes unless it
   *  names its own. */
  readonly imageScale?: UiImageScale;
  /** ≙ `\.symbolVariants`: the cut every glyph inside draws unless it names
   *  its own. */
  readonly symbolVariant?: UiSymbolVariant;
};

/** A container that provides an environment: its class holds the one it
 *  gives its content, made with `uiEnvironment`. */
export type UiEnvironmentSource = {
  readonly environment: Signal<UiEnvironment>;
};

/** An environment modifier on an element: the values it sets for the
 *  element and its subtree (undefined sets nothing). */
export type UiEnvironmentModifier = {
  readonly environmentValues: Signal<Partial<UiEnvironment>>;
};

/** What an element reads where no container stands above it. */
export const UI_DEFAULT_ENVIRONMENT: UiEnvironment = {
  context: 'content',
  backdrop: 'surface',
  backgroundProminence: 'standard',
};

/**
 * Whether a context clears the styles a caller set above it (`controlSize`,
 * `buttonStyle`, `labelStyle`, `tint`, `badgeProminence`, `imageScale`,
 * `symbolVariant`): SwiftUI's menus, alerts and tab bars draw what is in
 * them their own way (a menu and an alert draw their items' images
 * themselves, and the tab bar applies its own fill). A modifier inside one
 * still sets them.
 * Total over `UiContext`, so a new context does not compile until it decides.
 */
export const UI_CONTEXT_RESETS_STYLES = {
  content: false,
  topBar: false,
  bottomBar: false,
  floatingBar: false,
  sectionHeader: false,
  card: false,
  list: false,
  listRow: false,
  form: false,
  menu: true,
  alert: true,
  tabBar: true,
} as const satisfies Record<UiContext, boolean>;

/** Every `UiContext`, in the order the showcase prints them. */
export const UI_CONTEXTS: readonly UiContext[] = Object.keys(
  UI_CONTEXT_RESETS_STYLES,
) as UiContext[];

/**
 * `values` over `base`, key by key; an undefined value inherits, and a
 * context that resets (`UI_CONTEXT_RESETS_STYLES`) clears the styles `values`
 * does not set. Every key is written in one order, so every environment has
 * one shape.
 */
export function mergeUiEnvironment(
  base: UiEnvironment,
  values: Partial<UiEnvironment>,
): UiEnvironment {
  const reset =
    values.context !== undefined && UI_CONTEXT_RESETS_STYLES[values.context];
  return {
    context: values.context ?? base.context,
    backdrop: values.backdrop ?? base.backdrop,
    backgroundProminence:
      values.backgroundProminence ?? base.backgroundProminence,
    headerProminence: values.headerProminence ?? base.headerProminence,
    controlSize: values.controlSize ?? (reset ? undefined : base.controlSize),
    buttonStyle: values.buttonStyle ?? (reset ? undefined : base.buttonStyle),
    labelStyle: values.labelStyle ?? (reset ? undefined : base.labelStyle),
    tint: values.tint ?? (reset ? undefined : base.tint),
    badgeProminence:
      values.badgeProminence ?? (reset ? undefined : base.badgeProminence),
    imageScale: values.imageScale ?? (reset ? undefined : base.imageScale),
    symbolVariant:
      values.symbolVariant ?? (reset ? undefined : base.symbolVariant),
  };
}

const defaultEnvironment = (): Signal<UiEnvironment> =>
  signal(UI_DEFAULT_ENVIRONMENT).asReadonly();

/** The environment a node gives what stands in it. */
const UI_ENVIRONMENT = new InjectionToken<Signal<UiEnvironment>>(
  'UiEnvironment',
  { providedIn: 'root', factory: defaultEnvironment },
);

/**
 * On a container's node: the environment the container itself stands in
 * (its parent's, with the modifiers on its own element), before its own
 * values. What a trigger re-provides.
 */
const UI_OUTER_ENVIRONMENT = new InjectionToken<Signal<UiEnvironment>>(
  'UiOuterEnvironment',
  { providedIn: 'root', factory: defaultEnvironment },
);

/** On a container's node: the container. */
const UI_ENVIRONMENT_SOURCE = new InjectionToken<UiEnvironmentSource>(
  'UiEnvironmentSource',
);

/** On a node: each environment modifier on its element. */
const UI_ENVIRONMENT_MODIFIERS = new InjectionToken<
  readonly UiEnvironmentModifier[]
>('UiEnvironmentModifiers');

/** On a node: its element stands outside the nearest container (a trigger). */
const UI_OUTSIDE_CONTAINER = new InjectionToken<true>('UiOutsideContainer');

/**
 * What a node stands in, before any container on it: the environment above
 * (outside the nearest container, for a trigger) with the modifiers on its
 * own element. Called in the node's injection context.
 */
function standingEnvironment(): Signal<UiEnvironment> {
  const above = inject(UI_OUTSIDE_CONTAINER, { self: true, optional: true })
    ? inject(UI_OUTER_ENVIRONMENT, { skipSelf: true })
    : inject(UI_ENVIRONMENT, { skipSelf: true });
  const modifiers = inject(UI_ENVIRONMENT_MODIFIERS, {
    self: true,
    optional: true,
  });
  if (modifiers === null || modifiers.length === 0) return above;
  return computed(() => {
    let environment = above();
    for (const modifier of modifiers) {
      environment = mergeUiEnvironment(
        environment,
        modifier.environmentValues(),
      );
    }
    return environment;
  });
}

/** The outer environment of this node's container, shared when it has one. */
function outerEnvironment(): Signal<UiEnvironment> {
  return (
    inject(UI_OUTER_ENVIRONMENT, { self: true, optional: true }) ??
    standingEnvironment()
  );
}

/** What a node gives its content: its container's, or what it stands in. */
function nodeEnvironment(): Signal<UiEnvironment> {
  const source = inject(UI_ENVIRONMENT_SOURCE, { self: true, optional: true });
  return source === null ? outerEnvironment() : source.environment;
}

/**
 * The environment this element stands in: the nearest container's, with the
 * modifiers on its own element. On a container's own element it is where
 * the container stands, never what it gives its content. Never null: with no
 * container above it is `UI_DEFAULT_ENVIRONMENT`.
 */
export function injectUiEnvironment(): Signal<UiEnvironment> {
  return (
    inject(UI_OUTER_ENVIRONMENT, { self: true, optional: true }) ??
    inject(UI_ENVIRONMENT)
  );
}

/**
 * For a container's own class: `local` merged over the environment it stands
 * in (its parent's, read with `skipSelf` so a container never sees itself,
 * and the modifiers on its own element). An unset or undefined key inherits.
 *
 *   readonly environment = uiEnvironment(() => ({
 *     context: this.uiPlacement() === 'bottom' ? 'bottomBar' : 'topBar',
 *   }));
 */
export function uiEnvironment(
  local: () => Partial<UiEnvironment>,
): Signal<UiEnvironment> {
  const outer = outerEnvironment();
  return computed(() => mergeUiEnvironment(outer(), local()));
}

/**
 * The providers a container lists to give its content its environment:
 * `providers: [provideUiEnvironment(UiToolbar)]`, where `UiToolbar` holds
 * `readonly environment = uiEnvironment(…)`.
 */
export function provideUiEnvironment(
  source: Type<UiEnvironmentSource>,
): Provider {
  return [
    { provide: UI_ENVIRONMENT_SOURCE, useExisting: source },
    { provide: UI_OUTER_ENVIRONMENT, useFactory: standingEnvironment },
    { provide: UI_ENVIRONMENT, useFactory: nodeEnvironment },
  ];
}

/**
 * For a trigger: its element stands where the nearest container stands, not
 * in it. `ui-menu` projects its trigger and its items through one host, so DI
 * hands the trigger the menu's environment; `uiMenuTrigger` lists this so
 * the trigger keeps the look of the bar or the row it stands in.
 */
export function provideUiOuterEnvironment(): Provider {
  return [
    { provide: UI_OUTSIDE_CONTAINER, useValue: true },
    { provide: UI_ENVIRONMENT, useFactory: nodeEnvironment },
  ];
}

/**
 * The providers an environment modifier directive lists: its values reach
 * its own element and everything inside it, after the environment above and
 * before any container on the same element.
 */
export function provideUiEnvironmentModifier(
  modifier: Type<UiEnvironmentModifier>,
): Provider {
  return [
    { provide: UI_ENVIRONMENT_MODIFIERS, useExisting: modifier, multi: true },
    { provide: UI_ENVIRONMENT, useFactory: nodeEnvironment },
  ];
}

/**
 * An injector for `ngTemplateOutletInjector` (or `createEmbeddedView`): a
 * template a design-system element renders for a caller then stands in
 * `environment`, not where the caller declared it.
 */
export function createUiEnvironmentInjector(
  environment: Signal<UiEnvironment>,
  parent: Injector,
): Injector {
  return Injector.create({
    parent,
    providers: [
      { provide: UI_ENVIRONMENT, useValue: environment },
      { provide: UI_OUTER_ENVIRONMENT, useValue: environment },
    ],
  });
}
