import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  afterRenderEffect,
  computed,
  input,
  signal,
  viewChild,
} from '@angular/core';

/**
 * Custom element — autoplaying ambient background media with a poster
 * fallback (VideoPlayer/AsyncImage hybrid): the hero/hiring
 * poster-crossfade-reduced-motion trick, owned once.
 *
 * - Muted/looping/inline video sits over the poster; on `loadeddata` the
 *   host stamps `data-state="loaded"` and the film cross-fades in over
 *   `--sys-motion-duration-cinematic` (retires the off-ladder 1s literal).
 * - `prefers-reduced-motion` renders the poster only — no video element.
 * - So does a visitor who asked their browser to save data
 *   (`navigator.connection.saveData`): a film nobody asked for is the
 *   first thing such a visitor would rather not pay for.
 * - The film is never FETCHED before the browser has been asked those two
 *   questions: the address is withheld until then, and `preload` is
 *   `metadata`, so only what plays is downloaded.
 * - Playback is fully internal: `play()` is called once the film may run
 *   and an autoplay rejection falls back to the poster. Owners call
 *   nothing — but they may STOP it: `uiPaused` holds the film on the frame
 *   it is on (WCAG 2.2.2: motion that starts by itself and runs past five
 *   seconds needs a way to pause it; the owner draws the control).
 * - Decorative by default (`aria-hidden`); pass `uiLabel` to expose it as
 *   a labelled `img` instead.
 *
 * @uiPurpose A muted, looping background video that fades in over its poster
 *   and stays a still poster under reduced motion.
 * @uiSwiftUI none
 * @uiAliases video, background video, hero video, autoplay, poster
 * @uiNotThis A still picture is `ui-async-image`.
 */
@Component({
  selector: 'ui-ambient-video',
  template: `
    <img class="ui-ambient-video__poster" [src]="uiPoster()" alt="" />
    @if (showVideo()) {
      <video
        #video
        class="ui-ambient-video__video"
        muted
        loop
        playsinline
        preload="metadata"
        (loadeddata)="loaded.set(true)"
      ></video>
    }
  `,
  styleUrl: './ambient-video.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-ambient-video',
    '[attr.data-state]': "loaded() ? 'loaded' : 'idle'",
    '[attr.role]': "uiLabel() ? 'img' : null",
    '[attr.aria-label]': 'uiLabel() || null',
    '[attr.aria-hidden]': "uiLabel() ? null : 'true'",
  },
})
export class UiAmbientVideo {
  readonly uiSrc = input.required<string>();
  readonly uiPoster = input.required<string>();
  readonly uiLabel = input<string | undefined>(undefined);
  /**
   * Holds the film still on the frame it is on, and lets it run again when
   * cleared — what an owner binds its own pause control to. A film paused
   * before it ever started is not started: it stays its poster, or its own
   * first frame where the browser fetched one with the metadata.
   */
  readonly uiPaused = input(false);

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  /** Client-resolved; SSR keeps the video markup and never plays it. */
  private readonly reducedMotion = signal(false);
  /** The visitor asked the browser to spend less data: the poster is all. */
  private readonly savesData = signal(false);
  /** The browser has been asked, and nothing it said refuses the film. */
  private readonly cleared = signal(false);
  private readonly playbackFailed = signal(false);
  protected readonly loaded = signal(false);
  protected readonly showVideo = computed(
    () => !this.reducedMotion() && !this.savesData() && !this.playbackFailed(),
  );
  /**
   * The film's address, withheld until the browser has been asked. The
   * element is in the markup from the first render (the server's too), and
   * an element with a `src` starts fetching at once — before anyone could
   * say «reduce motion» or «save data». Without one it fetches nothing,
   * so the template binds none: the address is written with the verb
   * that follows it, below.
   */
  private readonly source = computed(() =>
    this.cleared() ? this.uiSrc() : null,
  );

  constructor() {
    // Browser-only by contract — never runs on the server. matchMedia is
    // feature-checked for DOM test environments (jsdom ships none).
    afterNextRender(() => {
      if (
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        this.reducedMotion.set(true);
        return;
      }
      if (browserSavesData()) {
        this.savesData.set(true);
        return;
      }
      this.cleared.set(true);
    });

    // The address, THEN the verb — both written here, in that order, and
    // again whenever the owner pauses or resumes or the film is swapped. A
    // `play()` on an element that is handed its `src` a moment later is
    // interrupted by the very load that `src` starts («The play() request
    // was interrupted by a new load request»), and the film would sit
    // still on its first frame; one place for both is what rules that out.
    afterRenderEffect(() => {
      const video = this.video()?.nativeElement;
      const source = this.source();
      if (!video || source === null) return;
      if (video.getAttribute('src') !== source) {
        video.setAttribute('src', source);
      }
      if (this.uiPaused()) {
        video.pause();
        return;
      }
      this.play(video);
    });
  }

  private play(video: HTMLVideoElement): void {
    // Property AND attribute: Chromium's autoplay policy checks the
    // property, which the content attribute alone doesn't always set.
    video.muted = true;
    // Some environments (jsdom) return undefined instead of a promise.
    const playback = video.play() as Promise<void> | undefined;
    playback?.catch((error: unknown) => {
      // A pause that lands before the film has started interrupts the
      // request (`AbortError`). That is the owner's doing, not the
      // browser's refusal: the film stays, to run again when asked.
      if (isAbort(error)) return;
      // Autoplay rejected — drop the film, keep the poster.
      this.playbackFailed.set(true);
      this.loaded.set(false);
    });
  }
}

/**
 * The Network Information API's `saveData`: true when the visitor turned
 * on the browser's data saver. Chromium only, and absent from the DOM
 * typings — where it is missing nobody has asked, and the film plays.
 */
function browserSavesData(): boolean {
  const connection = (
    navigator as Navigator & {
      readonly connection?: { readonly saveData?: boolean };
    }
  ).connection;
  return connection?.saveData === true;
}

function isAbort(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}
