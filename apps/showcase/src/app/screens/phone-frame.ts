import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ScFrameQueue } from './frame-queue';
import { FrameTheme } from './world/frame-settings';

/** How long a loaded page keeps its turn: its app still fetches its route's chunks. */
const SETTLE_MS = 1000;

/**
 * The phone a screen is drawn in: an iPhone 16 Pro, 402 × 874 points, at
 * `scScale`. The app runs inside it as a page of its own (`/frame?…#/route`,
 * an iframe), so its layout, scroll and fixed bars behave as on the device.
 *
 * The device is three rounded layers, each corner drawn from the same
 * centre: the titanium band, the black border, and the display, clipped as
 * one shape — so the app's own corners are cut by the display's, as on the
 * phone, and the bottom corners are the top ones turned over. The buttons
 * stand out of the band where the 16 Pro has them: the Action button and
 * the volume on the left, the side button and Camera Control on the right.
 *
 * The status bar and the home indicator are drawn by the frame, around the
 * page, where the device keeps its safe areas: a page inside an iframe reads
 * every `env(safe-area-inset-*)` as 0, so this is where the app's own
 * padding for them would have put its content anyway. Their colours are the
 * app's page in `scTheme`, as a status bar over a PWA takes them.
 *
 * The world's clock reads 09:00 today (`world/showcase-clock.ts`), so the
 * status bar does too.
 *
 * A lazy phone (`scLazy`, the gallery's) boots once it nears the viewport,
 * and then in turn (`ScFrameQueue`); until then its screen is the app's
 * blank page.
 */
@Component({
  selector: 'sc-phone-frame',
  template: `
    <div
      class="sc-phone"
      [style.--sc-phone-scale]="scScale()"
      [attr.data-phone-theme]="scTheme()"
    >
      <div class="sc-phone__device">
        <span class="sc-phone__buttons" aria-hidden="true">
          <span class="sc-phone__button" data-button="action"></span>
          <span class="sc-phone__button" data-button="volume-up"></span>
          <span class="sc-phone__button" data-button="volume-down"></span>
          <span class="sc-phone__button" data-button="side"></span>
          <span class="sc-phone__button" data-button="camera"></span>
        </span>
        <div class="sc-phone__glass">
          <div class="sc-phone__display">
            <div class="sc-phone__status" aria-hidden="true">
              <span class="sc-phone__time">9:00</span>
              <span class="sc-phone__island"></span>
              <span class="sc-phone__glyphs">
                <span class="sc-phone__signal">
                  <span></span><span></span><span></span><span></span>
                </span>
                <span class="sc-phone__wifi"></span>
                <span class="sc-phone__battery"></span>
              </span>
            </div>
            @if (source(); as src) {
              <iframe
                class="sc-phone__screen"
                [src]="src"
                [title]="scTitle()"
                (load)="settled()"
              ></iframe>
            } @else {
              <div class="sc-phone__screen" data-phone-waiting></div>
            }
            <div class="sc-phone__home" aria-hidden="true">
              <span class="sc-phone__indicator"></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styleUrl: './phone-frame.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScPhoneFrame {
  /** The frame's address: `FrameSettings.frameUrl(…)`, `/frame?…#/route`. */
  readonly scSrc = input.required<string>();
  /** What the screen is, for assistive technology: the iframe's title. */
  readonly scTitle = input.required<string>();
  /** 1 draws the device at its size in CSS pixels; the gallery draws it smaller. */
  readonly scScale = input(1);
  /** The app's theme inside, for the colours of the bars the frame draws. */
  readonly scTheme = input<FrameTheme>(FrameTheme.Light);
  /** Load the screen only as it nears the viewport: the gallery's many phones. */
  readonly scLazy = input(false);

  private readonly sanitizer = inject(DomSanitizer);
  private readonly queue = inject(ScFrameQueue);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  /** The address the screen shows; `null` while a lazy phone waits. */
  private readonly shown = signal<string | null>(null);
  /** Whether a lazy phone has come near the viewport. */
  private readonly seen = signal(false);
  /** Gives the queue its turn back; `null` when this phone holds none. */
  private release: (() => void) | null = null;
  /** Bumped by every new address, so a turn granted for an old one is given back unused. */
  private asked = 0;

  /**
   * The address, trusted as a resource only when it is the showcase's own
   * frame (same origin, `/frame?`): the one page this element exists to
   * show. Anything else is a programmer error, and loads nothing.
   */
  protected readonly source = computed(() => {
    const src = this.shown();
    if (src === null) return null;
    if (!src.startsWith('/frame?')) {
      throw new Error(`sc-phone-frame shows the showcase's frame only: ${src}`);
    }
    return this.sanitizer.bypassSecurityTrustResourceUrl(src);
  });

  constructor() {
    effect(() => {
      const src = this.scSrc();
      if (!this.scLazy()) {
        this.shown.set(src);
        return;
      }
      if (this.seen()) void this.load(src);
    });

    afterNextRender(() => {
      if (!this.scLazy()) return;
      if (typeof IntersectionObserver === 'undefined') {
        this.seen.set(true);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            this.seen.set(true);
          }
        },
        { rootMargin: '25% 0px' },
      );
      observer.observe(this.host.nativeElement);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });

    this.destroyRef.onDestroy(() => this.giveBack());
  }

  /** The page in the phone has loaded: its turn ends once its app has settled. */
  protected settled(): void {
    const release = this.release;
    if (release === null) return;
    this.release = null;
    setTimeout(release, SETTLE_MS);
  }

  /** Waits for a turn, then shows `src` — unless a newer address came first. */
  private async load(src: string): Promise<void> {
    const ask = ++this.asked;
    this.giveBack();
    this.shown.set(null);
    const release = await this.queue.enter();
    if (ask !== this.asked) {
      release();
      return;
    }
    this.release = release;
    this.shown.set(src);
  }

  private giveBack(): void {
    this.release?.();
    this.release = null;
  }
}
