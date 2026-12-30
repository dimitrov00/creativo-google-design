import { DataState, Persona } from './world/frame-settings';

/**
 * THE APP'S SCREENS — one row per page the app's route table
 * (`@creativo/features/routes`) opens. The showcase draws each one live
 * in a phone (`/screens/<slug>`), and all of them side by side
 * (`/screens`), over the in-memory shop in `world/`.
 *
 * Held like the element pages: `screens.spec.ts` fails when a route that
 * loads a page has no row here, when a row names a route that is gone, when
 * a screen no longer boots for the people it lists, and when the catalogue
 * leaves one out. A new page is not done until it has its row.
 */

/** Where in the app a screen stands — the chapters of the Screens section. */
export const ScreenArea = {
  Public: 'public',
  SignIn: 'sign-in',
  Client: 'client',
  Staff: 'staff',
  Admin: 'admin',
  Support: 'support',
} as const;
export type ScreenArea = (typeof ScreenArea)[keyof typeof ScreenArea];

export type ScreenAreaInfo = {
  readonly area: ScreenArea;
  readonly title: string;
  readonly lede: string;
};

/** The areas in reading order, as the gallery and the navigation show them. */
export const SCREEN_AREAS: readonly ScreenAreaInfo[] = [
  {
    area: ScreenArea.Public,
    title: 'Public',
    lede: 'What anyone sees before signing in.',
  },
  {
    area: ScreenArea.SignIn,
    title: 'Sign-in',
    lede: 'The way in: the phone code and the new account.',
  },
  {
    area: ScreenArea.Client,
    title: 'Client',
    lede: 'A client’s own pages: the home, visits, inbox and profile.',
  },
  {
    area: ScreenArea.Staff,
    title: 'Staff',
    lede: 'The people at the chairs: the day, the figures, their own page.',
  },
  {
    area: ScreenArea.Admin,
    title: 'Admin',
    lede: 'The owner’s pages: the team, its rights, programs and loyalty.',
  },
  {
    area: ScreenArea.Support,
    title: 'Support',
    lede: 'The vendor’s support, and the pages a refused or unknown address ends on.',
  },
];

/** One stage of a multi-step workflow screen, shown side-by-side in the showcase. */
export type ScreenWorkflowStep = {
  readonly title: string;
  readonly caption: string;
  readonly url: string;
  /** Persona override for this stage; defaults to the screen's active persona. */
  readonly persona?: Persona;
};

export type Screen = {
  /** The screen's own address in the showcase: `/screens/<slug>`. */
  readonly slug: string;
  /**
   * The route's `path` in the app's table, as written there
   * (`staff/analytics/:card`; `**` for the page any other address opens).
   */
  readonly route: string;
  /** The app address the phone opens: the route with its parameters filled in. */
  readonly url: string;
  readonly name: string;
  readonly area: ScreenArea;
  /** One line on what the screen is for. */
  readonly summary: string;
  /**
   * The people the screen is for, the first the one it opens as. Every one
   * of them is one the route's guards admit (`screens.spec.ts`).
   */
  readonly personas: readonly Persona[];
  /** The data states worth looking at; the first is the one it opens with. */
  readonly data: readonly DataState[];
  /** Multi-step workflow stages shown as a side-by-side strip on the screen page. */
  readonly workflow?: readonly ScreenWorkflowStep[];
};

/** Every state: the screen reads the shop. */
const READS: readonly DataState[] = [
  DataState.LivedIn,
  DataState.Empty,
  DataState.Loading,
  DataState.Error,
];

/**
 * A screen that draws the same whatever the shop holds — and the team and
 * permission screens, shown lived-in only: a real shop is never empty
 * there (its team holds the owner at least, and its levels always stand).
 */
const STILL: readonly DataState[] = [DataState.LivedIn];

export const SCREENS: readonly Screen[] = [
  {
    slug: 'landing',
    route: '',
    url: '/',
    name: 'Landing',
    area: ScreenArea.Public,
    summary: 'The front door: the film, the promise and the way to book.',
    personas: [Persona.Visitor],
    data: STILL,
  },
  {
    slug: 'book',
    route: 'book',
    url: '/book',
    name: 'Book',
    area: ScreenArea.Public,
    summary: 'Place, barber, service and time — the booking flow.',
    personas: [Persona.Client, Persona.Visitor],
    data: READS,
    workflow: [
      {
        title: 'Location & services',
        caption: 'Start a new booking: pick a shop, service, and barber.',
        url: '/book',
      },
      {
        title: 'Quick repeat · Schedule',
        caption:
          'Pre-filled from a previous visit, landing straight on day & time.',
        url: '/book?repeat=an-august',
        persona: Persona.Client,
      },
      {
        title: 'Reschedule',
        caption: 'Moving an upcoming appointment to a new time.',
        url: '/book?reschedule=an-follow-up',
        persona: Persona.Client,
      },
    ],
  },
  {
    slug: 'careers',
    route: 'careers',
    url: '/careers',
    name: 'Careers',
    area: ScreenArea.Public,
    summary: 'The open positions at the shop.',
    personas: [Persona.Visitor, Persona.Client],
    data: READS,
  },
  {
    slug: 'courses',
    route: 'courses',
    url: '/courses',
    name: 'Courses',
    area: ScreenArea.Public,
    summary: 'The academy’s courses.',
    personas: [Persona.Visitor, Persona.Client],
    data: READS,
  },
  {
    slug: 'events',
    route: 'events',
    url: '/events',
    name: 'Events',
    area: ScreenArea.Public,
    summary: 'What is on at the shop.',
    personas: [Persona.Visitor, Persona.Client],
    data: READS,
  },
  {
    slug: 'terms',
    route: 'terms',
    url: '/terms',
    name: 'Terms',
    area: ScreenArea.Public,
    summary: 'The terms the sign-in screen asks to accept — a draft for now.',
    personas: [Persona.Visitor, Persona.Client],
    data: STILL,
  },
  {
    slug: 'privacy',
    route: 'privacy',
    url: '/privacy',
    name: 'Privacy',
    area: ScreenArea.Public,
    summary: 'What the app keeps about a person, and their rights — a draft.',
    personas: [Persona.Visitor, Persona.Client],
    data: STILL,
  },
  {
    slug: 'join',
    route: 'join',
    url: '/join',
    name: 'Team invitation',
    area: ScreenArea.Public,
    summary:
      'A new colleague signs in with the invited email to review access.',
    personas: [Persona.Visitor, Persona.Client],
    data: STILL,
  },
  {
    slug: 'invite',
    route: 'invite/:invitationId',
    url: '/invite/inv-sample',
    name: 'Invitation',
    area: ScreenArea.Public,
    summary: 'What a friend’s invitation link opens: the reward and the steps.',
    personas: [Persona.Visitor, Persona.Client],
    data: STILL,
  },
  {
    slug: 'sign-in',
    route: 'auth',
    url: '/auth',
    name: 'Sign in',
    area: ScreenArea.SignIn,
    summary: 'An email address, then the code sent to it.',
    personas: [Persona.Visitor],
    data: STILL,
    workflow: [
      {
        title: 'Identify',
        caption: 'Enter email or phone and accept terms to request a code.',
        url: '/auth',
        persona: Persona.Visitor,
      },
      {
        title: 'New account',
        caption: 'First-time sign-in collects name and registration details.',
        url: '/onboarding',
        persona: Persona.Onboarding,
      },
      {
        title: 'Signed-in Home',
        caption: 'Returning clients land straight on their Home tab.',
        url: '/account',
        persona: Persona.Client,
      },
    ],
  },
  {
    slug: 'onboarding',
    route: 'onboarding',
    url: '/onboarding',
    name: 'New account',
    area: ScreenArea.SignIn,
    summary: 'A new sign-up’s name, birthday and terms.',
    personas: [Persona.Onboarding],
    data: STILL,
    workflow: [
      {
        title: 'About you',
        caption: 'Name and required details to activate the account.',
        url: '/onboarding',
        persona: Persona.Onboarding,
      },
      {
        title: 'Personalize · Birthday',
        caption: 'Optional birthday step, resumed from «Finish your profile».',
        url: '/onboarding?phase=personalize&step=birthday',
        persona: Persona.Client,
      },
      {
        title: 'Personalize · Photo',
        caption: 'Optional profile portrait upload step.',
        url: '/onboarding?phase=personalize&step=avatar',
        persona: Persona.Client,
      },
    ],
  },
  {
    slug: 'account',
    route: 'account',
    url: '/account',
    name: 'Home',
    area: ScreenArea.Client,
    summary: 'Book a visit, check the next appointment or repeat a service.',
    personas: [Persona.Client],
    data: READS,
  },
  {
    slug: 'visits',
    route: 'account/appointments',
    url: '/account/appointments',
    name: 'Visits',
    area: ScreenArea.Client,
    summary: 'Upcoming appointments, past visits and active waitlist requests.',
    personas: [Persona.Client],
    data: READS,
  },
  {
    slug: 'wallet',
    route: 'account/wallet',
    url: '/account/wallet',
    name: 'Wallet',
    area: ScreenArea.Client,
    summary:
      'Personal gift card balances, package visits and redemption codes.',
    personas: [Persona.Client],
    data: READS,
  },
  {
    slug: 'loyalty',
    route: 'account/loyalty',
    url: '/account/loyalty',
    name: 'Loyalty',
    area: ScreenArea.Client,
    summary:
      'The loyalty pass, reward goals and guides to points, rhythm and coupons.',
    personas: [Persona.Client],
    data: READS,
  },
  {
    slug: 'achievements',
    route: 'account/achievements',
    url: '/account/achievements',
    name: 'Achievements',
    area: ScreenArea.Client,
    summary: 'Open a medal to see what counts, progress and level rewards.',
    personas: [Persona.Client],
    data: READS,
  },
  {
    slug: 'notifications',
    route: 'account/notifications',
    url: '/account/notifications',
    name: 'Notifications',
    area: ScreenArea.Client,
    summary: 'The inbox: reminders, changes and the waitlist.',
    personas: [Persona.Client, Persona.Barber],
    data: READS,
  },
  {
    slug: 'profile',
    route: 'account/profile',
    url: '/account/profile',
    name: 'Profile',
    area: ScreenArea.Client,
    summary:
      'The account menu: personal details, wallet, loyalty, achievements, preferences and sign-out.',
    personas: [Persona.Client, Persona.Barber, Persona.Owner],
    data: READS,
    workflow: [
      {
        title: 'Profile hub',
        caption:
          'Centered avatar hero, what is left to fill in and grouped rows.',
        url: '/account/profile',
      },
      {
        title: 'Personal information',
        caption: 'Name, birthday, phone, email and portrait photo.',
        url: '/account/profile/personal',
      },
      {
        title: 'Wallet',
        caption: 'Gift cards and packages, even when loyalty is off.',
        url: '/account/wallet',
        persona: Persona.Client,
      },
      {
        title: 'Loyalty',
        caption: 'Points balance, tier, rhythm streak and active coupons.',
        url: '/account/loyalty',
        persona: Persona.Client,
      },
      {
        title: 'Achievements',
        caption: 'Earned and in-progress achievement medals.',
        url: '/account/achievements',
        persona: Persona.Client,
      },
    ],
  },
  {
    slug: 'profile-personal',
    route: 'account/profile/personal',
    url: '/account/profile/personal',
    name: 'Personal information',
    area: ScreenArea.Client,
    summary: 'Name, birthday, contact details and profile portrait.',
    personas: [Persona.Client, Persona.Barber, Persona.Owner],
    data: READS,
  },
  {
    slug: 'schedule',
    route: 'staff/schedule',
    url: '/staff/schedule',
    name: 'Schedule',
    area: ScreenArea.Staff,
    summary:
      'Appointments, time off and the team waitlist for a day, three days or a week.',
    personas: [Persona.Barber, Persona.Receptionist, Persona.Owner],
    data: READS,
  },
  {
    slug: 'analytics',
    route: 'staff/analytics',
    url: '/staff/analytics',
    name: 'Analytics',
    area: ScreenArea.Staff,
    summary: 'The month’s figures: takings, time, tips and who comes back.',
    personas: [Persona.Barber, Persona.Owner],
    data: READS,
  },
  {
    slug: 'analytics-card',
    route: 'staff/analytics/:card',
    url: '/staff/analytics/takings',
    name: 'Analytics card',
    area: ScreenArea.Staff,
    summary: 'One figure on its own screen — here the takings.',
    personas: [Persona.Barber, Persona.Owner],
    data: READS,
  },
  {
    slug: 'clients',
    route: 'staff/clients',
    url: '/staff/clients',
    name: 'Clients',
    area: ScreenArea.Staff,
    summary: 'Everyone with a record in the shop, by name, and their cards.',
    personas: [Persona.Owner, Persona.Receptionist, Persona.Barber],
    data: READS,
  },
  {
    slug: 'own-profile',
    route: 'staff/profile',
    url: '/staff/profile',
    name: 'My barber page',
    area: ScreenArea.Staff,
    summary: 'A barber’s own record: photo, words, services and hours.',
    personas: [Persona.Barber],
    data: READS,
  },
  {
    slug: 'team',
    route: 'admin/team',
    url: '/admin/team',
    name: 'Team',
    area: ScreenArea.Admin,
    summary: 'Everyone who works here, and where each one stands.',
    personas: [Persona.Owner],
    data: STILL,
  },
  {
    slug: 'team-member',
    route: 'admin/team/member/:barberId',
    url: '/admin/team/member/b-niko',
    name: 'Team member',
    area: ScreenArea.Admin,
    summary: 'One barber’s record, as the owner edits it — here Niko’s.',
    personas: [Persona.Owner],
    data: READS,
  },
  {
    slug: 'team-account',
    route: 'admin/team/account/:userId',
    url: '/admin/team/account/u-desk',
    name: 'Staff account',
    area: ScreenArea.Admin,
    summary:
      'An account with no chair — here the front desk’s — and its roles.',
    personas: [Persona.Owner],
    data: STILL,
  },
  {
    slug: 'permissions',
    route: 'admin/team/permissions',
    url: '/admin/team/permissions',
    name: 'Permissions',
    area: ScreenArea.Admin,
    summary:
      'Set team permissions, create custom roles and review individual exceptions.',
    personas: [Persona.Owner],
    data: STILL,
  },
  {
    slug: 'permission-level',
    route: 'admin/team/permissions/:level',
    url: '/admin/team/permissions/barber',
    name: 'Permission level',
    area: ScreenArea.Admin,
    summary: 'One level’s cells — here the barbers’.',
    personas: [Persona.Owner],
    data: STILL,
  },
  {
    slug: 'programs',
    route: 'admin/programs',
    url: '/admin/programs',
    name: 'Programs',
    area: ScreenArea.Admin,
    summary: 'The courses, events and positions the public pages show.',
    personas: [Persona.ContentManager, Persona.Owner],
    data: READS,
  },
  {
    slug: 'services',
    route: 'admin/services',
    url: '/admin/services',
    name: 'Services',
    area: ScreenArea.Admin,
    summary:
      'The service catalogue: categories, services, prices, times, order.',
    personas: [Persona.ContentManager, Persona.Owner],
    data: READS,
  },
  {
    slug: 'rhythm',
    route: 'admin/loyalty/rhythm',
    url: '/admin/loyalty/rhythm',
    name: 'Rhythm',
    area: ScreenArea.Admin,
    summary: 'The loyalty rule: how often a regular comes.',
    personas: [Persona.Owner],
    data: READS,
  },
  {
    slug: 'support',
    route: 'support',
    url: '/support',
    name: 'Support',
    area: ScreenArea.Support,
    summary: 'Read the app as a person, to help them.',
    personas: [Persona.Support],
    data: READS,
  },
  {
    slug: 'forbidden',
    route: 'forbidden',
    url: '/forbidden',
    name: 'Forbidden',
    area: ScreenArea.Support,
    summary: 'Where a refused address ends.',
    personas: [Persona.Client, Persona.Barber, Persona.Support],
    data: STILL,
  },
  {
    slug: 'not-found',
    route: '**',
    url: '/no-such-page',
    name: 'Not found',
    area: ScreenArea.Support,
    summary: 'Where an address no route answers ends — here a mistyped one.',
    personas: [Persona.Visitor, Persona.Client],
    data: STILL,
  },
];

/** The showcase page of one screen. */
export function screenPath(slug: string): string {
  return `/screens/${slug}`;
}

export function screenOf(slug: string): Screen | null {
  return SCREENS.find((screen) => screen.slug === slug) ?? null;
}

export function screensIn(area: ScreenArea): readonly Screen[] {
  return SCREENS.filter((screen) => screen.area === area);
}
