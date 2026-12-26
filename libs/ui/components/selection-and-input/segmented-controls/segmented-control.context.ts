import type {
  UiContext,
  UiControlSize,
  UiEnvironment,
} from '@creativo/ui/foundations';

/*
 * THE SEGMENTED CONTROL'S CONTEXT TABLE (docs/designs/contextual-styling.md
 * § 5.6): the rung an unset `uiControlSize` takes where the control stands,
 * and where it is not drawn. Total over `UiContext`, so a context the
 * environment gains does not compile until the control has decided.
 *
 * In a bar it takes the bar's rung, the height of the buttons beside it
 * (owner ruling R4, revised 2026-12-17): ≙ iOS 26, where a toolbar's items
 * share one height on the bar's glass and a `Picker(.segmented)` placed in
 * a `ToolbarItem` stands as tall as the bar's buttons (Photos' Years ·
 * Months · All). A top or bottom bar's buttons are `regular` (44), so its
 * switch is; a floating bar's are `large` (52), so its switch is. Anywhere
 * else it is the small rung (≙ `UISegmentedControl`'s compact height in
 * content, Health's D · W · M · Y), which still answers 44 (its slop,
 * segmented-control.css).
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the element does.
 */

/** The rungs a segmented control has: the controls' three (36, 44, 52). */
export type UiSegmentedControlSize = UiControlSize;

/** How a segmented control looks in one context. */
export type SegmentedControlLook = {
  readonly controlSize: UiSegmentedControlSize;
};

declare module '@creativo/ui/foundations' {
  interface UiLooks {
    segmentedControl: SegmentedControlLook;
  }
}

const SMALL: SegmentedControlLook = { controlSize: 'small' };
/** A top or bottom bar's rung: its buttons' 44. */
const BAR: SegmentedControlLook = { controlSize: 'regular' };

/**
 * The segmented control's look in each context: the bar's rung in a bar
 * (its buttons' height, R4 revised), the small rung everywhere else.
 */
export const SEGMENTED_CONTROL_LOOKS = {
  content: SMALL,
  topBar: BAR,
  bottomBar: BAR,
  // The page and sheet action bars: the large rung their buttons stand on.
  floatingBar: { controlSize: 'large' },
  sectionHeader: SMALL,
  card: SMALL,
  list: SMALL,
  listRow: SMALL,
  form: SMALL,
  menu: SMALL,
  alert: SMALL,
  tabBar: SMALL,
} as const satisfies Record<UiContext, SegmentedControlLook>;

/**
 * Per context: null where the control is drawn, or what to write instead
 * where it is not.
 */
export const SEGMENTED_CONTROL_INSTEAD = {
  content: null,
  topBar: null,
  bottomBar: null,
  floatingBar: null,
  sectionHeader: null,
  card: null,
  list: null,
  listRow: null,
  form: null,
  // ≙ SwiftUI: a picker in a `Menu` is its options, inline, with a check.
  menu: 'its options as `uiMenuItem [uiSelected]`',
  alert: null,
  // A tab bar holds destinations only.
  tabBar: 'a destination, `uiTab`',
} as const satisfies Record<UiContext, string | null>;

/**
 * The rung a segmented control takes (§ 3.4): its own input, then a size a
 * caller set on an ancestor (`[uiControlSize]`, one rung for one), then
 * `look`, the theme's entry over the table where it stands.
 */
export function resolveSegmentedControlLook(
  inputs: { readonly controlSize: UiSegmentedControlSize | undefined },
  environment: UiEnvironment,
  look: SegmentedControlLook,
): SegmentedControlLook {
  return {
    controlSize:
      inputs.controlSize ?? environment.controlSize ?? look.controlSize,
  };
}
