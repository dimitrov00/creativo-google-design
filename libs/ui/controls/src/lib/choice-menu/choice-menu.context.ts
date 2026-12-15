import type { UiContext } from '@creativo/ui/environment';
import type { UiMenuAlignment } from '@creativo/ui/patterns';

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

declare module '@creativo/ui/environment' {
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
  notice: LEADING,
  menu: LEADING,
  alert: LEADING,
  tabBar: LEADING,
} as const satisfies Record<UiContext, ChoiceMenuLook>;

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
  notice: null,
  // ≙ SwiftUI: a picker in a `Menu` is its options, inline, with a check.
  menu: 'its options as `uiMenuItem [uiSelected]`',
  alert: null,
  // A tab bar holds destinations only.
  tabBar: 'a destination, `uiTab`',
} as const satisfies Record<UiContext, string | null>;

/**
 * The look a choice menu takes (§ 3.4): its own input, then `look`, the
 * theme's entry over the table where it stands.
 */
export function resolveChoiceMenuLook(
  inputs: { readonly alignment: UiMenuAlignment | undefined },
  look: ChoiceMenuLook,
): ChoiceMenuLook {
  return { alignment: inputs.alignment ?? look.alignment };
}
