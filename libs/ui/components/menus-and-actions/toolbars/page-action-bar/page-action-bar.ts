import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
} from '@angular/core';
import {
  provideUiEnvironment,
  provideUiEnvironmentModifier,
  uiEnvironment,
  uiControlBackdrop,
  type UiEnvironment,
  type UiEnvironmentModifier,
  type UiEnvironmentSource,
} from '@creativo/ui/foundations';

/**
 * How the bar finds its bottom edge. `page` sticks to a scrolling column;
 * `pane` pins to a fixed-size positioned box that never scrolls.
 */
export type UiPageActionBarAnchor = 'page' | 'pane';

/**
 * Page action bar — the bottom action row pinned in the thumb zone of a
 * full-height PAGE (auth/onboarding step screens). The page-level sibling
 * of `ui-sheet-action-bar`: same slot contract, different anchoring — the
 * bar is `position: sticky` at the page's bottom edge, so a tall page lets
 * it ride the scroll.
 *
 * ### The one composition rule: the parent must be a COLUMN
 * Compose the bar as the last child of a flex/grid column carrying
 * `uiFrameMinHeight="100svh"` — a `ui-stack`, or a `main` the page's own
 * CSS makes `display: flex; flex-direction: column`.
 *
 * Sticky does not do the flooring; `margin-block-start: auto` does. A
 * bottom inset only pushes a sticky box back UP when scrolling would carry
 * it out of the scrollport — on a page shorter than the viewport the box
 * never leaves the constraint, so nothing shifts. A BLOCK parent therefore
 * strands the bar in normal flow, directly under the last piece of content,
 * with the rest of the screen empty below it (the staff schedule shipped
 * that way until 2026-08-20: `main.staff-day` was `display: block`, so its
 * `<ui-spacer />` was inert and a barber with two visits got the bar at
 * mid-screen). The auto margin means a column parent needs no spacer at
 * all; a spacer that is already there is harmless (it takes the free space
 * first and the margin resolves to zero).
 *
 * ### `uiAnchor`
 * `page` (default) is the sticky behaviour above. `pane` anchors the bar to
 * the bottom of the nearest POSITIONED ancestor instead — for a screen that
 * does not scroll at all, such as a full-bleed map with a sheet over it,
 * where sticky has no scroll to stick to. Same slot contract, same chrome,
 * same thumb-zone geometry: a wizard whose CTA lives in one place on four
 * steps and somewhere else on the fifth has no rhythm.
 *
 * ### Slot contract (identical to ui-sheet-action-bar)
 * Project plain controls — no wrapper elements:
 * - **Primary → trailing.** The caller marks the one primary `uiPrimaryAction`
 *   (≙ `.primaryAction`; meaning stays with the caller,
 *   docs/designs/contextual-styling.md § 4), or gives it `uiRole="confirm"`;
 *   the bar docks it by that mark alone, never by its look, and the
 *   button takes the bar's primary look (filled, large) from where it
 *   stands. The primary hugs its intrinsic width and docks to the trailing
 *   (thumb-side) edge at EVERY viewport — SwiftUI bottom-bar trailing
 *   placement; no full-width spread (owner ruling 2026-07-25).
 * - **Everything else → leading**, intrinsic box, projection order.
 * - **`ui-spacer` → the room (≙ `Spacer()` in the bar's HStack).** A spacer
 *   child takes the free space, so what follows it travels with the
 *   primary on the thumb side.
 * - **`uiFill` → the room between.** One child marked `uiFill` takes the
 *   row's free space between the leading controls and the primary — iOS 26
 *   Mail's bottom bar, whose search field sits between the filter and
 *   compose. It may shrink to nothing before a control does.
 * - **A group of its own → `uiPageActions`.** Controls the caller lays out
 *   itself (a total beside the action, a pick above a row) go in one
 *   element marked `uiPageActions` (≙ `ToolbarItemGroup`): it stands them
 *   in the bar, and docks its own primary trailing as the bar docks one.
 *
 * ### Where its content stands
 * The bar gives its controls `floatingBar` (stamped as `data-ui-provides`)
 * and, from the same signal, the frosted `--ui-control-backdrop` its
 * translucent controls read (control-backdrop.ts, `@creativo/ui/foundations`):
 * content scrolls under it. What is behind them is inherited: the bar is
 * chromeless.
 *
 * Chrome: NONE — no material, no fill, no hairline (the sheet-action-bar's
 * chromeless philosophy, adopted here 2026-07-25). The projected controls
 * carry their own surfaces and float directly over the page; scrolled-under
 * separation deliberately gets no cue. Safe-area floors on all three
 * anchored edges.
 *
 * ### `uiAvoidsKeyboard`
 * ≙ SwiftUI's keyboard avoidance for a bottom bar that holds a field (a
 * search at the thumb, 2026-11-05): the bar rides the on-screen keyboard,
 * lifted by what the visual viewport lost at the bottom of the layout one
 * (`--ui-keyboard-inset`). Browsers that resize the layout viewport instead
 * report none, and the bar simply rides it.
 *
 * ### Stacked variant (`uiStacked`)
 * The Setup-Assistant completion anatomy (owner ruling 2026-07-27): ONE
 * centered filled primary with the quiet plain link stacked BENEATH it —
 * for skippable/completion steps where side-by-side skip/continue would
 * read as a dialog. Same sticky anchoring, same chromeless philosophy;
 * project the primary FIRST (DOM order is visual order).
 *
 * ```html
 * <ui-page-action-bar [uiStacked]="true">
 *   <button uiButton uiPrimaryAction>Continue</button>
 *   <button uiButton uiButtonStyle="plain" uiControlSize="small">Skip</button>
 * </ui-page-action-bar>
 * ```
 * The primary writes no look: the bar fills it at its large size
 * (`floatingBar`). The link under it says its plain small look on purpose;
 * a control left to the bar stands on glass (≙ iOS 26's
 * `.buttonStyle(.glass)` on a floating bar's items, R13).
 *
 * ### The ground its fade rises from
 * Content dissolves into the ground the bar floats over: the page
 * background unless something says otherwise (≙ SwiftUI's scroll edge
 * effect, which blends into whatever is behind the bar). The knob is
 * inherited and the bar never declares it, so the element that paints the
 * ground says it on itself (a sheet's surface), or a caller sets it on the
 * bar for a pane that stands on another surface.
 *
 * @uiCssVar --ui-action-bar-scrim The colour the bar's fade rises from:
 *   the ground it floats over. Inherited; the page background where nothing
 *   sets it, a sheet's surface where the sheet says so.
 * @uiPurpose The bottom action row of a full-height page, pinned in the
 *   thumb zone with the primary action at the trailing edge.
 * @uiSwiftUI `.safeAreaInset(edge: .bottom)` on a page, or a
 *   `ToolbarItem(placement: .bottomBar)`
 * @uiAliases bottom bar, action bar, sticky footer, cta bar, dock
 * @uiNotThis Inside a sheet the bottom row is `ui-sheet-action-bar`.
 */
@Component({
  selector: 'ui-page-action-bar',
  template: `<ng-content />`,
  styleUrl: './page-action-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiPageActionBar)],
  host: {
    class: 'ui-page-action-bar',
    '[attr.data-ui-provides]': 'environment().context',
    '[style.--ui-control-backdrop]': 'controlBackdrop()',
    '[attr.data-layout]': "uiStacked() ? 'stacked' : null",
    '[attr.data-anchor]': 'uiAnchor()',
    '[attr.data-avoids-keyboard]': "uiAvoidsKeyboard() ? '' : null",
  },
})
export class UiPageActionBar implements UiEnvironmentSource {
  readonly uiStacked = input(false);
  readonly uiAnchor = input<UiPageActionBarAnchor>('page');
  /** Ride the on-screen keyboard — a bar that holds a field. */
  readonly uiAvoidsKeyboard = input(false, { transform: booleanAttribute });

  /** What the bar gives its controls: the floating bar, over what is behind the page. */
  readonly environment = uiEnvironment(() => ({ context: 'floatingBar' }));

  /** The CSS channel, from the same signal. */
  protected readonly controlBackdrop = computed(() =>
    uiControlBackdrop(this.environment()),
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const viewport = window.visualViewport;
      if (!this.uiAvoidsKeyboard() || !viewport) return;
      const publish = () =>
        host.nativeElement.style.setProperty(
          '--ui-keyboard-inset',
          `${Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop))}px`,
        );
      publish();
      viewport.addEventListener('resize', publish);
      viewport.addEventListener('scroll', publish);
      destroyRef.onDestroy(() => {
        viewport.removeEventListener('resize', publish);
        viewport.removeEventListener('scroll', publish);
      });
    });
  }
}

/**
 * A group of the page action bar's controls, `[uiPageActions]`
 * (≙ `ToolbarItemGroup`): an element of the caller's own that lays a run of
 * the bar's controls out itself — the total beside the booking's confirm,
 * the time pick above its row. What it holds stands where the bar's
 * controls stand (`floatingBar`), not where the caller wrote it, which is
 * where DI would put it (it follows the declaration:
 * docs/designs/contextual-styling.md § 3.5), so its primary takes the bar's
 * primary look. And the bar's slot contract reaches into it: its own
 * `uiPrimaryAction` child docks trailing and keeps its label whole
 * (page-action-bar.css), as a primary of the bar's own does. Import it
 * beside `UiPageActionBar` wherever a template fills the group.
 *
 * @uiPartOf ui-page-action-bar
 * @uiPurpose Holds a run of the bar's controls in a layout of the caller's
 *   own, standing them in the bar and docking its primary trailing.
 */
@Directive({
  selector: '[uiPageActions]',
  providers: [provideUiEnvironmentModifier(UiPageActions)],
  host: { class: 'ui-page-actions' },
})
export class UiPageActions implements UiEnvironmentModifier {
  readonly environmentValues = computed<Partial<UiEnvironment>>(() => ({
    context: 'floatingBar',
  }));
}
