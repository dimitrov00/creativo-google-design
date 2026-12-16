import type {
  UiContext,
  UiControlSize,
  UiEnvironment,
} from '@creativo/ui/environment';

/*
 * THE SEGMENTED CONTROL'S CONTEXT TABLE (docs/designs/contextual-styling.md
 * § 5.6): the rung an unset `uiControlSize` takes where the control stands,
 * and where it is not drawn. Total over `UiContext`, so a context the
 * environment gains does not compile until the control has decided. The
 * small rung everywhere it is drawn, a bar included (owner ruling R4,
 * 2026-12-16): ≙ `UISegmentedControl`, which keeps its compact 32-point
 * height in a navigation bar beside the bar's larger buttons, and the
 * visits' Past · Upcoming switch, which its screen held small by hand. The
 * small rung still answers 44 (its slop, segmented-control.css).
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the element does.
 */

/** The rungs a segmented control has. */
export type UiSegmentedControlSize = 'small' | 'regular';

/** How a segmented control looks in one context. */
export type SegmentedControlLook = {
  readonly controlSize: UiSegmentedControlSize;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    segmentedControl: SegmentedControlLook;
  }
}

const SMALL: SegmentedControlLook = { controlSize: 'small' };

/**
 * The segmented control's look in each context: the small rung, in a top
 * bar too (≙ a `UISegmentedControl` in a navigation bar, 32 points beside
 * the bar's 44 glyph buttons).
 */
export const SEGMENTED_CONTROL_LOOKS = {
  content: SMALL,
  topBar: SMALL,
  bottomBar: SMALL,
  floatingBar: SMALL,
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
 * caller set on an ancestor (`[uiControlSize]`, its `large` read as the
 * control's top rung, `regular`), then `look`, the theme's entry over the
 * table where it stands.
 */
export function resolveSegmentedControlLook(
  inputs: { readonly controlSize: UiSegmentedControlSize | undefined },
  environment: UiEnvironment,
  look: SegmentedControlLook,
): SegmentedControlLook {
  return {
    controlSize:
      inputs.controlSize ??
      twoRungs(environment.controlSize) ??
      look.controlSize,
  };
}

function twoRungs(
  size: UiControlSize | undefined,
): UiSegmentedControlSize | undefined {
  if (size === undefined) return undefined;
  return size === 'small' ? 'small' : 'regular';
}
