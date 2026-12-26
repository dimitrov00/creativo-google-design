import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import {
  provideUiEnvironment,
  uiEnvironment,
  uiControlBackdrop,
  type UiEnvironmentSource,
} from '@creativo/ui/foundations';
import { UI_SHEET_DOCK } from '../sheet/sheet';

/**
 * Sheet action bar — the bottom action row docked to a sheet's bottom
 * edge (booking bar, call/directions toolbar). The row is
 * CHROMELESS: no material, no fill, no hairline — the projected controls
 * carry their own surfaces (prominent fill, bordered ring) and float
 * directly over the scrolling content. SwiftUI parity:
 * `.safeAreaInset(edge: .bottom) { HStack { … } }` — bottom actions
 * floating over content with no bar chrome; the buttons take the bar's
 * `floatingBar` look (large) from where they stand.
 *
 * ### Slot contract (content-driven, order-based)
 * Project plain controls — no wrapper elements:
 * - **Primary → trailing (thumb side).** The caller marks the one primary
 *   `uiPrimaryAction` (≙ `.primaryAction`; meaning stays with the caller,
 *   docs/designs/contextual-styling.md § 4), or gives it `uiRole="confirm"`,
 *   and it docks to the trailing edge — by that mark alone, never by its
 *   look; the button takes the bar's primary look from where it stands. It
 *   hugs its label; a primary that should fill the row composes
 *   `uiFrame uiFrameMaxWidth="infinity"` (≙ `.frame(maxWidth: .infinity)`).
 *   When the row is short of room the primary gives way and its words end
 *   in «…» on one line (≙ a `Text`'s tail truncation, 2026-12-16): the cut
 *   is on the words' own box, never the button's, so a count or a dot lifted
 *   onto its corner is never clipped. Only words in a box of their own (a
 *   `ui-label`, a `span`) can be cut: words written straight in the button
 *   keep their floor and wrap inside the capsule, as they always did; a
 *   `uiMultiline` primary still wraps. An ICON-ONLY primary (≙
 *   `.labelStyle(.iconOnly)`, the ✓ a page is done with) shows no words to
 *   cut, so it never gives way: it keeps the square of its size tier
 *   (52 × 52) beside a neighbour that does, as a secondary keeps its box.
 * - **Everything else → leading.** Secondary actions cluster on the
 *   leading side in projection order and never shrink below their
 *   intrinsic box; the primary is the flexible one.
 * - **`ui-spacer` → the room (≙ `Spacer()` in the bar's HStack).** A spacer
 *   child takes the free space, so what follows it travels with the
 *   primary on the thumb side (a call beside «Запази», opposite the
 *   total).
 * - **`uiTotal` → the bottom line.** A child marked `uiTotal` (a label
 *   over the sum of what the sheet holds) leads like any other, and the
 *   bar that holds one keeps its docked geometry at regular width: at that
 *   width a bar of buttons centres its cluster, but a total centred beside
 *   its button no longer reads as the sheet's bottom line (≙ an `HStack`
 *   of the total, a `Spacer()` and the button).
 *
 * ### Where its content stands
 * The bar gives its controls `floatingBar` (stamped as `data-ui-provides`)
 * and, from the same signal, the frosted `--ui-control-backdrop` its
 * translucent controls read (control-backdrop.ts, `@creativo/ui/foundations`):
 * content scrolls under it. What is behind them is inherited: the bar is
 * chromeless.
 *
 * ### What it reads from the sheet it stands in
 * Inherited, from the sheet's surface (`ui-sheet` publishes both): the
 * ground its fade dissolves into, `--ui-action-bar-scrim` (≙ a bottom
 * bar's scroll edge effect blending into the presentation's background),
 * and `--ui-sheet-covered`, 1 while a sheet stacked on that one is up: the
 * bar then sinks out of the card's way, the slide it arrived by, and comes
 * back once the card has gone. A bar inside the stacked card reads its own
 * surface's 0.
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
 * edge instead, exactly as `ui-toolbar uiPlacement="bottom"` pins to a page. ⚠ Never
 * leave such a bar on `overlay`: an absolutely positioned box inside an
 * overflow scroller, with its containing block outside it, is the one
 * arrangement iOS Safari is known to scroll along with the content on a
 * real finger (owner, 2026-09-09: "the bottom action toolbar at some
 * pages is not fixed but it scrolls"). Sticky rides the scrolling tree
 * itself and cannot. The body owes no clearance padding to a sticky bar —
 * it takes its own row at the end of the content. Such a bar tells the
 * sheet it docks in its body (`UI_SHEET_DOCK`, ≙ a bottom-bar toolbar item
 * the container lays out at its floor), so the sheet can floor it on a
 * short page.
 *
 * ```html
 * <ui-sheet-action-bar [uiVisible]="true">
 *   <a uiButton …>…</a>                 <!-- leading, on the bar's glass -->
 *   <a uiButton uiPrimaryAction …>…</a> <!-- trailing, filled -->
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
 * @uiNotThis On a full-height page the bottom row is `ui-toolbar uiPlacement="bottom"`.
 * @uiSlot default The actions, as plain controls: the primary one docks at the trailing edge and the rest cluster at the leading one, in the order written. Short of room, a primary whose words stand in a `ui-label` or a `span` gives way and they end in «…» on one line; words written straight in it wrap; an icon-only primary keeps its square. A child marked `uiTotal` is the sum of what the sheet holds; it leads, and keeps the primary docked at regular width too.
 * @uiCssVar --ui-sheet-action-bar-clearance The room a sheet's body leaves at its end so its last rows scroll clear of the docked bar: the body's `padding-block-end`.
 * @uiCssVar --ui-sheet-inset The inline gutter the bar's controls sit on. A sheet sets it for its body and its bars alike; without one the bar keeps the comfortable space.
 * @uiCssVar --ui-sheet-action-bar-surface The colour the bar's fade dissolves into, for a bar on a surface other than the sheet's.
 * @uiCssVar --ui-action-bar-scrim The ground the bar floats over, which its fade dissolves into: a sheet's surface publishes its own colour; without one the bar keeps the surface colour.
 * @uiCssVar --ui-sheet-covered 1 while a sheet stacked on the one the bar stands in is up, else 0: the bar sinks out of its way. The sheet's surface sets it.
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

  /** The sheet whose body this bar may dock in, when its owner offers one. */
  private readonly dock = inject(UI_SHEET_DOCK, { optional: true });

  constructor() {
    // A bar rendered in the body says so to the sheet for as long as it is
    // one (≙ a toolbar item's preference): the sheet floors it. An overlay
    // bar rides the sheet's own slot and asks for nothing. Only the anchor
    // is tracked: a dock that reads its own signals while it registers the
    // bar does not re-register it each time they change.
    effect((onCleanup) => {
      const dock = this.dock;
      if (dock === null || this.uiAnchor() !== 'scroll') return;
      onCleanup(untracked(() => dock.dockBar()));
    });
  }
}
