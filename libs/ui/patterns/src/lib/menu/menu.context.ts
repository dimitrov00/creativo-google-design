import type { UiContext } from '@creativo/ui/environment';

/*
 * THE MENU'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.7): where
 * an unset `uiPlacement` opens the surface and the rung an unset
 * `uiControlSize` gives its rows, by where the menu stands (its trigger's
 * place: the menu provides `menu` to what opens in it, never to itself).
 * Total over `UiContext`, so a context the environment gains does not
 * compile until the menu has decided. A menu in a top bar opens below it,
 * one at the foot of the screen (a bottom bar, a floating bar) above it,
 * and everywhere else by the room it finds (`automatic`): the side the
 * geometry already picked there, now named. The rows stay regular; a
 * caller makes them compact under a fine pointer (`uiControlSize="small"`).
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the element does.
 */

/** Where the surface opens: `automatic` flips by the room it finds. */
export type UiMenuPlacement = 'automatic' | 'bottom' | 'top';

/** The rungs a menu's rows have. */
export type UiMenuControlSize = 'small' | 'regular';

/** How a menu looks in one context. */
export type MenuLook = {
  readonly placement: UiMenuPlacement;
  readonly controlSize: UiMenuControlSize;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    menu: MenuLook;
  }
}

/** The room it finds decides, below first. */
const AUTOMATIC: MenuLook = { placement: 'automatic', controlSize: 'regular' };
/** At the foot of the screen: above its trigger. */
const ABOVE: MenuLook = { placement: 'top', controlSize: 'regular' };

/**
 * The menu's look in each context: below a top bar, above a bar at the
 * foot of the screen, by the room it finds everywhere else; regular rows.
 */
export const MENU_LOOKS = {
  content: AUTOMATIC,
  topBar: { placement: 'bottom', controlSize: 'regular' },
  bottomBar: ABOVE,
  floatingBar: ABOVE,
  sectionHeader: AUTOMATIC,
  card: AUTOMATIC,
  list: AUTOMATIC,
  listRow: AUTOMATIC,
  form: AUTOMATIC,
  notice: AUTOMATIC,
  menu: AUTOMATIC,
  alert: AUTOMATIC,
  tabBar: AUTOMATIC,
} as const satisfies Record<UiContext, MenuLook>;

/**
 * The look a menu takes (§ 3.4): its own input, then `look`, the theme's
 * entry over the table where it stands. A size set on an ancestor is not
 * read: a menu's rows are its own (the menu clears a caller's styles for
 * what opens in it).
 */
export function resolveMenuLook(
  inputs: {
    readonly placement: UiMenuPlacement | undefined;
    readonly controlSize: UiMenuControlSize | undefined;
  },
  look: MenuLook,
): MenuLook {
  return {
    placement: inputs.placement ?? look.placement,
    controlSize: inputs.controlSize ?? look.controlSize,
  };
}
