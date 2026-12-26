import type {
  UiContext,
  UiControlSize,
  UiEnvironment,
} from '@creativo/ui/foundations';

/*
 * THE SEARCH FIELD'S CONTEXT TABLE (docs/designs/contextual-styling.md
 * § 5.4): the look an unset `uiControlSize` and `uiFill` take where the
 * field stands, and the capsule's ground. Total over `UiContext`, so a
 * context the environment gains does not compile until the field has
 * decided. The size and the fill are what the product wrote there: each of
 * its five search fields stands in a floating bar and wrote
 * `uiControlSize="large" uiFill` by hand. The glass is the place's alone
 * (2026-12-17): SwiftUI has no modifier for it — a `.searchable` field
 * placed in the bottom toolbar (iOS 26, `DefaultToolbarItem(kind: .search,
 * placement: .bottomBar)`) is drawn on Liquid Glass by its place, beside
 * the bar's glass buttons.
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the element does.
 */

/** How a search field looks in one context. */
export type SearchFieldLook = {
  readonly controlSize: UiControlSize;
  /** Takes the room between a bar's leading controls and its primary. */
  readonly fill: boolean;
  /**
   * The capsule stands on glass, the glass button's material and film
   * (≙ iOS 26: a search field in a bar that floats over content is a glass
   * capsule, as the bar's other controls are); otherwise on the text
   * field's own fill. No input asks for it: SwiftUI has none.
   */
  readonly glass: boolean;
};

declare module '@creativo/ui/foundations' {
  interface UiLooks {
    searchField: SearchFieldLook;
  }
}

/** The field in content, a sheet's body or a list: today's default. */
const REGULAR: SearchFieldLook = {
  controlSize: 'regular',
  fill: false,
  glass: false,
};

/**
 * The search field's look in each context: regular, and in a floating bar
 * (iOS 26 Mail's and Photos' bottom search, `.searchable` in the bottom
 * toolbar) the large rung beside the bar's other controls, filling the room
 * between them, on the glass those controls stand on (`BUTTON_LOOKS`'
 * `floatingBar`: `.buttonStyle(.glass)`).
 */
export const SEARCH_FIELD_LOOKS = {
  content: REGULAR,
  topBar: REGULAR,
  bottomBar: REGULAR,
  floatingBar: { controlSize: 'large', fill: true, glass: true },
  sectionHeader: REGULAR,
  card: REGULAR,
  list: REGULAR,
  listRow: REGULAR,
  form: REGULAR,
  menu: REGULAR,
  alert: REGULAR,
  tabBar: REGULAR,
} as const satisfies Record<UiContext, SearchFieldLook>;

/** What a caller wrote on one field: `undefined` asks. */
export type SearchFieldInputs = {
  readonly controlSize: UiControlSize | undefined;
  readonly fill: boolean | undefined;
};

/**
 * The look a search field takes (§ 3.4): its own input, then a size a
 * caller set on an ancestor (`[uiControlSize]`), then `look`, the theme's
 * entry over the table where the field stands. The glass has no input: it
 * is the place's (the theme's entry, then the table).
 */
export function resolveSearchFieldLook(
  inputs: SearchFieldInputs,
  environment: UiEnvironment,
  look: SearchFieldLook,
): SearchFieldLook {
  return {
    controlSize:
      inputs.controlSize ?? environment.controlSize ?? look.controlSize,
    fill: inputs.fill ?? look.fill,
    glass: look.glass,
  };
}
