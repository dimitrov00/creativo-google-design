import {
  DOCUMENT,
  DestroyRef,
  Injectable,
  computed,
  inject,
  signal,
} from '@angular/core';

const MOTION_KEY = 'client.pip.motion';

/** One device preference for the pass and its preview. System Reduce Motion
 *  temporarily takes precedence without overwriting the visitor's choice. */
@Injectable({ providedIn: 'root' })
export class CompanionMotionStore {
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly media = this.view?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private readonly reduced = signal(this.media?.matches ?? false);
  private readonly enabled = signal(this.readEnabled());
  readonly reducedMotion = this.reduced.asReadonly();
  readonly paused = computed(() => this.reduced() || !this.enabled());

  constructor() {
    const media = this.media;
    if (!media) return;
    const follow = (event: MediaQueryListEvent) =>
      this.reduced.set(event.matches);
    media.addEventListener('change', follow);
    inject(DestroyRef).onDestroy(() =>
      media.removeEventListener('change', follow),
    );
  }

  setEnabled(enabled: boolean): void {
    this.enabled.set(enabled);
    try {
      if (enabled) this.view?.localStorage.removeItem(MOTION_KEY);
      else this.view?.localStorage.setItem(MOTION_KEY, 'off');
    } catch {
      // The in-memory choice still applies while this app is open.
    }
  }

  private readEnabled(): boolean {
    try {
      return this.view?.localStorage.getItem(MOTION_KEY) !== 'off';
    } catch {
      return true;
    }
  }
}
