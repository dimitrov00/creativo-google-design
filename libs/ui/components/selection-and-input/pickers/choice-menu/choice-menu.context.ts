import type { UiContext } from '@creativo/ui/foundations';
import type { UiMenuAlignment } from '@creativo/ui/menus-and-actions';

/*
 * THE CHOICE MENU'S CONTEXT TABLE (docs/designs/contextual-styling.md
 * § 5.6): the edge an unset `uiAlignment` lines the menu up with, where
 * the picker stands, and where it is not drawn. Total over `UiContext`, so
 * a context the environment gains does not compile until the picker has
 * decided. Every entry is what the product writes there today: as a row's
 * trailing value (a list row, a form row) the menu hangs from its trailing
 * edge — nineteen of the twenty pickers in rows wrote it by hand — and
 * everywhere else from its leading edge. Where the menu opens (below or
 * above) is the menu's own table, read where the picker stands.
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the element does.
 */

/** How a choice menu looks in one context. */
export type ChoiceMenuLook = {
  readonly alignment: UiMenuAlignment;
};

declare module '@creativo/ui/foundations' {
  interface UiLooks {
    choiceMenu: ChoiceMenuLook;
  }
}

const LEADING: ChoiceMenuLook = { alignment: 'leading' };
/** A row's trailing value: the menu hangs from its trailing edge. */
const ROW_VALUE: ChoiceMenuLook = { alignment: 'trailing' };

/**
 * The choice menu's look in each context: lined up with its trailing edge
 * as a row's value, with its leading edge everywhere else.
 */
export const CHOICE_MENU_LOOKS = {
  content: LEADING,
  topBar: LEADING,
  bottomBar: LEADING,
  floatingBar: LEADING,
  sectionHeader: LEADING,
  card: LEADING,
  list: LEADING,
  listRow: ROW_VALUE,
  form: ROW_VALUE,
  menu: LEADING,
  alert: LEADING,
  tabBar: LEADING,
} as const satisfies Record<UiContext, ChoiceMenuLook>;

/**
 * The trigger the picker draws itself where it stands, when the consumer
 * projects none (`[uiMenuTrigger]`): `rowValue` as a row's value (≙ a
 * `Picker` with `.pickerStyle(.menu)` in a `Form` or `List` row, which
 * draws its selection and the ⌃⌄ at the row's trailing edge — SwiftUI
 * changes the picker by its place there), `null` everywhere else, where the
 * trigger stays the consumer's (a pill, a chip, an avatar button).
 * `rowLabel` is never a place's: the caller says it (`uiRowLabel`, a
 * picker that is its row's label), since our row gives its label no
 * context of its own.
 */
export type ChoiceMenuTrigger = 'rowValue' | 'rowLabel' | null;

/** Per context: the trigger the picker draws when the consumer brings none. */
export const CHOICE_MENU_TRIGGERS = {
  content: null,
  topBar: null,
  bottomBar: null,
  floatingBar: null,
  sectionHeader: null,
  card: null,
  list: null,
  listRow: 'rowValue',
  form: 'rowValue',
  menu: null,
  alert: null,
  tabBar: null,
} as const satisfies Record<UiContext, ChoiceMenuTrigger>;

/**
 * Per context: null where the picker is drawn, or what to write instead
 * where it is not.
 */
export const CHOICE_MENU_INSTEAD = {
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
 * The look a choice menu takes (§ 3.4): its own input, then — as its row's
 * label (`rowLabel`) — its leading edge, where the trigger stands, then
 * `look`, the theme's entry over the table where it stands.
 */
export function resolveChoiceMenuLook(
  inputs: {
    readonly alignment: UiMenuAlignment | undefined;
    readonly rowLabel?: boolean;
  },
  look: ChoiceMenuLook,
): ChoiceMenuLook {
  return {
    alignment:
      inputs.alignment ??
      (inputs.rowLabel === true ? 'leading' : look.alignment),
  };
}
