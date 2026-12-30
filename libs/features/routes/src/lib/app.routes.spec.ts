import {
  type EnvironmentProviders,
  Injectable,
  type Provider,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  type Translation,
  type TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { BehaviorSubject, type Observable } from 'rxjs';
import { type Principal, Role } from '@creativo/domains/identity/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import type { User } from '@creativo/domains/identity/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type { StaffPermissionsStreamPorts } from '@creativo/domains/scheduling/ports';
import { AccessScope } from '@creativo/domains/team/primitives';
import {
  BarberId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { FlagName } from '@creativo/domains/contracts/components';
import {
  immediateTimerPorts,
  memoryFlagsPorts,
} from '@creativo/domains/contracts/testing';
import {
  memoryAuthSessionPorts,
  memoryProfilePorts,
  principalFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { memoryStaffPermissionsStreamPorts } from '@creativo/domains/scheduling/testing';
import { LANDING_NAVIGATION } from '@creativo/features/session';
import {
  AUTH_SESSION_PORTS,
  FLAGS_PORTS,
  PROFILE_PORTS,
  STAFF_PERMISSIONS_PORTS,
  TIMER_PORTS,
} from '@creativo/infrastructure/ports';
import { of } from 'rxjs';
import { AppTab } from '@creativo/features/shell/tabs';
import { appRoutes } from './app.routes';

const ADMIN = principalFixture.staff(UserId.of('admin-1'), [Role.Admin]);
const BARBER = principalFixture.staff(UserId.of('barber-1'), [Role.Barber]);

/**
 * What the capability gate reads beside the session: the stored accounts
 * (none unless given, so the token's roles stand) and the owner's cells
 * (every default unless given).
 */
type Stored = {
  readonly flags?: readonly FlagName[];
  readonly accounts?: readonly User[];
  readonly permissions?: StaffPermissionsStreamPorts;
};

/** The REAL route table, the session settled on `principal`. */
function routerFor(principal: Principal, stored: Stored = {}): Router {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: providersFor(principal, stored),
  });
  return TestBed.inject(Router);
}

/** The route table and what its guards read, the session settled on `principal`. */
function providersFor(
  principal: Principal,
  stored: Stored = {},
): (Provider | EnvironmentProviders)[] {
  return [
    provideRouter(appRoutes),
    { provide: FLAGS_PORTS, useValue: memoryFlagsPorts(stored.flags ?? []) },
    {
      provide: AUTH_SESSION_PORTS,
      useValue: memoryAuthSessionPorts({
        principals$: new BehaviorSubject<Principal>(principal),
      }),
    },
    { provide: TIMER_PORTS, useValue: immediateTimerPorts() },
    {
      provide: PROFILE_PORTS,
      useValue: memoryProfilePorts(
        new Map((stored.accounts ?? []).map((user) => [user.id, user])),
      ),
    },
    {
      provide: STAFF_PERMISSIONS_PORTS,
      useValue: stored.permissions ?? memoryStaffPermissionsStreamPorts(),
    },
  ];
}

/** Where `url` lands: the router's URL once the navigation and its redirects settle. */
async function landingOf(
  principal: Principal,
  url: string,
  stored: Stored = {},
): Promise<string> {
  const router = routerFor(principal, stored);
  await router.navigateByUrl(url);
  return router.url;
}

/*
 * `test` rather than `it`: apps/web lints with eslint-plugin-playwright,
 * whose `no-standalone-expect` only recognises `test()`.
 */
describe('appRoutes — where a person lands (owner rulings 2026-11-25)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  const CONTENT = principalFixture.staff(UserId.of('content-1'), [
    Role.ContentManager,
  ]);

  test('/admin, a door with no page of its own, opens each person’s home', async () => {
    // The owner with no chair of their own: the schedule, every chair.
    expect(await landingOf(ADMIN, '/admin')).toBe('/staff/schedule');
    expect(await landingOf(BARBER, '/admin')).toBe('/staff/schedule');
    expect(await landingOf(CONTENT, '/admin')).toBe('/admin/programs');
    expect(await landingOf(principalFixture.client(), '/admin')).toBe(
      '/account',
    );
    // The first test of the file to follow these redirects pays for the
    // lazy route chunks they load (the schedule, the programs, the account)
    // — seconds on a CI runner busy with a wide affected run, where the
    // 5 s default failed twice at 5.03 s (2026-11-25). The later tests reuse
    // what this one imported.
  }, 30_000);

  test('the schedule opens on the person’s own chair when their account links one', async () => {
    expect(
      await landingOf(ADMIN, '/admin', {
        accounts: [
          registeredUserFixture({
            id: UserId.of('admin-1'),
            roles: [Role.Admin, Role.Barber],
            linkedBarberId: BarberId.of('ivan'),
          }),
        ],
      }),
    ).toBe('/staff/schedule?barber=ivan');
  });

  test('a signed-out visitor is sent to sign in first, and back to the door after', async () => {
    expect(await landingOf(principalFixture.anonymous(), '/admin')).toBe(
      '/auth?redirect=%2Fadmin',
    );
  });

  test('a sign-in’s remembered link the person can no longer open lands them home, never /forbidden — any other refusal is still /forbidden', async () => {
    const remembered = async (
      principal: Principal,
      url: string,
    ): Promise<string> => {
      const router = routerFor(principal);
      await router.navigateByUrl(url, {
        state: { [LANDING_NAVIGATION]: true },
      });
      return router.url;
    };
    expect(await remembered(principalFixture.client(), '/staff/schedule')).toBe(
      '/account',
    );
    expect(await remembered(CONTENT, '/staff/schedule')).toBe(
      '/admin/programs',
    );
    expect(await remembered(BARBER, '/admin/team/permissions')).toBe(
      '/staff/schedule',
    );
    // Opened any other way, a refused page is still /forbidden.
    expect(await landingOf(principalFixture.client(), '/staff/schedule')).toBe(
      '/forbidden',
    );
  });
});

describe('appRoutes — customer loyalty links', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  test('paid balances require sign-in and stay available with loyalty off', async () => {
    const off = { flags: [FlagName.ClientProfile] };
    const url = '/account/wallet';
    expect(await landingOf(principalFixture.client(), url, off)).toBe(url);
    expect(await landingOf(principalFixture.anonymous(), url, off)).toBe(
      '/auth?redirect=' + encodeURIComponent(url),
    );
  });

  for (const url of ['/account/loyalty', '/account/achievements']) {
    test(`${url} falls back to the account before sign-in when switched off`, async () => {
      const off = { flags: [FlagName.ClientProfile] };
      expect(await landingOf(principalFixture.client(), url, off)).toBe(
        '/account',
      );
      expect(await landingOf(principalFixture.anonymous(), url, off)).toBe(
        '/auth?redirect=%2Faccount',
      );
    });

    test(`${url} preserves the original destination when enabled`, async () => {
      const on = { flags: [FlagName.LoyaltySelfView] };
      expect(await landingOf(principalFixture.client(), url, on)).toBe(url);
      expect(await landingOf(principalFixture.anonymous(), url, on)).toBe(
        '/auth?redirect=' + encodeURIComponent(url),
      );
    });
  }

  test('the owner can prepare rules while self-view is off', async () => {
    expect(await landingOf(ADMIN, '/admin/loyalty/rhythm')).toBe(
      '/admin/loyalty/rhythm',
    );
  });
});

describe('appRoutes — /account/notifications (OR-19)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  test('a client opens the inbox', async () => {
    expect(
      await landingOf(principalFixture.client(), '/account/notifications'),
    ).toBe('/account/notifications');
  });

  test('an expired session retains the private offer across sign-in while public booking stays open', async () => {
    const offer = '/book?waitlist=req-1&day=2026-12-29';
    const enabled = { flags: [FlagName.WaitlistTimedOffers] };
    const guest = routerFor(principalFixture.anonymous(), enabled);
    for (const url of ['/book', '/book?service=trim', '/book?waitlist=..']) {
      await guest.navigateByUrl(url);
      expect(guest.url).toBe(url);
    }
    await guest.navigateByUrl(offer);
    expect(guest.parseUrl(guest.url).queryParams['redirect']).toBe(offer);
    expect(guest.url.startsWith('/auth?')).toBe(true);
    expect(await landingOf(principalFixture.client(), offer, enabled)).toBe(
      offer,
    );
  }, 30_000);

  test('retired offers open Visits and manual availability links still open the schedule', async () => {
    const offer = '/book?waitlist=req-1&day=2026-12-29';
    const preview = offer + '&browse=1';
    expect(await landingOf(principalFixture.client(), offer)).toBe(
      '/account/appointments',
    );
    expect(await landingOf(principalFixture.anonymous(), offer)).toBe(
      '/auth?redirect=%2Faccount%2Fappointments',
    );
    expect(await landingOf(principalFixture.client(), preview)).toBe(preview);
  }, 30_000);

  test('is guarded like /account — a signed-out visitor signs in first', async () => {
    expect(
      await landingOf(principalFixture.anonymous(), '/account/notifications'),
    ).toBe('/auth?redirect=%2Faccount%2Fnotifications');
  });
});

/*
 * `/admin/team` and «Права» (team onboarding D8; staff permissions P10).
 * The Team page is behind the capabilities that open it; «Права» is the
 * owner's alone, as its save is.
 */
describe('appRoutes — the schedule, the programs and /support (2026-11-24)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  const staff = (role: Role) =>
    principalFixture.staff(UserId.of(`staff-${role}`), [role]);

  /**
   * The schedule's guard is `Roles.BOOK`, the rules' `worksTheBook()`: a
   * content manager is staff, but the rules refuse them every appointment
   * read, so the day would open empty.
   */
  test('whoever works the book opens the schedule; a content manager and a client do not', async () => {
    for (const role of [Role.Barber, Role.Receptionist, Role.Admin]) {
      expect(await landingOf(staff(role), '/staff/schedule')).toBe(
        '/staff/schedule',
      );
    }
    expect(await landingOf(staff(Role.ContentManager), '/staff/schedule')).toBe(
      '/forbidden',
    );
    expect(await landingOf(principalFixture.client(), '/staff/schedule')).toBe(
      '/forbidden',
    );
  });

  /** `Roles.CATALOG`, the rules' `isCatalogManager()`. */
  test('shop Admin and content managers open the programs', async () => {
    for (const role of [Role.ContentManager, Role.Admin]) {
      expect(await landingOf(staff(role), '/admin/programs')).toBe(
        '/admin/programs',
      );
    }
    for (const role of [Role.Barber, Role.Receptionist]) {
      expect(await landingOf(staff(role), '/admin/programs')).toBe(
        '/forbidden',
      );
    }
  });

  /** `Roles.SUPPORT`: the vendor's sysadmin alone (owner ruling 2026-11-24). */
  test('the sysadmin opens support’s read-as page; the shop’s admin and everyone else do not', async () => {
    expect(await landingOf(staff(Role.Sysadmin), '/support')).toBe('/support');
    for (const path of [
      '/staff/schedule',
      '/staff/clients',
      '/admin/programs',
      '/admin/services',
      '/admin/loyalty/rhythm',
    ]) {
      expect(await landingOf(staff(Role.Sysadmin), path)).toBe('/forbidden');
    }
    for (const role of [Role.Admin, Role.Barber, Role.Receptionist]) {
      expect(await landingOf(staff(role), '/support')).toBe('/forbidden');
    }
    expect(await landingOf(principalFixture.client(), '/support')).toBe(
      '/forbidden',
    );
  });
});

describe('appRoutes — /admin/team', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  const staff = (role: Role) =>
    principalFixture.staff(UserId.of(`staff-${role}`), [role]);

  test('the owner and a content editor open the Team page; a barber and the front desk do not', async () => {
    expect(await landingOf(ADMIN, '/admin/team')).toBe('/admin/team');
    expect(await landingOf(staff(Role.ContentManager), '/admin/team')).toBe(
      '/admin/team',
    );
    for (const role of [Role.Barber, Role.Receptionist, Role.Sysadmin]) {
      expect(await landingOf(staff(role), '/admin/team')).toBe('/forbidden');
    }
    expect(await landingOf(principalFixture.client(), '/admin/team')).toBe(
      '/forbidden',
    );
  });

  test('the owner’s cells decide: the front desk let in to manage the team, a content editor cut from the profiles', async () => {
    expect(
      await landingOf(staff(Role.Receptionist), '/admin/team', {
        permissions: memoryStaffPermissionsStreamPorts(
          StaffPermissions.read({
            receptionistTeamManageScope: AccessScope.All,
          }),
        ),
      }),
    ).toBe('/admin/team');
    expect(
      await landingOf(staff(Role.ContentManager), '/admin/team', {
        permissions: memoryStaffPermissionsStreamPorts(
          StaffPermissions.read({
            contentManagerTeamProfilesScope: AccessScope.None,
          }),
        ),
      }),
    ).toBe('/forbidden');
  });

  test('«Права» and a level’s page open for the owner alone — not the sysadmin, not whoever manages the team', async () => {
    expect(await landingOf(ADMIN, '/admin/team/permissions')).toBe(
      '/admin/team/permissions',
    );
    expect(await landingOf(ADMIN, '/admin/team/permissions/barber')).toBe(
      '/admin/team/permissions/barber',
    );
    for (const role of [
      Role.Sysadmin,
      Role.ContentManager,
      Role.Receptionist,
    ]) {
      expect(await landingOf(staff(role), '/admin/team/permissions')).toBe(
        '/forbidden',
      );
      expect(
        await landingOf(staff(role), '/admin/team/permissions/receptionist'),
      ).toBe('/forbidden');
    }
  });

  test('a signed-out visitor is sent to sign in, and back here after', async () => {
    expect(
      await landingOf(principalFixture.anonymous(), '/admin/team/permissions'),
    ).toBe('/auth?redirect=%2Fadmin%2Fteam%2Fpermissions');
  });
});

/*
 * `/staff/analytics` (docs/designs/staff-analytics.md, The screen): behind
 * the `ANALYTICS` capability (staff permissions P8). On the standard a
 * barber and the admin open it and nobody else; the owner's cells and the
 * STORED roles move that, as they do for the callable.
 */
describe('appRoutes — /staff/analytics', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  const cells = (stored: Record<string, unknown>): Stored => ({
    permissions: memoryStaffPermissionsStreamPorts(
      StaffPermissions.read(stored),
    ),
  });
  const DESK = principalFixture.staff(UserId.of('desk-1'), [Role.Receptionist]);

  test('the owner’s cells decide: a narrowed barber is turned away, a front desk given analytics opens it', async () => {
    expect(
      await landingOf(
        BARBER,
        '/staff/analytics',
        cells({ barberAnalyticsScope: AccessScope.None }),
      ),
    ).toBe('/forbidden');
    expect(
      await landingOf(
        DESK,
        '/staff/analytics/takings',
        cells({ receptionistAnalyticsScope: AccessScope.All }),
      ),
    ).toBe('/staff/analytics/takings');
    // The owner is never turned away, whatever is stored.
    expect(
      await landingOf(
        ADMIN,
        '/staff/analytics',
        cells({ barberAnalyticsScope: AccessScope.None }),
      ),
    ).toBe('/staff/analytics');
  });

  test('the STORED roles decide, not the token’s', async () => {
    // The token still says barber; the owner has since made the account front desk.
    expect(
      await landingOf(BARBER, '/staff/analytics', {
        accounts: [
          registeredUserFixture({
            id: UserId.of('barber-1'),
            roles: [Role.Receptionist],
          }),
        ],
      }),
    ).toBe('/forbidden');
    // The token says front desk; the stored account is a barber's too.
    expect(
      await landingOf(DESK, '/staff/analytics', {
        accounts: [
          registeredUserFixture({
            id: UserId.of('desk-1'),
            roles: [Role.Receptionist, Role.Barber],
          }),
        ],
      }),
    ).toBe('/staff/analytics');
  });

  test('cells that cannot be read open it for the admin alone', async () => {
    const refused: Stored = {
      permissions: {
        observeStaffDirectory: () => of(Result.ok(null)),
        observeStaffPermissions: () =>
          of(
            Result.err(
              RepositoryError.readFailed(
                'settings/staffPermissions',
                'unavailable',
              ),
            ),
          ),
      },
    };
    expect(await landingOf(BARBER, '/staff/analytics', refused)).toBe(
      '/forbidden',
    );
    expect(await landingOf(ADMIN, '/staff/analytics', refused)).toBe(
      '/staff/analytics',
    );
  });

  test('a barber and the admin open it', async () => {
    expect(await landingOf(BARBER, '/staff/analytics')).toBe(
      '/staff/analytics',
    );
    expect(await landingOf(ADMIN, '/staff/analytics')).toBe('/staff/analytics');
  });

  test('a receptionist, the sysadmin and a client get /forbidden', async () => {
    for (const roles of [[Role.Receptionist], [Role.Sysadmin]]) {
      expect(
        await landingOf(
          principalFixture.staff(UserId.of('staff-1'), roles),
          '/staff/analytics',
        ),
      ).toBe('/forbidden');
    }
    expect(await landingOf(principalFixture.client(), '/staff/analytics')).toBe(
      '/forbidden',
    );
  });

  test('a signed-out visitor is sent to sign in, and back here after', async () => {
    expect(
      await landingOf(principalFixture.anonymous(), '/staff/analytics'),
    ).toBe('/auth?redirect=%2Fstaff%2Fanalytics');
  });
});

/**
 * `/staff/clients` (owner ruling 2026-12-25): the client list, open to
 * whoever works the book until the owner closes `CLIENT_SEARCH` for a level.
 */
describe('appRoutes — /staff/clients', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  const DESK = principalFixture.staff(UserId.of('desk-1'), [Role.Receptionist]);

  test('a barber, the front desk and the admin open it — a client in the address stays there', async () => {
    for (const principal of [BARBER, DESK, ADMIN]) {
      expect(await landingOf(principal, '/staff/clients')).toBe(
        '/staff/clients',
      );
    }
    expect(await landingOf(BARBER, '/staff/clients?client=cus_1')).toBe(
      '/staff/clients?client=cus_1',
    );
  });

  test('the owner’s cell closes it for a level, and for that level alone', async () => {
    const closed: Stored = {
      permissions: memoryStaffPermissionsStreamPorts(
        StaffPermissions.read({ barberClientSearchScope: AccessScope.None }),
      ),
    };
    expect(await landingOf(BARBER, '/staff/clients', closed)).toBe(
      '/forbidden',
    );
    expect(await landingOf(DESK, '/staff/clients', closed)).toBe(
      '/staff/clients',
    );
    expect(await landingOf(ADMIN, '/staff/clients', closed)).toBe(
      '/staff/clients',
    );
  });

  test('a client is turned away, and a visitor is sent to sign in', async () => {
    expect(await landingOf(principalFixture.client(), '/staff/clients')).toBe(
      '/forbidden',
    );
    expect(
      await landingOf(principalFixture.anonymous(), '/staff/clients'),
    ).toBe('/auth?redirect=%2Fstaff%2Fclients');
  });
});

/** Words are not under test here: every key reads as itself. */
@Injectable()
class NoWords implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({});
  }
}

/** The page `url` draws for `principal`, settled. */
async function pageAt(principal: Principal, url: string): Promise<HTMLElement> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      ...providersFor(principal),
      ...provideTransloco({
        config: {
          availableLangs: ['bg', 'en'],
          defaultLang: 'bg',
          missingHandler: { logMissingKey: false },
        },
        loader: NoWords,
      }),
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  await harness.fixture.whenStable();
  harness.detectChanges();
  return harness.routeNativeElement as HTMLElement;
}

/*
 * The catch-all used to redirect to `/` in silence: a mistyped link, and
 * the sign-in screen's links to `/terms` and `/privacy` before those pages
 * existed, opened the landing page as if nothing were wrong (2026-12-15).
 */
describe('appRoutes — /terms, /privacy and an address no route answers', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  test('the terms and the privacy policy are public: anyone opens them, signed in or not', async () => {
    for (const principal of [principalFixture.anonymous(), BARBER]) {
      expect(await landingOf(principal, '/terms')).toBe('/terms');
      expect(await landingOf(principal, '/privacy')).toBe('/privacy');
    }
  }, 30_000);

  test('an invite link is public: a visitor reads the offer before they have a profile', async () => {
    for (const principal of [
      principalFixture.anonymous(),
      principalFixture.onboarding(),
      principalFixture.client(),
    ]) {
      expect(await landingOf(principal, '/invite/inv-1')).toBe('/invite/inv-1');
      expect(await landingOf(principal, '/join')).toBe('/join');
    }
  }, 30_000);

  test('an unknown address keeps its URL and draws the not-found page', async () => {
    expect(await landingOf(principalFixture.anonymous(), '/no-such-page')).toBe(
      '/no-such-page',
    );
    expect(await landingOf(principalFixture.client(), '/account/nope')).toBe(
      '/account/nope',
    );
    const page = await pageAt(principalFixture.anonymous(), '/no-such-page');
    expect(page.getAttribute('data-testid')).toBe('not-found-page');
  });

  test('its one link goes home: the landing page for a visitor, the person’s own home once signed in', async () => {
    const homeOf = async (principal: Principal) =>
      (await pageAt(principal, '/no-such-page'))
        .querySelector('[data-testid="not-found-home"]')
        ?.getAttribute('href');

    expect(await homeOf(principalFixture.anonymous())).toBe('/');
    expect(await homeOf(principalFixture.client())).toBe('/account');
    expect(await homeOf(BARBER)).toBe('/staff/schedule');
  });
});

describe('the tab bar', () => {
  it('is on every signed-in page — the admin pages and one’s own page under «Профил» — and on no public or flow route', () => {
    const tabbed = appRoutes.flatMap((route) =>
      route.data?.['tab'] ? [[route.path, route.data['tab']]] : [],
    );

    expect(tabbed).toEqual([
      ['account', AppTab.Home],
      ['account/appointments', AppTab.Visits],
      ['account/wallet', AppTab.Profile],
      ['account/loyalty', AppTab.Profile],
      ['account/achievements', AppTab.Profile],
      ['account/notifications', AppTab.Profile],
      ['account/profile', AppTab.Profile],
      ['account/profile/personal', AppTab.Profile],
      ['staff/schedule', AppTab.Schedule],
      ['staff/analytics', AppTab.Analytics],
      ['staff/analytics/:card', AppTab.Analytics],
      ['staff/clients', AppTab.Profile],
      ['staff/profile', AppTab.Profile],
      ['admin/programs', AppTab.Profile],
      ['admin/services', AppTab.Profile],
      ['admin/team', AppTab.Profile],
      ['admin/team/permissions', AppTab.Profile],
      ['admin/team/permissions/:level', AppTab.Profile],
      ['admin/team/member/:barberId', AppTab.Profile],
      ['admin/team/account/:userId', AppTab.Profile],
      ['admin/loyalty/rhythm', AppTab.Profile],
      ['support', AppTab.Profile],
    ]);
  });
});
