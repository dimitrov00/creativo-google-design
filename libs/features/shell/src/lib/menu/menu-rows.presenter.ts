import type { SiteSections } from '../site-sections/site-sections.service';
import { AppTab } from '../tabs/app-tab';
import { MENU_ROWS, type MenuRowVm, type MenuRowsVm } from './menu-rows.vm';

export type MenuRowsInput = {
  /** The session's reach, as `SessionIdentityService` answers it. */
  readonly readsAnalytics: boolean;
  readonly opensOwnProfile: boolean;
  readonly opensClients: boolean;
  readonly opensTeam: boolean;
  readonly isAdmin: boolean;
  readonly managesCatalog: boolean;
  readonly runsReadAs: boolean;
  /** The build's customer-facing loyalty switch, independent of owner tools. */
  readonly loyaltyShown: boolean;
  /**
   * Which landing sections are drawn, for a surface that links them; `null`
   * on the Profile tab, which links none (owner, 2026-12-21): in the
   * installed app `/` is the person's home, so an anchor there bounces, and
   * «Екип» and «Услуги» would read as the shop's own pages.
   */
  readonly sections: SiteSections | null;
  /**
   * The tabs this surface sits under (`AppTabs.tabs`): a row that opens one
   * of them is left out, and «Запази час» where «Начало» holds it. None for
   * the visitor's menu, which no tab bar stands beside.
   */
  readonly tabs: readonly AppTab[];
};

/**
 * Which rows of {@link MENU_ROWS} this session is offered. Decides nothing —
 * every flag is a system's answer, the tabs are `tabsOf`'s, and each
 * route's guard is the lock.
 */
export function menuRowsVm(input: MenuRowsInput): MenuRowsVm {
  const tab = (row: AppTab): boolean => input.tabs.includes(row);
  return {
    own: offered([
      [
        input.readsAnalytics && !tab(AppTab.Analytics),
        MENU_ROWS.staffAnalytics,
      ],
      [input.opensOwnProfile, MENU_ROWS.ownProfile],
    ]),
    book: tab(AppTab.Home) ? null : MENU_ROWS.book,
    account: offered([
      [!tab(AppTab.Visits), MENU_ROWS.bookings],
      [!tab(AppTab.Home), MENU_ROWS.account],
      [tab(AppTab.Profile), MENU_ROWS.clientWallet],
      [input.loyaltyShown, MENU_ROWS.clientLoyalty],
      [input.loyaltyShown, MENU_ROWS.clientAchievements],
      [true, MENU_ROWS.notifications],
    ]),
    manage: offered([
      [input.opensClients, MENU_ROWS.clients],
      [input.opensTeam, MENU_ROWS.team],
      [input.isAdmin, MENU_ROWS.loyalty],
      [input.managesCatalog, MENU_ROWS.services],
      [input.managesCatalog, MENU_ROWS.programs],
      [input.runsReadAs, MENU_ROWS.support],
    ]),
    anchors:
      input.sections === null
        ? []
        : offered([
            [input.sections.team, MENU_ROWS.sectionTeam],
            [input.sections.services, MENU_ROWS.sectionServices],
            [input.sections.visit, MENU_ROWS.sectionVisit],
          ]),
    pages: [MENU_ROWS.careers],
  };
}

/** The rows whose flag is on, in the order given. */
function offered(
  rows: readonly (readonly [boolean, MenuRowVm])[],
): readonly MenuRowVm[] {
  return rows.filter(([on]) => on).map(([, row]) => row);
}
