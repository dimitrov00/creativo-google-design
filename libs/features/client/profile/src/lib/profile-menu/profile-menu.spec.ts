import {
  Component,
  EnvironmentProviders,
  Injectable,
  input,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import {
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, of } from 'rxjs';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/client/account-state';
import { InboxStore } from '@creativo/features/client/notifications/inbox';
import {
  LocaleThemeToggleComponent,
  OnboardingStepHint,
  SessionIdentityService,
  SiteSectionsService,
} from '@creativo/features/shared/shell';
import { AUTH_SESSION_PORTS } from '@creativo/infrastructure/port-tokens';
import { Role } from '@core/components';
import { Result, UserId } from '@core/primitives';
import { memoryAuthSessionPorts, principalFixture } from '@core/testing';
import { ProfileMenu, ProfileMenuSection } from './profile-menu';

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({});
  }
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg'],
      defaultLang: 'bg',
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

/** The locale and theme chips, inert: their own suite proves them. */
// eslint-disable-next-line @angular-eslint/component-selector -- a test double answers to the shell selector it stands in for.
@Component({ selector: 'cr-locale-theme-toggle', template: '' })
class InertToggle {
  readonly variant = input('toolbar');
}

/** What the session may reach — a client unless a flag says otherwise. */
type Reach = Partial<
  Record<
    | 'isStaffMember'
    | 'worksTheBook'
    | 'readsAnalytics'
    | 'opensOwnProfile'
    | 'opensTeam'
    | 'isAdmin'
    | 'managesCatalog'
    | 'runsReadAs',
    boolean
  >
>;

function identityOf(reach: Reach, completion: Completion) {
  return {
    isStaffMember: signal(reach.isStaffMember ?? reach.worksTheBook ?? false),
    completion: signal(completion),
    nextOpenStep: signal(OnboardingStepHint.Birthday),
    worksTheBook: signal(reach.worksTheBook ?? false),
    readsAnalytics: signal(reach.readsAnalytics ?? false),
    opensOwnProfile: signal(reach.opensOwnProfile ?? false),
    opensTeam: signal(reach.opensTeam ?? false),
    isAdmin: signal(reach.isAdmin ?? false),
    managesCatalog: signal(reach.managesCatalog ?? false),
    runsReadAs: signal(reach.runsReadAs ?? false),
  };
}

/** How far the profile is filled in; `null` once it is complete. */
type Completion = { readonly done: number; readonly total: number } | null;

async function render(
  menuSection: ProfileMenuSection,
  options: {
    reach?: Reach;
    completion?: Completion;
    unread?: number;
    signOut?: () => Result<void, never>;
  } = {},
): Promise<ComponentFixture<ProfileMenu>> {
  TestBed.overrideComponent(ProfileMenu, {
    remove: { imports: [LocaleThemeToggleComponent] },
    add: { imports: [InertToggle] },
  });
  await TestBed.configureTestingModule({
    imports: [ProfileMenu],
    providers: [
      provideRouter([]),
      ...provideTestI18n(),
      {
        provide: SessionIdentityService,
        useValue: identityOf(options.reach ?? {}, options.completion ?? null),
      },
      // The tabs (`AppTabs`) read who is signed in from the account itself.
      {
        provide: AccountStateService,
        useValue: {
          principal: signal(
            options.reach?.worksTheBook
              ? principalFixture.staff(UserId.of('ivan'), [Role.Barber])
              : principalFixture.client(),
          ),
        },
      },
      {
        provide: StaffAccessService,
        useValue: { opens: () => options.reach?.readsAnalytics ?? false },
      },
      {
        provide: InboxStore,
        useValue: { unreadCount: signal(options.unread ?? 0) },
      },
      {
        provide: SiteSectionsService,
        useValue: {
          sections: () => signal({ team: true, services: true, visit: false }),
        },
      },
      {
        provide: AUTH_SESSION_PORTS,
        useValue: memoryAuthSessionPorts({ signOut: options.signOut }),
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ProfileMenu);
  fixture.componentRef.setInput('menuSection', menuSection);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

const hrefs = (host: HTMLElement): (string | null)[] =>
  Array.from(host.querySelectorAll('a'), (link) => link.getAttribute('href'));

describe('ProfileMenu', () => {
  it('leads the page with the menu’s preferences, and no destination', async () => {
    const fixture = await render(ProfileMenuSection.Preferences);
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelector('cr-locale-theme-toggle')).not.toBeNull();
    expect(host.querySelectorAll('a')).toHaveLength(0);
  });

  describe('the destinations, in the menu’s order (2026-12-14)', () => {
    it('gives a client booking, the inbox and the site — their visits and home are tabs', async () => {
      const fixture = await render(ProfileMenuSection.Destinations);
      const host: HTMLElement = fixture.nativeElement;

      expect(hrefs(host)).toEqual([
        '/book',
        '/account/loyalty',
        '/account/achievements',
        '/account/notifications',
        '/#team',
        '/#services',
        '/careers',
      ]);
      // Filled, as in the menu: booking is a client's one loud row.
      expect(
        host
          .querySelector('[data-testid="profile-menu-book"]')
          ?.getAttribute('data-variant'),
      ).toBe('prominent');
    });

    it('gives whoever works the book every row of the menu but the ones their tabs open', async () => {
      const fixture = await render(ProfileMenuSection.Destinations, {
        reach: {
          worksTheBook: true,
          readsAnalytics: true,
          opensOwnProfile: true,
          opensTeam: true,
          isAdmin: true,
          managesCatalog: true,
          runsReadAs: true,
        },
      });
      const host: HTMLElement = fixture.nativeElement;

      // «График» and «Анализи» are this person's tabs; their own visits
      // and their client home («Моите награди») are not.
      expect(hrefs(host)).toEqual([
        '/staff/profile',
        '/book',
        '/account/appointments',
        '/account',
        '/account/loyalty',
        '/account/achievements',
        '/account/notifications',
        '/admin/team',
        '/admin/loyalty/rhythm',
        '/admin/services',
        '/admin/programs',
        '/support',
        '/#team',
        '/#services',
        '/careers',
      ]);
      // The schedule holds the fill; booking steps back, as in the menu.
      expect(
        host
          .querySelector('[data-testid="profile-menu-book"]')
          ?.getAttribute('data-variant'),
      ).toBe('neutral');
    });

    it('keeps «Анализи» a row for one who reads the figures but has no tab for them', async () => {
      const fixture = await render(ProfileMenuSection.Destinations, {
        reach: {
          isStaffMember: true,
          readsAnalytics: true,
          managesCatalog: true,
        },
      });
      const links = hrefs(fixture.nativeElement);

      expect(links.slice(0, 2)).toEqual(['/staff/analytics', '/book']);
      expect(links).toContain('/admin/services');
      expect(links).toContain('/admin/programs');
      expect(links).not.toContain('/staff/schedule');
    });

    it('asks to finish the profile in a progress notice while it is incomplete', async () => {
      const open = await render(ProfileMenuSection.Destinations, {
        completion: { done: 2, total: 4 },
      });
      const notice = open.nativeElement.querySelector(
        '[data-testid="profile-menu-complete-profile"]',
      ) as HTMLElement | null;
      const action = open.nativeElement.querySelector(
        '[data-testid="profile-menu-complete-profile-action"]',
      ) as HTMLAnchorElement | null;
      expect(action?.getAttribute('href')).toBe(
        '/onboarding?phase=personalize&step=birthday',
      );
      expect(notice?.textContent).toContain('2/4');
      // The bar is named, as axe asks of every progress bar.
      expect(
        notice?.querySelector('ui-progress-view')?.getAttribute('aria-label'),
      ).toBeTruthy();

      TestBed.resetTestingModule();
      const done = await render(ProfileMenuSection.Destinations);
      expect(
        done.nativeElement.querySelector(
          '[data-testid="profile-menu-complete-profile"]',
        ),
      ).toBeNull();
    });

    it('counts what is unread on the inbox row, and shows no count at zero', async () => {
      const unread = await render(ProfileMenuSection.Destinations, {
        unread: 3,
      });
      expect(
        unread.nativeElement
          .querySelector('[data-testid="profile-menu-notifications-count"]')
          ?.textContent?.trim(),
      ).toBe('3');

      TestBed.resetTestingModule();
      const read = await render(ProfileMenuSection.Destinations);
      expect(
        read.nativeElement.querySelector(
          '[data-testid="profile-menu-notifications-count"]',
        ),
      ).toBeNull();
    });

    it('marks every row that pushes a page with the disclosure chevron, and no other (ruling I27)', async () => {
      const fixture = await render(ProfileMenuSection.Destinations, {
        reach: {
          worksTheBook: true,
          readsAnalytics: true,
          opensOwnProfile: true,
          opensTeam: true,
          isAdmin: true,
          managesCatalog: true,
          runsReadAs: true,
        },
        completion: { done: 2, total: 4 },
      });
      const host: HTMLElement = fixture.nativeElement;
      const rows = Array.from(host.querySelectorAll('[uiListRow]'), (row) => ({
        to: row.getAttribute('href') ?? row.getAttribute('data-testid'),
        marks: row.querySelectorAll('ui-icon[data-name="nav.disclosure"]')
          .length,
        disclosed:
          row.querySelector('ui-icon[data-name="nav.disclosure"]') !== null,
      }));

      // ≙ a NavigationLink in a List: › means «goes to a new page». The
      // row draws it itself (A.13): the menu writes none, so a row never
      // ends in two.
      expect(Math.max(...rows.map((row) => row.marks))).toBe(1);
      expect(
        host.querySelectorAll(
          'ui-icon[data-name="nav.disclosure"]:not(.ui-list-row__disclosure)',
        ),
      ).toHaveLength(0);
      expect(rows.filter((row) => row.disclosed).map((row) => row.to)).toEqual([
        '/staff/profile',
        '/account/appointments',
        '/account',
        '/account/loyalty',
        '/account/achievements',
        '/account/notifications',
        '/admin/team',
        '/admin/loyalty/rhythm',
        '/admin/services',
        '/admin/programs',
        '/support',
        '/careers',
      ]);
      // The filled booking row, the in-page anchors (≙ a Link) and
      // sign-out carry none.
      expect(rows.filter((row) => !row.disclosed).map((row) => row.to)).toEqual(
        ['/book', '/#team', '/#services', 'profile-menu-sign-out'],
      );
    });

    it('signs out through the session and then leaves for the front door', async () => {
      const signOut = vi.fn(() => Result.ok(undefined));
      const fixture = await render(ProfileMenuSection.Destinations, {
        signOut,
      });
      const navigate = vi
        .spyOn(TestBed.inject(Router), 'navigateByUrl')
        .mockResolvedValue(true);

      fixture.nativeElement
        .querySelector('[data-testid="profile-menu-sign-out"]')
        .click();
      await fixture.whenStable();

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/');
    });
  });
});
