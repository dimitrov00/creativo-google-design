import type { UiBackdrop, UiContext } from '@creativo/ui/environment';

/*
 * THE LIST ROW'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.8):
 * what a row draws behind itself and how it lays out its label and its
 * trailing control, by where the row stands. Total over `UiContext`, so a
 * context the environment gains does not compile until the row has decided.
 *
 * In a list (`ui-list-group`) the row is a SEGMENT, the inset-grouped list's
 * cell: its own fill, the group's seams and outer corners. Over a material
 * (the group inside a menu) the segment is GLASS: the control fill laid on
 * the menu's material instead of the opaque segment grey. In a form the row
 * is a segment too, with a label column and a trailing control column (≙ a
 * grouped `Form` row). Everywhere else the row draws no fill of its own: a
 * plain row on a page, a card's squared rows (the card is the surface), a
 * row standing in a menu itself. `uiVariant` (neutral, prominent) and
 * `uiSelected` paint over whichever it draws.
 *
 * What a look paints there (the fill, the radius) is the row's knobs, which
 * `libs/ui/tokens/theme-contexts.css` sets on the row by its own
 * `data-ui-context` (list-row.ts «KNOBS»).
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the element does.
 */

/** What the row draws behind itself: nothing, or the grouped segment. */
export type ListRowBackground = 'none' | 'segment';

/**
 * How the row lays out what it holds: `inline`, the label takes the room
 * and the trailing run hugs; `columns`, a label column and a trailing
 * control column (a form's).
 */
export type ListRowLayout = 'inline' | 'columns';

/** How a list row looks in one context. */
export type ListRowLook = {
  readonly background: ListRowBackground;
  readonly layout: ListRowLayout;
};

/** What the row stamps: the segment over a material is drawn as glass. */
export type ListRowDrawnBackground = ListRowBackground | 'glass';

/** The look a row draws, stamped as `data-row-background` and `data-row-layout`. */
export type ListRowDrawnLook = {
  readonly background: ListRowDrawnBackground;
  readonly layout: ListRowLayout;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    listRow: ListRowLook;
  }
}

/** No fill of its own: the row on a page, in a card, in a bar. */
const PLAIN: ListRowLook = { background: 'none', layout: 'inline' };

/**
 * The list row's look in each context: a segment in a list and in a form
 * (a form's with its two columns), no fill of its own elsewhere.
 */
export const LIST_ROW_LOOKS = {
  content: PLAIN,
  topBar: PLAIN,
  bottomBar: PLAIN,
  floatingBar: PLAIN,
  sectionHeader: PLAIN,
  card: PLAIN,
  list: { background: 'segment', layout: 'inline' },
  listRow: PLAIN,
  form: { background: 'segment', layout: 'columns' },
  notice: PLAIN,
  menu: PLAIN,
  alert: PLAIN,
  tabBar: PLAIN,
} as const satisfies Record<UiContext, ListRowLook>;

/**
 * The look a row draws (§ 3.4): `look`, the theme's entry over the table
 * where it stands, with the segment drawn as glass over a material (a
 * group in a menu, where the menu's material stays behind the rows). The
 * row has no input for its look: `uiVariant` and `uiSelected` paint over it.
 */
export function resolveListRowLook(
  look: ListRowLook,
  backdrop: UiBackdrop,
): ListRowDrawnLook {
  return {
    background:
      look.background === 'segment' && backdrop === 'material'
        ? 'glass'
        : look.background,
    layout: look.layout,
  };
}
