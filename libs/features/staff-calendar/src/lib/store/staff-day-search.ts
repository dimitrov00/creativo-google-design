import { Injector, type Signal, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { type Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { BookingPolicy } from '@creativo/domains/booking/components';
import { ClientIssueKind } from '@creativo/domains/customers/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  AppointmentReadPorts,
  SchedulingReadPorts,
} from '@creativo/domains/scheduling/ports';
import type { ClientIssuePorts } from '@creativo/domains/contracts/ports';
import type {
  TimeZone,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ClientIssueSystem } from '@creativo/domains/customers/systems';
import { SearchWindowSystem } from '@creativo/domains/booking/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { routePatternOf } from '@creativo/infrastructure/port-tokens';
import { runViewTransition } from '../shared/view-transition';
import { UTC_ZONE } from './staff-day-geometry';

export interface StaffDaySearchDeps {
  readonly appointments: AppointmentReadPorts;
  readonly scheduling: SchedulingReadPorts;
  readonly issues: ClientIssuePorts;
  readonly router: Router;
  readonly injector: Injector;
  readonly zone: Signal<TimeZone | null>;
  readonly readNow: () => UtcEpochMs;
}

export interface StaffDaySearch {
  readonly searching: Signal<boolean>;
  readonly searchLoading: Signal<boolean>;
  readonly pool: Signal<readonly Appointment[]>;
  readonly window: Signal<readonly Appointment[]>;
  readonly searchCapped: Signal<boolean>;
  readonly searchStale: Signal<boolean>;
  readonly policy: Signal<BookingPolicy>;
  readonly openSearch: () => Promise<void>;
  readonly closeSearch: () => void;
  readonly openImmediate: () => void;
  readonly ensureWindow: () => Promise<void>;
  readonly invalidateSearchWindow: () => void;
  readonly reloadSearchPool: () => Promise<void>;
}

/**
 * Staff schedule search overlay state, horizon window caching, and cap issue
 * reporting for `StaffDayStore`. Must be invoked within an Angular injection
 * context (for `toSignal`).
 */
export function createStaffDaySearch(deps: StaffDaySearchDeps): StaffDaySearch {
  const _searching = signal(false);
  const _searchLoading = signal(false);

  /**
   * The window the search matches against: every visit from 60 days back to
   * the booking horizon (`SearchWindowSystem.rangeOf`), read when search
   * opens and again only when it is stale — older than
   * `SEARCH_WINDOW_MAX_AGE_MINUTES`, or this device wrote a visit since
   * (`invalidateSearchWindow`). The old window stays on screen while the new
   * one is read.
   *
   * Not live and not re-fetched per keystroke: the shop's book does not
   * change between two letters, and a listener held open for as long as a
   * field has text in it is a second subscription over the whole collection.
   */
  const _pool = signal<readonly Appointment[]>([]);

  /** The window stopped at its cap on a side — the sheet says it shows the nearest. */
  const _searchCapped = signal(false);

  /** The last refresh failed, so the window on screen may be out of date. */
  const _searchStale = signal(false);

  let windowLoadedAtUtcMs: UtcEpochMs | null = null;
  let windowInvalidated = false;
  let windowLoad: Promise<void> | null = null;

  /** The tenant's booking policy (its horizon sets how far ahead the window reaches). */
  const policy = toSignal(
    deps.scheduling.observePolicy().pipe(
      filter((answer) => answer.ok),
      map((answer) => answer.value),
    ),
    { initialValue: BookingPolicy.DEFAULT },
  );

  /**
   * The window hit its per-side cap, so the search sees fewer visits than
   * the window holds: the condition `2026-11-03-staff-search.md` names as the
   * signal for reopening its alternatives B and C. The route's pattern is
   * all it says; a reporter fault never reaches the search.
   */
  const reportCappedWindow = (): void => {
    try {
      deps.issues.reportClientIssues([
        ClientIssueSystem.compose({
          clientIssueKind: ClientIssueKind.SearchWindowCapped,
          errorName: null,
          documentPath: null,
          fieldName: null,
          routePattern: routePatternOf(deps.router),
          topFrame: null,
          message: null,
          release: null,
        }),
      ]);
    } catch {
      // A report is a courtesy: the search carries on without it.
    }
  };

  const loadWindow = async (): Promise<void> => {
    // Before the shop's zone is known the range is read in UTC — a day's
    // slack at the window's far edges, so the search never waits on the zone.
    const zone = untracked(deps.zone) ?? (UTC_ZONE.ok ? UTC_ZONE.value : null);
    if (zone === null) return;
    const now = deps.readNow();
    const bounds = SearchWindowSystem.boundsOf(
      SearchWindowSystem.rangeOf(
        untracked(policy),
        ZonedTimeSystem.shopNow(now, zone).localDate,
      ),
      zone,
    );
    _searchLoading.set(true);
    // A write that lands while this read is out marks the window again.
    windowInvalidated = false;
    try {
      const result = await deps.appointments.searchAppointmentWindow(
        bounds.fromUtcMs,
        bounds.toUtcMs,
        now,
        SearchWindowSystem.SEARCH_CAP_PER_SIDE,
      );
      if (result.ok) {
        _pool.set(result.value.appointments);
        _searchCapped.set(result.value.capped);
        if (result.value.capped) reportCappedWindow();
        _searchStale.set(false);
        windowLoadedAtUtcMs = now;
      } else {
        windowInvalidated = true;
        _searchStale.set(true);
      }
    } finally {
      _searchLoading.set(false);
    }
  };

  /**
   * Read the window now — `SearchWindowSystem.rangeOf` the policy's horizon,
   * as instants in the shop's zone (`searchAppointmentWindow`, the range
   * `utcEpochMs` is for). One read at a time: a call that finds one under
   * way waits for it. A failed read keeps the window on screen and says it
   * may be out of date; with no zone yet there is no "today" to reach from.
   */
  const reloadSearchPool = (): Promise<void> => {
    windowLoad ??= loadWindow().finally(() => {
      windowLoad = null;
    });
    return windowLoad;
  };

  /** The window, read if nobody has yet or it is stale — the add-client page's way in too. */
  const ensureWindow = async (): Promise<void> => {
    const stale = SearchWindowSystem.isStale(
      windowLoadedAtUtcMs,
      deps.readNow(),
      windowInvalidated,
    );
    if (stale) await reloadSearchPool();
  };

  /**
   * This device wrote a visit (booked, moved, cancelled…): the window it
   * holds is out of date, so the next opening of the search reads it again
   * — and, with the search OPEN (a visit opened from its results is changed
   * in the sheet over it), it reads it now, so the results say what was just
   * written. A read already out began before the write, so the window is
   * read once more after it.
   */
  const invalidateSearchWindow = (): void => {
    windowInvalidated = true;
    if (untracked(_searching)) {
      void reloadSearchPool().then(() => ensureWindow());
    }
  };

  /**
   * The search opens and closes as ONE animated state change (2026-11-05):
   * the bar's search capsule and the page's field share a view-transition
   * name, so the capsule grows into the full-screen search and back
   * (staff-search-tokens.md). A plain switch where the platform has none or
   * motion is reduced.
   */
  const openSearch = async (): Promise<void> => {
    runViewTransition(() => _searching.set(true), deps.injector);
    await ensureWindow();
  };

  const closeSearch = (): void => {
    runViewTransition(() => _searching.set(false), deps.injector);
  };

  const openImmediate = (): void => {
    _searching.set(true);
    void ensureWindow();
  };

  return {
    searching: _searching.asReadonly(),
    searchLoading: _searchLoading.asReadonly(),
    pool: _pool.asReadonly(),
    window: _pool.asReadonly(),
    searchCapped: _searchCapped.asReadonly(),
    searchStale: _searchStale.asReadonly(),
    policy,
    openSearch,
    closeSearch,
    openImmediate,
    ensureWindow,
    invalidateSearchWindow,
    reloadSearchPool,
  };
}
