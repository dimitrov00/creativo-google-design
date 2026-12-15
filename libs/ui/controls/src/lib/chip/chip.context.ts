import type {
  UiButtonTint,
  UiContext,
  UiControlSize,
  UiEnvironment,
} from '@creativo/ui/environment';

/*
 * THE CHIP'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.5): the
 * look an unset `uiControlSize` and `uiTint` take where the chip stands.
 * Total over `UiContext`, so a context the environment gains does not
 * compile until the chip has decided. Every entry is what the product
 * draws there today, but one: a chip in a top or bottom bar takes the small
 * rung (new, shown on the Contexts page first; no screen stands a chip in a
 * bar yet).
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the element does.
 */

/** How a chip looks in one context. */
export type ChipLook = {
  readonly controlSize: UiControlSize;
  /**
   * What a chip that is on wears: `neutral`, the ink fill (today's
   * default); `accent`, the accent wash (the floating bar's filters).
   */
  readonly tint: UiButtonTint;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    chip: ChipLook;
  }
}

/** The chip in content: today's default. */
const REGULAR: ChipLook = { controlSize: 'regular', tint: 'neutral' };
/** A chip in a toolbar, beside the bar's glyph buttons (new). */
const IN_A_BAR: ChipLook = { controlSize: 'small', tint: 'neutral' };

/**
 * The chip's look in each context: regular with the ink fill when on, the
 * small rung in a top or bottom bar (new), and the floating bar's filters
 * on in the accent wash.
 */
export const CHIP_LOOKS = {
  content: REGULAR,
  topBar: IN_A_BAR,
  bottomBar: IN_A_BAR,
  floatingBar: { controlSize: 'regular', tint: 'accent' },
  sectionHeader: REGULAR,
  card: REGULAR,
  list: REGULAR,
  listRow: REGULAR,
  form: REGULAR,
  notice: REGULAR,
  menu: REGULAR,
  alert: REGULAR,
  tabBar: REGULAR,
} as const satisfies Record<UiContext, ChipLook>;

/** What a caller wrote on one chip: `undefined` asks. */
export type ChipInputs = {
  readonly controlSize: UiControlSize | undefined;
  readonly tint: UiButtonTint | undefined;
};

/**
 * The look a chip takes (§ 3.4): its own input, then a value a caller set
 * on an ancestor (`[uiControlSize]`, `[uiTint]`), then `look`, the theme's
 * entry over the table where the chip stands.
 */
export function resolveChipLook(
  inputs: ChipInputs,
  environment: UiEnvironment,
  look: ChipLook,
): ChipLook {
  return {
    controlSize:
      inputs.controlSize ?? environment.controlSize ?? look.controlSize,
    tint: inputs.tint ?? environment.tint ?? look.tint,
  };
}
