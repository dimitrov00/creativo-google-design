import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChildren,
  DestroyRef,
  Directive,
  effect,
  inject,
  input,
  output,
  PLATFORM_ID,
  ElementRef,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { UiButton, UiPageActionBar } from '@creativo/ui/menus-and-actions';
import {
  provideUiEnvironment,
  provideUiEnvironmentModifier,
  uiEnvironment,
  type UiEnvironment,
  type UiEnvironmentModifier,
  type UiEnvironmentSource,
  UiMaterialDirective,
} from '@creativo/ui/foundations';
import { UiLabel } from '@creativo/ui/layout-and-organization';
import {
  UI_SHEET_DOCK,
  UI_SHEET_STACKED_ATTRIBUTE,
  UiSheet,
  type UiSheetDock,
  type UiSheetPresentationSizing,
} from '../sheet/sheet';
import type {
  UiSheetBehavior,
  UiSheetScrollEvent,
} from '../sheet/sheet-behavior';

import { UiSheetHeader } from '../sheet-header/sheet-header';

/** Kept as the landing-facing name; the shape now lives in the DS layer. */
export type ModalSheetScrollEvent = UiSheetScrollEvent;

/**
 * The modal sheet every consumer shares: the DS sheet primitives (`ui-sheet`,
 * `ui-sheet-header`) behind one landing-facing API.
 *
 * A sheet whose open, measured by the design check with the CPU slowed 4×
 * on a production build, shows an animation frame over 50 ms builds in
 * stages. The tap's frame builds the chrome and the dock; the first screen
 * comes two frames later, and the rows under the dock two frames after
 * that, so the slide starts at once and stays on the compositor. The stage
 * only climbs, and the sheet is the fixed-height kind, not fitted.
 *
 * The helpers are `SHEET_STAGED` and `climbStages`, in
 * `libs/features/staff-calendar/src/lib/staged-render.ts`. No entry point
 * of that library exports them, and a design-system element cannot import a
 * feature, so today only the staff dashboard stages a sheet. They move to
 * `libs/ui/components/layout-and-organization` when a second feature needs staging
 * (`docs/designs/staff-analytics.md`, its «Performance» bullet: the
 * analytics screen, if its open misses the frame budget).
 *
 * WHERE ITS CONTENT STANDS (docs/designs/contextual-styling.md § 3.5, § 4):
 * the sheet's body is `content` again, on the sheet's surface, whatever the
 * sheet was declared inside (a row, a card), and its sections speak at the
 * `standard` header prominence; it stamps that as `data-ui-provides`. Its
 * header gives its own slots `topBar`. DI follows the declaration, so what a
 * consumer projects into `[sheet-leading]` would stand in the body; the slot
 * marker `UiSheetLeading` (import it beside the sheet) stands it in the
 * header instead.
 *
 * WHAT IT HEARS FROM ITS BODY. A body whose list pins its section heads
 * under the bar writes `data-sheet-fade="tight"` on its host (≙
 * `.scrollEdgeEffectStyle(.hard, for: .top)`): the chrome's fade then
 * stays inside the bar, so the pinned head stays crisp. A bar that docks in
 * the body (`ui-sheet-action-bar` anchored to the scroll) registers through
 * `UI_SHEET_DOCK`, and a `ui-page-action-bar` projected as the sheet's own
 * direct child docks too: the scroller becomes a column, so the bar floors
 * itself on a short page.
 *
 * WHAT IT TELLS ITS BODY. The sticky chrome's height
 * (`--modal-sheet-chrome-height`) and whether its bar has landed
 * (`--ui-sheet-bar-landed`: 1 once the compact title is in, else 0), both
 * on the scroller, so a hero head can fold its face where no scroll-linked
 * timeline runs.
 *
 * @uiPurpose The modal sheet shell: a surface that rises over the page with a
 *   grabber, a collapsing title and a close control, around content the
 *   consumer projects.
 * @uiSwiftUI `.sheet` with `.presentationSizing(_:)`
 * @uiAliases modal, dialog, bottom sheet, drawer, popup, overlay
 * @uiNotThis A yes/no question is `ui-alert`; the fixed read-and-act layout is
 *   `ui-detail-sheet`; a sheet that rests at heights is `ui-detent-sheet`.
 * @uiSlot [sheet-leading] A control at the bar's leading edge, opposite the close control: a back button. Not drawn with `bareHeader`.
 * @uiSlot [sheet-title] The compact title in the bar, which lands when the large title scrolls under it. Not drawn with `bareHeader`.
 * @uiSlot [sheet-accessory] A band pinned under the bar, in the same sticky chrome: a search field, or a bare sheet's first row with its dismiss control.
 * @uiSlot default The sheet's scrolling body.
 * @uiSlot [sheet-overlay] What floats over the body, outside the scroller: a docked `ui-sheet-action-bar`.
 */
@Component({
  selector: 'ui-modal-sheet',
  imports: [UiButton, UiLabel, UiMaterialDirective, UiSheet, UiSheetHeader],
  templateUrl: './modal-sheet.html',
  styleUrl: './modal-sheet.css',
  // Internals converged on the DS sheet primitives: ui-sheet hosts the
  // shared UiSheetBehavior (body scroll lock, focus trap/restore, Escape +
  // backdrop dismissal, drag-to-dismiss) and ui-sheet-header owns the
  // grabber/collapsing-title/close geometry — this component keeps only
  // the landing-facing `ui-modal-sheet` API (promoted from the landing's cr-modal-sheet — one modal sheet for every consumer: landing set-pieces, the phone-field country picker, …).
  //
  // Unscoped like the DS components it shells: its sheet names its own
  // host (`ui-modal-sheet`) and its own class on the inner ui-sheet's host
  // (`.modal-sheet`), which emulated scoping would stamp out of reach.
  // All selectors in the stylesheet stay `.modal-sheet`-prefixed.
  encapsulation: ViewEncapsulation.None,
  providers: [
    provideUiEnvironment(UiModalSheet),
    // A bar in the body says it docks here (sheet-action-bar.ts).
    { provide: UI_SHEET_DOCK, useExisting: UiModalSheet },
  ],
  host: {
    '[attr.data-ui-provides]': 'environment().context',
    // The sheet stamps its own open state — a consumer's content-in
    // animation keys off its own class on the shell with `[data-open]`
    // (`.location-detail-sheet[data-open]`), never the shell's tag, and
    // state a component owns belongs on its own host, not on each
    // consumer's template (locations' sheet animations were silently dead
    // because only services.page.html remembered to bind this).
    '[attr.data-open]': "open() ? '' : null",
    // Generic, reusable-shell testid/state — this component is used by
    // several consumers (services, team-showcase, …), so this stays
    // call-site-agnostic; consumers add their own specific testid on their
    // own sheet content element instead of overloading this one.
    'data-testid': 'modal-sheet',
    '[attr.data-state]': "open() ? 'open' : closing() ? 'closing' : 'closed'",
    // The gutter rung its sheet keys on (modal-sheet.css), on its own host.
    '[attr.data-presentation-sizing]': 'uiPresentationSizing()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiModalSheet implements UiEnvironmentSource, UiSheetDock {
  private readonly platformId = inject(PLATFORM_ID);

  /** What the sheet gives its body: plain content on the sheet's surface,
   *  its section headers at the `standard` prominence. */
  readonly environment = uiEnvironment(() => ({
    context: 'content',
    backdrop: 'surface',
    backgroundProminence: 'standard',
    headerProminence: 'standard',
  }));

  private readonly header = viewChild(UiSheetHeader);

  /** The bar has landed (its compact title is in): the chrome's fade is
   *  full, and the body hears it (`--ui-sheet-bar-landed`). */
  protected readonly barLanded = computed(
    () => this.header()?.collapsed() ?? false,
  );

  /** Bars in the body that dock in the scroller (`UI_SHEET_DOCK`). */
  private readonly dockedBars = signal(0);
  /** A page's own bar, projected as the sheet's direct child. */
  private readonly pageBars = contentChildren(UiPageActionBar);
  /** The scroller is a column, so a docked bar floors itself. */
  protected readonly docksBar = computed(
    () => this.dockedBars() > 0 || this.pageBars().length > 0,
  );

  /** A bar in the body docks in the scroller while it lives; the returned
   *  function releases it. */
  readonly dockBar = (): (() => void) => {
    this.dockedBars.update((count) => count + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.dockedBars.update((count) => count - 1);
    };
  };

  /** What the sheet's header gives its slots, for what a consumer projects
   *  into one of them (`UiSheetLeading`). */
  readonly headerEnvironment = computed<Partial<UiEnvironment>>(
    () => this.header()?.environment() ?? { context: 'topBar' },
  );

  /** The `id` the sheet element carries. */
  readonly sheetId = input.required<string>();
  /** The `id` of the element that names the sheet (`aria-labelledby`): its large title, or the `[sheet-title]` of an inline-title sheet. */
  readonly labelledBy = input.required<string>();
  /** The accessible name of the bar's close control. */
  readonly closeLabel = input.required<string>();
  /** Whether the sheet is presented. The owner holds it, and flips it on `dismissed`. */
  readonly open = input(false);
  /** The exit is playing: the owner sets it once the sheet is asked to close and clears it on `closeFinished`. */
  readonly closing = input(false);
  /**
   * Inline-title mode (utility pickers): the bar title stays visible from
   * the start instead of landing only once content scrolls under the bar.
   * The TITLE only: the chrome's fade still rises once content scrolls
   * under the bar (the header's any-scroll collapse), so nothing at the
   * page's top is veiled at rest. Content-rich set pieces (landing sheets)
   * keep the default large-title collapse.
   */
  readonly titleAlwaysVisible = input(false);
  /**
   * The owner's own word on the collapse (≙ `ui-sheet-header`'s
   * `uiCollapsed`, its first mechanism): `true` lands the compact title
   * whatever the large title's scroll says, `false` keeps it away, and
   * `undefined` (the default) leaves the sentinel observation in charge.
   * For a page whose large title FOLDS while a search is engaged (the
   * `.searchable` grammar): the title is gone but never scrolled under the
   * bar, so no observer would ever see it cross — the owner says so.
   */
  readonly titleCollapsed = input<boolean | undefined>(undefined);

  /**
   * Strip the header bar to its grabber — no title, no close control; where
   * the sheet has no grabber (wider than a phone, or full screen), no bar.
   *
   * The bar is right for a sheet whose content needs naming. It is dead weight
   * on one that names itself in its first row: two stacked rows of chrome
   * before any content, where the second already says who and when. Consumers
   * that set this MUST carry their own dismiss affordance in
   * `[sheet-accessory]` — the grabber, the scrim and Escape all still dismiss,
   * but a visible control is not optional (HIG: a sheet always offers a way
   * out that does not require a gesture).
   *
   * The header ELEMENT stays: it owns the grabber and the drag-to-dismiss
   * pointer handlers, and removing it would take both.
   */
  readonly bareHeader = input(false);
  /**
   * Whether the bar carries its ✕. Off for a page whose dismiss lives
   * elsewhere — a full-screen search ends from the ✕ beside its field on the
   * floor (≙ Photos) — while the bar keeps its title and its leading slot.
   * Escape still dismisses.
   */
  readonly closeControl = input(true);
  /**
   * Size the sheet to its CONTENT rather than to the viewport.
   *
   * The default height is unconditional, so a two-line confirmation drew the
   * same 90svh box as a full booking form — a sentence, then six hundred
   * pixels of nothing, with the action bar stranded at the bottom of an
   * empty screen. Fitted turns that height into a cap: short content hugs,
   * long content scrolls at exactly the same ceiling.
   *
   * For confirmations and short notices. A sheet whose content arrives
   * asynchronously should stay unfitted, or its height jumps as it loads.
   */
  readonly fitted = input(false);
  /**
   * How wide the surface may grow on regular widths (≙ `.presentationSizing`).
   *
   * `page` is the set-piece default this shell was promoted for — galleries
   * and location detail trade the drawer measure for the wide container. A
   * FORM ladder wants `automatic`: its rows were designed at a phone's
   * width, and at `page` a 1280px viewport put a label at the far left and
   * its value 1,600px away (staff visit sheet, reviewed 2026-09-08).
   *
   * Not `fitted`: this shell's scroller is a full-bleed, height-capped box,
   * not content a surface could hug. A lightbox that hugs its picture is a
   * bare `ui-sheet` with `uiPresentationSizing="fitted"`.
   */
  readonly uiPresentationSizing =
    input<Exclude<UiSheetPresentationSizing, 'fitted'>>('page');
  /**
   * ≙ `.fullScreenCover` (`ui-sheet`'s `uiFullScreen`): the sheet is the
   * screen — the scroller fills it, with no rounding, no grabber and no
   * drag-to-dismiss (Escape and the consumer's own control still dismiss).
   * Pair with `bareHeader` and a dismiss control of the page's own.
   */
  readonly fullScreen = input(false);
  /** Opt out of the open-time scroll-to-top when the consumer positions the scroller itself. */
  readonly resetScrollOnOpen = input(true);
  /** Dismissal *request* (Escape / backdrop / drag / close control) —
   *  forwarded from the behavior; the owner flips `open` itself. */
  readonly dismissed = output<void>();
  /** The exit transition finished (or was cancelled) while `closing` —
   *  owners complete their close state on this instead of duplicating the
   *  CSS exit duration as a TS timer literal (locations precedent: the
   *  motion tokens stay the single source of truth). */
  readonly closeFinished = output<void>();
  /** Scroll progress of the sheet scroller (the behavior's event shape). */
  readonly sheetScrolled = output<ModalSheetScrollEvent>();

  /** The shared behavior instance hosted by the inner ui-sheet. */
  private readonly behavior =
    viewChild.required<UiSheetBehavior>('sheetBehavior');
  /** The inner ui-sheet's host: the element whose scrim fade is the exit. */
  private readonly sheetHost = viewChild<string, ElementRef<HTMLElement>>(
    'sheetBehavior',
    { read: ElementRef },
  );
  /** This close has been told finished: one `closeFinished` per close. */
  private exitFinished = false;
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly destroyRef = inject(DestroyRef);
  private readonly chrome = viewChild<ElementRef<HTMLElement>>('chrome');
  /** A sheet stacked on this one is up: the scroller steps back. */
  protected readonly covered = signal(false);

  constructor() {
    /*
     * THE CHROME'S HEIGHT, PUBLISHED (2026-09-09). Content that wants to pin
     * under the bar — a search band inside a pushed page — cannot know how
     * tall the sticky chrome is (bar, grabber, an accessory when there is
     * one), and guessing from tokens put it nine pixels under the bar. The
     * shell measures itself and writes `--modal-sheet-chrome-height` on the
     * scroller, so any descendant may `position: sticky` against it.
     */
    afterNextRender(() => {
      const chrome = this.chrome()?.nativeElement;
      const scroller = this.scroller()?.nativeElement;
      if (!chrome || !scroller || typeof ResizeObserver === 'undefined') return;
      // The first delivery already runs before paint. Reading layout here as
      // well forced the entire sheet to lay out in its opening click handler.
      const observer = new ResizeObserver(([entry]) => {
        const height =
          entry?.borderBoxSize?.[0]?.blockSize ??
          chrome.getBoundingClientRect().height;
        scroller.style.setProperty(
          '--modal-sheet-chrome-height',
          `${height}px`,
        );
      });
      observer.observe(chrome, { box: 'border-box' });
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
    /*
     * COVERED BY A STACKED SHEET. A sheet presented inside this one marks
     * the surface it sits in (`UI_SHEET_STACKED_ATTRIBUTE`, sheet.ts); the
     * shell mirrors that onto its own scroller (`data-covered`), which
     * recedes under it (modal-sheet.css).
     */
    afterNextRender(() => {
      const surface = this.scroller()?.nativeElement.parentElement;
      if (!surface || typeof MutationObserver === 'undefined') return;
      const read = () =>
        this.covered.set(surface.hasAttribute(UI_SHEET_STACKED_ATTRIBUTE));
      read();
      const observer = new MutationObserver(read);
      observer.observe(surface, {
        attributes: true,
        attributeFilter: [UI_SHEET_STACKED_ATTRIBUTE],
      });
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
    // ui-sheet re-exposes only `uiOnDismiss`; scroll progress is forwarded
    // here under the landing-facing output name (one progress formula, the
    // behavior's).
    afterNextRender(() => {
      this.behavior().uiSheetScrolled.subscribe((event) =>
        this.sheetScrolled.emit(event),
      );
    });

    // Scroller back to the top on every open — previously the behavior's
    // `scrollerSelector` option; ui-sheet connects without one, so the
    // shell restates it (same rAF timing the behavior used). Consumers
    // that position the scroller themselves on open (the phone picker
    // scrolls to the selected country) opt out via `resetScrollOnOpen`.
    effect(() => {
      if (!this.open() || !isPlatformBrowser(this.platformId)) return;
      if (!this.resetScrollOnOpen()) return;
      const scroller = this.scroller()?.nativeElement;
      if (!scroller) return;
      requestAnimationFrame(() => {
        scroller.scrollTop = 0;
      });
    });

    // THE CLOSE COMPLETES, ONCE, EVEN WHEN NO FADE ENDS (2026-11-16). A
    // close completes on the scrim fade's end event. One asked for while
    // the fade in still runs may never see it: Escape 80 ms after an open
    // left a sheet `closing` for good in a browser test, and a sheet left
    // closing keeps the page behind it inert. So the frame after a close
    // begins also asks the host's own animations. No fade running means the
    // close is complete; a running fade completes it when it settles,
    // finished or cancelled.
    effect(() => {
      if (!this.closing()) {
        this.exitFinished = false;
        return;
      }
      if (!isPlatformBrowser(this.platformId)) return;
      requestAnimationFrame(() => this.settleExit());
    });
  }

  /** The close's fade, asked of the host itself (see the constructor). */
  private settleExit(): void {
    if (!untracked(this.closing) || this.exitFinished) return;
    const host = this.sheetHost()?.nativeElement;
    // An engine without the Web Animations API (jsdom) keeps the events.
    if (host === undefined || typeof host.getAnimations !== 'function') return;
    const fades = host.getAnimations().filter(isFade);
    if (fades.length === 0) {
      this.finishExit();
      return;
    }
    void Promise.allSettled(fades.map((fade) => fade.finished)).then(() =>
      requestAnimationFrame(() => this.settleExit()),
    );
  }

  /** Tells the owner the close is complete, once per close. */
  private finishExit(): void {
    if (!untracked(this.closing) || this.exitFinished) return;
    this.exitFinished = true;
    this.closeFinished.emit();
  }

  /**
   * Returns the scroller to the top — the same reset `open` performs,
   * exposed for owners that swap the sheet's SUBJECT while it stays open
   * (following a reference inside the sheet). A new subject has to start
   * at its own top; inheriting the previous one's scroll drops you into
   * the middle of content you have not seen.
   */
  scrollToTop(): void {
    const scroller = this.scroller()?.nativeElement;
    if (!scroller || !isPlatformBrowser(this.platformId)) return;
    // Next frame, for the same reason the open-time reset defers: a caller
    // swapping the subject writes the new content in the SAME change
    // detection pass, and a scrollTop set before that content lands is
    // undone as the box is re-laid out.
    requestAnimationFrame(() => {
      scroller.scrollTop = 0;
    });
  }

  /**
   * Completes the close when the inner ui-sheet host's scrim fade — the
   * exit's final track on the element itself (descendant transitions
   * bubble but are filtered out) — ends or is cancelled.
   */
  protected onExitTransitionEnd(event: TransitionEvent): void {
    if (!this.closing()) return;
    if (event.target !== event.currentTarget) return;
    if (event.propertyName !== 'opacity') return;
    this.finishExit();
  }
}

/** A transition of `opacity` — the host's scrim fade. */
function isFade(animation: Animation): boolean {
  return (
    'transitionProperty' in animation &&
    (animation as CSSTransition).transitionProperty === 'opacity'
  );
}

/**
 * The modal sheet's leading slot, `[sheet-leading]`: what a consumer
 * projects there is drawn in the sheet's header, so it stands where the
 * header's slots stand (`topBar`), not in the sheet's body, which is where
 * DI would put it (it follows the declaration: docs/designs/contextual-styling.md
 * § 3.5). Import it beside `UiModalSheet` wherever a template fills the slot.
 *
 * @uiPartOf ui-modal-sheet
 * @uiPurpose Stands what fills the sheet's leading slot (a back button) in the
 *   header's context rather than the body's.
 */
@Directive({
  // eslint-disable-next-line @angular-eslint/directive-selector -- the slot's own attribute, `<ng-content select="[sheet-leading]">`: the marker matches what consumers already write.
  selector: '[sheet-leading]',
  providers: [provideUiEnvironmentModifier(UiSheetLeading)],
})
export class UiSheetLeading implements UiEnvironmentModifier {
  private readonly sheet = inject(UiModalSheet, { optional: true });
  readonly environmentValues = computed<Partial<UiEnvironment>>(
    () => this.sheet?.headerEnvironment() ?? {},
  );
}
