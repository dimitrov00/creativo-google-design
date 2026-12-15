import type {
  UiContext,
  UiControlSize,
  UiEnvironment,
} from '@creativo/ui/environment';

/*
 * THE DATE PILL'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.6):
 * the rung an unset `uiControlSize` takes and the edge an unset
 * `uiAlignment` hangs its month from, where the pill stands, and where it
 * is not drawn. Total over `UiContext`, so a context the environment gains
 * does not compile until the pill has decided. Every entry is what the
 * product writes there today: as a row's trailing value (a list row, a form
 * row) the small rung, the month hanging from the trailing edge — each pill
 * in a row wrote both by hand — and everywhere else the regular rung from
 * the leading edge. Where the month opens (below or above) is the menu's
 * own table, read where the pill stands.
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the element does.
 */

/** The rungs a date pill has. */
export type UiDatePillSize = 'small' | 'regular';

/** The edges a date pill hangs its month from. */
export type UiDatePillAlignment = 'leading' | 'trailing';

/** How a date pill looks in one context. */
export type DatePillLook = {
  readonly controlSize: UiDatePillSize;
  readonly alignment: UiDatePillAlignment;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    datePill: DatePillLook;
  }
}

const REGULAR: DatePillLook = { controlSize: 'regular', alignment: 'leading' };
/** A row's trailing value, at the row's accessory rung. */
const ROW_VALUE: DatePillLook = { controlSize: 'small', alignment: 'trailing' };

/**
 * The date pill's look in each context: a row's small trailing value, and
 * the regular pill hanging its month from the leading edge elsewhere.
 */
export const DATE_PILL_LOOKS = {
  content: REGULAR,
  topBar: REGULAR,
  bottomBar: REGULAR,
  floatingBar: REGULAR,
  sectionHeader: REGULAR,
  card: REGULAR,
  list: REGULAR,
  listRow: ROW_VALUE,
  form: ROW_VALUE,
  notice: REGULAR,
  menu: REGULAR,
  alert: REGULAR,
  tabBar: REGULAR,
} as const satisfies Record<UiContext, DatePillLook>;

/**
 * Per context: null where the pill is drawn, or what to write instead where
 * it is not.
 */
export const DATE_PILL_INSTEAD = {
  content: null,
  topBar: null,
  bottomBar: null,
  floatingBar: null,
  sectionHeader: null,
  card: null,
  list: null,
  listRow: null,
  form: null,
  notice: null,
  // A popover in a popover: the month itself is the menu's content.
  menu: 'the month itself, `ui-month-picker`',
  alert: null,
  // A tab bar holds destinations only.
  tabBar: 'a destination, `uiTab`',
} as const satisfies Record<UiContext, string | null>;

/**
 * The look a date pill takes (§ 3.4): its own input, then a size a caller
 * set on an ancestor (`[uiControlSize]`, its `large` read as the pill's top
 * rung, `regular`), then `look`, the theme's entry over the table where it
 * stands.
 */
export function resolveDatePillLook(
  inputs: {
    readonly controlSize: UiDatePillSize | undefined;
    readonly alignment: UiDatePillAlignment | undefined;
  },
  environment: UiEnvironment,
  look: DatePillLook,
): DatePillLook {
  return {
    controlSize:
      inputs.controlSize ??
      twoRungs(environment.controlSize) ??
      look.controlSize,
    alignment: inputs.alignment ?? look.alignment,
  };
}

function twoRungs(size: UiControlSize | undefined): UiDatePillSize | undefined {
  if (size === undefined) return undefined;
  return size === 'small' ? 'small' : 'regular';
}
