import { AppTab, tabsOf } from '../tabs/app-tab';
import { menuRowsVm, type MenuRowsInput } from './menu-rows.presenter';

const NOBODY: MenuRowsInput = {
  readsAnalytics: false,
  opensOwnProfile: false,
  opensClients: false,
  opensTeam: false,
  isAdmin: false,
  managesCatalog: false,
  runsReadAs: false,
  loyaltyShown: true,
  sections: { team: false, services: false, visit: false },
  tabs: [],
};

/** Every row's link, run by run — what a surface would draw. */
const linksOf = (input: Partial<MenuRowsInput>) => {
  const rows = menuRowsVm({ ...NOBODY, ...input });
  return {
    own: rows.own.map((row) => row.link),
    book: rows.book?.link ?? null,
    account: rows.account.map((row) => row.link),
    manage: rows.manage.map((row) => row.link),
    anchors: rows.anchors.map((row) => row.link),
    pages: rows.pages.map((row) => row.link),
  };
};

describe('menuRowsVm', () => {
  it('offers a client nothing of the shop’s, and booking, the account and the careers page always', () => {
    expect(linksOf({})).toEqual({
      own: [],
      book: '/book',
      account: [
        '/account/appointments',
        '/account',
        '/account/loyalty',
        '/account/achievements',
        '/account/notifications',
      ],
      manage: [],
      anchors: [],
      pages: ['/careers'],
    });
  });

  it('offers each shop row on its own flag', () => {
    expect(linksOf({ readsAnalytics: true }).own).toEqual(['/staff/analytics']);
    expect(linksOf({ opensOwnProfile: true }).own).toEqual(['/staff/profile']);
    expect(linksOf({ opensClients: true }).manage).toEqual(['/staff/clients']);
    expect(linksOf({ opensTeam: true }).manage).toEqual(['/admin/team']);
    expect(linksOf({ isAdmin: true }).manage).toEqual([
      '/admin/loyalty/rhythm',
    ]);
    expect(linksOf({ managesCatalog: true }).manage).toEqual([
      '/admin/services',
      '/admin/programs',
    ]);
    expect(linksOf({ runsReadAs: true }).manage).toEqual(['/support']);
  });

  it('keeps the account and owner preparation when client loyalty is off', () => {
    const rows = linksOf({ loyaltyShown: false, isAdmin: true });
    expect(rows.account).toEqual([
      '/account/appointments',
      '/account',
      '/account/notifications',
    ]);
    expect(rows.manage).toEqual(['/admin/loyalty/rhythm']);
  });

  it('keeps one order: analytics before the own page, the clients and the team first of what one manages', () => {
    const all = linksOf({
      readsAnalytics: true,
      opensOwnProfile: true,
      opensClients: true,
      opensTeam: true,
      isAdmin: true,
      managesCatalog: true,
      runsReadAs: true,
    });
    expect(all.own).toEqual(['/staff/analytics', '/staff/profile']);
    expect(all.manage).toEqual([
      '/staff/clients',
      '/admin/team',
      '/admin/loyalty/rhythm',
      '/admin/services',
      '/admin/programs',
      '/support',
    ]);
  });

  it('links only the landing sections that are drawn', () => {
    expect(
      linksOf({ sections: { team: true, services: false, visit: true } })
        .anchors,
    ).toEqual(['/#team', '/#visit']);
  });

  it('links no landing section on a surface that links none — the Profile tab (2026-12-21)', () => {
    expect(linksOf({ sections: null }).anchors).toEqual([]);
  });

  describe('under the tabs (2026-12-14; every width since 2026-12-21)', () => {
    it('leaves a client’s visits, home and booking to their tabs — «Начало» holds «Запази час» — and keeps the inbox', () => {
      const tabs = tabsOf({ worksTheBook: false, readsAnalytics: false });
      expect(linksOf({ tabs }).account).toEqual([
        '/account/wallet',
        '/account/loyalty',
        '/account/achievements',
        '/account/notifications',
      ]);
      expect(linksOf({ tabs }).book).toBeNull();
    });

    it('offers booking to whoever has no «Начало» tab', () => {
      const tabs = tabsOf({ worksTheBook: true, readsAnalytics: true });
      expect(linksOf({ tabs }).book).toBe('/book');
    });

    it('gives whoever works the book their own visits and home, and leaves «Анализи» to its tab', () => {
      const tabs = tabsOf({ worksTheBook: true, readsAnalytics: true });
      const rows = linksOf({
        tabs,
        readsAnalytics: true,
        opensOwnProfile: true,
      });
      expect(rows.own).toEqual(['/staff/profile']);
      expect(rows.account).toEqual([
        '/account/appointments',
        '/account',
        '/account/wallet',
        '/account/loyalty',
        '/account/achievements',
        '/account/notifications',
      ]);
    });

    it('keeps «Анализи» a row for a reader of the figures with no tab for them', () => {
      expect(
        linksOf({ tabs: [AppTab.Home, AppTab.Visits], readsAnalytics: true })
          .own,
      ).toEqual(['/staff/analytics']);
    });

    it('words each row as the menu does', () => {
      const rows = menuRowsVm({ ...NOBODY, tabs: [] });
      expect(rows.book?.word).toBe('landing.hero.cta');
      expect(rows.account.map((row) => row.word)).toEqual([
        'landing.menu.bookings',
        'landing.nav.account',
        'landing.menu.loyalty',
        'landing.menu.achievements',
        'landing.menu.notifications',
      ]);
    });
  });
});
