import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  afterRenderEffect,
  inject,
  input,
  viewChild,
} from '@angular/core';

export type UiCompanionLook =
  'sleeping' | 'awake' | 'styled' | 'dapper' | 'golden';

/**
 * Pip is a decorative illustration unless hosted on a named button.
 * Project the button directly into ui-pass-card so it remains a sibling
 * of the pass image. The calling screen provides the current mood and wording.
 *
 * @uiPartOf ui-pass-card
 * @uiPurpose Draws the pass companion. The eyes follow the pointer or scroll
 *   while visible. A thumbnail, paused scene or reduced motion stays still.
 */
@Component({
  selector: 'button[uiPassCompanion], ui-pass-companion',
  template: `
    <span #pose class="ui-pass-companion__pose" aria-hidden="true">
      @if (uiLook() !== 'sleeping') {
        <span class="ui-pass-companion__hand"></span>
      }
      <span class="ui-pass-companion__head">
        @if (uiLook() !== 'sleeping') {
          <span class="ui-pass-companion__gaze">
            <span class="ui-pass-companion__left"></span>
            <span class="ui-pass-companion__right"></span>
          </span>
        }
      </span>
      @if (uiLook() === 'dapper' || uiLook() === 'golden') {
        <span class="ui-pass-companion__shine"></span>
      }
    </span>
  `,
  host: {
    class: 'ui-pass-companion',
    '[attr.data-look]': 'uiLook()',
    '[attr.data-thumbnail]': "uiThumbnail() ? '' : null",
  },
  styleUrl: './pass-card.companion.css',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiPassCompanion {
  /** The appearance to draw, independent of any points policy. */
  readonly uiLook = input.required<UiCompanionLook>();
  /** Draw a small, still preview for a picker. */
  readonly uiThumbnail = input(false);
  /** Stop all motion and input tracking, including behind a modal. */
  readonly uiPaused = input(false);

  private readonly pose = viewChild.required<ElementRef<HTMLElement>>('pose');

  /** One-shot greetings wait for the same bundled artwork as the pass. */
  async ready(): Promise<boolean> {
    const element = this.pose().nativeElement;
    const view = element.ownerDocument.defaultView;
    if (!view) return false;
    const source = /^url\(["']?(.*?)["']?\)$/.exec(
      view.getComputedStyle(element).backgroundImage,
    )?.[1];
    if (!source) return false;
    const sprite = new view.Image();
    sprite.src = source;
    try {
      await sprite.decode();
      return true;
    } catch {
      return false;
    }
  }

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect((onCleanup) => {
      if (this.uiThumbnail() || this.uiPaused()) return;
      const view = host.ownerDocument.defaultView;
      if (!view?.matchMedia || !view.IntersectionObserver) return;

      const sleeping = this.uiLook() === 'sleeping';
      const reduce = view.matchMedia('(prefers-reduced-motion: reduce)');
      let inView = false;
      let disposed = false;
      let stop: (() => void) | undefined;
      const sync = () => {
        const play = inView && !reduce.matches && !host.ownerDocument.hidden;
        host.toggleAttribute('data-playing', play);
        if (!play) {
          stop?.();
          stop = undefined;
        } else if (!sleeping && !stop) {
          stop = followGaze(host, view);
        }
      };
      const observer = new view.IntersectionObserver(([entry]) => {
        if (disposed) return;
        inView = entry?.isIntersecting ?? false;
        sync();
      });
      observer.observe(host);
      reduce.addEventListener('change', sync);
      host.ownerDocument.addEventListener('visibilitychange', sync);
      onCleanup(() => {
        disposed = true;
        observer.disconnect();
        reduce.removeEventListener('change', sync);
        host.ownerDocument.removeEventListener('visibilitychange', sync);
        host.removeAttribute('data-playing');
        stop?.();
      });
    });
  }
}

/** At most one geometry read per input frame. Only the local pose is kept.
 * A scroll looks toward the newly revealed content, then returns to idle. */
function followGaze(host: HTMLElement, view: Window): () => void {
  const doc = host.ownerDocument;
  let frame = 0;
  let rest = 0;
  let point: PointerEvent | null = null;
  let lastTop = host.getBoundingClientRect().top;

  function release() {
    point = null;
    host.removeAttribute('data-watching');
    host.style.removeProperty('--pip-x');
    host.style.removeProperty('--pip-y');
  }

  function look() {
    frame = 0;
    const rect = host.getBoundingClientRect();
    const x = point ? point.clientX - rect.left - 0.45 * rect.width : 0;
    const y = point
      ? point.clientY - rect.top - 0.43 * rect.height
      : (lastTop - rect.top) * 18;
    lastTop = rect.top;
    const reach = Math.max(0.7 * rect.width, Math.hypot(x, y), 1);
    host.style.setProperty('--pip-x', (x / reach).toFixed(2));
    host.style.setProperty('--pip-y', (y / reach).toFixed(2));
    host.setAttribute('data-watching', '');
    view.clearTimeout(rest);
    rest = view.setTimeout(release, point ? 2200 : 850);
    point = null;
  }

  function schedule(event?: PointerEvent) {
    point = event ?? null;
    if (!frame) frame = view.requestAnimationFrame(look);
  }

  function onScroll() {
    schedule();
  }

  doc.addEventListener('pointermove', schedule, { passive: true });
  doc.addEventListener('pointerdown', schedule, { passive: true });
  doc.addEventListener('scroll', onScroll, { passive: true, capture: true });
  return () => {
    doc.removeEventListener('pointermove', schedule);
    doc.removeEventListener('pointerdown', schedule);
    doc.removeEventListener('scroll', onScroll, true);
    view.cancelAnimationFrame(frame);
    view.clearTimeout(rest);
    release();
  };
}
