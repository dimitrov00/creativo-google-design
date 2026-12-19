import type { UiIconName } from '@creativo/ui/icons';

/** One destination the account menu and the phone's Profile tab both list. */
export type MenuRowVm = {
  /** Stable key — each surface prefixes it for the row's test id. */
  readonly id: string;
  /** A router path, or a landing section's `/#…` anchor. */
  readonly link: string;
  readonly glyph: UiIconName;
  /** The translation key of the row's word. */
  readonly word: string;
};

/** The shared destinations, in the runs both surfaces draw them in. */
export type MenuRowsVm = {
  /** A barber's own: «Анализи», «Моят профил». */
  readonly own: readonly MenuRowVm[];
  /** «Избери час», the row each surface draws on its own. */
  readonly book: MenuRowVm;
  /** The person's account: «Моите резервации», «Моите награди», «Известия». */
  readonly account: readonly MenuRowVm[];
  /** What one manages: «Екип», «Лоялност», «Програми», «Поддръжка». */
  readonly manage: readonly MenuRowVm[];
  /** The landing's drawn sections — full-page anchors. */
  readonly anchors: readonly MenuRowVm[];
  /** The site's own pages. */
  readonly pages: readonly MenuRowVm[];
};

/**
 * THE TABLE OF DESTINATIONS. A page the menu should offer is added here
 * once, and both surfaces draw it, in one order and in one set of words
 * (owner, 2026-12-14: the Profile tab matches the menu). Only the schedule's
 * filled row, the finish-your-profile row and sign-out stay in the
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
  rewards: {
    id: 'rewards',
    link: '/account',
    glyph: 'account.rewards',
    word: 'landing.menu.rewards',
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
