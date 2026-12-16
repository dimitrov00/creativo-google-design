import { Directive } from '@angular/core';

/**
 * ≙ SwiftUI `.hoverEffect(.highlight)` — writes `data-interactive`.
 *
 * THE one sanctioned hover/press grammar for interactive surfaces (cards,
 * rows, tiles): a state-layer overlay that fills with
 * `--sys-state-layer-hover` on hover and `--sys-state-layer-press` on
 * press (see modifiers.css). Surfaces must not invent their own hover
 * treatments — at most one signature embellishment (e.g. an image zoom)
 * may ride alongside the layer. ui-button/ui-chip carry their own
 * per-variant tiers and don't need this.
 *
 * The layer is painted over the surface's words too. So while it shows,
 * the surface's quiet inks (the secondary and tertiary inks, and the
 * secondary ink on a fill) read the theme's highlighted ones (≙ UIKit's
 * `highlightedTextColor`): the next rung in dark, where the layer would
 * take a quiet word under 4.5:1, and themselves in light. A status
 * capsule (`span[uiBadge]`) inside the surface steps with them: its word
 * keeps less of its tone and more of the primary ink
 * (`--sys-tone-ink-strength`). So does a word drawn in a tone's own ink,
 * the three `-label` inks: a destructive row, a green, an amber or a red
 * status word. A SOLID green, amber or red capsule
 * (`uiProminence="increased"`) has no ink left to step, so it stamps
 * `data-over-state-layer` and stands one level above the layer instead,
 * reading as it does at rest (≙ a cell's highlight drawn behind its
 * content view); the surface that holds one is its own stacking context.
 * The rule is written once, in modifiers.css, for every card, row and
 * tile and any element that stamps the attribute; a surface needs only to
 * draw its words in those inks.
 *
 * On a native `button` or `a` the modifier also takes away the platform's
 * chrome (padding, border, background, link ink and underline): the
 * surface is the face, as a `Button` with `.buttonStyle(.plain)` draws only
 * its label. Zero specificity, so the element's own sheet or a caller's
 * class still sets any of them; layout stays the caller's.
 *
 * @uiPurpose Gives a tappable surface (a card, row or tile) the shared hover
 *   and press highlight.
 * @uiSwiftUI `.hoverEffect(.highlight)`
 * @uiAliases hover, press, pressed state, state layer, ripple, clickable
 * @uiNotThis It only draws the highlight; a control that performs an action is
 *   `uiButton`, which carries its own.
 */
@Directive({
  selector: '[uiInteractive]',
  host: { 'data-interactive': '' },
})
export class UiInteractiveDirective {}
