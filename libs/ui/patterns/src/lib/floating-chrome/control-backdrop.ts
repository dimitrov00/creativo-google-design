import type { UiEnvironment } from '@creativo/ui/environment';

/*
 * THE CSS CHANNEL OF A CONTAINER (docs/designs/contextual-styling.md § 3.2):
 * beside the environment it provides through DI, a container writes the
 * values CSS already carries by inheritance, from the same signal, so the
 * two channels cannot disagree.
 *
 * FLOATING CHROME — the environment a bar gives its controls (2026-11-05,
 * ≙ iOS 26: a control in a toolbar is glass). A control's translucent fill
 * is drawn for a page, where the surface behind it is still; in a bar that
 * content SCROLLS UNDER, the letters passing beneath read straight through
 * it. A bar therefore sets `--ui-control-backdrop`, and every translucent
 * FILL control reads it as its backdrop: the thin tier of the one material
 * recipe (blur and saturation — the fill on top is unchanged, so the
 * contrast every control was tuned for still holds). Outside a bar the
 * variable is unset and the backdrop is `none`.
 *
 * WHO WRITES IT (contextual styling, 2026-12-15). The containers write it
 * on their own host, from the environment they provide, so the context they
 * stamp (`data-ui-provides`) and the backdrop CSS inherits cannot disagree:
 * the page and sheet action bars, a page's sheet header, and a menu's
 * surface, which sets it back to `none` for what opens inside it (a
 * material of its own). A search field's card of suggestions resets it the
 * same way, in its own sheet (search-field.css).
 *
 * WHO READS IT. The translucent fill controls, each in its own sheet at
 * zero specificity (`:where(…)`), so a control's own material (`glass`,
 * `uiMaterial`) always wins: the bordered button, the chip, the text field,
 * the segmented control's track, and a search field's FRAME, not only its
 * input (an `<input>`'s own backdrop is not drawn in every engine: the
 * bar's ✕ and chips frosted, the field beside them showed the text under
 * it, 2026-11-05). Opaque controls (prominent, filled) and fill-less ones
 * (plain) read nothing: there is nothing to see through.
 *
 * COST. A backdrop filter is a compositing layer re-sampled every frame the
 * content under it moves, priced by its AREA. So it is scoped to the chrome
 * content passes under — a bar holds a handful of 36–52px controls — and to
 * the thin tier; never set on in-flow controls (a field in a form has
 * nothing moving behind it, the blur would only buy a layer), and reset on
 * a popover, which is already a material of its own (and a backdrop root: a
 * blur nested inside one samples only the popover).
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
