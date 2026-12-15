import type { UiContext } from '@creativo/ui/environment';
import type { UiIconScale } from './icon';

/*
 * THE ICON'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.2,
 * § 5.12): what a `ui-icon` takes from where it stands. Total over
 * `UiContext`, so a context the environment gains does not compile until the
 * icon has decided how it draws there. Each entry is what the product already
 * draws in that place, so the table changes no pixel.
 *
 * Most places give a glyph nothing: it rides the font it sits in, or the
 * glyph tier of the control around it (`button.css`, `list-row.css`), which is
 * the control's own structure. The tab bar is the one place that gives the
 * glyph its look, as SwiftUI's does: the filled variant, on the large step.
 *
 * This file imports types only, so the template census and the
 * `creativo/contextual-defaults` lint can read the same table the element does.
 */

/**
 * ≙ SwiftUI `SymbolVariants`: `fill` draws an intent's filled sibling,
 * `<intent>.fill`, where the vocabulary has one (SF Symbols' `house` /
 * `house.fill`); `none` draws the intent itself.
 */
export type UiSymbolVariant = 'none' | 'fill';

/** How a glyph draws in one context. Flat, so a theme (`provideUiLooks`)
 *  overrides one field and keeps the other. */
export type IconLook = {
  /** Which variant of the intent it draws. */
  readonly symbolVariant: UiSymbolVariant;
  /** Its step on the fixed ladder; `null` rides the font, or the glyph tier
   *  of the control it stands in. */
  readonly scale: UiIconScale | null;
};

declare module '@creativo/ui/environment' {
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
  notice: PLAIN,
  menu: PLAIN,
  alert: PLAIN,
  // A tab's glyph (≙ the tab bar's `.symbolVariant(.fill)`): its filled
  // variant, on the large step the tab once wrote by hand.
  tabBar: { symbolVariant: 'fill', scale: 'large' },
} as const satisfies Record<UiContext, IconLook>;

/** What a caller wrote on one glyph: `null` asks. */
export type IconInputs = {
  readonly scale: UiIconScale | null;
};

/** The look a glyph draws, stamped on its `data-*` attributes. */
export type ResolvedIconLook = IconLook;

/**
 * The look a glyph takes (docs/designs/contextual-styling.md § 3.4): its own
 * `uiScale` first, then `look`, the theme's entry over the table at the
 * context it stands in. The variant has no input: a glyph names its intent,
 * and where it stands says which cut of it to draw.
 */
export function resolveIconLook(
  inputs: IconInputs,
  look: IconLook,
): ResolvedIconLook {
  return {
    symbolVariant: look.symbolVariant,
    scale: inputs.scale ?? look.scale,
  };
}
