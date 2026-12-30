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
} from '@creativo/features/session';
import { InboxStore } from '@creativo/features/inbox/store';
import {
  LocaleThemeToggleComponent,
  OnboardingStepHint,
  SessionIdentityService,
} from '@creativo/features/shell';
import {
  AUTH_SESSION_PORTS,
  FLAGS_PORTS,
} from '@creativo/infrastructure/ports';
import { FlagName } from '@creativo/domains/contracts/components';
import { memoryFlagsPorts } from '@creativo/domains/contracts/testing';
import { Role } from '@creativo/domains/identity/components';
import { Result, UserId } from '@creativo/domains/foundation/primitives';
import {
  memoryAuthSessionPorts,
  principalFixture,
} from '@creativo/domains/identity/testing';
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
    | 'opensClients'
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
    opensClients: signal(reach.opensClients ?? false),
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
    flags?: readonly FlagName[];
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
      {
        provide: FLAGS_PORTS,
        useValue: memoryFlagsPorts(options.flags ?? [FlagName.LoyaltySelfView]),
      },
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

  describe('the menu, in three sections under the person (2026-12-21)', () => {
    /** Each section's heading and its rows' links, in the order drawn. */
    const sectionsOf = (host: HTMLElement) =>
      Array.from(host.querySelectorAll('section'), (section) => ({
        heading: section.querySelector('h2')?.id,
        links: Array.from(section.querySelectorAll('a'), (link) =>
          link.getAttribute('href'),
        ),
      }));

    it('gives a client their own rows and the site — their visits, home and booking are on their tabs', async () => {
      const fixture = await render(ProfileMenuSection.Destinations);
      const host: HTMLElement = fixture.nativeElement;

      expect(sectionsOf(host)).toEqual([
        {
          heading: 'profile-menu-mine',
          links: [
            '/account/wallet',
            '/account/loyalty',
            '/account/achievements',
            '/account/notifications',
          ],
        },
        { heading: 'profile-menu-site', links: ['/careers'] },
      ]);
      // «Начало» holds «Запази час», and no landing anchor bounces home.
      expect(
        host.querySelector('[data-testid="profile-menu-book"]'),
      ).toBeNull();
      expect(hrefs(host).some((link) => link?.startsWith('/#'))).toBe(false);
    });

    it('keeps the inbox and omits unavailable rewards from a client’s destinations', async () => {
      const fixture = await render(ProfileMenuSection.Destinations, {
        flags: [FlagName.ClientProfile],
      });
      expect(hrefs(fixture.nativeElement)).toEqual([
        '/account/wallet',
        '/account/notifications',
        '/careers',
      ]);
    });

    it('gives whoever works the book their own rows, booking among them, and «Салонът» for what their rights open', async () => {
      const fixture = await render(ProfileMenuSection.Destinations, {
        reach: {
          worksTheBook: true,
          readsAnalytics: true,
          opensOwnProfile: true,
          opensClients: true,
          opensTeam: true,
          isAdmin: true,
          managesCatalog: true,
          runsReadAs: true,
        },
      });
      const host: HTMLElement = fixture.nativeElement;

      // «График» and «Анализи» are this person's tabs; their own visits
      // and their client home are not.
      expect(sectionsOf(host)).toEqual([
        {
          heading: 'profile-menu-mine',
          links: [
            '/staff/profile',
            '/book',
            '/account/appointments',
            '/account',
            '/account/wallet',
            '/account/loyalty',
            '/account/achievements',
            '/account/notifications',
          ],
        },
        {
          heading: 'profile-menu-shop',
          links: [
            '/staff/clients',
            '/admin/team',
            '/admin/loyalty/rhythm',
            '/admin/services',
            '/admin/programs',
            '/support',
          ],
        },
        { heading: 'profile-menu-site', links: ['/careers'] },
      ]);
      // A plain row in its group: the page's one loud action is its own.
      expect(
        host
          .querySelector('[data-testid="profile-menu-book"]')
          ?.getAttribute('data-variant'),
      ).not.toBe('prominent');
    });

    it('gives a content editor the client’s rows and «Салонът» with the programs and the services', async () => {
      const fixture = await render(ProfileMenuSection.Destinations, {
        reach: { isStaffMember: true, managesCatalog: true },
      });
      const host: HTMLElement = fixture.nativeElement;

      expect(
        host
          .querySelector('[data-testid="profile-menu-shop"]')
          ?.querySelectorAll('a').length,
      ).toBe(2);
      expect(hrefs(host)).toContain('/admin/services');
      expect(hrefs(host)).toContain('/admin/programs');
      // A client's tabs: «Начало» holds the booking.
      expect(hrefs(host)).not.toContain('/book');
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

      expect(links[0]).toBe('/staff/analytics');
      expect(links).not.toContain('/staff/schedule');
    });

    it('asks to finish the profile in one quiet row above the sections while it is incomplete (2026-12-22)', async () => {
      const open = await render(ProfileMenuSection.Destinations, {
        completion: { done: 2, total: 4 },
      });
      const row = open.nativeElement.querySelector(
        '[data-testid="finish-profile"]',
      ) as HTMLAnchorElement | null;
      expect(row?.getAttribute('href')).toBe(
        '/onboarding?phase=personalize&step=birthday',
      );
      // The words say how far along, so the ring stays decorative.
      expect(row?.textContent).toContain('account.completion.progress');
      const ring = row?.querySelector<HTMLElement>('ui-progress-ring');
      expect(ring?.style.getPropertyValue('--ui-progress-ring-value')).toBe(
        '0.5',
      );
      expect(ring?.getAttribute('aria-hidden')).toBe('true');
      // A list of its own, before «Моите».
      expect(open.nativeElement.querySelector('a')).toBe(row);
      expect(row?.closest('section')).toBeNull();

      TestBed.resetTestingModule();
      const done = await render(ProfileMenuSection.Destinations);
      expect(
        done.nativeElement.querySelector('[data-testid="finish-profile"]'),
      ).toBeNull();
    });

    it('titles its sections as list labels, never in the landing’s display type (2026-12-22)', async () => {
      const fixture = await render(ProfileMenuSection.Destinations, {
        reach: { isAdmin: true, opensTeam: true },
      });
      const headers = Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll('ui-section-header'),
      );
      expect(headers.length).toBeGreaterThan(1);
      expect(
        headers.map((header) => header.getAttribute('data-header-prominence')),
      ).toEqual(headers.map(() => 'standard'));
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
          opensClients: true,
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
        '/onboarding?phase=personalize&step=birthday',
        '/staff/profile',
        '/book',
        '/account/appointments',
        '/account',
        '/account/wallet',
        '/account/loyalty',
        '/account/achievements',
        '/account/notifications',
        '/staff/clients',
        '/admin/team',
        '/admin/loyalty/rhythm',
        '/admin/services',
        '/admin/programs',
        '/support',
        '/careers',
      ]);
      // Sign-out carries none.
      expect(rows.filter((row) => !row.disclosed).map((row) => row.to)).toEqual(
        ['profile-menu-sign-out'],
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
