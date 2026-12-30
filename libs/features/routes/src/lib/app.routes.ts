import { CanDeactivateFn, Route } from '@angular/router';
import { firstValueFrom, isObservable } from 'rxjs';
import {
  RouteCapabilities,
  Roles,
} from '@creativo/domains/identity/components';
import type { AdminRhythmLeaving } from '@creativo/features/loyalty-management';
import { AppTab } from '@creativo/features/shell/tabs';
import { activeGuard, waitlistGuard } from './guards/active.guard';
import { anonGuard } from './guards/anon.guard';
import { capabilityGuard } from './guards/capability.guard';
import { homeGuard, landingGuard } from './guards/home.guard';
import { rolesGuard } from './guards/roles.guard';
import { loyaltyGuard } from './guards/loyalty.guard';

/**
 * `/admin/loyalty/rhythm`'s leave guard — the app's first `canDeactivate`
 * (client-card revision 3 §2.6, §3.17). The DECISION is the feature lib's
 * own `adminRhythmCanDeactivate` (it asks the page, which holds the draft);
 * this only reaches it through the SAME dynamic import as the page.
 *
 * Not a static import: this file names a feature lib only inside a
 * `loadComponent`, because a static import of a feature barrel pulls that
 * feature into the initial chunk — the `initial` budget in project.json
 * fails a build past 1 MB, and the chunk is ~955 kB. By the time a leave is
 * decided the route was activated, so the module is loaded and the import
 * resolves at once; a leave from a route whose page never came to be is
 * answered `true` by the lib's guard (its `null` arm).
 */
const adminRhythmLeaveGuard: CanDeactivateFn<
  AdminRhythmLeaving | null
> = async (component, currentRoute, currentState, nextState) => {
  const { adminRhythmCanDeactivate } =
    await import('@creativo/features/loyalty-management');
  const answer = adminRhythmCanDeactivate(
    component,
    currentRoute,
    currentState,
    nextState,
  );
  return isObservable(answer) ? firstValueFrom(answer) : answer;
};

// Route tree per blueprint §1.4. A signed-in page names its tab
// (`data.tab`): the tab bar is its way out at every width, and a page that is
// not a tab of its own — the inbox, every admin page — lights «Профил», where
// it is reached from (owner, 2026-12-21).
export const appRoutes: Route[] = [
  {
    path: '',
    title: 'Creativo',
    canActivate: [homeGuard],
    loadComponent: () =>
      import('@creativo/features/public-home').then((m) => m.HomePage),
  },
  {
    // No route guard — v2 deliberately lets the user become authed
    // mid-flow via in-component latch logic (blueprint §1.4/§7.5).
    path: 'auth',
    title: 'Sign in · Creativo',
    loadComponent: () =>
      import('@creativo/features/sign-in').then((m) => m.ClientAuth),
  },
  {
    path: 'onboarding',
    title: 'New account · Creativo',
    canActivate: [anonGuard],
    loadComponent: () =>
      import('@creativo/features/onboarding').then((m) => m.ClientOnboarding),
  },
  {
    path: 'book',
    title: 'Book · Creativo',
    canActivate: [waitlistGuard],
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
    loadComponent: () =>
      import('@creativo/features/customer-booking').then(
        (m) => m.ClientBooking,
      ),
  },
  {
    // Public browse pages behind the landing page's careers/courses
    // teaser CTAs — no guard, same posture as `book`.
    path: 'careers',
    loadComponent: () =>
      import('@creativo/features/careers').then((m) => m.MarketingCareers),
  },
  {
    path: 'courses',
    loadComponent: () =>
      import('@creativo/features/courses').then((m) => m.MarketingCourses),
  },
  {
    path: 'events',
    loadComponent: () =>
      import('@creativo/features/events').then((m) => m.MarketingEvents),
  },
  {
    path: 'join',
    title: 'Join the team · Creativo',
    loadComponent: () =>
      import('@creativo/features/team-management').then((m) => m.StaffJoin),
  },
  {
    // The page an invite link opens (`referral-rewards-design.md` §5).
    // Public and unguarded: a friend reads the offer before they have a
    // profile, and accepting it is what asks them to make one.
    path: 'invite/:invitationId',
    title: 'Invitation · Creativo',
    loadComponent: () =>
      import('@creativo/features/customer-home/invite').then(
        (m) => m.ClientInvite,
      ),
  },
  {
    // The terms and the privacy policy the sign-in screen asks a person to
    // accept (`auth.identify.legal` links both). Public, unguarded, like
    // the pages above: anyone must be able to read them before signing in.
    path: 'terms',
    loadComponent: () =>
      import('@creativo/features/legal').then((m) => m.MarketingTerms),
  },
  {
    path: 'privacy',
    loadComponent: () =>
      import('@creativo/features/legal').then((m) => m.MarketingPrivacy),
  },
  {
    path: 'account',
    title: 'Home · Creativo',
    canActivate: [activeGuard],
    data: { tab: AppTab.Home },
    loadComponent: () =>
      import('@creativo/features/customer-home').then((m) => m.ClientAccount),
  },
  {
    path: 'account/appointments',
    title: 'Visits · Creativo',
    canActivate: [activeGuard],
    data: { tab: AppTab.Visits },
    loadComponent: () =>
      import('@creativo/features/my-appointments').then(
        (m) => m.ClientAppointments,
      ),
  },
  {
    path: 'account/wallet',
    title: 'Wallet · Creativo',
    canActivate: [activeGuard],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/profile').then((m) => m.loadWallet()),
  },
  {
    path: 'account/loyalty',
    title: 'Loyalty · Creativo',
    canMatch: [loyaltyGuard],
    canActivate: [activeGuard],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/customer-home/loyalty').then(
        (m) => m.ClientLoyalty,
      ),
  },
  {
    path: 'account/achievements',
    title: 'Achievements · Creativo',
    canMatch: [loyaltyGuard],
    canActivate: [activeGuard],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/customer-home/achievements').then(
        (m) => m.ClientAchievements,
      ),
  },
  {
    // The inbox (OR-19): the menu's «Известия» row opens it, the waitlist
    // step promises it. Guarded like `/account`, whose page it hangs off.
    path: 'account/notifications',
    title: 'Notifications · Creativo',
    canActivate: [activeGuard],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/inbox').then((m) => m.AccountNotifications),
  },
  {
    path: 'account/profile',
    title: 'Profile · Creativo',
    canActivate: [activeGuard],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/profile').then((m) => m.ProfileHub),
  },
  {
    path: 'account/profile/personal',
    title: 'Personal information · Creativo',
    canActivate: [activeGuard],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/profile').then((m) => m.ClientProfile),
  },
  {
    // The REAL staff vocabulary, spread — not a literal 'staff' token. No
    // role named 'staff' exists and nothing ever minted one, so this guard
    // used to bounce every principal to /forbidden; the identity brand's
    // unvalidated Role string is what let it compile. The list is
    // `Roles.BOOK` from `@creativo/domains/<owner>/components`, the same grouping
    // firestore.rules' `worksTheBook()` enforces — the guard and the rules
    // must never disagree about who counts. Not `Roles.STAFF`: the rules
    // refuse `content_manager` every appointment read, so the wider group
    // opened the day to a person it could only show empty.
    //
    // NAMED `staff/schedule`, not bare `staff`, ahead of the staff area
    // growing siblings (clients, money, insights — see
    // docs/design-research/staff-surfaces-proposal.md). `staff` becomes the
    // shell at that point and the day sheet needs its own segment anyway;
    // claiming it now costs two lines, and claiming it after the URL has
    // been bookmarked and pasted around costs a broken link.
    path: 'staff/schedule',
    canActivate: [activeGuard, rolesGuard(...Roles.BOOK)],
    data: { tab: AppTab.Schedule },
    loadComponent: () =>
      import('@creativo/features/staff-calendar').then((m) => m.StaffDashboard),
  },
  {
    // «Анализи» (docs/designs/staff-analytics.md, The screen): a barber's own
    // figures, the admin's every barber and the shop — and whoever the owner
    // has given the `ANALYTICS` capability since. The gate reads the stored
    // account and the owner's cells, as the callable does.
    path: 'staff/analytics',
    canActivate: [activeGuard, capabilityGuard(...RouteCapabilities.Analytics)],
    data: { tab: AppTab.Analytics },
    loadComponent: () =>
      import('@creativo/features/reports').then((m) => m.StaffAnalyticsPage),
  },
  {
    // A card of «Анализи» on its own screen (docs/designs/
    // staff-analytics-v3-revolut.md): the same gate as the home, and the
    // same tab — with its own back, as the inbox keeps its under Profile.
    path: 'staff/analytics/:card',
    canActivate: [activeGuard, capabilityGuard(...RouteCapabilities.Analytics)],
    data: { tab: AppTab.Analytics },
    loadComponent: () =>
      import('@creativo/features/reports').then((m) => m.AnalyticsCardPage),
  },
  {
    // «Клиенти» (owner ruling 2026-12-25): everyone with a record in the
    // shop, their card a `?client=` over the list. Open to whoever works the
    // book until the owner closes `CLIENT_SEARCH` for a level; the rules
    // refuse the reads to whoever is without. Under «Профил», whose
    // «Салонът» leads here.
    path: 'staff/clients',
    canActivate: [activeGuard, capabilityGuard(...RouteCapabilities.Clients)],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/customer-directory').then(
        (m) => m.StaffClients,
      ),
  },
  {
    // «Моят профил» — the member page on the person's OWN barber record
    // (account first, A4–A5: the welcome and the setup card lead here).
    // Behind editing one's own profile, which a barber may by default; the
    // page reads the record the account is linked to (`self`, bound from
    // the route's data), and every row still asks what this person may
    // change, as the callables do.
    path: 'staff/profile',
    title: 'My barber page · Creativo',
    canActivate: [
      activeGuard,
      capabilityGuard(...RouteCapabilities.OwnProfile),
    ],
    data: { self: true, tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/team-management/member').then(
        (m) => m.AdminTeamMember,
      ),
  },
  {
    // The old address, kept working. Deliberately UNGUARDED: the redirect
    // is not an authorization decision, and the target's own guards still
    // run afterwards — a client following a stale `/staff` link lands on
    // /forbidden exactly as before, via one extra hop nobody sees.
    path: 'staff',
    pathMatch: 'full',
    redirectTo: 'staff/schedule',
  },
  {
    // The admin area's door, with no page of its own: the person's home
    // (owner rulings 2026-11-25 — the rhythm page it opened before is one
    // admin page among several, and a content manager or a barber who typed
    // it landed on /forbidden). `activeGuard` first: nobody signed in has
    // a home to go to.
    path: 'admin',
    pathMatch: 'full',
    canActivate: [activeGuard, landingGuard],
    children: [],
  },
  {
    // `Roles.CATALOG`, the twin of `isCatalogManager()` in firestore.rules —
    // content_manager's own tier plus the admin pair the rules fold in.
    path: 'admin/programs',
    canActivate: [activeGuard, rolesGuard(...Roles.CATALOG)],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/program-management').then(
        (m) => m.AdminPrograms,
      ),
  },
  {
    // «Услуги» (`docs/designs/catalogue-editor.md`): the service catalogue,
    // behind the same tier as the programs — `Roles.CATALOG`, the twin of
    // `isCatalogManager()`; `editCatalog` checks the stored account again.
    path: 'admin/services',
    canActivate: [activeGuard, rolesGuard(...Roles.CATALOG)],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/service-management').then(
        (m) => m.AdminServices,
      ),
  },
  {
    // «Екип» (team onboarding D8; staff permissions P10): everyone who
    // works here. Behind the capabilities that open it — the owner, and
    // whoever the owner lets manage the team or edit every barber's profile
    // or prices; `listTeam` then answers as far as the person reaches.
    path: 'admin/team',
    title: 'Team · Creativo Admin',
    canActivate: [activeGuard, capabilityGuard(...RouteCapabilities.Team)],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/team-management').then((m) => m.AdminTeam),
  },
  {
    // «Права» — what each staff level may do. The owner's alone, as the
    // save is (`Roles.ASSIGN`: the admin, never the vendor's sysadmin); the
    // callable judges the stored account again.
    path: 'admin/team/permissions',
    title: 'Permissions · Creativo Admin',
    canActivate: [activeGuard, rolesGuard(...Roles.ASSIGN)],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/team-management/permissions').then(
        (m) => m.AdminPermissions,
      ),
  },
  {
    // One level's page; `:level` is the level's own word (`barber`,
    // `receptionist`, `content_manager`), bound to the page as an input.
    path: 'admin/team/permissions/:level',
    title: 'Permissions · Creativo Admin',
    canActivate: [activeGuard, rolesGuard(...Roles.ASSIGN)],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/team-management/permissions').then(
        (m) => m.AdminPermissionLevel,
      ),
  },
  {
    // One team member's page; `:barberId` is the barber record's id, bound
    // to the page as an input. The same people the list opens for: what
    // each may change on the page is asked row by row, and the callables
    // judge the stored account again.
    path: 'admin/team/member/:barberId',
    title: 'Team · Creativo Admin',
    canActivate: [activeGuard, capabilityGuard(...RouteCapabilities.Team)],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/team-management/member').then(
        (m) => m.AdminTeamMember,
      ),
  },
  {
    // A staff account with no barber record — the front desk, a content
    // editor, an admin; `:userId` is the account's id, bound to the page as
    // an input. The same people the list opens for; only someone the list
    // answered accounts to finds one here, and `setRoles` judges every
    // change.
    path: 'admin/team/account/:userId',
    title: 'Team · Creativo Admin',
    canActivate: [activeGuard, capabilityGuard(...RouteCapabilities.Team)],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/team-management/account').then(
        (m) => m.AdminTeamAccount,
      ),
  },
  {
    // The loyalty rules' home; its one page today is the rhythm's. The
    // redirect is deliberately UNGUARDED, like `staff`'s: it is not an
    // authorization decision, and the target's own guards still run.
    path: 'admin/loyalty',
    pathMatch: 'full',
    redirectTo: 'admin/loyalty/rhythm',
  },
  {
    // «Ритъм» — the rhythm rule the admin manages (client-card revision 3
    // §2.6). The pair `isAdmin()` names in firestore.rules — `sysadmin`
    // included, since a guard that denies what the rules allow strands a
    // legitimate principal on /forbidden over a screen the data layer would
    // happily serve; and the app's first `canDeactivate`: leaving with an
    // unsaved draft asks first, whichever way the admin leaves.
    path: 'admin/loyalty/rhythm',
    title: 'Rhythm · Creativo Admin',
    canActivate: [activeGuard, rolesGuard(...Roles.ADMIN)],
    canDeactivate: [adminRhythmLeaveGuard],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/loyalty-management').then(
        (m) => m.AdminRhythm,
      ),
  },
  {
    // «Поддръжка» — support's read-as page (OR-24, docs/designs/
    // support-read-as.md): the vendor's sysadmin alone (`Roles.SUPPORT`,
    // owner ruling 2026-11-24), the same list both impersonation callables
    // gate on. The callables judge the token again.
    path: 'support',
    canActivate: [activeGuard, rolesGuard(...Roles.SUPPORT)],
    data: { tab: AppTab.Profile },
    loadComponent: () =>
      import('@creativo/features/team-management/support').then(
        (m) => m.SupportPage,
      ),
  },
  {
    path: 'forbidden',
    title: 'Forbidden · Creativo',
    loadComponent: () =>
      import('../forbidden.route').then((m) => m.ForbiddenPage),
  },
  {
    // Any address no route above answers: a page that says so, with the
    // way home, in place of the silent redirect to `/` it used to be (a
    // mistyped link opened the landing page as if nothing were wrong).
    path: '**',
    loadComponent: () =>
      import('../not-found.route').then((m) => m.NotFoundPage),
  },
];
