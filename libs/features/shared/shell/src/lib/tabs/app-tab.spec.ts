import { AppTab, appTabOf, litTabOf, tabsOf } from './app-tab';

type Route = {
  readonly data: { readonly [key: string]: unknown };
  readonly firstChild: Route | null;
};

const route = (
  data: Route['data'],
  firstChild: Route | null = null,
): Route => ({ data, firstChild });

describe('tabsOf', () => {
  it('gives a client their account’s three places', () => {
    expect(tabsOf({ worksTheBook: false, readsAnalytics: false })).toEqual([
      AppTab.Home,
      AppTab.Visits,
      AppTab.Profile,
    ]);
  });

  it('gives whoever works the book the shop’s places, the figures only to a reader of them', () => {
    expect(tabsOf({ worksTheBook: true, readsAnalytics: true })).toEqual([
      AppTab.Schedule,
      AppTab.Analytics,
      AppTab.Profile,
    ]);
    expect(tabsOf({ worksTheBook: true, readsAnalytics: false })).toEqual([
      AppTab.Schedule,
      AppTab.Profile,
    ]);
  });

  it('keeps a reader of the figures who does not work the book on a client’s tabs', () => {
    expect(tabsOf({ worksTheBook: false, readsAnalytics: true })).toEqual([
      AppTab.Home,
      AppTab.Visits,
      AppTab.Profile,
    ]);
  });

  it('ends every set with «Профил», where sign-out is', () => {
    for (const worksTheBook of [false, true]) {
      for (const readsAnalytics of [false, true]) {
        expect(tabsOf({ worksTheBook, readsAnalytics }).at(-1)).toBe(
          AppTab.Profile,
        );
      }
    }
  });
});

describe('litTabOf', () => {
  const book = tabsOf({ worksTheBook: true, readsAnalytics: true });

  it('lights the page’s own tab when the person has it', () => {
    expect(litTabOf(book, AppTab.Analytics)).toBe(AppTab.Analytics);
  });

  it('lights «Профил» on a page whose tab the person has not', () => {
    expect(litTabOf(book, AppTab.Visits)).toBe(AppTab.Profile);
    expect(litTabOf(book, AppTab.Home)).toBe(AppTab.Profile);
  });
});

describe('appTabOf', () => {
  it('reads the deepest route’s tab', () => {
    expect(appTabOf(route({}, route({ tab: AppTab.Visits })))).toBe(
      AppTab.Visits,
    );
  });

  it('answers no tab for a page that declares none, whatever stands above it', () => {
    expect(appTabOf(route({ tab: AppTab.Home }, route({})))).toBe(null);
  });
});
