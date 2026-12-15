import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';
import {
  provideUiEnvironment,
  uiEnvironment,
  type UiEnvironmentSource,
} from '@creativo/ui/environment';
import { uiControlBackdrop } from '../floating-chrome/control-backdrop';

/**
 * Sheet action bar — the bottom action row docked to a sheet's bottom
 * edge (booking bar, call/directions toolbar). The row is
 * CHROMELESS: no material, no fill, no hairline — the projected controls
 * carry their own surfaces (prominent fill, bordered ring) and float
 * directly over the scrolling content. SwiftUI parity:
 * `.safeAreaInset(edge: .bottom) { HStack { … } }` — bottom actions
 * floating over content with no bar chrome; pairs with UiButton's
 * `uiSpread` sheet-CTA geometry.
 *
 * ### Slot contract (content-driven, order-based)
 * Project plain controls — no wrapper elements:
 * - **Primary → trailing (thumb side).** The caller marks the one primary
 *   `uiPrimary` (≙ `.primaryAction`; meaning stays with the caller,
 *   docs/designs/contextual-styling.md § 4) and it docks to the trailing
 *   edge. Until every button takes its look from the bar (contextual
 *   styling, Phase 3) the bar still also docks a child by its look: the
 *   `uiSpread` sheet-CTA geometry (`data-spread`) or the prominent
 *   variant. A
 *   `uiSpread` primary additionally flexes into all leftover row space,
 *   so its trailing edge always lands on the bar's trailing gutter — a
 *   lone CTA becomes the full-width booking row.
 * - **Everything else → leading.** Secondary actions cluster on the
 *   leading side in projection order and hold their intrinsic box; the
 *   primary is the flexible/ellipsizing one.
 *
 * ### Where its content stands
 * The bar gives its controls `floatingBar` (stamped as `data-ui-provides`)
 * and, from the same signal, the frosted `--ui-control-backdrop` its
 * translucent controls read (modifiers.css, «Floating chrome»): content
 * scrolls under it. What is behind them is inherited: the bar is chromeless.
 *
 * Owns the skeleton, full-width positioning, safe-area anchoring and
 * the reveal transition; consumers keep only per-control extras local.
 * The bar publishes `--ui-sheet-action-bar-clearance` (on `:root`) so
 * sheet bodies derive their bottom padding from it instead of hardcoding
 * a clearance, and consumes the sheet's shared `--ui-sheet-inset` for its
 * inline content gutter (token fallback when the host sheet defines none).
 *
 * Reveal is presentation-only here — the OWNER decides visibility. The
 * landing sheets keep the bar always-on (`[uiVisible]="true"`) so it rides
 * the sheet's own entrance/exit; a scroll-driven reveal remains possible.
 * A bar that is not visible is `inert`: the stylesheet only fades it out
 * and takes its pointer events, which left its projected buttons in the
 * tab order and in a screen reader's path — focus could land on a control
 * nobody could see. `inert` takes the whole subtree out of both at once,
 * projected content included, so an owner gates nothing itself and the bar
 * carries no `aria-hidden` (which hid the buttons from a reader and still
 * let Tab reach them).
 *
 * ### `uiAnchor` — where the bar finds its bottom edge
 * `overlay` (default) is the bar as the SHEET's own overlay: absolutely
 * positioned on the sheet surface, projected through the sheet's
 * `[sheet-overlay]` slot so it sits OUTSIDE the scrolling body.
 *
 * `scroll` is for a bar that is rendered INSIDE the scrolling body — the
 * last child of a component the sheet projects — and cannot reach the
 * overlay slot. It pins with `position: sticky` at the scroller's bottom
 * edge instead, exactly as `ui-page-action-bar` pins to a page. ⚠ Never
 * leave such a bar on `overlay`: an absolutely positioned box inside an
 * overflow scroller, with its containing block outside it, is the one
 * arrangement iOS Safari is known to scroll along with the content on a
 * real finger (owner, 2026-09-09: "the bottom action toolbar at some
 * pages is not fixed but it scrolls"). Sticky rides the scrolling tree
 * itself and cannot. The body owes no clearance padding to a sticky bar —
 * it takes its own row at the end of the content.
 *
 * ```html
 * <ui-sheet-action-bar [uiVisible]="true">
 *   <a uiButton uiButtonStyle="bordered" …>…</a>          <!-- leading -->
 *   <a uiButton uiButtonStyle="borderedProminent" [uiSpread]="true" …>…</a> <!-- trailing -->
 * </ui-sheet-action-bar>
 * ```
 */

/** How the bar finds its bottom edge. See the component doc. */
export type UiSheetActionBarAnchor = 'overlay' | 'scroll';

/**
 * Sheet action bar. The component doc is the block above the anchor type.
 *
 * @uiPurpose The bottom action row docked to a sheet's bottom edge, the
 *   primary action at the trailing edge, floating over the scrolling body.
 * @uiSwiftUI `.safeAreaInset(edge: .bottom) { HStack { … } }` on a sheet
 * @uiAliases sheet footer, bottom bar, action bar, cta bar, modal footer
 * @uiNotThis On a full-height page the bottom row is `ui-page-action-bar`.
 * @uiSlot default The actions, as plain controls: the primary one docks at the trailing edge and the rest cluster at the leading one, in the order written.
 * @uiCssVar --ui-sheet-action-bar-clearance The room a sheet's body leaves at its end so its last rows scroll clear of the docked bar: the body's `padding-block-end`.
 * @uiCssVar --ui-sheet-inset The inline gutter the bar's controls sit on. A sheet sets it for its body and its bars alike; without one the bar keeps the comfortable space.
 * @uiCssVar --ui-sheet-action-bar-surface The colour the bar's fade dissolves into, for a bar on a surface other than the sheet's.
 */
@Component({
  selector: 'ui-sheet-action-bar',
  template: `<ng-content />`,
  styleUrl: './sheet-action-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiSheetActionBar)],
  host: {
    class: 'ui-sheet-action-bar',
    '[attr.data-ui-provides]': 'environment().context',
    '[style.--ui-control-backdrop]': 'controlBackdrop()',
    '[attr.data-visible]': "uiVisible() ? '' : null",
    // Out of the tab order and out of a reader's path while hidden — the
    // stylesheet's opacity and pointer-events take neither.
    '[attr.inert]': "uiVisible() ? null : ''",
    '[attr.data-anchor]': "uiAnchor() === 'overlay' ? null : uiAnchor()",
  },
})
export class UiSheetActionBar implements UiEnvironmentSource {
  /** Whether the bar shows. Hidden, it is `inert`: its controls take no focus and are not read. */
  readonly uiVisible = input(false);
  /** Where the bar finds its bottom edge: `overlay` on the sheet's surface, outside the scrolling body; `scroll` as the last child of the scrolling body, pinned with sticky. */
  readonly uiAnchor = input<UiSheetActionBarAnchor>('overlay');

  /** What the bar gives its controls: the floating bar, over what is behind the sheet. */
  readonly environment = uiEnvironment(() => ({ context: 'floatingBar' }));

  /** The CSS channel, from the same signal. */
  protected readonly controlBackdrop = computed(() =>
    uiControlBackdrop(this.environment()),
  );
}
