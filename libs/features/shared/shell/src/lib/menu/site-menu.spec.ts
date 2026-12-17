import { EnvironmentProviders, Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  Translation,
  TranslocoLoader,
  TranslocoService,
  provideTransloco,
} from '@jsverse/transloco';
import { BehaviorSubject, Observable, of } from 'rxjs';
import {
  APPOINTMENT_READ_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  DEFAULT_LOCATION_PORTS,
  INBOX_PORTS,
  LOCATION_LOAD_PORTS,
  PROFILE_PORTS,
} from '@creativo/infrastructure/port-tokens';
import type {
  AppointmentReadPorts,
  AvatarPorts,
  CatalogReadPorts,
  InboxPorts,
  LocationLoadPorts,
} from '@core/ports';
import { BirthDate, Principal } from '@core/components';
import type { Appointment, InboxNotification, User } from '@core/entities';
import {
  AppointmentId,
  Result as EcsResult,
  LocationId,
  UserId,
  type UtcEpochMs,
} from '@core/primitives';
import { RepositoryError } from '@core/errors';
import { InboxStore } from '@creativo/features/client/notifications/inbox';
import {
  appointmentFixture,
  barberFixture,
  locationFixture,
  memoryCatalogReadPorts,
  serviceFixture,
  minute,
  memoryAppointmentReadPorts,
  memoryAuthSessionPorts,
  memoryAvatarPorts,
  memoryClockPorts,
  memoryDefaultLocationPorts,
  memoryInboxPorts,
  memoryLocationLoadPorts,
  memoryProfilePorts,
  memoryProgramsWorld,
  principalFixture,
  registeredUserFixture,
  utcMs,
} from '@core/testing';
import { UiPageActions } from '@creativo/ui/patterns';
import { SiteMenuComponent } from './site-menu';
import { provideShellUiWords } from '../ui-words/ui-words.provider';

const ANONYMOUS_PRINCIPAL = Principal.anonymous();

/** The default location — the centre shop on the fixture zone (Europe/Sofia). */
const SHOPS: LocationLoadPorts = memoryLocationLoadPorts(
  memoryProgramsWorld({ locations: [locationFixture()] }),
);
const ACTIVE_PRINCIPAL = principalFixture.client(UserId.of('user_1'));

/*
 * The account's live bookings at the centre shop, on the fixture day — its
 * clock reads 09:00 (the pinned instant): the 08:30 visit has begun, the
 * 10:00 and 11:00 ones are still to come.
 */
const BEGUN = appointmentFixture({
  id: AppointmentId.of('appt-begun'),
  startMinutes: minute(8 * 60 + 30),
});
const TEN_O_CLOCK = appointmentFixture({ id: AppointmentId.of('appt-ten') });
const ELEVEN_O_CLOCK = appointmentFixture({
  id: AppointmentId.of('appt-eleven'),
  startMinutes: minute(11 * 60),
});

/** Ада Тестова, registered — a birth date closes that item. */
function user(birthDate?: string): User {
  return registeredUserFixture({
    id: UserId.of('user_1'),
    firstName: 'Ада',
    lastName: 'Тестова',
    birthDate: birthDate === undefined ? null : BirthDate.of(birthDate),
  });
}

/** Local fixture — kept independent of `landing`'s shared test-i18n
 *  provider so this spec (now in `shell`) never depends back on `landing`
 *  (which itself depends on `shell` for this very component). */
const bg: Translation = {
  shell: { ui: { close: 'Затвори', confirm: 'Готово' } },
  landing: {
    nav: { primary: 'Навигация', close: 'Затвори' },
    menu: {
      bookings: 'Моите резервации',
      rewards: 'Моите награди',
      openPositions: 'Отворени позиции',
      staffDay: 'График',
      loyaltyAdmin: 'Лоялност',
      staffAnalytics: 'Анализи',
      ownProfile: 'Моят профил',
      team: 'Екип',
      services: 'Услуги',
      programs: 'Програми',
      support: 'Поддръжка',
    },
    hero: { cta: 'Запази час' },
    footer: {
      nav: {
        work: 'Нашата работа',
        team: 'Екип',
        services: 'Услуги',
        visit: 'Посети ни',
      },
    },
  },
};

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of(bg);
  }
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg', 'en'],
      defaultLang: 'bg',
      fallbackLang: 'bg',
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

describe('SiteMenuComponent', () => {
  async function render(inputs: {
    open: boolean;
    isAuthed?: boolean;
    /** A staff-tier session — hands the book CTA the neutral rung. */
    isStaffMember?: boolean;
    /** Works the book — surfaces the schedule row. */
    worksTheBook?: boolean;
    /** Manages the programs — surfaces «Програми». */
    managesCatalog?: boolean;
    /** A page with no site header — the menu draws its own ✕. */
    closeButton?: boolean;
    /** One of the admin pair — surfaces the «Лоялност» entry. */
    isAdmin?: boolean;
    /** A barber or the admin — surfaces the «Анализи» row. */
    readsAnalytics?: boolean;
    /** Whoever the Team page opens for — surfaces the «Екип» row. */
    opensTeam?: boolean;
    /** The vendor's support account — surfaces «Поддръжка». */
    runsReadAs?: boolean;
    /** A linked barber whose own page opens — surfaces «Моят профил». */
    opensOwnProfile?: boolean;
    /** The account's live bookings — the bookings row counts those still to come. */
    upcoming?: readonly Appointment[];
    /** How many UNREAD notifications the inbox should report. */
    unread?: number;
    /** Stands in for the inbox listener outright (the unread count is then its). */
    inbox$?: Observable<
      EcsResult<readonly InboxNotification[], RepositoryError>
    >;
    displayName?: string | null;
    avatarUrl?: string | null;
    /** Omit for "no profile row yet"; pass a birth date to close that item. */
    profile?: User | null;
    /** The shops the zone is read from — the centre shop unless given. */
    locations?: LocationLoadPorts;
    /** The clock's pinned instant — the fixture instant unless given. */
    now?: UtcEpochMs;
    /** The stored catalogue the site anchors follow — a fresh project's unless given. */
    catalog?: CatalogReadPorts;
    /**
     * Declared inside a floating bar, as the schedule's `cr-account-menu`
     * declares it: the menu and what it holds stand in `floatingBar`.
     */
    inFloatingBar?: boolean;
  }) {
    if (inputs.inFloatingBar) {
      TestBed.overrideComponent(SiteMenuComponent, {
        add: { hostDirectives: [UiPageActions] },
      });
    }
    const principal: Principal = inputs.isAuthed
      ? ACTIVE_PRINCIPAL
      : ANONYMOUS_PRINCIPAL;
    await TestBed.configureTestingModule({
      imports: [SiteMenuComponent],
      providers: [
        provideRouter([]),
        ...provideTestI18n(),
        // The design system's words, as the app's root hands them over.
        provideShellUiWords(),
        // Which landing sections the site rows link to.
        {
          provide: CATALOG_PORTS,
          useValue: inputs.catalog ?? memoryCatalogReadPorts(),
        },
        {
          // The identity portrait reads name + channel off the session.
          provide: AUTH_SESSION_PORTS,
          useValue: memoryAuthSessionPorts({
            principals$: new BehaviorSubject<Principal>(principal),
            displayName: inputs.displayName ?? null,
          }),
        },
        // The schedule row's date reads the default location's zone.
        { provide: LOCATION_LOAD_PORTS, useValue: inputs.locations ?? SHOPS },
        {
          provide: DEFAULT_LOCATION_PORTS,
          useValue: memoryDefaultLocationPorts(),
        },
        // …on the injected clock.
        { provide: CLOCK_PORTS, useValue: memoryClockPorts(inputs.now) },
        {
          provide: AVATAR_PORTS,
          useValue: {
            ...memoryAvatarPorts(),
            findAvatar: async () =>
              EcsResult.ok(
                inputs.avatarUrl
                  ? { url: inputs.avatarUrl, path: 'avatars/user_1' }
                  : null,
              ),
          } satisfies AvatarPorts,
        },
        {
          provide: PROFILE_PORTS,
          useValue: memoryProfilePorts(
            new Map(
              inputs.profile ? [[inputs.profile.id, inputs.profile]] : [],
            ),
          ),
        },
        {
          provide: APPOINTMENT_READ_PORTS,
          useValue: {
            ...memoryAppointmentReadPorts([]),
            // Real visits: "upcoming" reads each one's status, shop and
            // start on its shop's clock (OR-8). The one member wrapped.
            observeUpcoming: () => of(EcsResult.ok(inputs.upcoming ?? [])),
          } satisfies AppointmentReadPorts,
        },
        {
          provide: INBOX_PORTS,
          useValue: {
            ...memoryInboxPorts(new Map()),
            // The badge counts UNREAD, so the placeholders carry no read
            // stamp — `readAtUtcMs === null` is the only thing
            // `NotificationSystem.unreadCount` asks. The one member wrapped.
            observeInbox: () =>
              inputs.inbox$ ??
              of(
                EcsResult.ok(
                  Array.from(
                    { length: inputs.unread ?? 0 },
                    () => ({ readAtUtcMs: null }) as InboxNotification,
                  ),
                ),
              ),
          } satisfies InboxPorts,
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(SiteMenuComponent);
    fixture.componentRef.setInput('open', inputs.open);
    if (inputs.isAuthed !== undefined) {
      fixture.componentRef.setInput('isAuthed', inputs.isAuthed);
    }
    if (inputs.isStaffMember !== undefined) {
      fixture.componentRef.setInput('isStaffMember', inputs.isStaffMember);
    }
    if (inputs.worksTheBook !== undefined) {
      fixture.componentRef.setInput('worksTheBook', inputs.worksTheBook);
    }
    if (inputs.managesCatalog !== undefined) {
      fixture.componentRef.setInput('managesCatalog', inputs.managesCatalog);
    }
    if (inputs.closeButton !== undefined) {
      fixture.componentRef.setInput('closeButton', inputs.closeButton);
    }
    if (inputs.isAdmin !== undefined) {
      fixture.componentRef.setInput('isAdmin', inputs.isAdmin);
    }
    if (inputs.readsAnalytics !== undefined) {
      fixture.componentRef.setInput('readsAnalytics', inputs.readsAnalytics);
    }
    if (inputs.opensTeam !== undefined) {
      fixture.componentRef.setInput('opensTeam', inputs.opensTeam);
    }
    if (inputs.runsReadAs !== undefined) {
      fixture.componentRef.setInput('runsReadAs', inputs.runsReadAs);
    }
    if (inputs.opensOwnProfile !== undefined) {
      fixture.componentRef.setInput('opensOwnProfile', inputs.opensOwnProfile);
    }
    // Several passes: the avatar URL travels principal signal → observable
    // → storage-lookup promise → signal, so the portrait's <img> only
    // exists once that whole chain has settled.
    for (let pass = 0; pass < 4; pass++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    return fixture;
  }

  it('renders the book CTA as a PROMINENT list row anchor with a LEADING calendar glyph', async () => {
    const fixture = await render({ open: true });
    const host: HTMLElement = fixture.nativeElement;

    const cta = host.querySelector<HTMLAnchorElement>(
      '[data-testid="menu-book"]',
    );
    expect(cta).not.toBeNull();
    // The CTA IS a list row (owner ruling: same shape as the rows below,
    // filled with primary): ui-list-row stamps data-variant="prominent"
    // (primary fill + on-primary ink + standalone radius, list-row.css)
    // and the 52px large row box; the anchor row form is full-width
    // by contract (a.ui-list-row { inline-size: 100% }).
    expect(cta!.classList.contains('ui-list-row')).toBe(true);
    expect(cta!.getAttribute('data-variant')).toBe('prominent');
    expect(cta!.getAttribute('data-size')).toBe('large');
    // Hover/press ride the ONE shared interactive grammar, not a local one.
    expect(cta!.hasAttribute('data-interactive')).toBe(true);
    // SwiftUI Label semantics — the icon LEADS the title text, in the
    // leading slot at the same ladder step as the row glyphs below.
    const glyph = cta!.firstElementChild;
    expect(glyph?.tagName.toLowerCase()).toBe('ui-icon');
    expect(glyph?.hasAttribute('uileading')).toBe(true);
    // The row draws its leading glyph at the medium step (list-row.css);
    // the glyph writes no step of its own.
    expect(glyph?.hasAttribute('data-scale')).toBe(false);
    expect(cta!.textContent).toContain('Запази час');
    // No CTA-local styling classes — the row variant owns the look.
    expect(cta!.querySelector('.cr-menu__glyph')).toBeNull();
  });

  it('keeps every menu glyph on exactly two icon-ladder rungs: leading = medium (20px), trailing lock = small (16px) + slot ink', async () => {
    const fixture = await render({ open: true, isAuthed: false });
    const host: HTMLElement = fixture.nativeElement;

    // The px-sized local classes are gone entirely.
    expect(host.querySelector('.cr-menu__glyph')).toBeNull();
    expect(host.querySelector('.cr-menu__trail')).toBeNull();

    // Leading glyphs (rows AND the book CTA) sit on the list-row leading
    // step of the fixed ladder, 20px, which the row draws (list-row.css):
    // each is the row's own leading glyph and writes no step of its own.
    const leading = host.querySelectorAll('.ui-list-row ui-icon[uileading]');
    expect(leading.length).toBeGreaterThan(0);
    for (const icon of Array.from(leading)) {
      expect(icon.parentElement?.classList.contains('ui-list-row')).toBe(true);
      expect(icon.hasAttribute('data-scale')).toBe(false);
    }

    // Guest trailing locks are status accessories: uiImageScale="small" → 16px;
    // secondary ink comes from the list-row [uiTrailing] slot contract.
    const trails = host.querySelectorAll(
      '.ui-list-row ui-icon[uitrailing][data-name="auth.locked"]',
    );
    // Bookings, rewards, notifications — every account row is
    // guest-locked, so a signed-out menu shows three locks.
    expect(trails.length).toBe(3);
    for (const icon of Array.from(trails)) {
      expect(icon.getAttribute('data-scale')).toBe('small');
    }
  });

  it('keeps list-row labels on regular foreground ink via the data-interactive anchor contract', async () => {
    const fixture = await render({ open: true });
    const host: HTMLElement = fixture.nativeElement;

    // The global bare-anchor accent rule (apps/web/src/styles.css) excludes
    // a[data-interactive] and a.ui-button — every menu anchor must fall in
    // one of those buckets so labels render at --sys-color-foreground.
    const anchors = host.querySelectorAll<HTMLAnchorElement>('.cr-menu a');
    expect(anchors.length).toBeGreaterThan(0);
    for (const a of Array.from(anchors)) {
      const excluded =
        a.hasAttribute('data-interactive') || a.classList.contains('ui-button');
      expect(excluded).toBe(true);
    }
  });

  it('opens the signed-in menu on a big centered identity portrait above the rows', async () => {
    const fixture = await render({
      open: true,
      isAuthed: true,
      displayName: 'Ада Тестова',
      avatarUrl: 'http://avatar/user_1.jpg',
    });
    const host: HTMLElement = fixture.nativeElement;

    const identity = host.querySelector('[data-testid="menu-identity"]');
    expect(identity).not.toBeNull();

    // The portrait tier (112px), carrying the uploaded photo.
    const avatar = host.querySelector('[data-testid="menu-identity-avatar"]');
    expect(avatar?.getAttribute('data-control-size')).toBe('extraLarge');
    expect(avatar?.querySelector('img')?.getAttribute('src')).toBe(
      'http://avatar/user_1.jpg',
    );
    expect(
      host.querySelector('[data-testid="menu-identity-name"]')?.textContent,
    ).toContain('Ада Тестова');

    // It sits ABOVE the row run — the book CTA follows it in the document.
    const cta = host.querySelector('[data-testid="menu-book"]');
    expect(
      identity!.compareDocumentPosition(cta!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('makes the whole portrait a target for /account, with a real affordance', async () => {
    const fixture = await render({ open: true, isAuthed: true });
    const identity = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLAnchorElement>('[data-testid="menu-identity"]');

    // An anchor, not a div with a click handler: keyboard, focus ring and
    // middle-click come free, and the state layer is the affordance a
    // portrait otherwise lacks.
    expect(identity!.tagName).toBe('A');
    expect(identity!.getAttribute('href')).toBe('/account');
    expect(identity!.getAttribute('data-interactive')).not.toBeNull();
    // The layer fills by `border-radius: inherit`, so the block needs one.
    expect(identity!.getAttribute('data-radius')).toBe('prominent');
  });

  it('shows no identity portrait to a guest', async () => {
    const fixture = await render({ open: true, isAuthed: false });
    expect(
      fixture.nativeElement.querySelector('[data-testid="menu-identity"]'),
    ).toBeNull();
  });

  it('shows no profile chip to a guest', async () => {
    const fixture = await render({ open: true, isAuthed: false });
    expect(
      fixture.nativeElement.querySelector('[data-testid="menu-profile"]'),
    ).toBeNull();
  });

  it('end-pins a profile chip on the trailing edge of the preferences row', async () => {
    const fixture = await render({ open: true, isAuthed: true });
    const chip = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLAnchorElement>('[data-testid="menu-profile"]');
    expect(chip).not.toBeNull();
    expect(chip!.getAttribute('href')).toBe('/account/profile');
    // Same chip recipe as the locale/theme pair it sits opposite.
    expect(chip!.classList.contains('ui-button')).toBe(true);
    expect(chip!.getAttribute('data-icon-only')).not.toBeNull();
    // A spacer between the two ends is what pins it to the trailing edge.
    const row = chip!.closest('ui-stack');
    expect(row?.querySelector('ui-spacer')).not.toBeNull();
  });

  it('draws every chip of the preferences row as the gray chip, said once for the row', async () => {
    const fixture = await render({
      open: true,
      isAuthed: true,
      closeButton: true,
    });
    const host: HTMLElement = fixture.nativeElement;
    const chips = [
      'landing-locale-toggle',
      'landing-theme-toggle',
      'menu-profile',
      'menu-close',
    ].map((id) => host.querySelector(`[data-testid="${id}"]`));
    for (const chip of chips) {
      expect(chip).not.toBeNull();
      expect(chip!.getAttribute('data-button-style')).toBe('bordered');
      expect(chip!.getAttribute('data-control-size')).toBe('regular');
      // One ink across the row: never an orange chip beside gray ones.
      expect(chip!.getAttribute('data-tint')).toBe('neutral');
      expect(chip!.hasAttribute('uitint')).toBe(false);
      expect(chip!.hasAttribute('uibuttonstyle')).toBe(false);
      expect(chip!.hasAttribute('uicontrolsize')).toBe(false);
    }
  });

  /*
   * The menu reads as a presentation over the page (≙ `.fullScreenCover`),
   * but it is declared where its trigger is, so it stands in the trigger's
   * place: opened from the schedule's floating bar, its chips stand in
   * `floatingBar`. The row says its style and rung on purpose, so they keep
   * the gray regular chip, never the bar's large glass (R13 is the bar's
   * own controls').
   */
  it('keeps the row’s gray chip when it is opened from a floating bar', async () => {
    const fixture = await render({
      open: true,
      isAuthed: true,
      closeButton: true,
      inFloatingBar: true,
    });
    const host: HTMLElement = fixture.nativeElement;
    for (const id of ['menu-profile', 'menu-close']) {
      const chip = host.querySelector(`[data-testid="${id}"]`);
      expect(chip?.getAttribute('data-ui-context')).toBe('floatingBar');
      expect(chip?.getAttribute('data-button-style')).toBe('bordered');
      expect(chip?.getAttribute('data-control-size')).toBe('regular');
      expect(chip?.getAttribute('data-tint')).toBe('neutral');
    }
  });

  it('offers a LINEAR finish-your-profile row that resumes onboarding at the first open step', async () => {
    const fixture = await render({
      open: true,
      isAuthed: true,
      profile: user(),
    });
    const host: HTMLElement = fixture.nativeElement;

    const row = host.querySelector<HTMLAnchorElement>(
      '[data-testid="menu-complete-profile"]',
    );
    expect(row).not.toBeNull();
    // Neither birthday nor photo is set → the birthday step comes first.
    expect(row!.getAttribute('href')).toBe(
      '/onboarding?phase=personalize&step=birthday',
    );
    expect(row!.textContent).toContain('2/4');

    // Linear, not the dashboard's ring: a determinate progress-view.
    const bar = row!.querySelector('[data-testid="menu-complete-profile-bar"]');
    expect(bar).not.toBeNull();
    expect(bar!.getAttribute('data-determinate')).not.toBeNull();
    expect(bar!.getAttribute('aria-valuenow')).toBe('0.5');
    expect(host.querySelector('ui-progress-ring')).toBeNull();
  });

  it('sends "continue" to the avatar step once only the photo is missing', async () => {
    const fixture = await render({
      open: true,
      isAuthed: true,
      profile: user('2000-05-05'),
    });

    const row = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLAnchorElement>('[data-testid="menu-complete-profile"]');
    expect(row!.getAttribute('href')).toBe(
      '/onboarding?phase=personalize&step=avatar',
    );
    expect(row!.textContent).toContain('3/4');
  });

  it('drops the nudge entirely once the profile is complete', async () => {
    const fixture = await render({
      open: true,
      isAuthed: true,
      profile: user('2000-05-05'),
      avatarUrl: 'http://avatar/user_1.jpg',
    });
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="menu-complete-profile"]',
      ),
    ).toBeNull();
  });

  it('shows no nudge to a guest', async () => {
    const fixture = await render({ open: true, isAuthed: false });
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="menu-complete-profile"]',
      ),
    ).toBeNull();
  });

  it('badges the bookings row with the upcoming-visit count', async () => {
    const fixture = await render({
      open: true,
      isAuthed: true,
      upcoming: [TEN_O_CLOCK, ELEVEN_O_CLOCK],
    });

    expect(
      fixture.nativeElement.querySelector('[data-testid="menu-bookings-count"]')
        ?.textContent,
    ).toContain('2');
  });

  it('gives both row counts the list row’s one look, written nowhere (contextual styling § 5.3)', async () => {
    const fixture = await render({
      open: true,
      isAuthed: true,
      upcoming: [TEN_O_CLOCK],
      unread: 4,
    });
    const host: HTMLElement = fixture.nativeElement;
    const looks = ['menu-bookings-count', 'menu-notifications-count'].map(
      (id) => {
        const badge = host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
        return {
          context: badge?.dataset['uiContext'],
          prominence: badge?.dataset['prominence'],
          tone: badge?.dataset['tone'],
        };
      },
    );

    expect(looks).toEqual([
      { context: 'listRow', prominence: 'standard', tone: 'accent' },
      { context: 'listRow', prominence: 'standard', tone: 'accent' },
    ]);
  });

  it('shows no badge at zero — the absence already says nothing is upcoming', async () => {
    const fixture = await render({ open: true, isAuthed: true, upcoming: [] });

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="menu-bookings-count"]',
      ),
    ).toBeNull();
  });

  it('does not count a visit that has begun — judged on its own shop’s clock (OR-8)', async () => {
    // 09:00 at the shop: the 08:30 visit is under way, the 10:00 one to come.
    const fixture = await render({
      open: true,
      isAuthed: true,
      upcoming: [BEGUN, TEN_O_CLOCK],
    });

    expect(
      fixture.nativeElement.querySelector('[data-testid="menu-bookings-count"]')
        ?.textContent,
    ).toContain('1');
  });

  it('shows no badge when the only live visit has begun (DEP-F7)', async () => {
    const fixture = await render({
      open: true,
      isAuthed: true,
      upcoming: [BEGUN],
    });

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="menu-bookings-count"]',
      ),
    ).toBeNull();
  });

  it('reads its visits’ shop zones only once the menu has been opened', async () => {
    const elsewhere = LocationId.of('loc-elsewhere');
    const asked: LocationId[] = [];
    const fixture = await render({
      open: false,
      isAuthed: true,
      locations: {
        loadLocation: async (id) => {
          asked.push(id);
          return SHOPS.loadLocation(
            id === elsewhere ? LocationId.of('loc-center') : id,
          );
        },
      },
      upcoming: [
        appointmentFixture({
          id: AppointmentId.of('appt-elsewhere'),
          locationId: elsewhere,
        }),
      ],
    });

    // Mounted with the shell, closed: no row is on screen, nothing is read
    // to decorate it.
    expect(asked).not.toContain(elsewhere);

    fixture.componentRef.setInput('open', true);
    for (let pass = 0; pass < 3; pass++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }

    expect(asked.filter((id) => id === elsewhere)).toHaveLength(1);
    expect(
      fixture.nativeElement.querySelector('[data-testid="menu-bookings-count"]')
        ?.textContent,
    ).toContain('1');
  });

  it('counts nothing at a shop whose zone cannot be read', async () => {
    const elsewhere = LocationId.of('loc-elsewhere');
    const fixture = await render({
      open: true,
      isAuthed: true,
      // The other shop's read fails: its visit cannot be judged, so it is
      // not claimed to be still to come.
      locations: {
        loadLocation: async (id) =>
          id === elsewhere
            ? EcsResult.err(
                RepositoryError.readFailed(`locations/${id}`, 'unavailable'),
              )
            : SHOPS.loadLocation(id),
      },
      upcoming: [
        TEN_O_CLOCK,
        appointmentFixture({
          id: AppointmentId.of('appt-elsewhere'),
          locationId: elsewhere,
        }),
      ],
    });

    expect(
      fixture.nativeElement.querySelector('[data-testid="menu-bookings-count"]')
        ?.textContent,
    ).toContain('1');
  });

  it('counts unread notifications on the notifications row', async () => {
    const fixture = await render({ open: true, isAuthed: true, unread: 4 });
    const host: HTMLElement = fixture.nativeElement;

    const row = host.querySelector<HTMLAnchorElement>(
      '[data-testid="menu-notifications"]',
    );
    expect(row).not.toBeNull();
    // The inbox itself (OR-19), no longer the account dashboard.
    expect(row!.getAttribute('href')).toBe('/account/notifications');
    expect(
      host.querySelector('[data-testid="menu-notifications-count"]')
        ?.textContent,
    ).toContain('4');
  });

  it('reads the badge off the root InboxStore — one listener, and it clears on the receipt', async () => {
    const unread = (id: string) =>
      ({ id, readAtUtcMs: null }) as unknown as InboxNotification;
    const inbox$ = new BehaviorSubject<
      EcsResult<readonly InboxNotification[], RepositoryError>
    >(EcsResult.ok([unread('n1'), unread('n2')]));
    let listeners = 0;
    const fixture = await render({
      open: true,
      isAuthed: true,
      inbox$: new Observable((subscriber) => {
        listeners += 1;
        return inbox$.subscribe(subscriber);
      }),
    });
    const host: HTMLElement = fixture.nativeElement;
    const count = () =>
      host.querySelector('[data-testid="menu-notifications-count"]');

    expect(count()?.textContent).toContain('2');
    // The page's store and the badge's are ONE: it already holds the inbox.
    expect(TestBed.inject(InboxStore).unreadCount()).toBe(2);
    expect(listeners).toBe(1);

    // The page's receipt comes back through the one listener: the badge goes.
    inbox$.next(
      EcsResult.ok([
        { ...unread('n1'), readAtUtcMs: 1 },
        { ...unread('n2'), readAtUtcMs: 1 },
      ] as unknown as InboxNotification[]),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    expect(count()).toBeNull();
    expect(listeners).toBe(1);
  });

  it('shows no notifications badge at zero — same rule as the bookings count', async () => {
    const fixture = await render({ open: true, isAuthed: true, unread: 0 });
    const host: HTMLElement = fixture.nativeElement;
    expect(
      host.querySelector('[data-testid="menu-notifications"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="menu-notifications-count"]'),
    ).toBeNull();
  });

  it('guest-locks the notifications row like its siblings', async () => {
    const fixture = await render({ open: true, isAuthed: false, unread: 9 });
    const host: HTMLElement = fixture.nativeElement;
    const row = host.querySelector<HTMLAnchorElement>(
      '[data-testid="menu-notifications"]',
    );
    expect(row!.getAttribute('href')).toBe(
      '/auth?redirect=%2Faccount%2Fnotifications',
    );
    // A count is never leaked to a signed-out visitor.
    expect(
      host.querySelector('[data-testid="menu-notifications-count"]'),
    ).toBeNull();
  });

  it('hides the trailing locks once authed', async () => {
    const fixture = await render({ open: true, isAuthed: true });
    const host: HTMLElement = fixture.nativeElement;
    expect(
      host.querySelectorAll('ui-icon[uitrailing][data-name="auth.locked"]')
        .length,
    ).toBe(0);
  });

  it('ends every row that pushes a page of its own in the disclosure ›, and no other', async () => {
    const fixture = await render({ open: true, isAuthed: true });
    const host: HTMLElement = fixture.nativeElement;
    // ≙ a NavigationLink in a List (ruling I27: `nav.disclosure` means
    // «goes to a new page»): a router row in a list draws it itself (A.13)
    // as its last mark, hidden from a reader — once, since the menu writes
    // none of its own.
    const rows = [...host.querySelectorAll<HTMLAnchorElement>('a.ui-list-row')];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const chevrons = row.querySelectorAll(
        ':scope > ui-icon[data-name="nav.disclosure"]',
      );
      const pushes =
        !row.getAttribute('href')?.startsWith('/#') &&
        row.getAttribute('data-variant') !== 'prominent' &&
        row.getAttribute('data-testid') !== 'menu-book';
      expect(chevrons.length, row.getAttribute('href') ?? '').toBe(
        pushes ? 1 : 0,
      );
      const [chevron] = chevrons;
      if (chevron) {
        expect(chevron.classList).toContain('ui-list-row__disclosure');
        expect(chevron.getAttribute('aria-hidden')).toBe('true');
        expect(row.lastElementChild).toBe(chevron);
      }
    }
  });

  it('ends a guest’s locked row in its lock, then the row’s one disclosure', async () => {
    const fixture = await render({ open: true, isAuthed: false });
    const host: HTMLElement = fixture.nativeElement;
    const row = host.querySelector<HTMLElement>(
      '[data-testid="menu-notifications"]',
    )!;
    const marks = [...row.querySelectorAll(':scope > ui-icon[data-name]')].map(
      (icon) => icon.getAttribute('data-name'),
    );
    expect(marks.slice(-2)).toEqual(['auth.locked', 'nav.disclosure']);
  });

  describe('the staff schedule row', () => {
    it('is absent for a session without staff roles', async () => {
      const fixture = await render({ open: true, isAuthed: true });
      expect(
        fixture.nativeElement.querySelector('[data-testid="menu-staff-day"]'),
      ).toBeNull();
    });

    /**
     * A content manager is staff but does not work the book: the rules
     * refuse them every appointment read, so the row would open a day it
     * can only show empty. Staff still, so the book CTA keeps the neutral
     * rung.
     */
    it('is absent for staff who do not work the book (a content manager)', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: false,
      });
      const host: HTMLElement = fixture.nativeElement;
      expect(host.querySelector('[data-testid="menu-staff-day"]')).toBeNull();
      expect(
        host
          .querySelector('[data-testid="menu-book"]')!
          .getAttribute('data-variant'),
      ).toBe('neutral');
    });

    /**
     * The row's whole reason for existing: someone behind the counter opens
     * this menu to reach the day. Buried among the client rows it was the
     * app's most frequent staff destination and its least findable one.
     */
    it('leads the run, ahead of the book CTA and outside the account group', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
      });
      const host: HTMLElement = fixture.nativeElement;

      const cta = host.querySelector('[data-testid="menu-book"]')!;
      const row = host.querySelector('[data-testid="menu-staff-day"]')!;
      expect(row).not.toBeNull();

      // BEFORE the CTA — the staff session's most likely action comes first.
      expect(
        row.compareDocumentPosition(cta) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // …and standalone, not a member of the segmented account run.
      expect(row.closest('ui-list-group')).toBeNull();
    });

    /**
     * The filled row follows the ROLE, because the most likely action does.
     * Exactly one filled row per session either way — two would be two
     * primaries and the eye would pick neither.
     */
    it('takes the fill for staff and hands the CTA the neutral rung', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
      });
      const host: HTMLElement = fixture.nativeElement;

      const row = host.querySelector('[data-testid="menu-staff-day"]')!;
      expect(row.getAttribute('data-variant')).toBe('prominent');
      expect(row.getAttribute('data-size')).toBe('large');
      expect(row.hasAttribute('data-interactive')).toBe(true);
      expect(
        host
          .querySelector('[data-testid="menu-book"]')!
          .getAttribute('data-variant'),
      ).toBe('neutral');
    });

    it('leaves the CTA prominent for everyone who is not staff', async () => {
      const fixture = await render({ open: true, isAuthed: true });
      expect(
        (fixture.nativeElement as HTMLElement)
          .querySelector('[data-testid="menu-book"]')!
          .getAttribute('data-variant'),
      ).toBe('prominent');
    });

    /**
     * An accent wash is not available as an emphasis rung: `[data-selected]`
     * paints the identical fill, so a washed row would read as permanently
     * selected. Neither row may reach for it.
     */
    it('uses no tint on either row', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
      });
      const host: HTMLElement = fixture.nativeElement;
      for (const id of ['menu-staff-day', 'menu-book']) {
        const el = host.querySelector(`[data-testid="${id}"]`)!;
        expect(el.getAttribute('data-variant')).not.toBe('tinted');
        expect(el.hasAttribute('data-selected')).toBe(false);
      }
    });

    /**
     * The disclosure belongs to the phrase that names the destination
     * ("Thursday 6 August ›"), not to the row's trailing edge — the
     * reference grammar. Unscaled so it rides the footnote's own size
     * rather than snapping to the 16px accessory rung.
     */
    it('puts the disclosure chevron at the end of the subtitle line', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
      });
      const row = (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="menu-staff-day"]',
      )!;

      const chevron = row.querySelector('.cr-menu__staff-detail ui-icon');
      expect(chevron).not.toBeNull();
      expect(chevron!.hasAttribute('data-scale')).toBe(false);
      // …and NOT pinned to the trailing edge, where it used to sit.
      expect(
        row.querySelector('[uitrailing] ui-icon:not(.cr-menu__staff-mark)'),
      ).toBeNull();
    });

    /**
     * The title carries no `uiFont`, so it inherits the row's own
     * callout/500 and matches every neighbouring label. It shipped at
     * `headline` first and read louder than the primary CTA above it.
     */
    it('keeps the title on the same type rung as every other row label', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
      });
      const title = (fixture.nativeElement as HTMLElement).querySelector(
        '.cr-menu__staff-text > span:first-child',
      )!;
      expect(title.hasAttribute('uifont')).toBe(false);
    });

    /**
     * The weekday is SHORT (owner, 2026-09-17): the longest date Bulgarian
     * can write — a Thursday in September — wrapped the subtitle to two
     * lines beside the row's mark on a 330px phone, dropping the chevron
     * under it. Pinned on exactly that date, the shop's own day.
     */
    it('subtitles itself with the day the schedule opens on — the weekday short, so the longest date stays one line', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        now: utcMs('2026-09-17T07:00:00Z'),
      });
      const date = fixture.nativeElement.querySelector(
        '[data-testid="menu-staff-day-date"]',
      );
      expect(date!.textContent!.trim()).toBe('чт, 17 септември');
    });

    /**
     * The zone is the default location's (Law 7.2, F-4), read once per
     * session: until that read answers there is no shop day to name, so the
     * subtitle is absent — the chevron stays (Phase 4a 4A-2 (f)).
     */
    it('leaves the date out until the shop zone resolves', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        locations: { loadLocation: () => new Promise(() => undefined) },
      });
      const row = (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="menu-staff-day"]',
      )!;

      expect(row.querySelector('[data-testid="menu-staff-day-date"]')).toBe(
        null,
      );
      expect(row.querySelector('.cr-menu__staff-detail ui-icon')).not.toBe(
        null,
      );
    });

    it('leaves the date out when the shop zone cannot be read', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        locations: {
          loadLocation: async () =>
            EcsResult.err(
              RepositoryError.readFailed('locations/loc-center', 'down'),
            ),
        },
      });

      expect(
        (fixture.nativeElement as HTMLElement).querySelector(
          '[data-testid="menu-staff-day-date"]',
        ),
      ).toBeNull();
    });

    /**
     * Regression: the label was built from `transloco.getActiveLang()`, a
     * plain method call that captures no dependency inside a `computed` —
     * so the title beside it switched language and the date did not.
     */
    it('re-formats the date when the language changes', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
      });
      const dateOf = () =>
        (fixture.nativeElement as HTMLElement)
          .querySelector('[data-testid="menu-staff-day-date"]')!
          .textContent!.trim();

      const inBulgarian = dateOf();
      expect(/[а-я]/i.test(inBulgarian)).toBe(true);

      TestBed.inject(TranslocoService).setActiveLang('en');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const inEnglish = dateOf();
      expect(inEnglish).not.toBe(inBulgarian);
      expect(/[а-я]/i.test(inEnglish)).toBe(false);
    });
  });

  /**
   * The ONE way to the admin page «Ритъм» (`/admin/loyalty/rhythm`;
   * client-card revision 3 §2.6, §3.17): the wallet carries no link to it,
   * because a routerLink inside the visit sheet would drop the visit's
   * draft. The row is UI-only like the schedule's — `rolesGuard('admin',
   * 'sysadmin')` and firestore.rules' `isAdmin()` are the locks.
   */
  /**
   * «Екип» — the way to the Team page (team onboarding D8; staff permissions
   * P10), for whoever it opens for: the owner, and anyone the owner's
   * permissions let manage the team or edit every barber's profile or
   * prices. UI-only: the route's capability gate asks the same rule.
   */
  describe('the team row', () => {
    const teamRow = (host: HTMLElement) =>
      host.querySelector<HTMLAnchorElement>('[data-testid="menu-admin-team"]');

    it('is absent for a staff session the Team page would turn away', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
      });
      expect(teamRow(fixture.nativeElement)).toBeNull();
    });

    it('leads to /admin/team as «Екип», first in the group of what one manages', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        isAdmin: true,
        opensTeam: true,
      });
      const host: HTMLElement = fixture.nativeElement;
      const row = teamRow(host);

      expect(row?.tagName).toBe('A');
      expect(row?.getAttribute('href')).toBe('/admin/team');
      expect(row?.textContent).toContain('Екип');
      const glyph = row?.firstElementChild;
      // The team page's own glyph: the landing's «Екип» section, listed in
      // the same menu, keeps `nav.team`, so the two never read as one place.
      expect(glyph?.getAttribute('data-name')).toBe('admin.team');
      // The row draws its leading glyph at the medium step (list-row.css);
      // the glyph writes no step of its own.
      expect(glyph?.hasAttribute('data-scale')).toBe(false);
      // One group with the loyalty row, and ahead of it.
      const loyalty = host.querySelector('[data-testid="menu-admin-loyalty"]');
      expect(row?.closest('ui-list-group')).toBe(
        loyalty?.closest('ui-list-group'),
      );
      expect(
        (row as Node).compareDocumentPosition(loyalty as Node) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('stands alone for someone who reaches the team and is no admin: a content editor sees «Екип» and no «Лоялност»', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        opensTeam: true,
      });
      const host: HTMLElement = fixture.nativeElement;
      expect(teamRow(host)).not.toBeNull();
      expect(
        host.querySelector('[data-testid="menu-admin-loyalty"]'),
      ).toBeNull();
    });
  });

  describe('the support row', () => {
    it('is absent for anyone but the support account — the owner included', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        isAdmin: true,
      });
      expect(
        fixture.nativeElement.querySelector('[data-testid="menu-support"]'),
      ).toBeNull();
    });

    /** Support's one door to the read-as page (OR-24): the sysadmin opens no Team page. */
    it('leads the support account to /support as «Поддръжка», in the group of what one manages', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        runsReadAs: true,
      });
      const row = fixture.nativeElement.querySelector(
        '[data-testid="menu-support"]',
      ) as HTMLAnchorElement | null;
      expect(row?.tagName).toBe('A');
      expect(row?.getAttribute('href')).toBe('/support');
      expect(row?.textContent).toContain('Поддръжка');
      expect(row?.firstElementChild?.getAttribute('data-name')).toBe(
        'admin.support',
      );
      expect(row?.closest('ui-list-group')).not.toBeNull();
    });
  });

  describe('the programs row', () => {
    it('is absent for a session that does not manage the programs', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        isAdmin: false,
      });
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="menu-admin-programs"]',
        ),
      ).toBeNull();
    });

    /** The content manager's own page, which no menu reached before. */
    it('leads to /admin/programs as «Програми», in the group of what one manages — on its own for a content manager', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        managesCatalog: true,
      });
      const host: HTMLElement = fixture.nativeElement;

      const row = host.querySelector<HTMLAnchorElement>(
        '[data-testid="menu-admin-programs"]',
      );
      expect(row).not.toBeNull();
      expect(row!.tagName).toBe('A');
      expect(row!.getAttribute('href')).toBe('/admin/programs');
      expect(row!.textContent).toContain('Програми');
      const glyph = row!.firstElementChild;
      expect(glyph?.getAttribute('data-name')).toBe('admin.programs');
      // The row draws its leading glyph at the medium step (list-row.css);
      // the glyph writes no step of its own.
      expect(glyph?.hasAttribute('data-scale')).toBe(false);
      expect(row!.closest('ui-list-group')).not.toBeNull();
      // No other managed row: the group stands for this one alone.
      expect(
        host.querySelector('[data-testid="menu-admin-loyalty"]'),
      ).toBeNull();
      expect(host.querySelector('[data-testid="menu-admin-team"]')).toBeNull();
    });

    /** The catalogue, kept by whoever keeps the programs (`Roles.CATALOG`). */
    it('leads to /admin/services as «Услуги» beside «Програми», with its own glyph', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        managesCatalog: true,
      });
      const host: HTMLElement = fixture.nativeElement;

      const row = host.querySelector<HTMLAnchorElement>(
        '[data-testid="menu-admin-services"]',
      );
      expect(row).not.toBeNull();
      expect(row!.getAttribute('href')).toBe('/admin/services');
      expect(row!.textContent).toContain('Услуги');
      expect(row!.firstElementChild?.getAttribute('data-name')).toBe(
        'admin.services',
      );
      expect(row!.closest('ui-list-group')).toBe(
        host
          .querySelector('[data-testid="menu-admin-programs"]')!
          .closest('ui-list-group'),
      );
    });
  });

  describe('the menu on a page with no site header', () => {
    it('draws no ✕ of its own and stays out of the top layer by default — the header trigger is its ✕', async () => {
      const fixture = await render({ open: true, isAuthed: true });
      const host: HTMLElement = fixture.nativeElement;
      expect(host.querySelector('[data-testid="menu-close"]')).toBeNull();
      const surface = host.querySelector('[data-testid="site-menu"]')!;
      expect(surface.hasAttribute('popover')).toBe(false);
      expect(surface.hasAttribute('data-close-button')).toBe(false);
    });

    it('draws its own ✕, named «Затвори», which closes it', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        closeButton: true,
      });
      const host: HTMLElement = fixture.nativeElement;
      let closed = 0;
      fixture.componentInstance.closed.subscribe(() => closed++);

      const close = host.querySelector<HTMLButtonElement>(
        '[data-testid="menu-close"]',
      );
      expect(close).not.toBeNull();
      expect(close!.tagName).toBe('BUTTON');
      expect(
        close!.querySelector('.ui-label__title')?.textContent?.trim(),
      ).toBe('Затвори');
      close!.click();
      expect(closed).toBe(1);
    });

    /** Declared inside the schedule's sticky toolbar, whose stacking context would let the page's bars paint over it. */
    it('rises in the top layer as a manual popover', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        closeButton: true,
      });
      const surface: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="site-menu"]',
      );
      expect(surface.getAttribute('popover')).toBe('manual');
      expect(surface.hasAttribute('data-close-button')).toBe(true);
      if (typeof surface.showPopover === 'function') {
        expect(surface.matches(':popover-open')).toBe(true);
      }
    });
  });

  describe('the admin loyalty row', () => {
    it('is absent for a staff session without the admin pair', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
      });
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="menu-admin-loyalty"]',
        ),
      ).toBeNull();
    });

    it('leads to /admin/loyalty/rhythm as «Лоялност», the loyalty glyph leading at the medium rung — and nothing else in the menu leads there', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        isAdmin: true,
      });
      const host: HTMLElement = fixture.nativeElement;

      const row = host.querySelector<HTMLAnchorElement>(
        '[data-testid="menu-admin-loyalty"]',
      );
      expect(row).not.toBeNull();
      // An anchor on the row grammar: keyboard, focus ring and middle-click
      // for free, and the one shared hover/press layer.
      expect(row!.tagName).toBe('A');
      expect(row!.getAttribute('href')).toBe('/admin/loyalty/rhythm');
      expect(row!.classList.contains('ui-list-row')).toBe(true);
      expect(row!.textContent).toContain('Лоялност');

      // The glyph LEADS, on the same ladder step as every row glyph.
      const glyph = row!.firstElementChild;
      expect(glyph?.tagName.toLowerCase()).toBe('ui-icon');
      expect(glyph?.hasAttribute('uileading')).toBe(true);
      expect(glyph?.getAttribute('data-name')).toBe('admin.loyalty');
      // The row draws its leading glyph at the medium step (list-row.css);
      // the glyph writes no step of its own.
      expect(glyph?.hasAttribute('data-scale')).toBe(false);

      expect(
        host.querySelectorAll('a[href="/admin/loyalty/rhythm"]').length,
      ).toBe(1);
    });

    /**
     * Mine, then what I manage, then the site (the Settings grammar). A rule
     * is set rarely, so the row never competes with the schedule's fill: a
     * plain grouped row in a run of its own, with room for the admin's other
     * pages when they arrive.
     */
    it('sits in its own group after the account run and before the site anchors, and stays quiet', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        isAdmin: true,
      });
      const host: HTMLElement = fixture.nativeElement;

      const row = host.querySelector('[data-testid="menu-admin-loyalty"]')!;
      const notifications = host.querySelector(
        '[data-testid="menu-notifications"]',
      )!;
      const careers = host.querySelector('a[href="/careers"]')!;

      // Its own segmented run — not a member of the account group.
      const group = row.closest('ui-list-group');
      expect(group).not.toBeNull();
      expect(group!.contains(notifications)).toBe(false);
      expect(group!.querySelectorAll('.ui-list-row').length).toBe(1);

      expect(
        notifications.compareDocumentPosition(row) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        row.compareDocumentPosition(careers) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();

      // Plain, large, interactive; never a second fill, a tint or a selection.
      expect(row.getAttribute('data-variant')).toBe('plain');
      expect(row.getAttribute('data-size')).toBe('large');
      expect(row.hasAttribute('data-interactive')).toBe(true);
      expect(row.hasAttribute('data-selected')).toBe(false);
      // Its one trailing mark is the disclosure the row draws: it pushes a
      // page.
      expect(row.querySelectorAll(':scope > [uitrailing]')).toHaveLength(0);
      expect(
        [...row.querySelectorAll(':scope > ui-icon:not([uileading])')].map(
          (mark) => mark.getAttribute('data-name'),
        ),
      ).toEqual(['nav.disclosure']);

      // The schedule row keeps the ONE filled row of a staff session.
      const filled = host.querySelectorAll('[data-variant="prominent"]');
      expect(filled.length).toBe(1);
      expect(filled[0]!.getAttribute('data-testid')).toBe('menu-staff-day');
    });
  });

  /**
   * «Анализи» (staff-analytics, The screen): a row UNDER «График» for the
   * analytics readers — UI-only; the route's `rolesGuard` and the callable
   * are the locks.
   */
  describe('the analytics row', () => {
    it('is absent for a staff session that reads no analytics', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
      });
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="menu-staff-analytics"]',
        ),
      ).toBeNull();
    });

    it('leads to /staff/analytics as «Анализи», right under «График», a quiet grouped row', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        readsAnalytics: true,
      });
      const host: HTMLElement = fixture.nativeElement;
      const row = host.querySelector<HTMLAnchorElement>(
        '[data-testid="menu-staff-analytics"]',
      );
      expect(row).not.toBeNull();
      expect(row!.tagName).toBe('A');
      expect(row!.getAttribute('href')).toBe('/staff/analytics');
      expect(row!.textContent).toContain('Анализи');
      expect(row!.getAttribute('data-variant')).toBe('plain');
      const glyph = row!.firstElementChild;
      expect(glyph?.getAttribute('data-name')).toBe('loyalty.category.rhythm');
      // The row draws its leading glyph at the medium step (list-row.css);
      // the glyph writes no step of its own.
      expect(glyph?.hasAttribute('data-scale')).toBe(false);

      // Under the schedule, before booking.
      const schedule = host.querySelector('[data-testid="menu-staff-day"]')!;
      const book = host.querySelector('[data-testid="menu-book"]')!;
      expect(
        schedule.compareDocumentPosition(row!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        row!.compareDocumentPosition(book) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // The schedule keeps the menu's one fill.
      expect(host.querySelectorAll('[data-variant="prominent"]').length).toBe(
        1,
      );
    });
  });

  describe('the own-profile row', () => {
    const profileRow = (host: HTMLElement) =>
      host.querySelector<HTMLAnchorElement>(
        '[data-testid="menu-staff-profile"]',
      );

    it('is absent without a page of one’s own — the owner with no linked record included', async () => {
      // The owner reaches everything, analytics and the team included, and
      // has no barber record: `opensOwnProfile` is false for them.
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        isAdmin: true,
        readsAnalytics: true,
        opensTeam: true,
        opensOwnProfile: false,
      });
      expect(profileRow(fixture.nativeElement)).toBeNull();
    });

    it('leads to /staff/profile as «Моят профил», in the group under «График» after «Анализи», a quiet row', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        readsAnalytics: true,
        opensOwnProfile: true,
      });
      const host: HTMLElement = fixture.nativeElement;
      const row = profileRow(host);

      expect(row?.tagName).toBe('A');
      expect(row?.getAttribute('href')).toBe('/staff/profile');
      expect(row?.textContent?.trim()).toBe('Моят профил');
      expect(row?.getAttribute('data-variant')).toBe('plain');
      const glyph = row?.firstElementChild;
      expect(glyph?.getAttribute('data-name')).toBe('account.profile');
      // The row draws its leading glyph at the medium step (list-row.css);
      // the glyph writes no step of its own.
      expect(glyph?.hasAttribute('data-scale')).toBe(false);

      // One group with «Анализи», after it; both before booking.
      const analytics = host.querySelector(
        '[data-testid="menu-staff-analytics"]',
      );
      expect(row?.closest('ui-list-group')).toBe(
        analytics?.closest('ui-list-group'),
      );
      expect(
        (analytics as Node).compareDocumentPosition(row as Node) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      const book = host.querySelector('[data-testid="menu-book"]')!;
      expect(
        (row as Node).compareDocumentPosition(book) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // The schedule keeps the menu's one fill.
      expect(host.querySelectorAll('[data-variant="prominent"]').length).toBe(
        1,
      );
    });

    it('stands in the group alone for someone who reads no analytics', async () => {
      const fixture = await render({
        open: true,
        isAuthed: true,
        isStaffMember: true,
        worksTheBook: true,
        opensOwnProfile: true,
      });
      const host: HTMLElement = fixture.nativeElement;
      const row = profileRow(host);
      expect(row).not.toBeNull();
      expect(
        host.querySelector('[data-testid="menu-staff-analytics"]'),
      ).toBeNull();
      expect(row?.closest('ui-list-group')?.querySelectorAll('a').length).toBe(
        1,
      );
    });
  });
  /**
   * The «Site» rows link to the landing's sections — only to those the
   * landing draws (`SiteSectionsService`): a fresh project shows none of
   * them, and «Нашата работа» waits for photos of the shop's own work.
   */
  describe('the site anchors', () => {
    function anchors(host: HTMLElement): readonly (string | null)[] {
      return [...host.querySelectorAll('a[href^="/#"]')].map((link) =>
        link.getAttribute('href'),
      );
    }

    it('links no landing section while nothing is stored, and keeps the careers row', async () => {
      const fixture = await render({ open: true });
      const host: HTMLElement = fixture.nativeElement;

      expect(anchors(host)).toEqual([]);
      expect(host.querySelector('a[href="/careers"]')).not.toBeNull();
    });

    it('links the team, the services and the shops once each is stored — and never «Нашата работа»', async () => {
      const fixture = await render({
        open: true,
        catalog: memoryCatalogReadPorts({
          barbers: [barberFixture()],
          services: [serviceFixture()],
          locations: [locationFixture()],
        }),
      });
      const host: HTMLElement = fixture.nativeElement;

      expect(anchors(host)).toEqual(['/#team', '/#services', '/#visit']);
    });

    it('leaves the services out while the barbers who perform them are not public', async () => {
      const fixture = await render({
        open: true,
        catalog: memoryCatalogReadPorts({
          services: [serviceFixture()],
          locations: [locationFixture()],
        }),
      });
      const host: HTMLElement = fixture.nativeElement;

      expect(anchors(host)).toEqual(['/#visit']);
    });
  });
});
