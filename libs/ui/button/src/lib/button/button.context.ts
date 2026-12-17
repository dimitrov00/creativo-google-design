import type {
  UiButtonStyle,
  UiButtonTint,
  UiContext,
  UiControlSize,
  UiDrawnButtonStyle,
  UiEnvironment,
} from '@creativo/ui/environment';

/*
 * THE BUTTON'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.1): the
 * look `uiButtonStyle="automatic"` (the default) takes where the button
 * stands. Total over `UiContext`, so a context the environment gains does not
 * compile until the button has decided how it looks there. Each entry is what
 * the product already writes in that place, so the table changes no pixel;
 * a look that should change is the owner's call, made here, once.
 *
 * This file imports types only, so the template census and the
 * `creativo/contextual-defaults` lint read the same table the element does
 * (`tools/ui-index/contexts-census.mjs`).
 */

/**
 * How a button looks in one context: the look of any button that stands
 * there, and the look of the one its caller marks as the action the place is
 * for (`uiPrimaryAction`, or `uiRole="confirm"`), as SwiftUI's toolbar draws a
 * `.confirmationAction` prominent and the rest plain. Flat, so a theme
 * (`provideUiLooks`) overrides one field and keeps the rest. Meaning has no
 * field here: a context never makes a button primary or destructive.
 */
export type ButtonLook = {
  /** The style of any button that stands here. */
  readonly buttonStyle: UiDrawnButtonStyle;
  /** Its tint, with the style above. */
  readonly tint: UiButtonTint;
  /** The size of every button here, the primary's too. */
  readonly controlSize: UiControlSize;
  /** The style of the primary action (`uiPrimaryAction`, `uiRole="confirm"`). */
  readonly primaryActionButtonStyle: UiDrawnButtonStyle;
  /** Its tint, with the style above. */
  readonly primaryActionTint: UiButtonTint;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    button: ButtonLook;
  }
}

/** Plain content keeps the house default: the filled capsule (§ 8, Q2). */
const PROMINENT: ButtonLook = {
  buttonStyle: 'borderedProminent',
  tint: 'accent',
  controlSize: 'regular',
  primaryActionButtonStyle: 'borderedProminent',
  primaryActionTint: 'accent',
};

/** A bar button: the gray chip, its action prominent. */
const BAR: ButtonLook = {
  buttonStyle: 'bordered',
  tint: 'neutral',
  controlSize: 'regular',
  primaryActionButtonStyle: 'borderedProminent',
  primaryActionTint: 'accent',
};

/**
 * The button's look in each context. `list`, `form`, `menu` and `tabBar` are
 * not a button's place (a row is `button[uiListRow]`, a menu's action is
 * `uiMenuItem`, a tab bar holds `uiTab`s); a button that stands there anyway
 * keeps the content look.
 */
export const BUTTON_LOOKS = {
  content: PROMINENT,
  topBar: BAR,
  bottomBar: BAR,
  // The page and sheet action bars: the large rung, the one primary filled
  // and trailing, the rest on glass (≙ iOS 26: the controls of a bar that
  // floats over content, `.safeAreaInset(edge: .bottom)`, drawn
  // `.buttonStyle(.glass)`, the key action prominent; owner ruling R13).
  // Only this bar: the top and bottom bars above keep their frosted gray
  // chip (`BAR`). The tint is the one a named `glass` keeps, so a bar item
  // and a caller's glass are one look.
  floatingBar: {
    buttonStyle: 'glass',
    tint: 'accent',
    controlSize: 'large',
    primaryActionButtonStyle: 'borderedProminent',
    primaryActionTint: 'accent',
  },
  // The heading's quiet action (the header's contract, now resolved).
  sectionHeader: {
    buttonStyle: 'plain',
    tint: 'accent',
    controlSize: 'small',
    primaryActionButtonStyle: 'plain',
    primaryActionTint: 'accent',
  },
  card: PROMINENT,
  list: PROMINENT,
  // A row's accessory: the small gray chip.
  listRow: {
    buttonStyle: 'bordered',
    tint: 'neutral',
    controlSize: 'small',
    primaryActionButtonStyle: 'bordered',
    primaryActionTint: 'neutral',
  },
  form: PROMINENT,
  menu: PROMINENT,
  // An alert's answer: a text cell (the alert's knobs in
  // theme-contexts.css); the default action is its primary.
  alert: {
    buttonStyle: 'plain',
    tint: 'accent',
    controlSize: 'large',
    primaryActionButtonStyle: 'plain',
    primaryActionTint: 'accent',
  },
  tabBar: PROMINENT,
} as const satisfies Record<UiContext, ButtonLook>;

/**
 * Per context: null where a button is drawn, or what to write instead where
 * it is not. A button standing in a list or a form is a row of it (≙ SwiftUI:
 * a `Button` in a `List` or a `Form` is the whole row, its title tinted), so
 * it is written as the row form, not a button inside the run. The
 * `creativo/contextual-defaults` lint reads it and reports a `uiButton`
 * written there (§ 5.1, § 6.2). A menu's buttons (a calendar's month arrows
 * in a popover) and a tab bar's are not reported: neither holds one in the
 * product, and a popover may hold a control of its own.
 */
export const BUTTON_INSTEAD = {
  content: null,
  topBar: null,
  bottomBar: null,
  floatingBar: null,
  sectionHeader: null,
  card: null,
  list: 'a row that is the action, `button[uiListRow]`',
  listRow: null,
  form: 'a row that is the action, `button[uiListRow]`',
  menu: null,
  alert: null,
  tabBar: null,
} as const satisfies Record<UiContext, string | null>;

/** What a caller wrote on one button: `automatic` and `undefined` ask. */
export type ButtonInputs = {
  readonly buttonStyle: UiButtonStyle;
  readonly controlSize: UiControlSize | undefined;
  readonly tint: UiButtonTint | undefined;
  /** `uiPrimaryAction`, or `uiRole="confirm"`: the action this place is for. */
  readonly primaryAction: boolean;
};

/** The look a button draws, stamped on its `data-*` attributes. */
export type ResolvedButtonLook = {
  readonly buttonStyle: UiDrawnButtonStyle;
  readonly tint: UiButtonTint;
  readonly controlSize: UiControlSize;
  /** What is behind it is a photograph or a video. */
  readonly onMedia: boolean;
};

/**
 * The look a button takes (docs/designs/contextual-styling.md § 3.4): for
 * each property, the button's own input, then what a caller set on an
 * ancestor (the environment), then `look`, the theme's entry over the table
 * at the context the button stands in.
 *
 * The tint goes with the style it was chosen for: a style the caller names
 * keeps the accent unless a tint is named too, so `uiButtonStyle="bordered"`
 * in a top bar stays the accent chip it always was; only a style the context
 * picks brings the context's tint.
 */
export function resolveButtonLook(
  inputs: ButtonInputs,
  environment: UiEnvironment,
  look: ButtonLook,
): ResolvedButtonLook {
  const named =
    inputs.buttonStyle === 'automatic'
      ? environment.buttonStyle
      : inputs.buttonStyle;
  const contextStyle = inputs.primaryAction
    ? look.primaryActionButtonStyle
    : look.buttonStyle;
  const contextTint = inputs.primaryAction ? look.primaryActionTint : look.tint;
  return {
    buttonStyle: named ?? contextStyle,
    tint:
      inputs.tint ??
      environment.tint ??
      (named === undefined ? contextTint : 'accent'),
    controlSize:
      inputs.controlSize ?? environment.controlSize ?? look.controlSize,
    onMedia: environment.backdrop === 'media',
  };
}
