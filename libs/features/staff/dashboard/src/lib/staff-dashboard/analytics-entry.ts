import { Injectable, computed, effect, inject } from '@angular/core';
import { RouteCapabilities } from '@creativo/domains/identity/components';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { EmploymentReminderSystem } from '@creativo/domains/team/systems';
import { StaffAccessService } from '@creativo/features/session';
import { AppTabs } from '@creativo/features/shared/shell';
import { TeamCatalogService } from '@creativo/features/shared/catalog';
import { StaffDayStore } from '../staff-day.store';

/**
 * «Анализи» FETCHED while the book is idle, so the tab's navigation lands on
 * a chunk the device already holds and the router's transition
 * snapshots a page, not a spinner. The same dynamic module as the route's
 * `loadComponent`, so esbuild emits one chunk for both. A plain import on
 * idle rather than a `@defer (when false; prefetch on idle)` block: the
 * block would put the analytics page in the dashboard's template, and the
 * dashboard's specs render every deferred block up front — the page's own
 * ports would then have to be provided to test the schedule.
 */
export function prefetchAnalytics(): void {
  const load = (): void => {
    void import('@creativo/features/staff/analytics');
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(load);
  } else {
    setTimeout(load, 2_000);
  }
}

/**
 * THE SCHEDULE'S PART IN «АНАЛИЗИ»: the count on its tab, and the page's
 * chunk fetched ahead. «Анализи» is a tab for whoever works the book and
 * reads the figures (2026-12-14; at every width since 2026-12-21), so the
 * chart button the toolbar once held is gone; the owner's ruling of
 * 2026-11-25 (Q2) put a badge on it counting the decisions «Анализи» opens
 * with (`pending`), and the tab carries that count now
 * (`AppTabs.analyticsPending`). It follows the `ANALYTICS` capability, as
 * the route's gate and the callable do, and fetches nothing for a session
 * that reads none.
 */
@Injectable()
export class AnalyticsEntry {
  private readonly access = inject(StaffAccessService);
  private readonly team = inject(TeamCatalogService);
  private readonly day = inject(StaffDayStore);
  private readonly tabs = inject(AppTabs);

  /** The route would let the person in. */
  readonly reads = computed(() =>
    this.access.opens(RouteCapabilities.Analytics),
  );

  /**
   * How many decisions «Анализи» opens with — the team's last days
   * (`EmploymentReminderSystem.remindersOf`), for whoever may extend them, exactly
   * as `lib-analytics-reminders` lists them on the page: the badge on the
   * «Анализи» tab. From the team stream the schedule already holds; 0
   * until it and the shop's today are known, and for anyone else.
   */
  readonly pending = computed(() => {
    const today = this.day.todayKey();
    if (
      today === null ||
      !this.reads() ||
      !this.team.teamKnown() ||
      this.access.scopeOf(StaffCapability.TeamManage) === AccessScope.None
    ) {
      return 0;
    }
    return EmploymentReminderSystem.remindersOf(this.team.teamBarbers(), today)
      .length;
  });

  private prefetched = false;

  constructor() {
    effect(() => {
      if (this.prefetched || !this.reads()) return;
      this.prefetched = true;
      prefetchAnalytics();
    });
    // The count on the «Анализи» tab. Only an answer is passed on: the 0
    // before the team and the shop's today are known is not one.
    effect(() => {
      const count = this.pending();
      if (this.day.todayKey() === null || !this.team.teamKnown()) return;
      this.tabs.reportAnalyticsPending(count);
    });
  }
}
