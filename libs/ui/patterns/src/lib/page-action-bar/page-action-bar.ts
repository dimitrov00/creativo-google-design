import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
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
  uiEnvironment,
  type UiEnvironmentSource,
} from '@creativo/ui/environment';
import { uiControlBackdrop } from '../floating-chrome/control-backdrop';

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
 * - **Primary → trailing.** The caller marks the one primary `uiPrimary`
 *   (≙ `.primaryAction`; meaning stays with the caller,
 *   docs/designs/contextual-styling.md § 4). Until every button takes its
 *   look from the bar (contextual styling, Phase 3) the bar still also
 *   docks a child by its look: the `uiSpread` geometry (`data-spread`) or
 *   the prominent variant. The primary hugs its intrinsic width and docks to the trailing
 *   (thumb-side) edge at EVERY viewport — SwiftUI bottom-bar trailing
 *   placement; no full-width spread (owner ruling 2026-07-25).
 * - **Everything else → leading**, intrinsic box, projection order.
 * - **`uiFill` → the room between.** One child marked `uiFill` takes the
 *   row's free space between the leading controls and the primary — iOS 26
 *   Mail's bottom bar, whose search field sits between the filter and
 *   compose. It may shrink to nothing before a control does.
 *
 * ### Where its content stands
 * The bar gives its controls `floatingBar` (stamped as `data-ui-provides`)
 * and, from the same signal, the frosted `--ui-control-backdrop` its
 * translucent controls read (modifiers.css, «Floating chrome»): content
 * scrolls under it. What is behind them is inherited: the bar is chromeless.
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
 * <ui-page-action-bar>
 *   <button uiButton uiButtonStyle="borderedProminent" uiControlSize="large">
 *     Continue
 *   </button>
 * </ui-page-action-bar>
 * ```
 *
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
