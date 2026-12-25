import { DestroyRef, inject, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  type Params,
  Router,
  type Event as RouterEvent,
  type UrlTree,
} from '@angular/router';

/** A page's address-bar write, asked for and not always made at once. */
export interface PageQueryWrite {
  /** Asks for the query to be written. */
  readonly ask: () => void;
  /** A write was asked for and has not gone out. */
  readonly isOwed: () => boolean;
}

/**
 * A PAGE STATES ITSELF IN ITS OWN QUERY, AND NEVER IN A TAP'S PLACE — the
 * schedule's and «Анализи»'s address-bar write. `query` is read when the
 * write goes out, so it states the last record. Called in an injection
 * context, by a store the page provides.
 *
 * - **On the next task, coalesced.** A page's route-input effects ask from
 *   inside the ACTIVATION of its own first navigation, and a navigation
 *   started there re-enters the router before that one has settled — the
 *   schedule hung a tab that way (2026-09-23). Parameters stated in one
 *   tick are one navigation. `ready` holds the write back further.
 * - **`replaceUrl`, merged.** Back leaves the page; it does not walk back
 *   through the picks.
 * - **A navigation that leaves outranks it.** The router keeps only the
 *   newest navigation, so a write sent while a tapped page's chunk was still
 *   loading cancelled the tap (2026-12-25). The write is sent only while the
 *   page is showing and nothing is under way to another path.
 * - **A write that did not go out is owed.** Held back, or cancelled by a tap
 *   that came just after it, it is sent once the router has settled with the
 *   page still showing: the tap failed, or a parked page
 *   (`RouteReuseStrategy`) came back. A page destroyed or parked by then
 *   writes nothing, so it never takes the person back to itself.
 */
export function injectPageQueryWrite(options: {
  readonly query: () => Params;
  readonly ready?: () => Promise<void>;
}): PageQueryWrite {
  const router = inject(Router);
  const route = inject(ActivatedRoute);
  const destroyRef = inject(DestroyRef);
  const { query, ready } = options;

  let owed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** The write under way, by its navigation's id. */
  let sentId: number | null = null;

  const pathOf = (url: UrlTree) =>
    router.serializeUrl(url).replace(/[?#].*$/, '');

  /** The page is on screen, and nothing under way leaves its path. */
  const showing = (): boolean => {
    const own = pathOf(router.createUrlTree([], { relativeTo: route }));
    const underWay = untracked(router.currentNavigation);
    return (
      pathOf(router.parseUrl(router.url)) === own &&
      (underWay === null ||
        pathOf(underWay.finalUrl ?? underWay.extractedUrl) === own)
    );
  };

  const send = (): void => {
    if (!owed || destroyRef.destroyed || !showing()) return;
    owed = false;
    // Forgotten first: a write that takes an older write's place owes nothing for it.
    sentId = null;
    void router.navigate([], {
      relativeTo: route,
      queryParams: query(),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    sentId = untracked(router.currentNavigation)?.id ?? null;
  };

  const queue = (): void => {
    timer ??= setTimeout(() => {
      timer = null;
      if (ready === undefined) send();
      else void ready().then(send);
    }, 0);
  };

  router.events.pipe(takeUntilDestroyed(destroyRef)).subscribe((event) => {
    if (!isSettled(event)) return;
    if (event.id === sentId) {
      sentId = null;
      owed ||= isSuperseded(event);
    }
    if (owed) queue();
  });
  destroyRef.onDestroy(() => {
    if (timer !== null) clearTimeout(timer);
  });

  return {
    ask: () => {
      owed = true;
      queue();
    },
    isOwed: () => owed,
  };
}

type SettledEvent =
  NavigationEnd | NavigationCancel | NavigationError | NavigationSkipped;

function isSettled(event: RouterEvent): event is SettledEvent {
  return (
    event instanceof NavigationEnd ||
    event instanceof NavigationCancel ||
    event instanceof NavigationError ||
    event instanceof NavigationSkipped
  );
}

function isSuperseded(event: SettledEvent): boolean {
  return (
    event instanceof NavigationCancel &&
    event.code === NavigationCancellationCode.SupersededByNewNavigation
  );
}
