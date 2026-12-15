import type {
  UiContext,
  UiControlSize,
  UiEnvironment,
} from '@creativo/ui/environment';

/*
 * THE SEARCH FIELD'S CONTEXT TABLE (docs/designs/contextual-styling.md
 * § 5.4): the look an unset `uiControlSize` and `uiFill` take where the
 * field stands. Total over `UiContext`, so a context the environment gains
 * does not compile until the field has decided. Every entry is what the
 * product writes there today: each of its five search fields stands in a
 * floating bar and wrote `uiControlSize="large" uiFill` by hand.
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the element does.
 */

/** How a search field looks in one context. */
export type SearchFieldLook = {
  readonly controlSize: UiControlSize;
  /** Takes the room between a bar's leading controls and its primary. */
  readonly fill: boolean;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    searchField: SearchFieldLook;
  }
}

/** The field in content, a sheet's body or a list: today's default. */
const REGULAR: SearchFieldLook = { controlSize: 'regular', fill: false };

/**
 * The search field's look in each context: regular, and in a floating bar
 * (iOS 26 Mail's and Photos' bottom search) the large rung beside the bar's
 * other controls, filling the room between them.
 */
export const SEARCH_FIELD_LOOKS = {
  content: REGULAR,
  topBar: REGULAR,
  bottomBar: REGULAR,
  floatingBar: { controlSize: 'large', fill: true },
  sectionHeader: REGULAR,
  card: REGULAR,
  list: REGULAR,
  listRow: REGULAR,
  form: REGULAR,
  notice: REGULAR,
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
 * entry over the table where the field stands.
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
  };
}
