import { DOCUMENT, ViewportScroller } from '@angular/common';
import {
  DestroyRef,
  inject,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';

/** A window scroll offset, `[x, y]` in CSS pixels. */
export type ScrollOffset = readonly [number, number];

/** How many pages' offsets are kept for back and forward. */
const SAVED_PAGES = 50;

/**
 * How long a page returned to on back is followed as its content loads: a
 * page that renders before its data is too short at first to reach where
 * the person left it.
 */
const FOLLOW_MS = 1500;

/** A touch, a wheel or a key: the person has the page, the app lets go. */
const TAKES_THE_PAGE = ['pointerdown', 'wheel', 'touchstart', 'keydown'];

/** The path of a router URL, without its query or fragment. */
function pathOf(url: string): string {
  const end = url.search(/[?#]/);
  return end < 0 ? url : url.slice(0, end);
}

/**
 * Where the window goes once a navigation lands, or `null` to leave it:
 *
 * - a new page opens at its top (Apple HIG: a pushed view starts at its
 *   top), as a tap on a row at the foot of Profile would otherwise land
 *   halfway down the next page;
 * - back and forward return to where the person was on that page;
 * - a navigation that keeps the path is the page's own change — the
 *   schedule's day and filter, the analytics period, a booking step — and
 *   the page owns its scroll (booking already lifts itself to the top);
 * - a URL with an anchor is the browser's to scroll.
 */
export function landingScroll(move: {
  readonly fromUrl: string;
  readonly toUrl: string;
  /** A back or forward press, with where that page was left, if known. */
  readonly back: boolean;
  readonly saved: ScrollOffset | undefined;
}): ScrollOffset | null {
  if (pathOf(move.fromUrl) === pathOf(move.toUrl)) return null;
  if (move.toUrl.includes('#')) return null;
  if (move.back) return move.saved ?? [0, 0];
  return [0, 0];
}

/**
 * WHERE A PAGE OPENS (owner, 2026-12-15). Applies {@link landingScroll} to
 * every navigation but the first, which is the browser's (a reload, a
 * deep link). The router's own `scrollPositionRestoration` cannot be used:
 * it lifts the page on every navigation, a `?day=` change included.
 */
export function providePageScroll(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const router = inject(Router);
    const scroller = inject(ViewportScroller);
    const document = inject(DOCUMENT);
    const view = document.defaultView;
    const saved = new Map<number, ScrollOffset>();
    let shownId = 0;
    let shownUrl = '';
    let back = false;
    let restoredId = 0;
    let letGo = (): void => undefined;

    const scrollTo = (offset: ScrollOffset): void =>
      scroller.scrollToPosition([offset[0], offset[1]], {
        behavior: 'instant',
      });

    /** Scroll there, and on back keep up with the page as it grows. */
    const land = (offset: ScrollOffset): void => {
      scrollTo(offset);
      const reached = (): boolean =>
        scroller.getScrollPosition()[1] >= offset[1] - 1;
      if (
        reached() ||
        view === null ||
        typeof view.ResizeObserver === 'undefined'
      ) {
        return;
      }
      const growth = new view.ResizeObserver(() => {
        scrollTo(offset);
        if (reached()) letGo();
      });
      const timer = view.setTimeout(() => letGo(), FOLLOW_MS);
      letGo = () => {
        growth.disconnect();
        view.clearTimeout(timer);
        for (const type of TAKES_THE_PAGE) {
          view.removeEventListener(type, letGo, true);
        }
        letGo = () => undefined;
      };
      growth.observe(document.body);
      for (const type of TAKES_THE_PAGE) {
        view.addEventListener(type, letGo, { capture: true, passive: true });
      }
    };

    // The app restores on back; the browser jumping the outgoing page
    // first would only flicker.
    scroller.setHistoryScrollRestoration('manual');

    const subscription = router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        letGo();
        saved.delete(shownId);
        saved.set(shownId, scroller.getScrollPosition());
        if (saved.size > SAVED_PAGES) {
          saved.delete(saved.keys().next().value as number);
        }
        back = event.navigationTrigger === 'popstate';
        restoredId = event.restoredState?.navigationId ?? 0;
      } else if (event instanceof NavigationEnd) {
        const first = shownId === 0;
        const offset = landingScroll({
          fromUrl: shownUrl,
          toUrl: event.urlAfterRedirects,
          back,
          saved: saved.get(restoredId),
        });
        shownId = event.id;
        shownUrl = event.urlAfterRedirects;
        if (first || offset === null) return;
        // After the new page has rendered — whichever comes first, as the
        // router's own scroller waits.
        let done = false;
        const scroll = (): void => {
          if (done) return;
          done = true;
          land(offset);
        };
        setTimeout(scroll);
        requestAnimationFrame(scroll);
      }
    });
    inject(DestroyRef).onDestroy(() => {
      subscription.unsubscribe();
      letGo();
    });
  });
}
