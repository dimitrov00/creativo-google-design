import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

export type UiCompanionLook =
  'sleeping' | 'awake' | 'styled' | 'dapper' | 'golden';

/** How long the pleased face stays after a tap. */
const PLEASED_MS = 1100;
/** How long the eyes hold a direction once the pointer or the page rests. */
const GAZE_MS = 1400;

/** One look: his hair, and the white lines drawn on it. */
interface Hair {
  readonly shape: string;
  /** The hairline, or the band of the crown. */
  readonly line: string;
  readonly comb: string | null;
}

/** The hair says how far the grooming has come. The face never changes. */
const HAIR: Readonly<Record<UiCompanionLook, Hair>> = {
  sleeping: {
    shape:
      'M15 52c-4-13 1-25 12-32-2-4-1-8 3-11 1 4 4 6 8 6 1-3 4-5 8-5-1 2-1 4 0 5 16-1 30 5 35 15 3 0 5 1 6 3-2 1-3 2-5 3 1 5 1 10-1 16z',
    line: 'M23 49c1-7 4-10 9-11 3 4 8 5 13 4 3 3 9 3 13 0 4 2 9 1 13-2 2 2 3 5 3 9',
    comb: null,
  },
  awake: {
    shape:
      'M15 53c-3-6-8-15-8-23 4 1 7 2 10 5-1-8 1-15 5-21 5 3 8 7 10 12 2-8 7-14 14-18 2 6 2 11 1 16 5-6 11-9 18-10 0 6-2 11-5 15 6-3 13-3 19-1-3 8-7 15-10 25z',
    line: 'M23 50c0-5 2-9 7-12l9 7 9-9 9 9 9-7c5 3 7 7 7 12',
    comb: null,
  },
  styled: {
    shape:
      'M16 53c-4-14-4-28 3-34 2-9 14-16 30-16 17 0 30 6 34 16-5-1-9-1-13 0 7 2 12 6 13 13 1 6 0 14-3 21z',
    line: 'M23 50c0-7 2-11 7-13 12 5 28 4 39-4 4 4 5 10 5 17',
    comb: 'M30 24c7-8 17-10 28-8',
  },
  dapper: {
    shape: 'M16 53C10 36 13 17 26 13 38 4 63 2 76 11c10 7 10 26 4 42z',
    line: 'M23 50c0-8 2-12 7-14 13 4 28 2 38-3 5 4 6 10 6 17',
    comb: 'M30 36 25 21M42 23c8-6 19-7 29-3',
  },
  golden: {
    shape:
      'M16 53c-2-7-2-12 0-17L11.5 14.5a3 3 0 0 1 4.7-3L31 22 45.5 5.5a3.2 3.2 0 0 1 5 0L65 22l14.8-10.5a3 3 0 0 1 4.7 3L80 36c2 5 2 10 0 17z',
    line: 'M18 37h60',
    comb: null,
  },
};

/**
 * PIP, THE COMPANION: a small flat character who looks over the top edge of
 * the panel below him, hands on it. One colour, white marks, no outline: he
 * is drawn like the icons he stands beside. His hair is the only thing that
 * changes between looks, from slept-on to crowned.
 *
 * WHERE HE STANDS. His host ends exactly at the edge he looks over, so he is
 * placed with no gap above that panel. The hands hang over it, cut out of it
 * by a ring in its own colour (`--ui-companion-ledge`). A thumbnail is a bust
 * with no hands, for a list row.
 *
 * MOTION ANSWERS A PERSON. He rises once when he appears and blinks twice,
 * all within five seconds, then rests. After that his eyes follow the pointer
 * or the scroll, and a tap on the button form makes him hop. He never loops,
 * so there is nothing to pause (WCAG 2.2.2). Reduced motion keeps him still
 * and still changes his face on a tap.
 *
 * He is decoration. `ui-companion` is hidden from assistive tech by its
 * caller or stands beside words; `button[uiCompanion]` is named by its caller
 * for what a tap does. What he says is the caller's, in the panel.
 *
 * @uiPurpose Draws Pip, the companion who looks over the edge of a panel and
 *   reacts to the pointer, the scroll and a tap.
 * @uiSwiftUI none
 * @uiAliases companion, mascot, character, buddy, pip
 * @uiNotThis A person's picture is `ui-avatar`; an earned award is `ui-medal`.
 * @uiCssVar --ui-companion-ledge The colour of the panel he looks over, in
 *   place of the page surface: the ring that cuts his hands out of it.
 */
@Component({
  selector: 'button[uiCompanion], ui-companion',
  template: `
    <span class="ui-companion__window" aria-hidden="true">
      <svg class="ui-companion__body" viewBox="0 0 96 80" focusable="false">
        <path
          d="M16 52a11 11 0 0 1 11-11h42a11 11 0 0 1 11 11v2.2a7 7 0 0 1 0 13.6V124H16V67.8a7 7 0 0 1 0-13.6z"
        />
        <g class="ui-companion__hair">
          <path [attr.d]="hair().shape" />
          <path class="ui-companion__line" [attr.d]="hair().line" />
          @if (hair().comb; as comb) {
            <path class="ui-companion__line" [attr.d]="comb" />
          }
        </g>
        <g class="ui-companion__face">
          @if (pleased()) {
            <path
              class="ui-companion__line"
              [attr.d]="
                bearded()
                  ? 'M30.5 56c2-5 8.5-5 10.5 0M55 56c2-5 8.5-5 10.5 0'
                  : 'M30.5 60c2-5 8.5-5 10.5 0M55 60c2-5 8.5-5 10.5 0'
              "
            />
          } @else if (uiLook() === 'sleeping') {
            <path
              class="ui-companion__line"
              d="M30 58c2.5 3.5 8.5 3.5 11 0M55 58c2.5 3.5 8.5 3.5 11 0"
            />
          } @else {
            <g class="ui-companion__eyes">
              @for (x of [32, 56.5]; track x) {
                <rect
                  [attr.x]="x"
                  [attr.y]="bearded() ? 47 : 51"
                  width="7.5"
                  height="14"
                  rx="3.75"
                />
              }
            </g>
          }
          @if (bearded()) {
            <path
              d="M48 68.5c-2.6 3.6-9.5 4.8-15 .8 2.2.2 3.8-.8 5-2.6 2.6-3.6 7.6-3.6 10-.4 2.4-3.2 7.4-3.2 10 .4 1.2 1.8 2.8 2.8 5 2.6-5.5 4-12.4 2.8-15-.8z"
            />
          }
        </g>
      </svg>
    </span>
    @if (!uiThumbnail()) {
      <svg
        class="ui-companion__hands"
        viewBox="0 0 96 16"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="5" y="3" width="15" height="11" rx="5.5" />
        <rect x="76" y="3" width="15" height="11" rx="5.5" />
      </svg>
    }
  `,
  styleUrl: './companion.css',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ui-companion',
    '[attr.data-look]': 'uiLook()',
    '[attr.data-thumbnail]': "uiThumbnail() ? '' : null",
    '[attr.data-hop]': 'hop()',
    '(click)': 'greet()',
  },
})
export class UiCompanion {
  /** How he is groomed, independent of what earned it. */
  readonly uiLook = input.required<UiCompanionLook>();
  /** A small, still bust for a list row. */
  readonly uiThumbnail = input(false);

  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly isButton = this.host.localName === 'button';
  private readonly taps = signal(0);
  private rest: ReturnType<typeof setTimeout> | undefined;

  protected readonly pleased = signal(false);
  protected readonly hair = computed(() => HAIR[this.uiLook()]);
  protected readonly bearded = computed(
    () => this.uiLook() === 'dapper' || this.uiLook() === 'golden',
  );
  /** Two names for one hop: a second tap mid-hop starts a new one. */
  protected readonly hop = computed(() => {
    const taps = this.taps();
    return taps === 0 ? null : taps % 2 ? 'odd' : 'even';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.rest));
    afterRenderEffect((onCleanup) => {
      if (this.uiThumbnail() || this.uiLook() === 'sleeping') return;
      onCleanup(followGaze(this.host));
    });
  }

  protected greet(): void {
    if (!this.isButton) return;
    this.taps.update((taps) => taps + 1);
    this.pleased.set(true);
    clearTimeout(this.rest);
    this.rest = setTimeout(() => this.pleased.set(false), PLEASED_MS);
  }
}

/** The eyes answer the pointer and the scroll while he is on screen, with at
 * most one geometry read per frame, and come back to the middle at rest. */
function followGaze(host: HTMLElement): () => void {
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  if (!view?.matchMedia || !view.IntersectionObserver) return () => undefined;

  const still = view.matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let timer = 0;
  let point: PointerEvent | null = null;
  let lastTop = 0;
  let listening: AbortController | null = null;

  const release = () => {
    host.style.removeProperty('--pip-x');
    host.style.removeProperty('--pip-y');
  };
  const look = () => {
    frame = 0;
    const rect = host.getBoundingClientRect();
    const x = point ? point.clientX - rect.left - rect.width / 2 : 0;
    const y = point
      ? point.clientY - rect.top - rect.height * 0.7
      : (lastTop - rect.top) * 12;
    lastTop = rect.top;
    point = null;
    const reach = Math.max(rect.width, Math.hypot(x, y), 1);
    host.style.setProperty('--pip-x', (x / reach).toFixed(2));
    host.style.setProperty('--pip-y', (y / reach).toFixed(2));
    view.clearTimeout(timer);
    timer = view.setTimeout(release, GAZE_MS);
  };
  const request = () => {
    if (!frame) frame = view.requestAnimationFrame(look);
  };
  const stop = () => {
    listening?.abort();
    listening = null;
    view.cancelAnimationFrame(frame);
    frame = 0;
    view.clearTimeout(timer);
    release();
  };
  const start = () => {
    listening = new AbortController();
    lastTop = host.getBoundingClientRect().top;
    const options = { passive: true, signal: listening.signal };
    const follow = (event: PointerEvent) => {
      point = event;
      request();
    };
    doc.addEventListener('pointermove', follow, options);
    doc.addEventListener('pointerdown', follow, options);
    doc.addEventListener('scroll', request, { ...options, capture: true });
  };

  let inView = false;
  const sync = () => {
    const live = inView && !still.matches;
    if (live && !listening) start();
    else if (!live && listening) stop();
  };
  const observer = new view.IntersectionObserver((entries) => {
    inView = entries.at(-1)?.isIntersecting ?? false;
    sync();
  });
  observer.observe(host);
  still.addEventListener('change', sync);
  return () => {
    observer.disconnect();
    still.removeEventListener('change', sync);
    stop();
  };
}
