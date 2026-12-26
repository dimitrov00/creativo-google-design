import type {
  UiContext,
  UiEnvironment,
  UiImageScale,
  UiSymbolVariant,
} from '../../environment/environment';

/*
 * THE ICON'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.2,
 * § 5.12): what a `ui-icon` takes from where it stands. Total over
 * `UiContext`, so a context the environment gains does not compile until the
 * icon has decided how it draws there. Each entry is what the product already
 * draws in that place, so the table changes no pixel.
 *
 * Most places give a glyph nothing: it rides the font it sits in, or the
 * glyph tier of the control around it (`button.css`, `list-row.css`), which is
 * the control's own structure — as a SwiftUI List reserves its cell's image
 * box without rescaling the Image. The tab bar is the one place that gives
 * the glyph its look, as SwiftUI's does: the filled variant
 * (`.symbolVariant(.fill)`), on the large step. Anywhere else a caller asks
 * for a step or a cut with `[uiImageScale]` / `[uiSymbolVariant]` on a
 * container (≙ `.imageScale(_:)`, `.symbolVariant(_:)`), or with the
 * glyph's own input.
 *
 * This file imports types only, so the template census and the
 * `creativo/contextual-defaults` lint can read the same table the element does.
 */

/** How a glyph draws in one context. Flat, so a theme (`provideUiLooks`)
 *  overrides one field and keeps the other. */
export type IconLook = {
  /** Which variant of the intent it draws. */
  readonly symbolVariant: UiSymbolVariant;
  /** Its step on the fixed ladder; `null` rides the font, or the glyph tier
   *  of the control it stands in. */
  readonly scale: UiImageScale | null;
};

declare module '../../environment/looks' {
  interface UiLooks {
    icon: IconLook;
  }
}

/** A glyph that takes nothing from its place. */
const PLAIN: IconLook = { symbolVariant: 'none', scale: null };

/** The icon's look in each context. */
export const ICON_LOOKS = {
  content: PLAIN,
  topBar: PLAIN,
  bottomBar: PLAIN,
  floatingBar: PLAIN,
  sectionHeader: PLAIN,
  card: PLAIN,
  list: PLAIN,
  listRow: PLAIN,
  form: PLAIN,
  menu: PLAIN,
  alert: PLAIN,
  // A tab's glyph (≙ the tab bar's `.symbolVariant(.fill)`): its filled
  // variant, on the large step the tab once wrote by hand.
  tabBar: { symbolVariant: 'fill', scale: 'large' },
} as const satisfies Record<UiContext, IconLook>;

/** What a caller wrote on one glyph: undefined asks. */
export type IconInputs = {
  readonly scale: UiImageScale | undefined;
  readonly symbolVariant: UiSymbolVariant | undefined;
};

/** The look a glyph draws, stamped on its `data-*` attributes. */
export type ResolvedIconLook = IconLook;

/**
 * The look a glyph takes (docs/designs/contextual-styling.md § 3.4), for
 * each property: its own input (`uiImageScale`, `uiSymbolVariant`), then
 * what a caller set on an ancestor (`[uiImageScale]`, `[uiSymbolVariant]`,
 * ≙ `.imageScale(_:)` and `.symbolVariant(_:)` on a container), then
 * `look`, the theme's entry over the table at the context it stands in.
 * A step set on an ancestor beats the glyph tier a control gives what it
 * holds (`--ui-icon-size`), as `.imageScale` on a SwiftUI toolbar reaches
 * its buttons' images; with no step resolved the glyph takes that tier, and
 * with none set, the surrounding font (`icon.css`).
 */
export function resolveIconLook(
  inputs: IconInputs,
  environment: UiEnvironment,
  look: IconLook,
): ResolvedIconLook {
  return {
    symbolVariant:
      inputs.symbolVariant ?? environment.symbolVariant ?? look.symbolVariant,
    scale: inputs.scale ?? environment.imageScale ?? look.scale,
  };
}
