import type {
  UiContext,
  UiDrawnLabelStyle,
  UiEnvironment,
  UiLabelStyle,
} from '@creativo/ui/environment';

/*
 * THE LABEL'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.2): the
 * style `uiLabelStyle="automatic"` (the default) takes where the label
 * stands. Total over `UiContext`, so a context the environment gains does
 * not compile until the label has decided how it reads there. A bar shows
 * the glyph alone and keeps the title as the control's name, as SwiftUI's
 * toolbar does («on iOS, buttons only display their icons by default when
 * placed in toolbars»); everywhere else the label shows both.
 *
 * This file imports types only, so the template census and the
 * `creativo/contextual-defaults` lint read the same table the element does
 * (`tools/lint-rules/ui-contexts.mjs`).
 */

/** How a label reads in one context. A record, so a theme
 *  (`provideUiLooks`) names the field it changes. */
export type LabelLook = {
  /** What the label shows: its title, its glyph or both. */
  readonly labelStyle: UiDrawnLabelStyle;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    label: LabelLook;
  }
}

const TITLE_AND_ICON: LabelLook = { labelStyle: 'titleAndIcon' };

/** A bar's label: the glyph, the title kept as the control's name. */
const ICON_ONLY: LabelLook = { labelStyle: 'iconOnly' };

/**
 * The label's look in each context. A floating bar keeps both (its
 * secondary glyph buttons ask for `iconOnly` themselves); the tab bar's tab
 * stacks its glyph over its word, both shown. An alert's answers are words:
 * SwiftUI draws an alert button's title alone.
 */
export const LABEL_LOOKS = {
  content: TITLE_AND_ICON,
  topBar: ICON_ONLY,
  bottomBar: ICON_ONLY,
  floatingBar: TITLE_AND_ICON,
  sectionHeader: TITLE_AND_ICON,
  card: TITLE_AND_ICON,
  list: TITLE_AND_ICON,
  listRow: TITLE_AND_ICON,
  form: TITLE_AND_ICON,
  notice: TITLE_AND_ICON,
  menu: TITLE_AND_ICON,
  alert: { labelStyle: 'titleOnly' },
  tabBar: TITLE_AND_ICON,
} as const satisfies Record<UiContext, LabelLook>;

/** What a caller wrote on one label: `automatic` asks. */
export type LabelInputs = {
  readonly labelStyle: UiLabelStyle;
};

/** The look a label draws, stamped on its `data-label-style`. */
export type ResolvedLabelLook = LabelLook;

/**
 * The style a label takes (docs/designs/contextual-styling.md § 3.4): its
 * own `uiLabelStyle`, then what a caller set on an ancestor (`[uiLabelStyle]`,
 * the environment), then `look`, the theme's entry over the table at the
 * context it stands in.
 */
export function resolveLabelLook(
  inputs: LabelInputs,
  environment: UiEnvironment,
  look: LabelLook,
): ResolvedLabelLook {
  const named =
    inputs.labelStyle === 'automatic' ? undefined : inputs.labelStyle;
  return {
    labelStyle: named ?? environment.labelStyle ?? look.labelStyle,
  };
}
