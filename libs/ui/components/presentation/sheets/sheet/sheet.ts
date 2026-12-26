import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  PLATFORM_ID,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { UiSheetBehavior } from './sheet-behavior';
import { UiSheetPresentations } from './sheet-presentations';

/**
 * The mark a sheet's surface carries while another sheet is up OVER it
 * (the sheet's own {@link UiSheet.covered}, bound on its own surface): the
 * surface publishes `--ui-sheet-covered: 1`, so the bars standing in it
 * sink out of the way (sheet-action-bar.css), and an owner that composes
 * the sheet can step its content back (ui-modal-sheet), the way the first
 * sheet steps back behind a second on iOS.
 */
export const UI_SHEET_STACKED_ATTRIBUTE = 'data-ui-sheet-stacked';

const SURFACE_SELECTOR = '.ui-sheet__surface';

/**
 * Every live sheet by its host element: how a sheet stacked on another
 * finds the sheet it covers. Filled in the constructor, where the host is
 * already known, so a stacked sheet that opens on its first render still
 * finds a sheet constructed after it (content projected into a composing
 * owner is built before the owner's own inner sheet).
 */
const SHEETS = new WeakMap<Element, UiSheet>();

export type UiSheetPlacement = 'bottom' | 'center' | 'end';
/**
 * ≙ SwiftUI `.presentationSizing(_:)`: `automatic` (the drawer measure),
 * the wide `.page` set-piece, or `.fitted`, a surface that hugs its
 * content. Like SwiftUI's, it shapes the regular-width presentation: at
 * compact width the bottom card spans the screen whatever the sizing (≙ an
 * iPhone sheet, edge to edge), while the centred dialog and the trailing
 * drawer hug their content at every width when `fitted`.
 */
export type UiSheetPresentationSizing = 'automatic' | 'page' | 'fitted';
/**
 * ≙ SwiftUI `.presentationBackground(_:)`: `automatic` draws the sheet's
 * surface; `clear` draws none, so the content is the card.
 */
export type UiSheetPresentationBackground = 'automatic' | 'clear';

/**
 * How a bar that docks in a sheet's BODY tells the sheet it is there
 * (≙ a bottom-bar toolbar item: a preference the content declares and the
 * container lays out at its floor). A bar rendered inside a body component
 * cannot be projected into the sheet's own slots, and only DI reaches it,
 * so the sheet's owner provides this token and the bar calls `dockBar()`
 * while it lives; the function it gets back takes it off again.
 */
export type UiSheetDock = {
  readonly dockBar: () => () => void;
};

/** Provided by a sheet whose body can dock a bar (`ui-modal-sheet`). */
export const UI_SHEET_DOCK = new InjectionToken<UiSheetDock>('UI_SHEET_DOCK');

/**
 * Headless modal/drawer surface — bottom sheet on mobile, side drawer/dialog
 * on desktop. The modal behavior contract (body scroll lock, focus
 * capture/trap/restore, Escape + backdrop dismissal) comes from the shared
 * {@link UiSheetBehavior} host directive; dismissal is only *requested* —
 * `uiOnDismiss` fires and the owner flips `uiIsPresented` itself.
 *
 * STACKED (2026-09-17): a sheet declared INSIDE another sheet's surface —
 * a card over the visit editor, the country picker over a form sheet —
 * presents in the TOP LAYER (a manual popover), so the surface it sits in,
 * transformed and scrolling, can neither contain nor clip it, and it rises
 * over the whole viewport like a second sheet. While it is up the sheet
 * beneath is {@link UiSheet.covered}: each stacked sheet says so once, and
 * the sheet beneath marks its own surface {@link UI_SHEET_STACKED_ATTRIBUTE}
 * and publishes `--ui-sheet-covered` (1 while covered, else 0) there, for
 * what stands in it to step aside. The body's scroll lock is left to that
 * surface's own sheet. Where popovers do not exist the sheet stays in
 * place, held inside the surface by its transform — still over the
 * content, just not over the chrome.
 *
 * ITS OWN PARTS: the closed sheet is `visibility: hidden` once its fade
 * has ended, so nothing in it stays in the tab order or a reader's path
 * (≙ a dismissed `.sheet` leaving the hierarchy); the surface follows the
 * finger during drag-to-dismiss (`--ui-sheet-drag-y`, written by
 * {@link UiSheetBehavior}; each host starts it at 0, so a stacked sheet
 * never inherits the outer one's) and drops its transition while the drag
 * is stamped `data-dragging`; the bottom card is centred at every width.
 * Its presentation modifiers (dragging, `fitted`, `clear`) reach only its
 * own surface, never one of a sheet stacked inside it.
 *
 * WHAT IT SAYS TO WHAT FLOATS OVER IT: while it is up at the bottom
 * placement it says so to {@link UiSheetPresentations}, the app's one
 * record, so an overlay over every presentation (the toast) knows a sheet
 * from the page without reading this host's stamps.
 *
 * WHAT THE SURFACE PUBLISHES, inherited by what stands in it:
 * `--ui-sheet-inset`, the one inline gutter of the sheet's body, its header
 * and its bars (declared on the host, the comfortable space; an owner with
 * a fluid gutter sets it on the host it composes, as `ui-modal-sheet`
 * does); `--ui-action-bar-scrim`, the ground a bottom bar's fade rises
 * from (the surface colour); `--ui-sheet-covered`, above.
 *
 * @uiPurpose The low-level modal surface: a bottom sheet on phones and a side
 *   drawer or dialog on desktop, with no chrome of its own.
 * @uiSwiftUI `.sheet(isPresented:onDismiss:content:)`
 * @uiAliases sheet, modal, dialog, drawer, bottom sheet, popup
 * @uiNotThis Features normally present `ui-modal-sheet` (a form) or
 *   `ui-detail-sheet` (a record); a yes/no question is `ui-alert`.
 */
@Component({
  selector: 'ui-sheet',
  template: `<div
    class="ui-sheet__surface"
    tabindex="-1"
    [attr.data-ui-sheet-stacked]="covered() ? '' : null"
  >
    <ng-content />
  </div>`,
  styleUrl: './sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [
    { directive: UiSheetBehavior, outputs: ['uiSheetDismissed: uiOnDismiss'] },
  ],
  host: {
    class: 'ui-sheet',
    role: 'dialog',
    '[attr.data-presented]': "uiIsPresented() ? '' : null",
    '[attr.data-placement]': 'uiPlacement()',
    '[attr.data-presentation-sizing]': 'uiPresentationSizing()',
    '[attr.data-presentation-background]':
      "uiPresentationBackground() === 'clear' ? 'clear' : null",
    '[attr.data-full-screen]': "uiFullScreen() ? '' : null",
    // A finger is dragging the surface: it tracks 1:1, no transition.
    '[attr.data-dragging]': "behavior.dragging() ? '' : null",
    '[attr.aria-modal]': 'uiIsPresented() || null',
    '[attr.data-stacked]': "stacked() ? '' : null",
    '[attr.popover]': "stacked() ? 'manual' : null",
    // The host IS the scrim — a direct press on it (not on the surface)
    // requests dismissal; Escape/Tab handling delegates to the behavior.
    '(pointerdown)': 'behavior.onBackdropPointerDown($event)',
    '(pointerup)': 'behavior.onBackdropPointerUp($event)',
    '(keydown)': 'behavior.onKeydown($event)',
  },
})
export class UiSheet {
  protected readonly behavior = inject(UiSheetBehavior);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly presentations = inject(UiSheetPresentations);

  /** The surface this sheet is declared inside, once the tree is built; none for a sheet of the page's own. */
  private parentSurface: HTMLElement | null = null;
  /** Declared inside another sheet's surface: presents in the top layer, over it. */
  protected readonly stacked = signal(false);
  private lowering: ReturnType<typeof setTimeout> | null = null;
  /** The sheets stacked on this one that are up now, each counted once. */
  private readonly coverers = signal<ReadonlySet<UiSheet>>(new Set());
  /**
   * A sheet stacked on this one is up. The sheet marks its own surface with
   * it; an owner that composes the sheet reads it to step its own content
   * back.
   */
  readonly covered = computed(() => this.coverers().size > 0);

  readonly uiIsPresented = input(false);
  readonly uiPlacement = input<UiSheetPlacement>('bottom');
  /**
   * ≙ SwiftUI `.presentationSizing(_:)`: `automatic` keeps the drawer
   * measure, `page` the wide set-piece, `fitted` hugs the content — at
   * regular width for the bottom card, which spans a compact screen as an
   * iPhone sheet does. This sheet's alone: a sheet stacked inside keeps
   * its own sizing.
   */
  readonly uiPresentationSizing = input<UiSheetPresentationSizing>('automatic');
  /**
   * ≙ SwiftUI `.presentationBackground(.clear)`: `clear` draws no surface —
   * no fill and no shadow — so the content is the card (a lightbox's
   * photo). With nothing drawn it also gives up the surface's padding (the
   * design system's own choice, not SwiftUI's): an invisible band round the
   * content would only take taps that should dismiss. This sheet's alone: a
   * sheet stacked inside draws its own surface.
   */
  readonly uiPresentationBackground =
    input<UiSheetPresentationBackground>('automatic');
  /**
   * ≙ SwiftUI `.fullScreenCover`: the surface IS the screen — no scrim, no
   * rounding, no shadow, no entrance of its own (an owner that animates the
   * presentation does it, e.g. with a view transition), and no padding: the
   * content owns its edges and the safe areas.
   */
  readonly uiFullScreen = input(false);
  /**
   * The owner is playing its exit transition — forwarded to the behavior's
   * `closing` signal so the modal environment (scroll lock, `inert`, focus
   * restore) stays active until the close animation actually finishes.
   */
  readonly uiClosing = input(false);

  constructor() {
    this.behavior.connect({
      open: this.uiIsPresented,
      closing: this.uiClosing,
      dialogSelector: SURFACE_SELECTOR,
      // Focus lands on the surface itself (tabindex="-1"), not the first
      // control — keyboard users are inside the dialog (Escape and the Tab
      // trap work) without a visible ring on the close button at every
      // open (owner call 2026-07-23: no control autofocus).
      initialFocusSelector: SURFACE_SELECTOR,
      // A stacked sheet leaves the body's lock to the sheet it sits in.
      lockScroll: () => !this.stacked(),
    });

    if (!isPlatformBrowser(this.platformId)) return;
    SHEETS.set(this.host.nativeElement, this);
    // Where the sheet is declared is known only once the tree is built:
    // content projected into another sheet lands in its surface after this
    // constructor runs.
    afterNextRender(() => {
      this.parentSurface =
        this.host.nativeElement.parentElement?.closest<HTMLElement>(
          SURFACE_SELECTOR,
        ) ?? null;
      this.stacked.set(this.parentSurface !== null);
    });
    // Up at the bottom placement, it says so to what floats over every
    // presentation (the toast), which never reads this host's stamps.
    effect(() => {
      const up = this.uiIsPresented() && this.uiPlacement() === 'bottom';
      untracked(() => this.presentations.mark(this, up));
    });
    effect(() => {
      const open = this.uiIsPresented();
      const closing = this.uiClosing();
      if (!this.stacked()) return;
      untracked(() => {
        if (open) this.raise();
        else if (!closing) this.lower();
      });
    });
    this.destroyRef.onDestroy(() => {
      this.presentations.mark(this, false);
      this.coveredSheet()?.setCovered(this, false);
      SHEETS.delete(this.host.nativeElement);
      if (this.lowering !== null) clearTimeout(this.lowering);
      this.hide();
    });
  }

  /** The sheet this one is stacked on: the owner of the surface it stands in. */
  private coveredSheet(): UiSheet | null {
    const host = this.parentSurface?.parentElement;
    return host ? (SHEETS.get(host) ?? null) : null;
  }

  /**
   * A sheet stacked on this one is up (`true`) or has gone (`false`). Each
   * says so for itself, so a sheet that says it twice — re-presented during
   * its own exit — still counts once, and one that never rose takes nothing
   * away.
   */
  private setCovered(sheet: UiSheet, on: boolean): void {
    const now = this.coverers();
    if (now.has(sheet) === on) return;
    const next = new Set(now);
    if (on) next.add(sheet);
    else next.delete(sheet);
    this.coverers.set(next);
  }

  /** Up: the sheet beneath steps back, and this one takes the top layer. */
  private raise(): void {
    this.coveredSheet()?.setCovered(this, true);
    if (this.lowering !== null) {
      clearTimeout(this.lowering);
      this.lowering = null;
    }
    const host = this.host.nativeElement;
    if (typeof host.showPopover !== 'function') return;
    // A sheet that opens on its first render rises in the same pass that
    // finds it stacked, before its host binding writes `popover`; it says
    // so here, the value the binding then keeps.
    if (host.getAttribute('popover') !== 'manual') {
      host.setAttribute('popover', 'manual');
    }
    if (!host.matches(':popover-open')) host.showPopover();
  }

  /**
   * Down: the sheet beneath comes forward at once, and this one leaves the
   * top layer once its exit transition is over — read off the surface's
   * own `transitionend`, with the motion token as the fallback clock, so
   * the slide down plays out where it started.
   */
  private lower(): void {
    this.coveredSheet()?.setCovered(this, false);
    const host = this.host.nativeElement;
    if (
      typeof host.hidePopover !== 'function' ||
      !host.matches(':popover-open')
    ) {
      return;
    }
    const surface = host.querySelector<HTMLElement>(SURFACE_SELECTOR);
    const done = () => {
      surface?.removeEventListener('transitionend', onEnd);
      if (this.lowering !== null) clearTimeout(this.lowering);
      this.lowering = null;
      // Re-presented meanwhile: it stays up.
      if (this.uiIsPresented() || this.uiClosing()) return;
      this.hide();
    };
    const onEnd = (event: TransitionEvent) => {
      if (event.target !== surface) return;
      if (
        event.propertyName !== 'transform' &&
        event.propertyName !== 'opacity'
      )
        return;
      done();
    };
    surface?.addEventListener('transitionend', onEnd);
    const view = this.host.nativeElement.ownerDocument.defaultView;
    const ms = parseFloat(
      view
        ?.getComputedStyle(host)
        .getPropertyValue('--sys-motion-spring-smooth-duration') || '740',
    );
    this.lowering = setTimeout(done, (Number.isFinite(ms) ? ms : 740) + 50);
  }

  private hide(): void {
    const host = this.host.nativeElement;
    if (
      typeof host.hidePopover === 'function' &&
      host.matches(':popover-open')
    ) {
      host.hidePopover();
    }
  }
}
