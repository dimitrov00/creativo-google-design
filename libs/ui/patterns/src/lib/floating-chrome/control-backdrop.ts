import type { UiEnvironment } from '@creativo/ui/environment';

/*
 * THE CSS CHANNEL OF A CONTAINER (docs/designs/contextual-styling.md § 3.2):
 * beside the environment it provides through DI, a container writes the
 * values CSS already carries by inheritance, from the same signal, so the
 * two channels cannot disagree.
 *
 * `--ui-control-backdrop` (modifiers.css, «Floating chrome»): a bar that
 * content scrolls under frosts the translucent controls in it with the thin
 * tier of the one material recipe; a menu's surface, already a material of
 * its own, sets it back to `none` for what opens inside it.
 */

/** The thin tier of the material recipe, as a backdrop filter. */
export const UI_CONTROL_BACKDROP_FROSTED =
  'blur(var(--sys-material-thin-blur)) saturate(var(--sys-material-saturation))';

/**
 * `--ui-control-backdrop` for what a container gives its content: frosted in
 * a floating bar, `none` in a menu, and unset (`null`, inherited) in every
 * other context. A container whose content scrolls under it in another
 * context (a page's sheet header) says so itself.
 */
export function uiControlBackdrop(environment: UiEnvironment): string | null {
  switch (environment.context) {
    case 'floatingBar':
      return UI_CONTROL_BACKDROP_FROSTED;
    case 'menu':
      return 'none';
    default:
      return null;
  }
}
