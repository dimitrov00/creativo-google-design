/**
 * THE TABS (2026-12-14; at every width and on every signed-in page since
 * 2026-12-21). Which tab a page belongs to is route data (`data.tab`), so a
 * child page such as the inbox or an admin page keeps its section's tab lit
 * and the bar stays up. A route without it (booking, sign-in, onboarding,
 * the public pages) has no tab bar.
 */
export const AppTab = {
  /** A client's: their account home. */
  Home: 'HOME',
  /** A client's: their visits. */
  Visits: 'VISITS',
  /** The shop's: the day's book. */
  Schedule: 'SCHEDULE',
  /** The shop's: the figures, for whoever may read them. */
  Analytics: 'ANALYTICS',
  /** Everyone's: the person, the menu and sign-out. */
  Profile: 'PROFILE',
} as const;
export type AppTab = (typeof AppTab)[keyof typeof AppTab];

/** What decides a person's tabs, as `SessionIdentityService` answers it. */
export type TabReach = {
  readonly worksTheBook: boolean;
  readonly readsAnalytics: boolean;
};

const CLIENT_TABS: readonly AppTab[] = [
  AppTab.Home,
  AppTab.Visits,
  AppTab.Profile,
];
const BOOK_TABS: readonly AppTab[] = [AppTab.Schedule, AppTab.Profile];
const BOOK_AND_FIGURES_TABS: readonly AppTab[] = [
  AppTab.Schedule,
  AppTab.Analytics,
  AppTab.Profile,
];

/**
 * The bar follows WHO the person is, never the page, so it is the same on
 * every page that has one: whoever works the book gets the shop's tabs —
 * «График», «Анализи» for a reader of the figures, «Профил»; everyone else
 * the client's three. Each tab's route gate admits exactly these people.
 */
export function tabsOf(reach: TabReach): readonly AppTab[] {
  if (!reach.worksTheBook) return CLIENT_TABS;
  return reach.readsAnalytics ? BOOK_AND_FIGURES_TABS : BOOK_TABS;
}

/**
 * The tab lit on a page of `section`: its own when the person has it, else
 * «Профил», where every page without a tab of its own is reached from (a
 * staff member's own visits, a client page they open).
 */
export function litTabOf(tabs: readonly AppTab[], section: AppTab): AppTab {
  return tabs.includes(section) ? section : AppTab.Profile;
}

/** The deepest activated route's tab, `null` when its page has no tab bar. */
export function appTabOf(route: {
  readonly data: { readonly [key: string]: unknown };
  readonly firstChild: typeof route | null;
}): AppTab | null {
  let leaf = route;
  while (leaf.firstChild !== null) leaf = leaf.firstChild;
  return (leaf.data['tab'] as AppTab | undefined) ?? null;
}
