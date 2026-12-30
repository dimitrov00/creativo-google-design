import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { workspaceRoot } from '@nx/devkit';
import { expect, test, type Page } from '@playwright/test';
import { Role } from '@creativo/domains/identity/components';
import { seedUserProfile } from './support/seed-firestore';
import { signInAs } from './support/sign-in';
import { emulateInstalledApp } from './support/standalone';

/**
 * NO PAGE IS A DEAD END (2026-11-24). The installed app has no browser
 * back, so every page must carry its own way out. Signed in, the tab bar is
 * that way at every width (owner, 2026-12-21): a TAB page carries it alone
 * (a client's account pages, and the schedule and «Анализи» for whoever
 * works the book), and its Profile tab holds the menu, sign-out included; a
 * CHILD page carries an icon-only back to a fixed parent, never browser
 * history — the shop's pages back to «Профил», where «Салонът» lists them.
 * A PUBLIC page carries the logo bar: the visitor's ☰ menu, or a signed-in
 * person's face, which leads home. Each page here is opened COLD, as an
 * installed app opens it: a fresh navigation, nothing behind it to go back
 * to.
 *
 * Before this spec: the schedule had no menu, `/admin/programs` had nothing,
 * the rhythm page's back went to `/admin`, which redirects to the rhythm page,
 * and `/forbidden` was a sentence.
 */

/** How a page lets a person leave it. */
const Exit = {
  /** A public page's logo bar: the visitor's menu, or the face that leads home. */
  Header: 'HEADER',
  /** A tab page: the tab bar, at every width. */
  Tab: 'TAB',
  /** An icon-only back to a fixed parent. */
  Back: 'BACK',
  /** A flow with its own back and its own end (sign-in, onboarding, booking). */
  Flow: 'FLOW',
  /** A redirect: never drawn, so it has no chrome of its own. */
  Redirect: 'REDIRECT',
  /** `/forbidden`, and the page an unknown address opens: one link home. */
  Home: 'HOME',
} as const;
type Exit = (typeof Exit)[keyof typeof Exit];

/**
 * EVERY path `app.routes.ts` declares, and how it is left. A route added
 * without a row here fails the first test, so a new page cannot ship
 * without its way out being decided. `visit` is the concrete URL this spec
 * opens; `null` where the page needs a seeded record (a team member, an
 * account, the person's own barber record) — those three take the same
 * fixed back link as the team list, proven in their own specs — and on
 * `/support`, which only the sysadmin opens: its own test below. The
 * landing (`''`) and the program pages need a seeded shop: the header's own
 * spec proves them.
 */
const ROUTES: Readonly<Record<string, { exit: Exit; visit: string | null }>> = {
  '': { exit: Exit.Header, visit: null },
  auth: { exit: Exit.Flow, visit: null },
  onboarding: { exit: Exit.Flow, visit: null },
  book: { exit: Exit.Flow, visit: null },
  careers: { exit: Exit.Header, visit: null },
  courses: { exit: Exit.Header, visit: null },
  events: { exit: Exit.Header, visit: null },
  join: { exit: Exit.Header, visit: '/join' },
  'invite/:invitationId': { exit: Exit.Header, visit: '/invite/inv-e2e' },
  terms: { exit: Exit.Header, visit: '/terms' },
  privacy: { exit: Exit.Header, visit: '/privacy' },
  account: { exit: Exit.Tab, visit: '/account' },
  'account/achievements': {
    exit: Exit.Back,
    visit: '/account/achievements',
  },
  'account/appointments': { exit: Exit.Tab, visit: '/account/appointments' },
  'account/loyalty': { exit: Exit.Back, visit: '/account/loyalty' },
  'account/notifications': {
    exit: Exit.Back,
    visit: '/account/notifications',
  },
  'account/profile': { exit: Exit.Tab, visit: '/account/profile' },
  'account/profile/personal': {
    exit: Exit.Back,
    visit: '/account/profile/personal',
  },
  'account/wallet': { exit: Exit.Back, visit: '/account/wallet' },
  'staff/schedule': { exit: Exit.Tab, visit: '/staff/schedule' },
  'staff/analytics': { exit: Exit.Tab, visit: '/staff/analytics' },
  'staff/analytics/:card': {
    exit: Exit.Back,
    visit: '/staff/analytics/takings',
  },
  'staff/clients': { exit: Exit.Back, visit: '/staff/clients' },
  'staff/profile': { exit: Exit.Back, visit: null },
  staff: { exit: Exit.Redirect, visit: null },
  admin: { exit: Exit.Redirect, visit: null },
  'admin/programs': { exit: Exit.Back, visit: '/admin/programs' },
  'admin/services': { exit: Exit.Back, visit: '/admin/services' },
  'admin/team': { exit: Exit.Back, visit: '/admin/team' },
  'admin/team/permissions': {
    exit: Exit.Back,
    visit: '/admin/team/permissions',
  },
  'admin/team/permissions/:level': {
    exit: Exit.Back,
    visit: '/admin/team/permissions/barber',
  },
  'admin/team/member/:barberId': { exit: Exit.Back, visit: null },
  'admin/team/account/:userId': { exit: Exit.Back, visit: null },
  'admin/loyalty': { exit: Exit.Redirect, visit: null },
  'admin/loyalty/rhythm': { exit: Exit.Back, visit: '/admin/loyalty/rhythm' },
  support: { exit: Exit.Back, visit: null },
  forbidden: { exit: Exit.Home, visit: null },
  '**': { exit: Exit.Home, visit: null },
};

/** The paths `app.routes.ts` declares, read off its source. */
function declaredPaths(): readonly string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own route table.
  const source = readFileSync(
    join(workspaceRoot, 'libs/features/routes/src/lib/app.routes.ts'),
    'utf8',
  );
  return [...source.matchAll(/^\s*(?:\{ )?path: '([^']*)',/gm)].map(
    (match) => match[1] ?? '',
  );
}

/** The concrete URLs this spec opens for the pages left by `exit`. */
function visitsOf(exit: Exit): readonly string[] {
  return Object.values(ROUTES).flatMap((route) =>
    route.exit === exit && route.visit !== null ? [route.visit] : [],
  );
}

const BACK =
  'a:visible:has(ui-icon[data-name="nav.back"]), button:visible:has(ui-icon[data-name="nav.back"])';

/** Signs in a person who may open every staff page: the owner who cuts hair and edits the programs. */
async function signInAsOwner(page: Page): Promise<void> {
  const uid = `e2e-no-dead-ends-${test.info().testId}`;
  const roles = [Role.Admin, Role.Barber, Role.ContentManager] as const;
  await seedUserProfile(uid, { roles });
  await emulateInstalledApp(page);
  await signInAs(page, uid, roles);
}

test.use({ viewport: { width: 375, height: 812 } });

test.describe('no page is a dead end', () => {
  test('every route the app declares has a decided way out', () => {
    expect([...declaredPaths()].sort()).toEqual(Object.keys(ROUTES).sort());
  });

  test('a public page leads a signed-in person home through their face, and draws no menu', async ({
    page,
  }) => {
    await signInAsOwner(page);
    for (const visit of visitsOf(Exit.Header)) {
      await page.goto(visit);
      await expect(page.getByTestId('nav-menu-trigger'), visit).toHaveCount(0);
      await page.getByTestId('site-home-face').click();
      // The owner works the book: home is the schedule, with its tabs.
      await expect(page, visit).toHaveURL(/\/staff\/schedule/);
      await expect(page.getByTestId('tab-schedule'), visit).toBeVisible();
    }
  });

  test('a tab page reaches sign-out through the Profile tab', async ({
    page,
  }) => {
    await signInAsOwner(page);
    for (const visit of visitsOf(Exit.Tab)) {
      await page.goto(visit);
      await page.getByTestId('tab-profile').click();
      await expect(page, visit).toHaveURL(/\/account\/profile$/);
      await expect(
        page.getByTestId('profile-menu-sign-out'),
        visit,
      ).toBeVisible();
    }
  });

  test('whoever works the book has the shop’s tabs, and the rest of the menu under Profile', async ({
    page,
  }) => {
    await signInAsOwner(page);
    await page.goto('/staff/schedule');
    // The tab bar is the way out: no logo bar, no account face, and no
    // chart button — «Анализи» is a tab.
    await expect(page.getByTestId('tab-schedule')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByTestId('site-header')).toHaveCount(0);
    await expect(page.getByTestId('staff-analytics-open')).toHaveCount(0);

    await page.getByTestId('tab-analytics').click();
    await expect(page).toHaveURL(/\/staff\/analytics/);
    await expect(page.getByTestId('analytics-period-menu')).toBeVisible();
    // A tab's page has no back.
    await expect(page.getByTestId('analytics-back')).toBeHidden();

    await page.getByTestId('tab-profile').click();
    await expect(page).toHaveURL(/\/account\/profile$/);
    // The menu's rows, less the tabs: no «Анализи» row, but booking, the
    // person's own visits and their client home are all there, and
    // «Салонът» holds the shop's pages.
    await expect(page.getByTestId('profile-menu-staff-analytics')).toHaveCount(
      0,
    );
    await expect(page.getByTestId('profile-menu-book')).toBeVisible();
    await expect(page.getByTestId('profile-menu-shop')).toBeVisible();
    await page.getByTestId('profile-menu-admin-team').click();
    await expect(page).toHaveURL(/\/admin\/team$/);
    await expect(page.getByTestId('tab-profile')).toHaveAttribute(
      'data-selected',
      '',
    );
    await page.getByTestId('admin-team-back').click();
    await expect(page).toHaveURL(/\/account\/profile$/);
    await page.getByTestId('profile-menu-account').click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByTestId('tab-profile')).toHaveAttribute(
      'data-selected',
      '',
    );
    await page.getByTestId('tab-profile').click();
    await expect(page).toHaveURL(/\/account\/profile$/);

    await page.getByTestId('profile-menu-bookings').click();
    await expect(page).toHaveURL(/\/account\/appointments$/);
    await expect(page.getByTestId('tab-profile')).toHaveAttribute(
      'data-selected',
      '',
    );
    await page.getByTestId('appointments-back').click();
    await expect(page).toHaveURL(/\/account\/profile$/);

    await page.getByTestId('profile-menu-sign-out').click();
    await expect(page).toHaveURL((url) => url.pathname === '/');
  });

  test('the schedule’s one filter picks whose day it is', async ({ page }) => {
    await signInAsOwner(page);
    await page.goto('/staff/schedule');
    await page.getByTestId('staff-filter-open').click();
    const sheet = page.getByTestId('staff-status-filter-sheet');
    await expect(sheet).toBeVisible();
    const chair = sheet.locator(
      '[data-testid^="staff-scope-"]:not([data-testid="staff-scope-all"]):not([data-testid="staff-scope-group"])',
    );
    const testId = await chair.first().getAttribute('data-testid');
    const barberId = testId?.replace('staff-scope-', '') ?? '';
    // The multi-select barber list starts with everyone checked: clear all
    // first, then pick the first chair alone so only that barber stays selected.
    const allBarbers = sheet.getByTestId('staff-scope-all');
    await expect(allBarbers).toHaveAccessibleName(
      /Премахни избора|Deselect all/,
    );
    await allBarbers.click();
    await expect(allBarbers).toHaveAccessibleName(
      /Всички бръснари|All barbers/,
    );
    await expect(sheet.getByTestId('staff-status-apply')).toBeDisabled();
    await chair.first().click();
    await page.getByTestId('staff-status-apply').click();
    await expect(page).toHaveURL(
      (url) => url.searchParams.get('barber') === barberId,
    );
    await expect(
      page.getByTestId('staff-filter-open').locator('ui-avatar'),
    ).toBeVisible();
  });

  test('a child page has a back that leaves it, opened cold', async ({
    page,
  }) => {
    await signInAsOwner(page);
    for (const start of visitsOf(Exit.Back)) {
      await page.goto(start);
      const back = page.locator(BACK).first();
      await expect(back, start).toBeVisible();
      await back.click();
      await expect(page, start).not.toHaveURL(
        (url) => url.pathname === new URL(start, url).pathname,
      );
      await expect(page, start).not.toHaveURL(/\/forbidden$/);
    }
  });

  test('a content manager is offered «Програми», never the schedule it cannot read', async ({
    page,
  }) => {
    const uid = `e2e-content-${test.info().testId}`;
    await seedUserProfile(uid, { roles: [Role.ContentManager] });
    await emulateInstalledApp(page);
    await signInAs(page, uid, [Role.ContentManager]);

    await page.goto('/account');
    // A client's tabs: nobody here works the book.
    await expect(page.getByTestId('tab-schedule')).toHaveCount(0);
    // Начало holds the booking, as for any client.
    await expect(page.getByTestId('account-title')).toBeVisible();
    await page.getByTestId('tab-profile').click();
    await expect(page.getByTestId('profile-menu-book')).toHaveCount(0);
    await expect(page.getByTestId('profile-menu-admin-programs')).toBeVisible();
    await page.getByTestId('profile-menu-admin-programs').click();
    await expect(page).toHaveURL(/\/admin\/programs$/);
    // Under «Профил», with the tab bar and a back to it.
    await expect(page.getByTestId('tab-profile')).toHaveAttribute(
      'data-selected',
      '',
    );
    await page.getByTestId('admin-programs-back').click();
    await expect(page).toHaveURL(/\/account\/profile$/);

    // The schedule's guard is the rules' `worksTheBook()`: not this person.
    await page.goto('/staff/schedule');
    await expect(page).toHaveURL(/\/forbidden$/);
  });

  test('/support, the sysadmin’s page, sits under «Профил» and leads back there', async ({
    page,
  }) => {
    const uid = `e2e-no-dead-ends-support-${test.info().testId}`;
    await seedUserProfile(uid, { roles: [Role.Sysadmin] });
    await emulateInstalledApp(page);
    await signInAs(page, uid, [Role.Sysadmin]);

    await page.goto('/support');
    await expect(page.getByTestId('tab-bar')).toBeVisible();
    await page.getByTestId('support-back').click();
    await expect(page).toHaveURL(/\/account\/profile$/);
    await expect(page.getByTestId('profile-menu-support')).toBeVisible();
    await expect(page.getByTestId('profile-menu-sign-out')).toBeVisible();
  });

  test.describe('on a wider screen', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('the tab bar persists and only Home adds its client shortcuts', async ({
      page,
    }) => {
      await signInAsOwner(page);
      for (const visit of [
        '/account',
        '/account/profile',
        '/staff/schedule',
        '/admin/programs',
      ]) {
        await page.goto(visit);
        await expect(page.getByTestId('tab-bar'), visit).toBeVisible();
        await expect(page.getByTestId('site-header'), visit).toHaveCount(0);
        await expect(page.getByTestId('account-bar'), visit).toHaveCount(
          visit === '/account' ? 1 : 0,
        );
      }

      // «Часове» is not this person's tab: its back leads to «Профил».
      await page.goto('/account/appointments');
      await page.getByTestId('appointments-back').click();
      await expect(page).toHaveURL(/\/account\/profile$/);
    });

    test('a page’s bottom bar stands over the tab bar', async ({ page }) => {
      await signInAsOwner(page);
      for (const [visit, control] of [
        ['/staff/schedule', 'staff-add-trigger'],
        ['/admin/programs', 'admin-new'],
      ] as const) {
        await page.goto(visit);
        const [dock, bar] = await Promise.all([
          page.getByTestId(control).boundingBox(),
          page.getByTestId('tab-bar').boundingBox(),
        ]);
        expect(dock, visit).not.toBeNull();
        expect(bar, visit).not.toBeNull();
        if (dock === null || bar === null) return;
        expect(dock.y + dock.height, visit).toBeLessThanOrEqual(bar.y);
      }
    });
  });

  test('an address no route answers says so where it was typed, and its one link goes home', async ({
    page,
  }) => {
    // A visitor: home is the landing page.
    await page.goto('/no-such-page');
    await expect(page.getByTestId('not-found-page')).toBeVisible();
    await expect(page).toHaveURL(/\/no-such-page$/);
    await page.getByTestId('not-found-home').click();
    await expect(page).toHaveURL((url) => url.pathname === '/');

    // Signed in, as the installed app opens it: home is the person's own.
    await signInAsOwner(page);
    await page.goto('/staff/no-such-page');
    await expect(page.getByTestId('not-found-page')).toBeVisible();
    await page.getByTestId('not-found-home').click();
    await expect(page).toHaveURL(/\/staff\/schedule/);
  });

  test('the sign-in screen’s Terms and Privacy open their own pages', async ({
    page,
  }) => {
    await page.goto('/auth');
    await page.getByTestId('auth-terms-link').click();
    await expect(page).toHaveURL(/\/terms$/);
    await expect(page.getByTestId('terms-page')).toBeVisible();

    await page.goto('/auth');
    await page.getByTestId('auth-privacy-link').click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByTestId('privacy-page')).toBeVisible();
  });

  test('/forbidden ends in one link home, which the installed app follows to the account', async ({
    page,
  }) => {
    const uid = `e2e-forbidden-${test.info().testId}`;
    await seedUserProfile(uid);
    await emulateInstalledApp(page);
    await signInAs(page, uid, [Role.Client]);

    await page.goto('/staff/schedule');
    await expect(page).toHaveURL(/\/forbidden$/);
    await page.getByTestId('forbidden-home').click();
    await expect(page).toHaveURL(/\/account$/);
  });
});
