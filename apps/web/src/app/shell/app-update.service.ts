import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { SwUpdate, type VersionEvent } from '@angular/service-worker';
import { CLOCK_PORTS } from '@creativo/infrastructure/firebase-app';

/** How often an open app asks whether a new release is out. */
const CHECK_INTERVAL_MS = 30 * 60 * 1000;
/** A return to the tab asks again, unless it asked this recently. */
const CHECK_COOLDOWN_MS = 5 * 60 * 1000;
/**
 * How long nobody has touched the app before it may reload. Half an hour:
 * longer than anything the app holds only in memory stays good — a sign-in
 * code a person has gone to their mail for lasts minutes, and comes back
 * to the screen that asked for it.
 */
const QUIET_MS = 30 * 60 * 1000;
/** How often a waiting release looks for a quiet moment. */
const QUIET_POLL_MS = 60 * 1000;

/** The worker's word for «a newer release is downloaded» — Angular's, named once. */
const VERSION_READY: VersionEvent['type'] = 'VERSION_READY';

/** What is open in front of the page: an alert, a sheet. Never reloaded under. */
const OPEN_SURFACE = 'dialog[open], ui-modal-sheet[data-open]';

/** The path of a router URL, without its query or fragment. */
function pathOf(url: string): string {
  const end = url.search(/[?#]/);
  return end < 0 ? url : url.slice(0, end);
}

/**
 * Is this a moment the page may be reloaded without taking anything from
 * the person: nobody has pressed or typed for {@link QUIET_MS}, nothing is
 * open in front of the page, and no field holds the caret.
 */
export function isQuietMoment(facts: {
  readonly idleMs: number;
  readonly surfaceOpen: boolean;
  readonly editing: boolean;
}): boolean {
  return facts.idleMs >= QUIET_MS && !facts.surfaceOpen && !facts.editing;
}

/**
 * THE APP MOVES TO A NEW RELEASE BY ITSELF (2026-11-29). The service
 * worker serves the build a device already has, and downloads a newer one
 * beside it; without this, a tab or an installed app that stays open keeps
 * the old build for as long as it stays open — the owner met a sign-in
 * screen from before its redesign on staging that way.
 *
 * - **It asks.** Every {@link CHECK_INTERVAL_MS} while open, and when the
 *   tab is looked at again (at most once per {@link CHECK_COOLDOWN_MS}).
 * - **It waits for a moment that takes nothing from the person.** Once a
 *   release is downloaded (`VERSION_READY`) the next move to ANOTHER PAGE
 *   is a full page load — the person is leaving the page anyway, and a
 *   booking's draft survives a load (`sessionStorage`). A change of the
 *   query alone (the schedule's day, a booking step) is never one. For a
 *   screen that stays put all day — the schedule on the shop's tablet — it
 *   also reloads in a quiet moment ({@link isQuietMoment}): half an hour
 *   untouched, nothing open, no caret in a field.
 * - **A broken cache reloads at once** (`unrecoverable`): the worker cannot
 *   serve the build it promised, and only a load repairs that.
 *
 * A release that failed to download changes nothing: the next check tries
 * again. Inert where there is no service worker (the dev server, the
 * emulator builds, a browser without one).
 */
@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  /** Absent where the app registers no service worker (a spec, a server render). */
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  /** A newer release is downloaded and waiting for its moment. */
  private ready = false;
  private lastCheckMs = 0;
  private lastInputMs = 0;
  /** The instant, off the app's clock — bound once the service starts. */
  private now: () => number = () => 0;

  constructor() {
    const view = this.document.defaultView;
    if (this.updates?.isEnabled !== true || view === null) return;
    const updates = this.updates;
    const destroyRef = inject(DestroyRef);
    // The app's clock, asked for only where there is a worker to watch.
    const clock = inject(CLOCK_PORTS);
    this.now = () => clock.nowUtcMs();
    this.lastCheckMs = this.now();
    this.lastInputMs = this.now();

    const versions = updates.versionUpdates.subscribe((event) => {
      if (event.type === VERSION_READY) this.ready = true;
    });
    const broken = updates.unrecoverable.subscribe(() => this.load(null));
    const moves = this.router.events.subscribe((event) => {
      if (!(event instanceof NavigationStart) || !this.ready) return;
      // Leaving the page: the load takes its place.
      if (pathOf(event.url) !== pathOf(this.router.url)) this.load(event.url);
    });

    const touched = (): void => {
      this.lastInputMs = this.now();
    };
    const looked = (): void => {
      if (this.document.visibilityState !== 'visible') return;
      if (this.ready) this.loadIfQuiet();
      else if (this.now() - this.lastCheckMs >= CHECK_COOLDOWN_MS) {
        this.check();
      }
    };
    const listening = { passive: true, capture: true } as const;
    this.document.addEventListener('pointerdown', touched, listening);
    this.document.addEventListener('keydown', touched, listening);
    this.document.addEventListener('visibilitychange', looked);

    const checking = view.setInterval(() => this.check(), CHECK_INTERVAL_MS);
    // Looked at or put away: a tab nobody has touched for that long is
    // reloaded where it stands.
    const waiting = view.setInterval(() => {
      if (this.ready) this.loadIfQuiet();
    }, QUIET_POLL_MS);

    destroyRef.onDestroy(() => {
      versions.unsubscribe();
      broken.unsubscribe();
      moves.unsubscribe();
      this.document.removeEventListener('pointerdown', touched, listening);
      this.document.removeEventListener('keydown', touched, listening);
      this.document.removeEventListener('visibilitychange', looked);
      view.clearInterval(checking);
      view.clearInterval(waiting);
    });
  }

  /** Asks the server for a newer release; a failed ask (offline) is the next ask's to repeat. */
  private check(): void {
    this.lastCheckMs = this.now();
    void this.updates?.checkForUpdate().catch(() => undefined);
  }

  private loadIfQuiet(): void {
    const active = this.document.activeElement;
    const quiet = isQuietMoment({
      idleMs: this.now() - this.lastInputMs,
      surfaceOpen: this.document.querySelector(OPEN_SURFACE) !== null,
      editing:
        active instanceof HTMLElement &&
        (active.isContentEditable || active.matches('input, textarea, select')),
    });
    if (quiet) this.load(null);
  }

  /** One full page load — of `url`, or of the page as it stands. Once: a load is already on its way after it. */
  private load(url: string | null): void {
    this.ready = false;
    const location = this.document.location;
    if (url === null) location.reload();
    else location.assign(url);
  }
}
