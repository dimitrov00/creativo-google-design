import { describe, expect, it } from 'vitest';
import {
  type PageCacheView,
  reloadWhenRestoredFromPageCache,
} from './page-cache-restore';

/** A stand-in window: keeps the `pageshow` listeners and counts reloads. */
function harness() {
  const listeners: Array<(event: { readonly persisted: boolean }) => void> = [];
  let reloads = 0;
  const view: PageCacheView = {
    addEventListener: (_type, listener) => {
      listeners.push(listener);
    },
    location: {
      reload: () => {
        reloads++;
      },
    },
  };
  return {
    view,
    show: (persisted: boolean) => {
      for (const listener of listeners) listener({ persisted });
    },
    reloads: () => reloads,
  };
}

describe('reloadWhenRestoredFromPageCache', () => {
  it('reloads a page restored from the back/forward cache', () => {
    const page = harness();
    reloadWhenRestoredFromPageCache(page.view);

    page.show(true);

    expect(page.reloads()).toBe(1);
  });

  it('leaves a first load and a reload alone', () => {
    const page = harness();
    reloadWhenRestoredFromPageCache(page.view);

    page.show(false);

    expect(page.reloads()).toBe(0);
  });

  it('does nothing until the page is shown', () => {
    const page = harness();

    reloadWhenRestoredFromPageCache(page.view);

    expect(page.reloads()).toBe(0);
  });

  it('reads the flag off the event a real window dispatches', () => {
    let reloads = 0;
    reloadWhenRestoredFromPageCache({
      addEventListener: (type, listener) =>
        window.addEventListener(type, listener),
      location: {
        reload: () => {
          reloads++;
        },
      },
    });

    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: false }),
    );
    expect(reloads).toBe(0);

    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    );
    expect(reloads).toBe(1);
  });
});
