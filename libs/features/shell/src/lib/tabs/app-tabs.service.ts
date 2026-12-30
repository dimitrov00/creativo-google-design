import { Injectable, computed, inject, signal } from '@angular/core';
import {
  RouteCapabilities,
  Roles,
} from '@creativo/domains/identity/components';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/session';
import { SessionAccessSystem } from '@creativo/domains/identity/systems';
import { AppTab, tabsOf } from './app-tab';

/**
 * THE TABS FOR THIS SESSION: which ones the bar draws and the count
 * «Анализи» carries. The bar is up on every page with a tab, at every width
 * (owner, 2026-12-21). A page asks it whether it is a tab of the person's (a
 * tab's page has no back), and the Profile tab whether a row would only
 * repeat a tab.
 */
@Injectable({ providedIn: 'root' })
export class AppTabs {
  // The two services the app root already loads, read directly: the
  // session's identity service would add 3–5 kB to every tab page that
  // asks about its back (the visits page has no other use for it). The
  // answers are its `worksTheBook` and `readsAnalytics`, the same rules.
  private readonly accountState = inject(AccountStateService);
  private readonly access = inject(StaffAccessService);

  /** The person's tabs, in the bar's order (`tabsOf`). */
  readonly tabs = computed(() =>
    tabsOf({
      worksTheBook: SessionAccessSystem.opensRoleRoute(
        this.accountState.principal(),
        Roles.BOOK,
      ),
      readsAnalytics: this.access.opens(RouteCapabilities.Analytics),
    }),
  );

  private readonly analyticsCount = signal(0);

  /**
   * The badge on «Анализи»: how many decisions the page opens with, as the
   * page that last counted them said (the schedule, or «Анализи» itself).
   * The ruling of 2026-11-25 (Q2) put it on the schedule's chart button; the
   * tab is that button now.
   */
  readonly analyticsPending = this.analyticsCount.asReadonly();

  /** Whether `tab` is one of the person's tabs. Reactive in a `computed`. */
  holds(tab: AppTab): boolean {
    return this.tabs().includes(tab);
  }

  /** A page that counts «Анализи»'s decisions says how many there are now. */
  reportAnalyticsPending(count: number): void {
    this.analyticsCount.set(count);
  }
}
