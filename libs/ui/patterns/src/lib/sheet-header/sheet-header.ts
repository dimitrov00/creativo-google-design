import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  provideUiEnvironment,
  uiEnvironment,
  UI_CONTROL_BACKDROP_FROSTED,
  uiControlBackdrop,
  type UiEnvironmentSource,
} from '@creativo/ui/environment';
import { nearestScroller } from '@creativo/ui/layout';

/**
 * DOM form of the large-title sentinel marker (the HTML parser lowercases
 * template attributes: `uiSheetLargeTitle` → `uisheetlargetitle`).
 */
const LARGE_TITLE_SELECTOR = '[uisheetlargetitle]';

/**
 * ≙ SwiftUI `Visibility`, as the bar's modifiers take it: `automatic`
 * leaves the part to the bar, `hidden` takes it away.
 */
export type UiSheetHeaderVisibility = 'automatic' | 'hidden';

/**
 * ≙ SwiftUI `.navigationBarTitleDisplayMode(_:)`: `automatic` keeps the
 * compact title out until the large title in the content scrolls under the
 * bar; `inline` shows it from rest.
 */
export type UiSheetHeaderTitleDisplayMode = 'automatic' | 'inline';

/**
 * Sheet header — the grabber pill + scroll-collapsing centered title +
 * trailing actions bar every sheet shares (UINavigationBar large-title
 * collapse; SwiftUI parity: a large title with
 * `.navigationBarTitleDisplayMode(.inline)` on a sheet). Extracted from the
 * landing's cr-modal-sheet so the geometry (52px `--control-size-large`
 * bar, sticky at `--sys-layer-header`) exists ONCE in the DS.
 *
 * At rest the bar is TRANSPARENT chrome: no fill, no hairline, compact
 * title hidden — the in-content large title carries the identity. Only
 * when that large title scrolls under the bar does the header "land":
 * compact title fades/rises in, surface fill + hairline appear.
 *
 * Markup contract (attribute-marked slots, both optional):
 * ```html
 * <ui-sheet-header>
 *   <div uiTitle>{{ compactTitle }}</div>
 *   <button uiTrailing uiButton …>…</button>
 * </ui-sheet-header>
 * ```
 * Collapse is FIRST-CLASS — mechanisms, in priority order:
 * 1. `uiCollapsed` input: when the owner passes a boolean it wins outright
 *    (for owners that already track the crossing themselves).
 * 2. Sentinel observation (the default — every sheet gets it for free):
 *    the consumer labels its in-content large title with the
 *    `uiSheetLargeTitle` attribute. The header finds its nearest
 *    scroll-container ancestor and watches the sentinel with an
 *    IntersectionObserver whose top rootMargin subtracts the bar height —
 *    "slid under the bar", not "left the scroller box", is the crossing
 *    (same geometry the locations sheet pioneered). A MutationObserver
 *    re-resolves the sentinel when the sheet swaps its content subtree
 *    (`@if (active…)` per open). With NO labelled sentinel the header
 *    falls back to collapsing whenever the scroller is scrolled at all
 *    (an inline-title bar shows its chrome as soon as content runs
 *    underneath it).
 * 3. Scroll-linked CSS (progressive enhancement): `uiSheetLargeTitle` also
 *    names the sentinel's view-timeline `--ui-sheet-headline` (consumers
 *    may equally name it via their own CSS), and in browsers with
 *    scroll-driven animations the compact title + chrome bind per-frame to
 *    the large title's exit instead of the binary flip. The timeline is
 *    inset by the chrome's height, so it starts at the BAR's bottom — the
 *    same edge this observer's rootMargin measures — and it drives a
 *    cross-fade: the large title leaves over the first half of its exit,
 *    the compact one arrives over the second, never two names at once.
 *    The timeline's SCOPE is the owner's: whoever composes the header and
 *    the content declares `timeline-scope: --ui-sheet-headline` on its own
 *    element that holds both (`ui-modal-sheet` on its scroller; a page on
 *    the element that holds the header and its large title).
 *
 * The bar's own modifiers, written by its owner as SwiftUI writes them on
 * a presentation or a navigation bar:
 * - `uiTitleDisplayMode="inline"` (≙ `.navigationBarTitleDisplayMode(.inline)`)
 *   shows the compact title from rest.
 * - `uiBackgroundVisibility="hidden"` (≙ `.toolbarBackgroundVisibility(.hidden,
 *   for: .navigationBar)`) never paints the landed fill and hairline: an
 *   owner whose own scroll edge effect is the bar's ground (the modal
 *   sheet's chrome fade) says so.
 * - `uiDragIndicator="hidden"` (≙ `.presentationDragIndicator(.hidden)`)
 *   hides the grabber: a full-screen cover, which cannot be dragged.
 * - `uiToolbarVisibility="hidden"` (≙ `.toolbarVisibility(.hidden, for:
 *   .navigationBar)`) takes the bar's row away at every width, slots and
 *   all, and keeps the grabber, which is the presentation's: where the
 *   grabber shows (the drag media) the bar is only as tall as the grabber's
 *   band; where none shows (wider, on a page, or with `uiDragIndicator`
 *   hidden) nothing of the bar is drawn. For a sheet that names itself in
 *   its first row of content and carries its own dismiss there.
 *
 * The grabber is presentation only (shown inside UiSheetBehavior's default
 * drag media, max-width 760px); the OWNER wires drag-to-dismiss pointer
 * events to the behavior.
 *
 * ON A PAGE (2026-11-09; owner: "reuse — don't hand-roll it"): with no
 * scrolling ancestor the document is the scroller. The header then watches
 * its sentinel against the viewport (window scroll), marks itself
 * `data-page` — no grabber, no drag, the page scrolls under it — and lands
 * with the house fade keyed to the page background (sheet-header.css), the
 * same chrome the modal sheet gives it, never a slab. The sentinel is
 * looked up in the header's own parent, the page it heads, and the page
 * declares `timeline-scope: --ui-sheet-headline` on that element, which
 * holds the header and its large title.
 *
 * A screen that KNOWS it is a page says so with `uiPage` (2026-11-10): the
 * detection above waits a frame past the first render (it reads computed
 * styles, which a sheet's open must not pay for), and until it ran the
 * page painted a sheet's bar — grabber shown, compact title in — for a
 * frame or two. `uiPage` stamps `data-page` on the first render.
 *
 * WHERE ITS CONTENT STANDS (docs/designs/contextual-styling.md § 4): the
 * header gives what is projected into its slots `topBar`, on the sheet's
 * surface at rest and on its material once the bar has landed. On a page the
 * landed chrome is the page's own ground (the fade), so the surface stays;
 * the page scrolls under the bar instead, so the header writes the frosted
 * `--ui-control-backdrop` for its controls (control-backdrop.ts,
 * `@creativo/ui/environment`) from the same signal it stamps as
 * `data-ui-provides`.
 *
 * WHAT A PAGE READS OFF ITS BAR (2026-12-16):
 * - `--ui-sheet-header-clearance` (on `:root`, as the dock publishes its
 *   own): how far below the top of the screen something the page pins with
 *   `position: sticky` stands, so the bar never covers it and its fade never
 *   washes it — the bar's standing height plus the fade's 3rem, the same
 *   whether the bar has landed or not (≙ the top safe-area inset a
 *   navigation bar adds, which a pinned view sits below).
 * - Wherever the compact title shows — landed, or from rest on an inline
 *   bar — it stands on the screen's centre: the two sides are equal and
 *   floored at zero (≙ UINavigationBar centring an inline title whatever
 *   its items weigh), so an item too wide for its side then is the page's
 *   to drop.
 * - `(uiLandedChange)` says when the bar lands (`true`) and when it rests
 *   again (`false`), so the page can take an item out of the bar once its
 *   large title is under it — the chart switch, whose chart has scrolled
 *   away (≙ a `ToolbarItem` a view removes on its own state). It reports;
 *   it is not the other half of `uiCollapsed`.
 *
 * @uiPurpose The top bar of a sheet or a page: the grabber, a compact
 *   title that lands when the large title scrolls under it, and trailing
 *   actions.
 * @uiSwiftUI a navigation bar whose large title collapses to
 *   `.navigationBarTitleDisplayMode(.inline)` on scroll
 * @uiAliases navigation bar, app bar, top bar, sheet header, collapsing
 *   title, grabber
 * @uiNotThis The large title in the content, with the lines under it, is
 *   `ui-sheet-headline`; a plain bar of controls is `ui-toolbar`.
 * @uiSlot [uiLeading] A control at the bar's leading edge: a back button.
 * @uiSlot [uiTitle] The compact title, centred in the bar, which lands when the large title scrolls under it.
 * @uiSlot [uiTrailing] The actions at the bar's trailing edge: a close control.
 * @uiState data-collapsed The bar has landed: the large title is under it, the compact title shows and the landed chrome is drawn; on a page the title stands on the screen's centre, as an inline title does from rest.
 * @uiCssVar --ui-sheet-header-clearance The room a page leaves above what it pins under its bar (`inset-block-start` of a sticky aside): the bar's standing height and its fade, in every state. Published on `:root`.
 */
@Component({
  selector: 'ui-sheet-header',
  template: `
    <span class="ui-sheet-header__grabber" aria-hidden="true"></span>
    <ng-content select="[uiLeading]" />
    <ng-content select="[uiTitle]" />
    <ng-content select="[uiTrailing]" />
  `,
  styleUrl: './sheet-header.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiSheetHeader)],
  host: {
    class: 'ui-sheet-header',
    '[attr.data-ui-provides]': 'environment().context',
    '[style.--ui-control-backdrop]': 'controlBackdrop()',
    '[attr.data-collapsed]': "collapsed() ? '' : null",
    '[attr.data-page]': "onPage() ? '' : null",
    '[attr.data-title-display-mode]':
      "uiTitleDisplayMode() === 'inline' ? 'inline' : null",
    '[attr.data-background-visibility]':
      "uiBackgroundVisibility() === 'hidden' ? 'hidden' : null",
    '[attr.data-drag-indicator]':
      "uiDragIndicator() === 'hidden' ? 'hidden' : null",
    '[attr.data-toolbar-visibility]':
      "uiToolbarVisibility() === 'hidden' ? 'hidden' : null",
  },
})
export class UiSheetHeader implements UiEnvironmentSource {
  /**
   * Owner-driven collapse override. Leave unset (`undefined`) to use the
   * built-in sentinel observation; pass a boolean to drive the collapsed
   * state entirely from the owner's own scroll tracking.
   */
  readonly uiCollapsed = input<boolean | undefined>(undefined);

  /**
   * The header heads a page the document scrolls — declared, so the page
   * chrome is there on the first frame rather than once detection ran.
   */
  readonly uiPage = input(false, { transform: booleanAttribute });

  /**
   * ≙ `.navigationBarTitleDisplayMode(_:)`: `inline` shows the compact
   * title from rest, for a bar with no large title under it; `automatic`
   * lands it when the large title scrolls under the bar.
   */
  readonly uiTitleDisplayMode =
    input<UiSheetHeaderTitleDisplayMode>('automatic');

  /**
   * ≙ `.toolbarBackgroundVisibility(_:for: .navigationBar)`: `hidden`
   * never paints the landed fill and hairline, for an owner whose own
   * scroll edge effect is the bar's ground.
   */
  readonly uiBackgroundVisibility = input<UiSheetHeaderVisibility>('automatic');

  /**
   * ≙ `.presentationDragIndicator(_:)`: `hidden` takes the grabber away,
   * for a presentation that cannot be dragged (a full-screen cover).
   */
  readonly uiDragIndicator = input<UiSheetHeaderVisibility>('automatic');

  /**
   * ≙ `.toolbarVisibility(_:for: .navigationBar)`: `hidden` takes the
   * bar's row away at every width and draws none of its slots. It keeps
   * the grabber, so in the drag media the bar is only as tall as the
   * grabber's band; where no grabber shows, nothing of the bar is drawn.
   */
  readonly uiToolbarVisibility = input<UiSheetHeaderVisibility>('automatic');

  /**
   * The bar has landed (`true`: the large title is under it) or rests again
   * (`false`). Emitted on each change, never for the resting first state, so
   * a page can drop an item once landed (≙ removing a `ToolbarItem` on the
   * view's own state). A report, not the other half of `uiCollapsed`: a page
   * that drives the bar itself already knows.
   */
  readonly uiLandedChange = output<boolean>();

  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  private readonly observedCollapsed = signal(false);
  /** No scrolling ancestor was found: a page the document scrolls. */
  private readonly detectedPage = signal(false);
  protected readonly onPage = computed(
    () => this.uiPage() || this.detectedPage(),
  );
  /**
   * The bar has landed: the large title is under it (or the owner said so
   * with `uiCollapsed`). An owner that draws the bar's ground itself reads
   * it to land that ground with the bar.
   */
  readonly collapsed = computed(
    () => this.uiCollapsed() ?? this.observedCollapsed(),
  );

  /** What the bar gives its slots: the top bar, on its surface at rest and
   *  on its material once landed in a sheet. */
  readonly environment = uiEnvironment(() => ({
    context: 'topBar',
    backdrop: this.collapsed() && !this.onPage() ? 'material' : 'surface',
    backgroundProminence: 'standard',
  }));

  /** The CSS channel, from the same signal: a page scrolls under its header. */
  protected readonly controlBackdrop = computed(() =>
    this.onPage()
      ? UI_CONTROL_BACKDROP_FROSTED
      : uiControlBackdrop(this.environment()),
  );

  private scroller: HTMLElement | null = null;
  private sentinel: Element | null = null;
  private intersectionObserver: IntersectionObserver | undefined;
  private destroyed = false;

  /** No-sentinel fallback: any scroll means content runs under the bar. */
  private readonly onScrollerScroll = (): void => {
    if (this.sentinel) return;
    if (this.scroller) {
      this.observedCollapsed.set(this.scroller.scrollTop > 0);
    } else if (this.onPage()) {
      this.observedCollapsed.set(window.scrollY > 0);
    }
  };

  constructor() {
    // The landing, reported on each change (never the resting first state).
    let landed = false;
    effect(() => {
      const now = this.collapsed();
      if (now === landed) return;
      landed = now;
      untracked(() => this.uiLandedChange.emit(now));
    });
    // afterNextRender is browser-only, so no PLATFORM_ID guard is needed;
    // projected content (including the sentinel) exists by then. One frame
    // later still (2026-11-07): `nearestScroller` reads computed styles, and
    // in the render that inserts a sheet that read forced the browser to
    // style the whole sheet on the spot (≈12 ms of a block sheet's open at
    // 1×). After the first frame is drawn the styles are already known, and
    // nothing has scrolled yet for the bar to answer.
    afterNextRender(() => requestAnimationFrame(() => this.observe()));
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.intersectionObserver?.disconnect();
      this.scroller?.removeEventListener('scroll', this.onScrollerScroll);
      if (this.onPage()) {
        window.removeEventListener('scroll', this.onScrollerScroll);
      }
    });
  }

  private observe(): void {
    // Closed within its first frame: nothing to collapse against.
    if (this.destroyed) return;
    // Same availability guard as uiReveal: jsdom/older engines have no
    // IntersectionObserver — the header then keeps its resting chrome
    // (owners can still drive `uiCollapsed`).
    if (typeof IntersectionObserver === 'undefined') return;
    // The sheet's own scroller: the nearest ancestor that actually
    // scrolls. One walk, shared with the visits browser (ui/layout).
    const scroller = nearestScroller(this.elementRef.nativeElement);
    // No scrolling ancestor: a page, scrolled by the document.
    if (!scroller) this.detectedPage.set(true);
    this.scroller = scroller;

    this.syncSentinel();
    (scroller ?? window).addEventListener('scroll', this.onScrollerScroll, {
      passive: true,
    });

    // Detail sheets typically swap their content subtree per open
    // (`@if (activeLocation())` …) — re-resolve the sentinel whenever the
    // scroller's contents change so observation survives the swap.
    const scope = this.scope();
    if (typeof MutationObserver !== 'undefined' && scope !== null) {
      const mutations = new MutationObserver(() => this.syncSentinel());
      mutations.observe(scope, { childList: true, subtree: true });
      this.destroyRef.onDestroy(() => mutations.disconnect());
    }
  }

  /** Where the sentinel lives: the scroller, or on a page the header's parent. */
  private scope(): Element | null {
    return this.scroller ?? this.elementRef.nativeElement.parentElement;
  }

  private syncSentinel(): void {
    const scope = this.scope();
    if (!scope) return;
    const sentinel = scope.querySelector(LARGE_TITLE_SELECTOR);
    if (sentinel === this.sentinel) return;

    this.intersectionObserver?.disconnect();
    this.intersectionObserver = undefined;
    this.sentinel = sentinel;
    if (!sentinel) {
      this.onScrollerScroll();
      return;
    }

    // The sticky bar is dead viewing area at the top of the scroller —
    // subtract it via rootMargin so the crossing is "slid under the bar".
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const exitedAbove =
            !entry.isIntersecting &&
            entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0);
          this.observedCollapsed.set(exitedAbove);
        }
      },
      {
        // A page's root is the viewport (`null`).
        root: this.scroller,
        rootMargin: `-${this.elementRef.nativeElement.offsetHeight}px 0px 0px 0px`,
        threshold: 0,
      },
    );
    observer.observe(sentinel);
    this.intersectionObserver = observer;
  }
}
