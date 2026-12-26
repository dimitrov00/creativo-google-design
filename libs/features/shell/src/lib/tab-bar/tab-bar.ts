import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import {
  type IsActiveMatchOptions,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { AppTabs } from '../tabs/app-tabs.service';
import { AppTab, litTabOf } from '../tabs/app-tab';
import { UiTab, UiTabBar } from '@creativo/ui/navigation-and-search';
import type { UiIconName } from '@creativo/ui/foundations';

/** How the bar draws one tab: where it leads, its glyph and its word. */
type TabLook = {
  readonly path: string;
  readonly icon: UiIconName;
  /** The key under `tabs.`, and the tab's test id. */
  readonly word: string;
};

const TAB_LOOKS: Readonly<Record<AppTab, TabLook>> = {
  [AppTab.Home]: { path: '/account', icon: 'tab.home', word: 'home' },
  [AppTab.Visits]: {
    path: '/account/appointments',
    icon: 'tab.visits',
    word: 'visits',
  },
  [AppTab.Schedule]: {
    path: '/staff/schedule',
    icon: 'tab.schedule',
    word: 'schedule',
  },
  [AppTab.Analytics]: {
    path: '/staff/analytics',
    icon: 'tab.analytics',
    word: 'analytics',
  },
  [AppTab.Profile]: {
    path: '/account/profile',
    icon: 'tab.profile',
    word: 'profile',
  },
};

/**
 * THE TAB BAR (ruled 2026-12-14 for phones; at every width since
 * 2026-12-21, when the logo bar left the signed-in pages), floating at the
 * bottom of every signed-in page. It follows who the person is (`AppTabs`):
 * a client gets Начало · Часове · Профил, whoever works the book График ·
 * Анализи · Профил. Navigation only: booking stays a button on the page,
 * because a tab never performs an action (Apple HIG, Tab bars). Profile is
 * the account menu: what the person manages, sign-out included.
 *
 * The capsule, its tabs and the selection are the design system's
 * `ui-tab-bar` (2026-12-15: the bar had been drawn here, out of reach of
 * the rule that every element has a showcase page). This host is the app's
 * part: which tabs, their routes, the current one, and where the bar
 * floats. Its two hosts (`apps/web`'s root and the showcase's screen frame)
 * mount it the same way, deferred, from its own entry.
 */
@Component({
  selector: 'cr-tab-bar',
  imports: [RouterLink, RouterLinkActive, TranslocoDirective, UiTab, UiTabBar],
  templateUrl: './tab-bar.html',
  styleUrl: './tab-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabBar {
  /** The section the current page belongs to (its route's `data.tab`). */
  readonly section = input.required<AppTab>();

  protected readonly appTabs = inject(AppTabs);

  protected readonly tabs = computed(() =>
    this.appTabs.tabs().map((tab) => ({ tab, ...TAB_LOOKS[tab] })),
  );

  /** The tab lit: the page's own, or Profile for a page reached from there. */
  protected readonly lit = computed(() =>
    litTabOf(this.appTabs.tabs(), this.section()),
  );

  protected readonly AppTab = AppTab;

  /**
   * A tab is the current page on its own path, whatever the page keeps in
   * its query (the schedule's `?barber=`, the analytics period): the path
   * alone says which page it is.
   */
  protected readonly currentPage: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };

  /** Tapping the tab you are on goes back to the top, as on iOS. */
  protected toTop(tab: AppTab): void {
    if (tab === this.lit()) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
