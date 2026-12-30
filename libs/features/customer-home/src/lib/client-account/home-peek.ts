import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  Injectable,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { CustomerId } from '@creativo/domains/foundation/primitives';
import type { LoyaltyAccount } from '@creativo/domains/loyalty/entities';
import { UiPassCompanion } from '@creativo/ui/loyalty';
import { companionLook } from '../client-loyalty/companion-look';
import { CompanionMotionStore } from '../client-loyalty/companion-motion.store';

/** One greeting per client and browser tab. Keep the memory fallback when
 * session storage is disabled. Neither the balance nor the look is stored. */
@Injectable({ providedIn: 'root' })
export class HomePeekSession {
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly seen = new Set<CustomerId>();

  hasSeen(id: CustomerId): boolean {
    if (this.seen.has(id)) return true;
    try {
      return (
        this.view?.sessionStorage.getItem('client.pip.greeted.' + id) === '1'
      );
    } catch {
      return false;
    }
  }

  remember(id: CustomerId): void {
    this.seen.add(id);
    try {
      this.view?.sessionStorage.setItem('client.pip.greeted.' + id, '1');
    } catch {
      // The current page session still remembers navigation back to Home.
    }
  }
}

const OCCLUDED = '[aria-modal="true"], dialog[open], ui-toast[data-presented]';
const HOME = 'cr-tab-bar a[uiTab][aria-current="page"]';
/** A decorative greeting that misses Home's arrival is no longer relevant. */
const ARRIVAL_WINDOW_MS = 8_000;

/** The floating capsule is mounted separately, after the route. Wait until
 * it exists. This decoration is outside navigation and never a fourth tab. */
@Component({
  selector: 'lib-home-peek',
  imports: [UiPassCompanion],
  template: `
    @if (look(); as current) {
      <span
        class="home-peek__gesture"
        [attr.data-gesture]="current"
        (animationend)="finish()"
        (animationcancel)="finish()"
      >
        <ui-pass-companion [uiThumbnail]="true" [uiLook]="current" />
      </span>
    }
  `,
  host: {
    'aria-hidden': 'true',
    '[attr.data-testid]': "center() === null ? null : 'pip-home-peek'",
    '[class.showing]': 'center() !== null',
    '[style.left.px]': 'center()',
  },
  styleUrl: './home-peek.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePeek {
  readonly account = input.required<LoyaltyAccount>();

  private readonly motion = inject(CompanionMotionStore);
  private readonly session = inject(HomePeekSession);
  private readonly finished = signal(false);
  private readonly dockReady = signal(false);
  private readonly eligible = computed(() => {
    const account = this.account();
    if (
      this.finished() ||
      this.motion.paused() ||
      this.session.hasSeen(account.customerId)
    )
      return null;
    return account;
  });
  protected readonly look = companionLook(() =>
    this.dockReady() ? this.eligible() : null,
  );
  private readonly portrait = viewChild(UiPassCompanion);
  protected readonly center = signal<number | null>(null);

  constructor() {
    const doc = inject(DOCUMENT);
    const view = doc.defaultView;
    if (!view) return;
    afterRenderEffect((onCleanup) => {
      if (!this.eligible()) return;

      const cancel = () => this.finish();
      let requested = false;
      const check = () => {
        if (doc.hidden) {
          if (requested) cancel();
          return;
        }
        if (
          view.scrollY ||
          doc.querySelector(OCCLUDED) ||
          doc.activeElement?.matches('input,textarea,[contenteditable="true"]')
        ) {
          cancel();
          return;
        }
        if (!requested && doc.querySelector(HOME)) {
          observer.disconnect();
          requested = true;
          this.dockReady.set(true);
        }
      };
      const controller = new AbortController();
      const options = {
        signal: controller.signal,
        passive: true,
        capture: true,
      };
      for (const event of [
        'pointerdown',
        'keydown',
        'scroll',
        'wheel',
        'focusin',
      ]) {
        doc.addEventListener(event, cancel, options);
      }
      doc.addEventListener('visibilitychange', check, options);
      view.addEventListener('resize', cancel, options);
      const observer = new view.MutationObserver(check);
      check();
      if (!requested) {
        observer.observe(doc.body, {
          subtree: true,
          childList: true,
          attributeFilter: ['aria-current'],
        });
      }
      const expiry = view.setTimeout(cancel, ARRIVAL_WINDOW_MS);
      onCleanup(() => {
        view.clearTimeout(expiry);
        observer.disconnect();
        controller.abort();
        this.center.set(null);
        this.dockReady.set(false);
      });
    });

    afterRenderEffect((onCleanup) => {
      const account = this.eligible();
      const portrait = this.portrait();
      if (!account) return;
      if (this.look() === null) {
        this.finish();
        return;
      }
      if (!portrait || !this.look()) return;
      let disposed = false;
      const observer = new view.MutationObserver(() => {
        if (doc.querySelector(OCCLUDED)) this.finish();
      });
      onCleanup(() => {
        disposed = true;
        observer.disconnect();
      });
      void Promise.all([portrait.ready(), doc.activeViewTransition?.finished])
        .then(([decoded]) => {
          if (disposed) return;
          const tab = doc.querySelector(HOME)?.getBoundingClientRect();
          if (
            !decoded ||
            !tab?.width ||
            doc.hidden ||
            view.scrollY ||
            doc.querySelector(OCCLUDED) ||
            this.eligible() !== account
          ) {
            this.finish();
            return;
          }
          observer.observe(doc.body, {
            subtree: true,
            childList: true,
            attributeFilter: ['aria-modal', 'open', 'data-presented'],
          });
          this.session.remember(account.customerId);
          this.center.set(tab.left + tab.width / 2);
        })
        .catch(() => {
          if (!disposed) this.finish();
        });
    });
  }

  protected finish(): void {
    this.center.set(null);
    this.finished.set(true);
  }
}
