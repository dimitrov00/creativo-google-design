import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import {
  UiMaterialDirective,
  UiButtonStyleDirective,
  UiControlSizeDirective,
  UiIcon,
} from '@creativo/ui/foundations';
import { UiButton } from '@creativo/ui/menus-and-actions';

import { UiLabel } from '@creativo/ui/layout-and-organization';
import { UiSheetPresentations } from '../sheets/sheet/sheet-presentations';
import { UiReference } from './reference/reference';

/**
 * How the toast speaks when its sentence lands. `polite` (the default) is a
 * receipt: a reader hears it after what it is saying (`role="status"`).
 * `assertive` is a refusal that has to interrupt (`role="alert"`) — the
 * same two words `ui-notice`'s `uiAnnounce` takes. There is no `off`: a
 * toast is gone in seconds, and one a reader never heard never happened.
 */
export type UiToastAnnounce = 'polite' | 'assertive';

/** Where typing is under way: there Ctrl+Z is the field's own undo. */
const EDITABLE_SELECTOR =
  'input, textarea, [contenteditable]:not([contenteditable="false"])';

/**
 * Is this the Z of Ctrl+Z? By the letter the key types, where it types a
 * Latin one — a QWERTZ keyboard's Z is not where a QWERTY's is. On a layout
 * that types no Latin letter (the Bulgarian ones) the key reports «я» or
 * «з», and the place of Z on the board is what the platform's own undo
 * goes by.
 */
function isUndoLetter(event: KeyboardEvent): boolean {
  const key = event.key.toLowerCase();
  return /^[a-z]$/.test(key) ? key === 'z' : event.code === 'KeyZ';
}

/**
 * ui-toast — a transient status line with ONE action, docked at the bottom.
 *
 * ≙ the iOS "Undo" banner and Material's snackbar, narrowed to what this app
 * needs: a sentence that says what just happened and the way back from it.
 * Assistive tech announces it and it never steals focus — a toast that
 * grabbed focus would interrupt the very tap sequence it is confirming.
 *
 * ### The announcement (2026-12-01)
 * The live region is the HOST, which is on the page from the first render,
 * empty; the sentence arrives INTO it. The region used to be the surface,
 * created in the same breath as its sentence, and a region that appears
 * already full is one screen readers announce unreliably — the house rule
 * `ui-reference` states. `uiAnnounce` picks the voice: `polite`
 * (`role="status"`) for a receipt, `assertive` (`role="alert"`) for a
 * refusal that must interrupt. A consumer therefore keeps the element
 * mounted and flips `uiPresented`; a toast inside an `@if` is a region
 * born full again.
 *
 * The clock is the consumer's promise to the person: `uiDuration` (8 s by
 * default — WCAG's "enough time" floor for a one-word action) runs while
 * nobody is looking at it and PAUSES while a pointer is over it or focus is
 * inside it — either one holds it, and it runs on only when both have gone
 * — so a slow thumb never watches the undo vanish under it. A pause is a
 * pause: the clock resumes with what was left, not from the top.
 * `uiDuration="0"` runs no clock at all: the toast stays until it is
 * answered, and the ring round the ✕ draws no arc.
 *
 * ### The way back from the keyboard (2026-12-01)
 * The toast sits at the end of the page and never takes focus, so by Tab
 * its one action is the whole page away and gone in eight seconds. While a
 * toast WITH an action is up, Ctrl+Z (⌘Z) anywhere on the page runs it —
 * the key the platform already gives "take that back" — except where
 * typing is under way (a field's own undo is the field's) or something
 * else has answered the key. The action says so to assistive tech
 * (`aria-keyshortcuts`). And whoever does walk into the toast is put back
 * where they came from: what had focus when focus entered is remembered,
 * and gets it again after the action or the ✕, instead of focus falling
 * off the page with the button it stood on.
 *
 * ### The dismiss, and the clock made visible (owner, 2026-09-11)
 * A ✕ at the trailing edge closes the toast at once, for whoever has read
 * it and wants the screen back. Its ring IS the clock: a hairline that
 * drains over `uiDuration` and freezes while the toast is held, so how much
 * time is left is never a guess. One control, two meanings — the way a
 * notification's close ring reads on the platform. Drawn inline rather
 * than with `ui-icon` or `ui-progress-ring`: controls already depends on
 * patterns, so a pattern cannot import a control without closing a cycle.
 *
 * ### The way out is a fade, not a cut (owner, 2026-09-11)
 * The surface stays mounted for one regular beat after `uiPresented` drops
 * and leaves the way it came — down and out — whether the clock ran out or
 * the ✕ was pressed; reduced motion leaves at once. The ring and the exit
 * are Web Animations rather than stylesheet keyframes, because a REPLACED
 * message (a second stamp inside the first's eight seconds) restarts the
 * clock, and a script-owned animation can be restarted, paused and resumed
 * in step with the timer where a keyframe on a mounted element cannot.
 *
 * The consumer flips `uiPresented` and listens for `uiAction` /
 * `uiDismissed`; the toast owns nothing but the timer and its own surface.
 * One toast per page. A second message replaces the first — stacking undo
 * banners is how someone undoes the wrong thing.
 *
 * ### The reference under a refusal (audit-hardening WS-4.5)
 * A toast that carries a failed call's sentence may carry its id too:
 * `uiReferenceValue` (the id), `uiReferenceText` (the line, the id in it)
 * and `uiReferenceCopiedText` print a `ui-reference` under the sentence —
 * one tap copies it, for the report the person writes. `''` = no line,
 * and the toast is exactly the one-line pill it always was.
 *
 * ### Clear of what is docked at the bottom
 * The toast floats a regular space above the bottom edge and the safe
 * area. A PAGE that docks its own controls there (a bottom bar, the app's
 * tab bar) keeps it clear of them by setting `--ui-toast-clearance` on its
 * own host: the toast inherits the extra room and rises by it. SwiftUI has
 * no toast; an overlay there sits above what a bottom bar adds to the safe
 * area, and this is that sum, written once by the page.
 *
 * WHILE A SHEET IS UP ON A PHONE (2026-12-16) the toast knows it stands
 * over the sheet, not the page: each sheet presented at the bottom placement
 * says so to `UiSheetPresentations` (`@creativo/ui/layout-and-organization`), and the toast
 * stamps its own `data-over-sheet` from it. At compact width that card
 * rises from the bottom edge and covers the page's bottom chrome, so the
 * room the toast keeps is the sheet's docked action bar,
 * `--ui-toast-sheet-clearance` (the bar's box above the safe-area floor by
 * default), in place of the page's — never added to it — and it settles back
 * onto the page's room as the sheet leaves (≙ an `.overlay(alignment:
 * .bottom)` in a sheet standing on the safe area the sheet's own
 * `.safeAreaInset(edge: .bottom)` bar adds). At regular width the same sheet
 * is a centred dialog whose bar stands mid-screen, so the toast keeps the
 * page's room. A page therefore writes only its own room; the sheet's is the
 * toast's to know. An alert is no sheet, and leaves the toast where it was.
 *
 * ### A save with no way back
 * A save that offers no undo still ends in a polite receipt: one sentence
 * naming what was saved, no action, gone by itself. Owed (2026-12-07): two
 * saves close their sheet with no receipt, the programs sheet's
 * (`admin-programs.ts`, `save`) and the client profile's
 * (`client-profile.ts`, the write before `requestClose()`).
 *
 * @uiPurpose A transient receipt docked at the bottom: one sentence saying
 *   what just happened, at most one action (the way back) and a timed
 *   dismiss.
 * @uiSwiftUI none
 * @uiAliases snackbar, toast, undo bar, flash message, notification
 * @uiNotThis A message that stays in the page is `ui-notice`; a question
 *   that must be answered before anything else is `ui-alert`.
 * @uiCssVar --ui-toast-clearance The extra room the toast keeps above the bottom edge, for a page that docks controls there (its bottom bar, the app's tab bar). Inherited: set it on the page's own host.
 * @uiState data-over-sheet A sheet is up at the bottom placement: on a phone the toast keeps the sheet's room in place of the page's.
 * @uiCssVar --ui-toast-sheet-clearance The room the toast keeps instead while a sheet is up on a phone: the sheet's docked action bar by default. Set it only where a sheet docks something taller.
 */
@Component({
  selector: 'ui-toast',
  imports: [
    UiButton,
    UiButtonStyleDirective,
    UiControlSizeDirective,
    UiIcon,
    UiInteractiveDirective,
    UiLabel,
    UiMaterialDirective,
    UiReference,
  ],
  template: `
    @if (shown()) {
      <!-- The style its buttons share, written once on the surface (≙ a
           custom SwiftUI view's \`.buttonStyle(.plain)\` and
           \`.controlSize(.small)\` inside itself): SwiftUI has no toast
           placement, so the toast is no context. -->
      <div
        #surface
        class="ui-toast__surface"
        uiMaterial="thick"
        uiButtonStyle="plain"
        uiControlSize="small"
        [attr.data-paused]="paused() ? '' : null"
        [attr.data-leaving]="leaving() ? '' : null"
        [style.--ui-toast-duration.ms]="uiDuration()"
        (pointerenter)="hover(true)"
        (pointerleave)="hover(false)"
        (focusin)="focusEntered($event)"
        (focusout)="focusLeft($event)"
      >
        <div class="ui-toast__body">
          <span class="ui-toast__label">{{ uiLabel() }}</span>
          @if (uiReferenceValue()) {
            <!-- The toast's host is the one live region: the reference's
                 own confirmation is announced through it, never nested. -->
            <ui-reference
              class="ui-toast__reference"
              [uiLabel]="uiReferenceText()"
              [uiValue]="uiReferenceValue()"
              [uiCopiedText]="uiReferenceCopiedText()"
              [uiAnnounce]="false"
            />
          }
        </div>
        @if (uiActionLabel()) {
          <!-- The one button (\`@creativo/ui/menus-and-actions\` sits below
               patterns), plain at the small rung the surface sets, in the
               sentence's own face and ink (toast.css sets its knobs). Hover
               and press are the modifier's state layer, as on the rows. -->
          <button
            type="button"
            uiButton
            uiInteractive
            class="ui-toast__action"
            aria-keyshortcuts="Control+Z Meta+Z"
            (click)="act()"
          >
            {{ uiActionLabel() }}
          </button>
        }
        <!-- The dismiss: the registry's ✕ inside the clock's ring. The ring
             is an inline svg on purpose — it is a countdown, not a glyph:
             it drains from full over the duration and holds with the toast.
             The mark itself is the toast.dismiss intent, stacked over the ring.
             A toast with no clock (uiDuration 0) draws the track and no arc:
             there is no time left to show. -->
        <button
          type="button"
          uiButton
          uiInteractive
          class="ui-toast__dismiss"
          (click)="dismiss()"
        >
          <svg class="ui-toast__clock" viewBox="0 0 24 24" aria-hidden="true">
            <circle class="ui-toast__clock-track" cx="12" cy="12" r="10.5" />
            @if (uiDuration() > 0) {
              <circle
                #ring
                class="ui-toast__clock-left"
                cx="12"
                cy="12"
                r="10.5"
                pathLength="1"
              />
            }
          </svg>
          <ui-label class="ui-toast__dismiss-glyph" uiLabelStyle="iconOnly">
            <ui-icon uiLabelIcon uiName="toast.dismiss" uiImageScale="small" />
            {{ uiDismissLabel() }}
          </ui-label>
        </button>
      </div>
    }
  `,
  styleUrl: './toast.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped on purpose, like every DS pattern: the stylesheet is
  // `.ui-toast`-prefixed and the host is positioned by the consumer's page.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-toast',
    '[attr.data-presented]': "uiPresented() ? '' : null",
    // Over a sheet, not the page: the sheets say so themselves.
    '[attr.data-over-sheet]': "sheets.bottomSheetUp() ? '' : null",
    // The live region is the host: there, and empty, before any sentence.
    '[attr.role]': "uiAnnounce() === 'assertive' ? 'alert' : 'status'",
    '[attr.aria-live]': 'uiAnnounce()',
  },
})
export class UiToast {
  readonly uiPresented = input(false);
  /** The sentence: what just happened. */
  readonly uiLabel = input('');
  /** The one way back. Absent = a plain notice that only times out. */
  readonly uiActionLabel = input('');
  /** The dismiss control's accessible name — the consumer's word, translated. */
  readonly uiDismissLabel = input.required<string>();
  /**
   * How long it stays while nobody is holding it, in ms. `0` = no clock: it
   * stays until it is dismissed or its action is taken — for a sentence
   * that must not leave by itself.
   */
  readonly uiDuration = input(8000);
  /**
   * How the sentence is announced: `polite` for a receipt (`role="status"`),
   * `assertive` for a refusal that must interrupt (`role="alert"`).
   */
  readonly uiAnnounce = input<UiToastAnnounce>('polite');
  /** A failed call's id, printed and copied under the sentence. `''` = none. */
  readonly uiReferenceValue = input('');
  /** The reference line as printed — the consumer's words, the id in them. */
  readonly uiReferenceText = input('');
  /** What the reference announces once its id is copied. */
  readonly uiReferenceCopiedText = input('');

  readonly uiAction = output<void>();
  readonly uiDismissed = output<void>();

  protected readonly paused = signal(false);
  /** Mounted — including the beat it takes to leave. */
  protected readonly shown = signal(false);
  /** On its way out: `uiPresented` has dropped, the exit is playing. */
  protected readonly leaving = signal(false);
  private readonly surface = viewChild<ElementRef<HTMLElement>>('surface');
  private readonly ring = viewChild<ElementRef<SVGCircleElement>>('ring');
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** What is left on the clock, and when it last started running. */
  private remaining = 0;
  private armedAt = 0;
  /** The ring's drain, script-owned so it pauses and restarts with the clock. */
  private drain: Animation | null = null;
  private exit: Animation | null = null;
  /** The two things that hold the clock; either one does. */
  private pointerOver = false;
  private focusInside = false;
  /** What had focus when focus came into the toast: where it goes back. */
  private returnTo: HTMLElement | null = null;
  /**
   * The action or the ✕ has been taken for THIS message: its clock is done
   * with, and nothing — a pointer leaving, focus handed back — starts it
   * again. A new message starts unanswered.
   */
  private answered = false;
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  /** Whether a sheet is up under it: it then clears the sheet's bar. */
  protected readonly sheets = inject(UiSheetPresentations);

  constructor() {
    // Every presentation — and every REPLACED message — restarts the clock;
    // every dismissal clears it. `paused` is read UNTRACKED: a hold must
    // not re-run this and hand the clock its full duration back — that was
    // the old restart-on-release.
    effect(() => {
      const presented = this.uiPresented();
      const duration = this.uiDuration();
      this.uiLabel();
      this.clear();
      this.remaining = duration;
      this.answered = false;
      if (presented) {
        this.exit?.cancel();
        this.exit = null;
        this.leaving.set(false);
        this.shown.set(true);
        if (!untracked(() => this.paused())) this.arm();
      } else if (untracked(() => this.shown())) {
        this.leave();
      }
    });
    // The ring can only be started once it exists — after the surface has
    // rendered — and again whenever a fresh presentation re-arms the clock.
    effect(() => {
      const ring = this.ring()?.nativeElement ?? null;
      const duration = this.uiDuration();
      this.uiLabel();
      untracked(() => this.startDrain(ring, duration));
    });
    // Ctrl+Z (⌘Z) is the action, for as long as a toast that has one is
    // up. Listened for on the document and only then — a host listener
    // would hear every key the app is ever given.
    effect((onCleanup) => {
      if (!this.uiPresented() || !this.uiActionLabel()) return;
      const page = this.document;
      page.addEventListener('keydown', this.onUndoKey);
      onCleanup(() => page.removeEventListener('keydown', this.onUndoKey));
    });
    this.destroyRef.onDestroy(() => {
      this.clear();
      this.drain?.cancel();
      this.exit?.cancel();
    });
  }

  /** A pointer came over the toast, or left it. */
  protected hover(over: boolean): void {
    this.pointerOver = over;
    this.syncHold();
  }

  /**
   * Focus came into the toast. From OUTSIDE it, the element it came from is
   * kept: that is where the person was, and where the action or the ✕
   * sends them back. A move between the toast's own buttons keeps the
   * first answer.
   */
  protected focusEntered(event: FocusEvent): void {
    if (!this.focusInside) {
      const from = event.relatedTarget;
      const surface = this.surface()?.nativeElement;
      this.returnTo =
        from instanceof HTMLElement && !surface?.contains(from) ? from : null;
    }
    this.focusInside = true;
    this.syncHold();
  }

  /** Focus left the toast — not merely one of its buttons for the other. */
  protected focusLeft(event: FocusEvent): void {
    const to = event.relatedTarget;
    if (to instanceof Node && this.surface()?.nativeElement.contains(to)) {
      return;
    }
    this.focusInside = false;
    this.returnTo = null;
    this.syncHold();
  }

  /** Held by a pointer OR by focus: one leaving does not release the other's hold. */
  private syncHold(): void {
    this.hold(this.pointerOver || this.focusInside);
  }

  /**
   * Held — a pointer over it, focus inside it — the clock stops where it
   * is; released, it runs on from there. The ring on the dismiss does the
   * same through `data-paused`, so the two never drift apart.
   */
  private hold(held: boolean): void {
    if (held === this.paused()) return;
    this.paused.set(held);
    if (held) {
      this.remaining = Math.max(
        0,
        this.remaining - (performance.now() - this.armedAt),
      );
      this.clear();
      this.drain?.pause();
    } else if (this.uiPresented() && !this.answered) {
      this.arm();
      this.drain?.play();
    }
  }

  protected act(): void {
    this.clear();
    this.answered = true;
    this.uiAction.emit();
    this.restoreFocus();
  }

  /** The ✕: gone now, whatever the clock said. */
  protected dismiss(): void {
    this.clear();
    this.answered = true;
    this.uiDismissed.emit();
    this.restoreFocus();
  }

  /**
   * Ctrl+Z / ⌘Z while a toast with an action is up: the action. Not in a
   * field — there the key is the field's own undo — and not when something
   * nearer the key has already answered it. Shift makes it redo, and Alt
   * with Ctrl is how some keyboards type a letter: neither is this.
   */
  private readonly onUndoKey = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.repeat || this.answered) return;
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) {
      return;
    }
    if (!isUndoLetter(event)) return;
    const target = event.target;
    if (target instanceof Element && target.closest(EDITABLE_SELECTOR)) return;
    // The browser's own undo must not also run on whatever it last edited.
    event.preventDefault();
    this.act();
  };

  /**
   * Focus goes back where it came from — only while it still stands in the
   * toast (a consumer's handler that moved it has the last word) and only
   * to something still on the page: an undo that takes its row away leaves
   * nothing to return to. Scrolls it into view if it has left it; focus
   * that cannot be seen is worse than a page that moved.
   */
  private restoreFocus(): void {
    const surface = this.surface()?.nativeElement;
    const target = this.returnTo;
    this.returnTo = null;
    if (!surface || !target?.isConnected) return;
    if (!surface.contains(this.document.activeElement)) return;
    target.focus();
  }

  private arm(): void {
    // No clock at all: the toast stays until it is answered.
    if (untracked(() => this.uiDuration()) <= 0) return;
    // A monotonic interval (the hold's elapsed time), not a domain clock.
    this.armedAt = performance.now();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.uiDismissed.emit();
    }, this.remaining);
  }

  private clear(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /**
   * The ring, from full to empty over the clock's duration — restarted
   * whenever the clock is, held wherever the clock is held. Where the
   * platform has no Web Animations (jsdom), the ring simply stays full.
   */
  private startDrain(ring: SVGCircleElement | null, duration: number): void {
    this.drain?.cancel();
    this.drain = null;
    if (ring === null || typeof ring.animate !== 'function') return;
    this.drain = ring.animate(
      [{ strokeDashoffset: 0 }, { strokeDashoffset: 1 }],
      { duration, easing: 'linear', fill: 'forwards' },
    );
    if (this.paused()) this.drain.pause();
  }

  /**
   * Out the way it came in — down and faded, one regular beat — and only
   * then unmounted, so the ✕ and the timer end the same way. Reduced
   * motion, or no Web Animations, leaves at once.
   */
  private leave(): void {
    const surface = this.surface()?.nativeElement ?? null;
    // Hidden by its consumer with focus still inside (no action, no ✕):
    // the same way back, before the buttons it stands on are unmounted.
    untracked(() => this.restoreFocus());
    this.pointerOver = false;
    this.focusInside = false;
    this.drain?.cancel();
    this.drain = null;
    this.paused.set(false);
    if (
      surface === null ||
      typeof surface.animate !== 'function' ||
      this.reducedMotion()
    ) {
      this.shown.set(false);
      return;
    }
    this.leaving.set(true);
    const style = getComputedStyle(surface);
    const duration = this.motionMs(
      style.getPropertyValue('--sys-motion-duration-regular'),
      200,
    );
    const easing =
      style.getPropertyValue('--sys-motion-ease-standard').trim() || 'ease-in';
    this.exit?.cancel();
    const exit = surface.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'translateY(8px) scale(0.98)' },
      ],
      { duration, easing, fill: 'forwards' },
    );
    this.exit = exit;
    exit.finished
      .then(() => {
        if (this.exit !== exit) return;
        this.exit = null;
        this.leaving.set(false);
        this.shown.set(false);
      })
      .catch(() => {
        /* cancelled by a re-presentation — the surface stays */
      });
  }

  private reducedMotion(): boolean {
    return (
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  private motionMs(raw: string, fallback: number): number {
    const value = Number.parseFloat(raw);
    if (!Number.isFinite(value)) return fallback;
    return raw.trim().endsWith('ms') ? value : value * 1000;
  }
}
