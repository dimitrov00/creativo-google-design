import type { UiIconName } from '@creativo/ui/foundations';

/** One destination the visitor's menu or the Profile tab lists. */
export type MenuRowVm = {
  /** Stable key — each surface prefixes it for the row's test id. */
  readonly id: string;
  /** A router path, or a landing section's `/#…` anchor. */
  readonly link: string;
  readonly glyph: UiIconName;
  /** The translation key of the row's word. */
  readonly word: string;
};

/** The shared destinations, in the runs the surfaces draw them in. */
export type MenuRowsVm = {
  /** A barber's own: «Анализи», «Моят профил». */
  readonly own: readonly MenuRowVm[];
  /**
   * «Запази час», the row each surface draws on its own; `null` where
   * «Начало» is a tab, whose page holds the booking action.
   */
  readonly book: MenuRowVm | null;
  /** The person's own pages, including loyalty where the shop offers it. */
  readonly account: readonly MenuRowVm[];
  /** What one manages: «Клиенти», «Екип», «Лоялност», «Програми», «Поддръжка». */
  readonly manage: readonly MenuRowVm[];
  /** The landing's drawn sections — full-page anchors; the visitor's menu only. */
  readonly anchors: readonly MenuRowVm[];
  /** The site's own pages. */
  readonly pages: readonly MenuRowVm[];
};

/**
 * THE TABLE OF DESTINATIONS. A page to offer is added here once, in one
 * order and one set of words. Signed in, the Profile tab is the menu
 * (owner, 2026-12-21): «Моите», «Салонът», «Сайтът». Signed out, the
 * visitor's ☰ menu draws the booking row, the locked account rows and the
 * site. Only the finish-your-profile row and sign-out stay in the
 * templates; a row's count is the surface's, found by its `id`.
 */
export const MENU_ROWS = {
  staffAnalytics: {
    id: 'staff-analytics',
    link: '/staff/analytics',
    glyph: 'loyalty.category.rhythm',
    word: 'landing.menu.staffAnalytics',
  },
  ownProfile: {
    id: 'staff-profile',
    link: '/staff/profile',
    glyph: 'account.profile',
    word: 'landing.menu.ownProfile',
  },
  book: {
    id: 'book',
    link: '/book',
    glyph: 'appointment.book',
    word: 'landing.hero.cta',
  },
  bookings: {
    id: 'bookings',
    link: '/account/appointments',
    glyph: 'account.reservations',
    word: 'landing.menu.bookings',
  },
  account: {
    id: 'account',
    link: '/account',
    glyph: 'tab.home',
    word: 'landing.nav.account',
  },
  clientWallet: {
    id: 'client-wallet',
    link: '/account/wallet',
    glyph: 'account.rewards',
    word: 'landing.menu.wallet',
  },
  clientLoyalty: {
    id: 'client-loyalty',
    link: '/account/loyalty',
    glyph: 'loyalty.program',
    word: 'landing.menu.loyalty',
  },
  clientAchievements: {
    id: 'client-achievements',
    link: '/account/achievements',
    glyph: 'loyalty.badge',
    word: 'landing.menu.achievements',
  },
  notifications: {
    id: 'notifications',
    link: '/account/notifications',
    glyph: 'account.notifications',
    word: 'landing.menu.notifications',
  },
  clients: {
    id: 'staff-clients',
    link: '/staff/clients',
    glyph: 'staff.clients',
    word: 'landing.menu.clients',
  },
  team: {
    id: 'admin-team',
    link: '/admin/team',
    glyph: 'admin.team',
    word: 'landing.menu.team',
  },
  loyalty: {
    id: 'admin-loyalty',
    link: '/admin/loyalty/rhythm',
    glyph: 'admin.loyalty',
    word: 'landing.menu.loyaltyAdmin',
  },
  services: {
    id: 'admin-services',
    link: '/admin/services',
    glyph: 'admin.services',
    word: 'landing.menu.services',
  },
  programs: {
    id: 'admin-programs',
    link: '/admin/programs',
    glyph: 'admin.programs',
    word: 'landing.menu.programs',
  },
  support: {
    id: 'support',
    link: '/support',
    glyph: 'admin.support',
    word: 'landing.menu.support',
  },
  sectionTeam: {
    id: 'section-team',
    link: '/#team',
    glyph: 'nav.team',
    word: 'landing.footer.nav.team',
  },
  sectionServices: {
    id: 'section-services',
    link: '/#services',
    glyph: 'nav.services',
    word: 'landing.footer.nav.services',
  },
  sectionVisit: {
    id: 'section-visit',
    link: '/#visit',
    glyph: 'nav.visit',
    word: 'landing.footer.nav.visit',
  },
  careers: {
    id: 'careers',
    link: '/careers',
    glyph: 'nav.careers',
    word: 'landing.menu.openPositions',
  },
} as const satisfies Readonly<Record<string, MenuRowVm>>;
