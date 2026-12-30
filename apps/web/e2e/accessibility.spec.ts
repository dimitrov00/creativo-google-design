import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { workspaceRoot } from '@nx/devkit';
import { expect, test, type Page } from '@playwright/test';
import { AuthClaims, Role } from '@creativo/domains/identity/components';
import { LocalDate, TenantId } from '@creativo/domains/foundation/primitives';
import {
  expectNoAxeViolations,
  WEB_OVERLAY_WAIVERS,
  WEB_ROUTE_WAIVERS,
  type AxeWaiver,
} from '@creativo/shared/axe-scan';
import { DEV_CLASSIC_CUT } from './support/appointment-seed-document';
import { attemptKey } from './support/attempt-key';
import { mintCustomToken } from './support/mint-custom-token';
import {
  seedClosedPositions,
  seedUserProfile,
  seedWorkedAppointment,
  waitForAnalyticsDay,
} from './support/seed-firestore';
import { settlePage } from './support/settle';
import { signInAs } from './support/sign-in';
import { suiteDay } from './support/suite-clock';
import { THEMES, pinTheme } from './support/theme';

/**
 * EVERY PAGE IS SCANNED (2026-11-26). One axe scan (WCAG 2.2 A and AA) of
 * each route the app declares, as it first settles, once per theme. The
 * design-system elements are scanned on their own in the showcase
 * (`apps/showcase/e2e/accessibility.spec.ts`); this is the pages built from
 * them. States behind a tap (an open sheet, a menu, a later step of a flow)
 * are scanned by the specs that drive them, with `expectNoAxeViolations`.
 */

/** Who opens the page. */
const As = {
  Public: 'PUBLIC',
  /** Signed in and not registered yet: the session `/onboarding` is for. */
  Onboarding: 'ONBOARDING',
  Client: 'CLIENT',
  /** The owner who cuts hair and edits the programs: every staff page. */
  Owner: 'OWNER',
  Sysadmin: 'SYSADMIN',
} as const;
type As = (typeof As)[keyof typeof As];

type Scan =
  /** Opened at `visit` by `as`; `lands` when the page under test is where that navigation ends. */
  | {
      readonly as: As;
      /** The address; a function when it names the signed-in account itself. */
      readonly visit: string | ((uid: string) => string);
      readonly lands?: RegExp;
      /** The barber record the account is linked to (the account's side only: no lock is taken, so no other spec's link is contended). */
      readonly linkedBarberId?: string;
      /** Data the page needs before it is opened, keyed by this attempt. */
      readonly prepare?: (run: string) => Promise<void>;
      /** What shows the page has drawn; a visible heading otherwise. */
      readonly ready?: string;
      /**
       * What the walk must have brought on screen before the scan reads the
       * page: the parts drawn late (a deferred section, a map's pins), named
       * so a run that never drew them fails instead of passing unscanned.
       */
      readonly drawn?: readonly string[];
    }
  /** Never drawn: a redirect has nothing to scan. */
  | { readonly redirect: true }
  /** Not scanned yet, and why. May only be replaced by a scan. */
  | { readonly pending: string };

/**
 * EVERY path `app.routes.ts` declares. A route added without a row here
 * fails the first test, so a new page cannot ship unscanned.
 */
const ROUTES: Readonly<Record<string, Scan>> = {
  '': {
    as: As.Public,
    visit: '/',
    // The section's map is `ui-map`: its pins are the design system's.
    drawn: [
      '.team-card',
      '.location-card',
      '[data-locations-map] .ui-map__pin',
    ],
  },
  auth: { as: As.Public, visit: '/auth' },
  onboarding: {
    as: As.Onboarding,
    visit: '/onboarding',
    ready: '[data-testid="onboarding-about"]',
  },
  book: { as: As.Public, visit: '/book' },
  careers: { as: As.Public, visit: '/careers' },
  courses: { as: As.Public, visit: '/courses' },
  events: { as: As.Public, visit: '/events' },
  join: {
    as: As.Public,
    visit: '/join',
    ready: '[data-testid="staff-join-sign-in"]',
  },
  'invite/:invitationId': { as: As.Public, visit: '/invite/inv-e2e' },
  terms: { as: As.Public, visit: '/terms' },
  privacy: { as: As.Public, visit: '/privacy' },
  account: { as: As.Client, visit: '/account' },
  'account/achievements': { as: As.Client, visit: '/account/achievements' },
  'account/appointments': { as: As.Client, visit: '/account/appointments' },
  'account/loyalty': { as: As.Client, visit: '/account/loyalty' },
  'account/notifications': { as: As.Client, visit: '/account/notifications' },
  'account/profile': { as: As.Client, visit: '/account/profile' },
  'account/profile/personal': {
    as: As.Client,
    visit: '/account/profile/personal',
  },
  'account/wallet': {
    as: As.Client,
    visit: '/account/wallet',
    ready: '[data-testid="wallet-empty"]',
  },
  'staff/schedule': {
    as: As.Owner,
    visit: '/staff/schedule',
    // The day's own answer, not a heading: the page's only heading at rest
    // names a group of visits, and a day with none (the seed leaves a
    // Sunday empty) draws no heading at all — every run failed on
    // 2026-11-29.
    ready: 'main[data-load="READY"]',
  },
  'staff/analytics': {
    as: As.Owner,
    visit: '/staff/analytics',
    // The bento keeps its placeholder tiles until a report with a worked
    // day arrives: one visit on the 1st of the suite's month, and its
    // day's figures written by the trigger.
    prepare: async (run) => {
      const client = `e2e-axe-client-${run}`;
      const first = LocalDate.startOfMonth(suiteDay());
      await seedUserProfile(client, { firstName: 'Петър', lastName: 'Колев' });
      const seededAt = Date.now();
      await seedWorkedAppointment(
        `${run}-axe`,
        client,
        `${first}T15:00:00`,
        DEV_CLASSIC_CUT,
        'niko',
      );
      await waitForAnalyticsDay('niko', first, seededAt);
    },
    ready: 'main[data-load="READY"]',
  },
  'staff/analytics/:card': {
    as: As.Owner,
    visit: '/staff/analytics/takings',
  },
  'staff/clients': {
    as: As.Owner,
    visit: '/staff/clients',
    ready: '[data-testid^="staff-client-"]',
  },
  'staff/profile': {
    as: As.Owner,
    visit: '/staff/profile',
    linkedBarberId: 'ivan',
    // The record itself, not the «not linked» or the missing state.
    ready: '[data-testid="member-name"]',
  },
  staff: { redirect: true },
  admin: { redirect: true },
  'admin/programs': {
    as: As.Owner,
    visit: '/admin/programs',
    // An order to arrange needs two positions; the scan seeds its own.
    prepare: seedClosedPositions,
  },
  'admin/services': { as: As.Owner, visit: '/admin/services' },
  'admin/team': { as: As.Owner, visit: '/admin/team' },
  'admin/team/permissions': { as: As.Owner, visit: '/admin/team/permissions' },
  'admin/team/permissions/:level': {
    as: As.Owner,
    visit: '/admin/team/permissions/barber',
  },
  // The dev seed's own barber, and the owner's own account.
  'admin/team/member/:barberId': {
    as: As.Owner,
    visit: '/admin/team/member/ivan',
    ready: '[data-testid="member-name"]',
  },
  'admin/team/account/:userId': {
    as: As.Owner,
    visit: (uid) => `/admin/team/account/${uid}`,
    ready: '[data-testid="account-name"]',
  },
  'admin/loyalty': { redirect: true },
  'admin/loyalty/rhythm': { as: As.Owner, visit: '/admin/loyalty/rhythm' },
  support: { as: As.Sysadmin, visit: '/support' },
  forbidden: { as: As.Client, visit: '/staff/schedule', lands: /\/forbidden$/ },
  // Any address no route answers: the not-found page, at the address typed.
  '**': { as: As.Public, visit: '/no-such-page' },
};

const ROLES: Readonly<Record<As, readonly [Role, ...Role[]] | null>> = {
  [As.Public]: null,
  [As.Onboarding]: null,
  [As.Client]: [Role.Client],
  [As.Owner]: [Role.Admin, Role.Barber, Role.ContentManager],
  [As.Sysadmin]: [Role.Sysadmin],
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

/** Signs the page in as the scan asks, and answers the account's id. */
async function open(
  page: Page,
  scan: Extract<Scan, { visit: unknown }>,
): Promise<string> {
  const uid = `e2e-axe-${attemptKey(test.info())}`;
  if (scan.as === As.Onboarding) {
    // A session with no roles yet — the claims the functions mint for an
    // account that has verified its address and not registered.
    const claims = AuthClaims.onboarding(TenantId.of('creativo'));
    const token = await mintCustomToken(uid, { ...AuthClaims.toToken(claims) });
    await page.goto('/');
    await page.waitForFunction(() => typeof window.__e2eSignIn === 'function');
    await page.evaluate((custom) => window.__e2eSignIn?.(custom), token);
    return uid;
  }
  const roles = ROLES[scan.as];
  if (roles === null) return uid;
  await seedUserProfile(uid, {
    roles,
    linkedBarberId: scan.linkedBarberId ?? null,
  });
  await signInAs(page, uid, roles);
  return uid;
}

/** Opens the page as the scan asks and waits until it reads as a person reads it. */
async function draw(
  page: Page,
  scan: Extract<Scan, { visit: unknown }>,
  theme: (typeof THEMES)[number],
): Promise<void> {
  await pinTheme(page, theme);
  // A scan mid-fade reads a blended colour as a contrast failure.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await scan.prepare?.(attemptKey(test.info()));
  const uid = await open(page, scan);
  const visit = typeof scan.visit === 'string' ? scan.visit : scan.visit(uid);
  await page.goto(visit);
  await expect(page).toHaveURL(scan.lands ?? ((url) => url.pathname === visit));
  await settlePage(page, { ready: scan.ready, drawn: scan.drawn });
}

/** A step or a mark: a test id, or a selector when it starts like one. */
const at = (page: Page, mark: string) =>
  /^[.#[]|[ >:]/.test(mark) ? page.locator(mark) : page.getByTestId(mark);

test.use({ viewport: { width: 375, height: 812 } });

test.describe('page accessibility', () => {
  test('every route the app declares is scanned, a redirect, or owed with a reason', () => {
    expect([...declaredPaths()].sort()).toEqual(Object.keys(ROUTES).sort());
    for (const [path, scan] of Object.entries(ROUTES)) {
      if ('pending' in scan) expect(scan.pending.trim(), path).not.toBe('');
    }
    // A decided waiver names a page the scan draws, or an overlay it opens.
    for (const path of Object.keys(WEB_ROUTE_WAIVERS)) {
      const scan = ROUTES[path];
      expect(scan !== undefined && 'visit' in scan, path).toBe(true);
    }
    for (const { opened } of WEB_OVERLAY_WAIVERS) {
      expect(
        OVERLAYS.some((overlay) => overlay.opened === opened),
        opened,
      ).toBe(true);
    }
  });

  for (const [path, scan] of Object.entries(ROUTES)) {
    if (!('visit' in scan)) continue;
    for (const theme of THEMES) {
      test(`/${path} has no axe violations — ${theme}`, async ({ page }) => {
        await draw(page, scan, theme);
        await expectNoAxeViolations(page, {
          waivers: WEB_ROUTE_WAIVERS[path] ?? [],
        });
      });
    }
  }
});

/**
 * WHAT A TAP OPENS (2026-11-26). A sheet, a menu, an alert or a calendar is
 * not on the page until it is asked for, so the page scan above never read
 * one. Each row opens one from its page with the taps a person makes and
 * scans the page with it open, in both themes. Overlays that need a flow
 * of their own (a booking in progress, a seeded visit) are scanned by the
 * spec that drives that flow.
 */
interface Overlay {
  /** What is opened, in a person's words — the test's name. */
  readonly name: string;
  /** The page it opens from: a key of `ROUTES`, whose sign-in and data it takes. */
  readonly on: string;
  /** The taps, in order. */
  readonly taps: readonly string[];
  /** What is on screen once it is open. */
  readonly opened: string;
}

const OVERLAYS: readonly Overlay[] = [
  {
    name: 'the landing site menu',
    on: '',
    taps: ['nav-menu-trigger'],
    opened: 'site-menu',
  },
  {
    name: 'the landing barber sheet',
    on: '',
    taps: ['.team-card'],
    opened: '#barber-detail-sheet',
  },
  {
    name: 'the landing shop sheet',
    on: '',
    taps: ['.location-card__open'],
    opened: 'landing-location-sheet',
  },
  {
    name: 'the landing service sheet',
    on: '',
    taps: ['[data-testid^="service-tile-"]:visible'],
    opened: '#catalog-sheet',
  },
  {
    name: 'the onboarding country picker',
    on: 'onboarding',
    taps: ['phone-field-trigger'],
    opened: 'ui-phone-field ui-modal-sheet[data-open]',
  },
  {
    name: 'the profile edit sheet',
    on: 'account/profile/personal',
    taps: ['profile-row-name'],
    opened: '#profile-edit-sheet',
  },
  {
    name: 'the schedule day calendar',
    on: 'staff/schedule',
    taps: ['staff-day-label'],
    opened: 'staff-day-label-calendar',
  },
  {
    name: 'the schedule view menu',
    on: 'staff/schedule',
    taps: ['staff-view-trigger'],
    opened: '.ui-menu__surface:popover-open',
  },
  {
    // On a phone the tab bar takes the thumb, so search is the toolbar's.
    name: 'the schedule search sheet',
    on: 'staff/schedule',
    taps: ['staff-search-open'],
    opened: 'staff-search-sheet',
  },
  {
    name: 'the schedule filter',
    on: 'staff/schedule',
    taps: ['staff-filter-open'],
    opened: 'staff-status-filter-sheet',
  },
  {
    name: 'the schedule add menu',
    on: 'staff/schedule',
    taps: ['staff-add-trigger'],
    opened: 'staff-add-booking',
  },
  {
    name: 'the new visit sheet',
    on: 'staff/schedule',
    taps: ['staff-add-trigger', 'staff-add-booking'],
    opened: '[data-testid="staff-create-sheet"]',
  },
  {
    name: 'the blocked time sheet',
    on: 'staff/schedule',
    taps: ['staff-add-trigger', 'staff-add-block'],
    opened: '[data-testid="staff-block-sheet"]',
  },
  {
    name: 'the working hours sheet',
    on: 'staff/schedule',
    taps: ['staff-add-trigger', 'staff-add-hours'],
    opened: 'staff-hours-sheet',
  },
  {
    name: 'the analytics period menu',
    on: 'staff/analytics',
    taps: ['analytics-period-menu'],
    opened: '.ui-menu__surface:popover-open',
  },
  {
    name: 'the analytics status note',
    on: 'staff/analytics',
    taps: ['analytics-status-info'],
    opened: '[data-testid="analytics-info"] dialog[open]',
  },
  {
    name: 'the analytics card note',
    on: 'staff/analytics/:card',
    taps: ['analytics-card-info'],
    opened: '[data-testid="analytics-info"] dialog[open]',
  },
  {
    name: 'the analytics custom range sheet',
    on: 'staff/analytics/:card',
    taps: ['analytics-custom-range'],
    opened: 'analytics-range-sheet',
  },
  {
    name: 'the programs editor sheet',
    on: 'admin/programs',
    taps: ['admin-new'],
    opened: 'admin-form',
  },
  {
    name: 'a program row’s place menu, while the list is arranged',
    on: 'admin/programs',
    taps: ['admin-order-start', '[data-testid^="admin-order-place-"]'],
    opened: '.ui-menu__surface:popover-open',
  },
  {
    name: 'the service editor sheet',
    on: 'admin/services',
    taps: [
      '[data-testid^="services-row-"]:not([data-testid^="services-row-terms-"])',
    ],
    opened: 'services-service-sheet',
  },
  {
    name: 'a service row’s place menu, while the list is arranged',
    on: 'admin/services',
    taps: ['services-order-start', '[data-testid^="services-order-place-"]'],
    opened: '.ui-menu__surface:popover-open',
  },
  {
    name: 'the team add menu',
    on: 'admin/team',
    taps: ['admin-team-add'],
    opened: '.ui-menu__surface:popover-open',
  },
  {
    name: 'a member’s profile sheet',
    on: 'admin/team/member/:barberId',
    taps: ['member-row-profile'],
    opened: 'member-profile-sheet',
  },
  {
    name: 'a member’s working period sheet',
    on: 'admin/team/member/:barberId',
    taps: ['member-row-period'],
    opened: 'member-period-sheet',
  },
  {
    name: 'a member’s hours sheet',
    on: 'admin/team/member/:barberId',
    taps: ['member-row-hours'],
    opened: 'staff-hours-sheet',
  },
  {
    name: 'a member’s services sheet',
    on: 'admin/team/member/:barberId',
    taps: ['member-row-services'],
    opened: 'member-offerings-sheet',
  },
  {
    name: 'a permission’s value menu',
    on: 'admin/team/permissions/:level',
    taps: ['[data-testid^="permission-value-"]'],
    opened: '.ui-menu__surface:popover-open',
  },
  {
    name: 'the rhythm qualifier menu',
    on: 'admin/loyalty/rhythm',
    taps: ['admin-rhythm-qualifier'],
    opened: '.ui-menu__surface:popover-open',
  },
  {
    name: 'the rhythm protections sheet',
    on: 'admin/loyalty/rhythm',
    taps: ['admin-rhythm-row-protections'],
    opened: '#admin-rhythm-sheet',
  },
  {
    name: 'the support account lookup',
    on: 'support',
    taps: ['support-find'],
    opened: 'support-lookup-sheet',
  },
];

test.describe('what a tap opens', () => {
  test('every overlay opens from a page the scan draws', () => {
    for (const overlay of OVERLAYS) {
      const scan = ROUTES[overlay.on];
      expect(scan !== undefined && 'visit' in scan, overlay.name).toBe(true);
    }
  });

  for (const overlay of OVERLAYS) {
    const scan = ROUTES[overlay.on];
    if (scan === undefined || !('visit' in scan)) continue;
    for (const theme of THEMES) {
      test(`${overlay.name} has no axe violations — ${theme}`, async ({
        page,
      }) => {
        await draw(page, scan, theme);
        for (const tap of overlay.taps) {
          const target = at(page, tap).first();
          await target.scrollIntoViewIfNeeded();
          await target.click();
        }
        // A sheet's host chunk may load on the first tap: wait for the
        // overlay itself, never for a fixed time.
        await expect(at(page, overlay.opened).first()).toBeVisible({
          timeout: 15_000,
        });
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await expectNoAxeViolations(page, {
          waivers: [
            ...(WEB_ROUTE_WAIVERS[overlay.on] ?? []),
            ...(WEB_OVERLAY_WAIVERS.find(
              ({ opened }) => opened === overlay.opened,
            )?.waivers ?? []),
          ],
        });
      });
    }
  }
});

/**
 * A DECIDED WAIVER NAMES ELEMENTS THE PAGE HAS (2026-12-06). Each row of
 * `libs/shared/axe-scan/src/decided-waivers.ts` forgives its rule on the
 * elements its selector names; a class renamed under a row would leave it
 * forgiving nothing while its reason still reads as a decision. So each
 * row's page is drawn, with its overlay open for an overlay's row, and the
 * selector must match. A row whose page this file does not draw fails the
 * first test above.
 */
interface WaiverRow {
  readonly name: string;
  readonly scan: Extract<Scan, { visit: unknown }>;
  readonly taps: readonly string[];
  /** What is on screen once the overlay is open; none for a page's own row. */
  readonly opened: readonly string[];
  readonly waivers: readonly AxeWaiver[];
}

const drawnScan = (on: string): Extract<Scan, { visit: unknown }> | null => {
  const scan = ROUTES[on];
  return scan !== undefined && 'visit' in scan ? scan : null;
};

const WAIVER_ROWS: readonly WaiverRow[] = [
  ...Object.entries(WEB_ROUTE_WAIVERS).flatMap(([on, waivers]) => {
    const scan = drawnScan(on);
    return scan === null
      ? []
      : [{ name: `/${on}`, scan, taps: [], opened: [], waivers }];
  }),
  ...WEB_OVERLAY_WAIVERS.flatMap(({ opened, waivers }) => {
    const overlay = OVERLAYS.find((row) => row.opened === opened);
    const scan = overlay === undefined ? null : drawnScan(overlay.on);
    return overlay === undefined || scan === null
      ? []
      : [
          {
            name: overlay.name,
            scan,
            taps: overlay.taps,
            opened: [opened],
            waivers,
          },
        ];
  }),
];

test.describe('decided waivers', () => {
  test('every waiver names elements the page has', async ({ page }) => {
    // Every row's page is drawn in turn, the analytics one after its seed.
    test.setTimeout(240_000);
    expect(WAIVER_ROWS).toHaveLength(
      Object.keys(WEB_ROUTE_WAIVERS).length + WEB_OVERLAY_WAIVERS.length,
    );
    for (const row of WAIVER_ROWS) {
      await test.step(row.name, async () => {
        await draw(page, row.scan, 'light');
        for (const tap of row.taps) {
          const target = at(page, tap).first();
          await target.scrollIntoViewIfNeeded();
          await target.click();
        }
        for (const opened of row.opened) {
          await expect(at(page, opened).first()).toBeVisible({
            timeout: 15_000,
          });
        }
        for (const waiver of row.waivers) {
          await expect(
            page.locator(waiver.nodes).first(),
            `${waiver.rule} on ${waiver.nodes}`,
          ).toBeAttached();
        }
      });
    }
  });
});
