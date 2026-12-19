import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { EnvironmentProviders, Injectable, signal } from '@angular/core';
import {
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { BehaviorSubject, NEVER, Observable, defer, of } from 'rxjs';
import {
  APPOINTMENT_READ_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  DEFAULT_LOCATION_PORTS,
  INBOX_PORTS,
  LOCATION_LOAD_PORTS,
  MEDIA_RESOLVE_PORTS,
  ShopZoneService,
  TEAM_BARBER_PORTS,
} from '@creativo/infrastructure/port-tokens';
import type {
  AppointmentReadPorts,
  FindAvatar,
  LoadLocation,
} from '@core/ports';
import type { Appointment, Barber, User } from '@core/entities';
import {
  BirthDate,
  BookingLifecycle,
  CancellationReason,
  CancellationReasonSet,
  type Principal,
  Seat,
} from '@core/components';
import {
  AppointmentId,
  BarberId,
  BusyKey,
  LocalDate,
  LocationId,
  Result as EcsResult,
  UserId,
} from '@core/primitives';
import { RepositoryError } from '@core/errors';
import { ZonedTimeSystem } from '@core/systems';
import {
  appointmentFixture,
  barberFixture,
  locationFixture,
  memoryAppointmentReadPorts,
  memoryAuthSessionPorts,
  memoryAvatarPorts,
  memoryCatalogReadPorts,
  memoryClockPorts,
  memoryDefaultLocationPorts,
  memoryInboxPorts,
  memoryLocationLoadPorts,
  memoryMediaResolvePorts,
  memoryProgramsWorld,
  minute,
  principalFixture,
  registeredUserFixture,
  seatFixture,
  serviceFixture,
  unwrapOk,
} from '@core/testing';
import { AccountStateService } from '@creativo/features/client/account-state';
import { SessionIdentityService } from '@creativo/features/shared/shell';
import { ClientAccount } from './client-account';

const PRINCIPAL = principalFixture.client(UserId.of('user_1'));

/** Jane Doe, registered — her `users/{uid}` body as stored. */
function user(birthDate?: string): User {
  return registeredUserFixture({
    id: UserId.of('user_1'),
    firstName: 'Jane',
    lastName: 'Doe',
    birthDate: birthDate === undefined ? null : BirthDate.of(birthDate),
  });
}

/**
 * The client's confirmed visit at 10:00 on 2030-01-01 on the shop's wall
 * clock, its instant placed in the shop's `zone` (the one field that zone
 * reaches: a temporal entity stores no zone of its own) — at the fixture
 * shop unless `at` names another day, minute or shop.
 */
function appointment(
  zone = 'Europe/Sofia',
  at: {
    readonly id: string;
    readonly startMinute: number;
    readonly localDate?: string;
    readonly locationId?: LocationId;
  } = {
    id: 'appt_1',
    startMinute: 600,
  },
): Appointment {
  const day = unwrapOk(LocalDate.parse(at.localDate ?? '2030-01-01'));
  const seat = seatFixture({ startMinutes: minute(at.startMinute) });
  return appointmentFixture({
    id: AppointmentId.of(at.id),
    ...(at.locationId === undefined ? {} : { locationId: at.locationId }),
    localDate: day,
    startMinutes: seat.startMinutes,
    endMinutes: Seat.endMinutes(seat),
    utcEpochMs: unwrapOk(
      ZonedTimeSystem.toUtc(
        day,
        seat.startMinutes,
        unwrapOk(ZonedTimeSystem.checkZone(zone)),
      ),
    ),
    seats: [seat],
    busyKeys: [BusyKey.of(seat.barberId, day)],
  });
}

/** The app's own bg catalogue — its `errors` words are what a failed read shows. */
function bgCatalogue(): Translation {
  return JSON.parse(
    readFileSync(
      resolve(
        __dirname,
        '../../../../../../infrastructure/i18n/src/assets/i18n/bg.json',
      ),
      'utf8',
    ),
  ) as Translation;
}

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    // The status word the dashboard borrows from the appointments screen,
    // the card's own heading, the two sentences the shared card is named
    // by, and the app's own error words; every other key renders as itself.
    return of({
      errors: bgCatalogue()['errors'],
      account: {
        upcoming: {
          title: 'Предстоящ час',
          failed: 'Предстоящият час не се зареди.',
        },
        sameAgain: (bgCatalogue()['account'] as Translation)['sameAgain'],
      },
      appointments: { status: { confirmed: 'Потвърден' } },
      visits: {
        card: { name: '{{label}}: {{sentence}}' },
        rowName:
          '{{title}}, {{when}}, {{barber}}{{outcome}}{{price}}{{marks}}{{quote}}',
      },
    });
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

function accountStateStub(options: {
  accountLoading: boolean;
  account: User | null;
}): AccountStateService {
  return {
    principal: signal(PRINCIPAL),
    roles: signal(PRINCIPAL.roles),
    userId: signal(PRINCIPAL.userId),
    account: signal(options.account),
    accountLoading: signal(options.accountLoading),
    // What `StaffAccessService` waits for (the header's menu asks it): the
    // account has answered once it is no longer loading.
    accountSettled: signal(!options.accountLoading),
    refresh: () => undefined,
  } as unknown as AccountStateService;
}

async function configure(
  accountState: AccountStateService,
  upcoming:
    | readonly Appointment[]
    | Observable<EcsResult<readonly Appointment[], RepositoryError>>,
  options: {
    readonly hasPhoto?: boolean;
    /** Stands in for Storage outright — for the specs that count or sequence its answers. */
    readonly find?: FindAvatar;
    /** Stands in for the shops' read — the zone the card's "now" is read in. */
    readonly loadLocation?: LoadLocation;
    /** The live catalogue — empty unless a spec names it. */
    readonly catalog?: Parameters<typeof memoryCatalogReadPorts>[0];
    /** The account's newest visits — none unless a spec names them. */
    readonly history?: readonly Appointment[];
    /** Wraps the history read, for a spec that holds or counts it. */
    readonly observeHistory?: AppointmentReadPorts['observeHistory'];
    /** Barber records off the public list, read by id. */
    readonly offList?: readonly Barber[];
  } = {},
): Promise<ComponentFixture<ClientAccount>> {
  const upcoming$ = Array.isArray(upcoming)
    ? of(EcsResult.ok(upcoming))
    : (upcoming as Observable<
        EcsResult<readonly Appointment[], RepositoryError>
      >);
  await TestBed.configureTestingModule({
    imports: [ClientAccount],
    providers: [
      provideRouter([]),
      ...provideTestI18n(),
      // The site header's menu links only the landing sections drawn, and
      // the cards name the services and the barber from the same reads.
      {
        provide: CATALOG_PORTS,
        useValue: memoryCatalogReadPorts(
          options.catalog ?? {
            services: [serviceFixture()],
            barbers: [barberFixture()],
            locations: [locationFixture()],
          },
        ),
      },
      // The catalogue resolves its covers and faces (none in this one).
      { provide: MEDIA_RESOLVE_PORTS, useValue: memoryMediaResolvePorts() },
      {
        // A past visit's barber off the public list is read by id.
        provide: TEAM_BARBER_PORTS,
        useValue: {
          observeTeamBarbers: () => NEVER,
          loadBarbers: async (ids: readonly BarberId[]) =>
            EcsResult.ok(
              (options.offList ?? []).filter((barber) =>
                ids.includes(barber.id),
              ),
            ),
        },
      },
      { provide: AccountStateService, useValue: accountState },
      {
        provide: AUTH_SESSION_PORTS,
        useValue: memoryAuthSessionPorts({
          principals$: new BehaviorSubject<Principal>(PRINCIPAL),
          // The shared site header (rendered by this page now) reads the
          // monogram identity off the session.
          displayName: 'Ада Тестова',
        }),
      },
      // The shell menu's schedule row names the default location's day, and
      // the card reads "now" in its visit's own shop's zone (Europe/Sofia).
      {
        provide: LOCATION_LOAD_PORTS,
        useValue:
          options.loadLocation === undefined
            ? memoryLocationLoadPorts(
                memoryProgramsWorld({ locations: [locationFixture()] }),
              )
            : { loadLocation: options.loadLocation },
      },
      // "Now" is pinned in 2026: the fixture visit (2030-01-01) keeps its
      // year and is never «днес».
      { provide: CLOCK_PORTS, useValue: memoryClockPorts() },
      {
        provide: DEFAULT_LOCATION_PORTS,
        useValue: memoryDefaultLocationPorts(),
      },
      {
        // The shell menu's notifications row reads the inbox.
        provide: INBOX_PORTS,
        useValue: memoryInboxPorts(new Map()),
      },
      {
        // The page and the shell menu read the account's live bookings —
        // the one member wrapped, so a spec can hold its answer back.
        provide: APPOINTMENT_READ_PORTS,
        useValue: {
          ...memoryAppointmentReadPorts(options.history ?? []),
          observeUpcoming: () => upcoming$,
          ...(options.observeHistory === undefined
            ? {}
            : { observeHistory: options.observeHistory }),
        } satisfies AppointmentReadPorts,
      },
      {
        provide: AVATAR_PORTS,
        useValue: {
          ...memoryAvatarPorts(),
          // No photo unless a spec says so — keeps the completion card
          // visible for the others.
          findAvatar:
            options.find ??
            (() =>
              Promise.resolve(
                EcsResult.ok(
                  options.hasPhoto
                    ? { url: 'http://avatar', path: 'avatars/user_1/original' }
                    : null,
                ),
              )),
        },
      },
    ],
  }).compileComponents();

  return TestBed.createComponent(ClientAccount);
}

/** Renders, lets the photo lookup's promise answer, and renders again. */
async function settle(fixture: ComponentFixture<ClientAccount>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
}

describe('ClientAccount', () => {
  it('shows skeletons while the account snapshot is loading', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: true, account: null }),
      [],
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-state')).toBe('loading');
    expect(
      host.querySelector('[data-testid="account-skeleton"]'),
    ).not.toBeNull();
    expect(host.querySelector('[data-testid="account-tiles"]')).toBeNull();
  });

  it('renders the honest empty state when there is no upcoming appointment', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [],
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-state')).toBe('ready');
    expect(
      host.querySelector('[data-testid="account-tile-book"]'),
    ).not.toBeNull();

    const upcoming = host.querySelector('[data-testid="account-upcoming"]');
    expect(upcoming?.getAttribute('data-state')).toBe('empty');
    expect(host.getAttribute('data-upcoming')).toBe('empty');
    // Words alone (R1): the «Запази час» tile is the way to book, on
    // screen beside the empty card, so the card offers no button of its own.
    expect(
      host.querySelector('[data-testid="account-tile-book"]'),
    ).not.toBeNull();
    expect(
      host.querySelector(
        '[data-testid="account-upcoming"] a, [data-testid="account-upcoming"] button',
      ),
    ).toBeNull();

    // The completion card waits for the avatar existence answer (a
    // microtask off the stubbed AVATAR_PORTS.findAvatar) before rendering.
    await Promise.resolve();
    fixture.detectChanges();

    const birthday = host.querySelector(
      '[data-testid="account-completion-birthday"]',
    );
    expect(birthday?.getAttribute('data-done')).toBe('false');
    // Photo joins the checklist as an open, deep-linking row.
    const photo = host.querySelector(
      '[data-testid="account-completion-photo"]',
    );
    expect(photo?.getAttribute('data-done')).toBe('false');
    expect(photo?.getAttribute('href')).toContain('step=avatar');
    // One chevron on an open row, and it is the row's own (a router row in
    // a list draws it, ≙ a NavigationLink); a settled row draws none.
    const chevrons = photo?.querySelectorAll('[uiname="nav.disclosure"]');
    expect(chevrons?.length).toBe(1);
    expect(chevrons?.[0]?.classList).toContain('ui-list-row__disclosure');
    expect(
      host
        .querySelector('[data-testid="account-completion-name"]')
        ?.querySelector('[uiname="nav.disclosure"]') ?? null,
    ).toBeNull();
  });

  it('keeps the completion ring decorative — the progress line says it in words', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [],
    );
    fixture.detectChanges();
    await fixture.whenStable();
    // The card waits for the avatar existence answer (a microtask).
    await Promise.resolve();
    fixture.detectChanges();

    const ring = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="account-completion-ring"]',
    );
    expect(ring).not.toBeNull();
    // The DS default (no `uiLabel`): hidden, and never an unnamed role
    // (axe `role-img-alt` / `aria-progressbar-name`).
    expect(ring?.getAttribute('aria-hidden')).toBe('true');
    expect(ring?.hasAttribute('role')).toBe(false);
    expect(ring?.hasAttribute('aria-label')).toBe(false);
    expect(ring?.hasAttribute('aria-valuenow')).toBe(false);
  });

  it('renders the upcoming appointment once one is live — the SHARED visit card, «Предстоящ час» as its heading, the status in words', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [appointment()],
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('populated');

    // The card the staff glance draws too (client-card revision 3 §3.10),
    // in `/account`'s form: the label is the heading, then the services
    // and the barber's face (owner ruling Q6, 2026-11-25), plain like every
    // card on this page — and the WHOLE card is the control, named by the
    // words it prints (WCAG 2.5.3).
    const card = host.querySelector<HTMLElement>('lib-visit-card');
    expect(card?.getAttribute('data-header-prominence')).toBe('increased');
    expect(card?.getAttribute('data-kind')).toBe('next');
    expect(
      card?.querySelector('.visit-card__services')?.textContent?.trim(),
    ).toBe('Класическо подстригване');
    expect(card?.querySelector('.visit-card__face')).not.toBeNull();
    const upcoming = host.querySelector('[data-testid="account-upcoming"]');
    expect(upcoming?.tagName).toBe('BUTTON');
    expect(upcoming?.closest('lib-visit-card')).toBe(card);
    expect(upcoming?.classList.contains('ui-card')).toBe(true);
    expect(upcoming?.getAttribute('data-tone')).toBe('muted');
    expect(upcoming?.getAttribute('data-padding')).toBe('regular');
    expect(upcoming?.hasAttribute('aria-label')).toBe(false);
    expect(upcoming?.querySelector('ui-date-tile')).not.toBeNull();
    expect(upcoming?.textContent?.trim()).toMatch(
      /Предстоящ час.*10:00\s·\sИван\s*Потвърден$/s,
    );
    const label = upcoming?.querySelector('.visit-card__label');
    expect(label?.textContent?.trim()).toBe('Предстоящ час');
    expect(label?.getAttribute('data-font')).toBe('headline');
    expect(label?.hasAttribute('data-foreground-style')).toBe(false);
    // The services are the row's title under the heading, so the day, the
    // hour and the barber step back to the quiet line — the hour is the
    // fact, in the primary ink.
    const services = upcoming?.querySelector('.visit-card__services');
    expect(services?.getAttribute('data-font')).toBe('body');
    const line = upcoming?.querySelector('.visit-card__line');
    expect(line?.getAttribute('data-font')).toBe('callout');
    expect(line?.getAttribute('data-foreground-style')).toBe('secondary');
    expect(line?.textContent?.replace(/\s+/g, ' ')).toContain('10:00');
    expect(
      upcoming?.querySelector('.visit-card__run[data-fact]')?.textContent,
    ).toBe('10:00');

    // The status in words, never the raw enum a Bulgarian screen once
    // showed: a capsule that hugs its word, in the accent tone.
    const status = host.querySelector(
      '[data-testid="account-upcoming-status"]',
    );
    expect(status?.tagName).toBe('SPAN');
    expect(status?.classList.contains('ui-badge')).toBe(true);
    expect(status?.getAttribute('data-tone')).toBe('accent');
    expect(status?.textContent?.trim()).toBe('Потвърден');
    expect(upcoming?.textContent).not.toContain('confirmed');
    // The waiting card has left with its heading: one «Предстоящ час».
    expect(
      [...host.querySelectorAll('[data-testid="account-upcoming"]')].length,
    ).toBe(1);
    expect(
      host.querySelector('[data-testid="account-upcoming-skeleton"]'),
    ).toBeNull();
  });

  it('opens the visit on «Моите часове» when the card is tapped — its sheet asked for by the query', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [appointment()],
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-testid="account-upcoming"]')
      ?.click();

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/account/appointments'], {
      queryParams: { visit: 'appt_1' },
    });
  });

  it('tells the time in the shop’s zone, not the device’s', async () => {
    // A zone no test machine sits in: 10:00 there is 20:00 UTC the day
    // before, so a device-zone reading could never print 10:00.
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [appointment('Pacific/Kiritimati')],
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const upcoming = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="account-upcoming"]',
    );
    expect(upcoming?.textContent).toContain('10:00');
  });

  it('holds a placeholder, never the empty state, until the upcoming list answers', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      NEVER,
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('loading');
    const upcoming = host.querySelector('[data-testid="account-upcoming"]');
    expect(upcoming?.getAttribute('data-state')).toBe('loading');
    expect(host.querySelector('lib-visit-card')).toBeNull();
    expect(
      host.querySelector('[data-testid="account-upcoming-skeleton"]'),
    ).not.toBeNull();
    // Telling a client with a booking "no upcoming appointments" while the
    // query attaches is the one thing this card must never do.
    expect(
      host.querySelector('[data-testid="account-upcoming"] ui-empty-state'),
    ).toBeNull();
  });

  it('says a failed read in the app’s own words, never the empty state', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      of(
        EcsResult.err(
          RepositoryError.readFailed('appointments', 'permission-denied'),
        ),
      ),
    );
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('error');
    const upcoming = host.querySelector('[data-testid="account-upcoming"]');
    expect(upcoming?.getAttribute('data-state')).toBe('error');
    // The stack's one retry grammar: a neutral notice, its words saying
    // what did not load, «Опитай пак» beside them.
    const notice = upcoming?.querySelector('ui-notice');
    expect(notice?.getAttribute('data-tone')).toBe('neutral');
    expect(notice?.textContent).toContain('Предстоящият час не се зареди.');
    expect(
      notice?.querySelector('[data-testid="account-upcoming-retry"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="account-upcoming"] ui-empty-state'),
    ).toBeNull();
  });

  it('reads the next visit again on «Опитай пак» — a fresh listener, not the failed one', async () => {
    let listeners = 0;
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      defer(() =>
        listeners++ < 1
          ? of(
              EcsResult.err(
                RepositoryError.readFailed('appointments', 'unavailable'),
              ),
            )
          : of(EcsResult.ok([] as readonly Appointment[])),
      ),
    );
    await settle(fixture);
    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('error');
    const before = listeners;

    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="account-upcoming-retry"]',
      )
      ?.click();
    await settle(fixture);

    expect(listeners).toBe(before + 1);
    expect(host.getAttribute('data-upcoming')).not.toBe('error');
    expect(
      host.querySelector('[data-testid="account-upcoming-failed"]'),
    ).toBeNull();
  });

  it('a pending zone read keeps data-upcoming="loading"', async () => {
    // The visit has answered; its shop's zone — what the card reads "now"
    // in — has not. The card waits in the pending state, never the empty.
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [appointment()],
      { loadLocation: () => new Promise(() => undefined) },
    );
    // No `whenStable`: the zone read never answers, so the page never is.
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('loading');
    const upcoming = host.querySelector('[data-testid="account-upcoming"]');
    expect(upcoming?.getAttribute('data-state')).toBe('loading');
    expect(host.querySelector('lib-visit-card')).toBeNull();
    expect(
      host.querySelector('[data-testid="account-upcoming-skeleton"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="account-upcoming"] ui-empty-state'),
    ).toBeNull();
  });

  it('a failed zone read shows data-upcoming="error", never loading forever', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [appointment()],
      {
        loadLocation: () =>
          Promise.resolve(
            EcsResult.err(
              RepositoryError.readFailed('locations', 'permission-denied'),
            ),
          ),
      },
    );
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('error');
    const upcoming = host.querySelector('[data-testid="account-upcoming"]');
    expect(upcoming?.getAttribute('data-state')).toBe('error');
    // The card's one notice, whichever read failed.
    expect(
      upcoming?.querySelector('[data-testid="account-upcoming-failed"]')
        ?.textContent,
    ).toContain('Предстоящият час не се зареди.');
    expect(host.querySelector('lib-visit-card')).toBeNull();
    expect(
      host.querySelector('[data-testid="account-upcoming-skeleton"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="account-upcoming"] ui-empty-state'),
    ).toBeNull();
  });

  it('replaces a drawn card straight with a sooner visit at the same shop — no skeleton between, the shop’s zone read once', async () => {
    const upcoming$ = new BehaviorSubject<
      EcsResult<readonly Appointment[], RepositoryError>
    >(EcsResult.ok([appointment()]));
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      upcoming$,
    );
    const zoneOf = vi.spyOn(TestBed.inject(ShopZoneService), 'zoneOf');
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    const card = () =>
      host.querySelector<HTMLElement>('[data-testid="account-upcoming"]');
    expect(host.getAttribute('data-upcoming')).toBe('populated');
    expect(card()?.textContent?.trim()).toMatch(/10:00\s·\sИван\s*Потвърден$/);

    // A sooner booking at the same shop becomes the soonest.
    upcoming$.next(
      EcsResult.ok([
        appointment(),
        appointment('Europe/Sofia', { id: 'appt_2', startMinute: 540 }),
      ]),
    );
    // The very next render already draws the new visit — no async hop.
    fixture.detectChanges();
    expect(host.getAttribute('data-upcoming')).toBe('populated');
    expect(
      host.querySelector('[data-testid="account-upcoming-skeleton"]'),
    ).toBeNull();
    expect(card()?.textContent?.trim()).toMatch(/09:00\s·\sИван\s*Потвърден$/);

    await settle(fixture);
    expect(host.getAttribute('data-upcoming')).toBe('populated');
    expect(card()?.textContent?.trim()).toMatch(/09:00\s·\sИван\s*Потвърден$/);
    expect(zoneOf).toHaveBeenCalledTimes(1);
  });

  it('skips a confirmed visit that has begun on its shop’s clock, and shows the next one (OR-8)', async () => {
    // "Now" is pinned at 2026-09-28 09:00 at the shop: the 08:30 visit has
    // begun — nobody settled it, but it is no longer «next».
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [
        appointment('Europe/Sofia', {
          id: 'appt_begun',
          startMinute: 8 * 60 + 30,
          localDate: '2026-09-28',
        }),
        appointment('Europe/Sofia', {
          id: 'appt_next',
          startMinute: 10 * 60,
          localDate: '2026-09-28',
        }),
      ],
    );
    await settle(fixture);
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('populated');
    const card = host.querySelector<HTMLButtonElement>(
      '[data-testid="account-upcoming"]',
    );
    expect(card?.textContent?.trim()).toMatch(/10:00\s·\sИван\s*Потвърден$/);
    card?.click();
    expect(navigate).toHaveBeenCalledWith(['/account/appointments'], {
      queryParams: { visit: 'appt_next' },
    });
  });

  it('shows the empty state when the only live visit has begun — its start minute included (OR-8, DEP-F7)', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [
        appointment('Europe/Sofia', {
          id: 'appt_now',
          startMinute: 9 * 60,
          localDate: '2026-09-28',
        }),
      ],
    );
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('empty');
    expect(host.querySelector('lib-visit-card')).toBeNull();
    // Words alone (R1): the «Запази час» tile is the way to book, on
    // screen beside the empty card, so the card offers no button of its own.
    expect(
      host.querySelector('[data-testid="account-tile-book"]'),
    ).not.toBeNull();
    expect(
      host.querySelector(
        '[data-testid="account-upcoming"] a, [data-testid="account-upcoming"] button',
      ),
    ).toBeNull();
  });

  it('judges each visit on its OWN shop’s clock — two shops, two zones (OR-8)', async () => {
    // At the pinned instant it is 09:00 in Sofia and 20:00 at a shop on
    // Kiritimati: the 10:00 visit there has begun, so the 11:00 one in
    // Sofia is next — one clock for both would have shown the 10:00.
    const kiritimati = LocationId.of('loc-kiritimati');
    const shops = memoryLocationLoadPorts(
      memoryProgramsWorld({
        locations: [
          locationFixture(),
          locationFixture({
            id: kiritimati,
            timeZone: unwrapOk(ZonedTimeSystem.checkZone('Pacific/Kiritimati')),
          }),
        ],
      }),
    );
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [
        appointment('Pacific/Kiritimati', {
          id: 'appt_far',
          startMinute: 10 * 60,
          localDate: '2026-09-28',
          locationId: kiritimati,
        }),
        appointment('Europe/Sofia', {
          id: 'appt_home',
          startMinute: 11 * 60,
          localDate: '2026-09-28',
        }),
      ],
      { loadLocation: shops.loadLocation },
    );
    const zoneOf = vi.spyOn(TestBed.inject(ShopZoneService), 'zoneOf');
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('populated');
    expect(
      host
        .querySelector('[data-testid="account-upcoming"]')
        ?.textContent?.trim(),
    ).toMatch(/11:00\s·\sИван\s*Потвърден$/);
    // Each shop's zone asked for once, by its own id.
    expect(zoneOf.mock.calls.map(([id]) => id).sort()).toEqual([
      'loc-center',
      'loc-kiritimati',
    ]);
  });

  it('draws the visit at a shop whose zone answered when another shop’s zone fails — skipping, as the menu badge skips (OR-8)', async () => {
    // The sooner visit is at a shop whose zone read fails: it cannot be
    // judged, so it is skipped — the 11:00 visit at the shop that answered
    // is drawn, the one visit the menu's badge counts for the same book
    // ('counts nothing at a shop whose zone cannot be read'), never the
    // failed state.
    const elsewhere = LocationId.of('loc-elsewhere');
    const shops = memoryLocationLoadPorts(
      memoryProgramsWorld({ locations: [locationFixture()] }),
    );
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [
        appointment('Europe/Sofia', {
          id: 'appt_elsewhere',
          startMinute: 10 * 60,
          localDate: '2026-09-28',
          locationId: elsewhere,
        }),
        appointment('Europe/Sofia', {
          id: 'appt_home',
          startMinute: 11 * 60,
          localDate: '2026-09-28',
        }),
      ],
      {
        loadLocation: (id) =>
          id === elsewhere
            ? Promise.resolve(
                EcsResult.err(
                  RepositoryError.readFailed(`locations/${id}`, 'unavailable'),
                ),
              )
            : shops.loadLocation(id),
      },
    );
    await settle(fixture);
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('populated');
    const card = host.querySelector<HTMLButtonElement>(
      '[data-testid="account-upcoming"]',
    );
    expect(card?.textContent?.trim()).toMatch(/11:00\s·\sИван\s*Потвърден$/);
    card?.click();
    expect(navigate).toHaveBeenCalledWith(['/account/appointments'], {
      queryParams: { visit: 'appt_home' },
    });
  });

  it('shows the failed state, not the empty one, when a zone fails and nothing at a shop that answered is next', async () => {
    // The visit at the shop that answered has begun; the other cannot be
    // judged — "nothing to come" would be untrue, so the card says the
    // read failed.
    const elsewhere = LocationId.of('loc-elsewhere');
    const shops = memoryLocationLoadPorts(
      memoryProgramsWorld({ locations: [locationFixture()] }),
    );
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [
        appointment('Europe/Sofia', {
          id: 'appt_elsewhere',
          startMinute: 10 * 60,
          localDate: '2026-09-28',
          locationId: elsewhere,
        }),
        appointment('Europe/Sofia', {
          id: 'appt_begun',
          startMinute: 8 * 60 + 30,
          localDate: '2026-09-28',
        }),
      ],
      {
        loadLocation: (id) =>
          id === elsewhere
            ? Promise.resolve(
                EcsResult.err(
                  RepositoryError.readFailed(`locations/${id}`, 'unavailable'),
                ),
              )
            : shops.loadLocation(id),
      },
    );
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('error');
    expect(host.querySelector('lib-visit-card')).toBeNull();
    expect(
      host.querySelector('[data-testid="account-upcoming"] ui-empty-state'),
    ).toBeNull();
  });

  it('says on the host whether the profile is complete, with the card gone once it is', async () => {
    const fixture = await configure(
      accountStateStub({
        accountLoading: false,
        account: user('1990-05-05'),
      }),
      [],
      { hasPhoto: true },
    );
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    // Before the photo lookup answers, nothing is claimed either way.
    expect(host.getAttribute('data-completion')).toBe('checking');

    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();

    expect(host.getAttribute('data-completion')).toBe('complete');
    expect(host.querySelector('[data-testid="account-completion"]')).toBeNull();
  });

  it('makes an open checklist row a control to the hand as well as to the eye, and leaves a settled one inert', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [],
    );
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    // Open: a link into onboarding, with the house hover and press
    // (client-card revision 3 §1.3 T0: the row used to be a bare anchor,
    // brown by the page's link rule and dead to the pointer).
    const open = host.querySelector(
      '[data-testid="account-completion-birthday"]',
    );
    expect(open?.tagName).toBe('A');
    expect(open?.getAttribute('data-done')).toBe('false');
    expect(open?.hasAttribute('data-interactive')).toBe(true);
    expect(open?.getAttribute('href')).toContain('step=birthday');
    // Settled: no promise on a dead surface.
    const done = host.querySelector('[data-testid="account-completion-name"]');
    expect(done?.tagName).toBe('UI-LIST-ROW');
    expect(done?.getAttribute('data-done')).toBe('true');
    expect(done?.hasAttribute('data-interactive')).toBe(false);
  });

  it('draws each checklist item as a one-line row on the 44 rung, open or settled', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [],
    );
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    // One line beside a status glyph and no disc: the `regular` rung, not
    // a list row's default `large` (52) rung.
    const rows = host.querySelectorAll(
      '[data-testid="account-completion-items"] > [data-done]',
    );
    expect(rows.length).toBeGreaterThan(1);
    for (const row of Array.from(rows)) {
      expect(row.getAttribute('data-size')).toBe('regular');
    }
    expect(
      Array.from(rows).map((row) => row.getAttribute('data-done')),
    ).toEqual(expect.arrayContaining(['true', 'false']));
    // ≙ Reminders: a settled item is the filled check disc of its pending
    // ring, not a bare check beside an empty circle.
    for (const row of Array.from(rows)) {
      const glyph = row.querySelector('ui-icon[uiLeading]');
      expect(glyph?.getAttribute('data-name')).toBe(
        row.getAttribute('data-done') === 'true'
          ? 'checklist.complete'
          : 'checklist.pending',
      );
    }
  });

  it('heads the page twice, one per width: the account’s title wide, the Home tab’s large title on a phone (ruling I65)', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [],
    );
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    // Each width shows its own heading (the sheet hides the other at
    // 760px): one font cannot be two roles.
    const wide = host.querySelector('h1.account-title--wide');
    expect(wide?.getAttribute('data-font')).toBe('title');
    // The tab root's title stands where «Часове» and the inbox draw
    // theirs: the large title, in the headline that heads a tab's page.
    const phone = host.querySelector(
      '.account-title--phone ui-sheet-headline h1',
    );
    expect(phone?.getAttribute('data-font')).toBe('largeTitle');
    expect(phone?.textContent?.trim()).toBeTruthy();
  });

  it('reports an open profile while an item is still missing', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [],
    );
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-completion')).toBe('open');
    expect(
      host
        .querySelector('[data-testid="account-completion"]')
        ?.getAttribute('data-state'),
    ).toBe('open');
  });
  it('asks Storage for the photo once — the page and the header share one lookup', async () => {
    const find = vi.fn<FindAvatar>(() => Promise.resolve(EcsResult.ok(null)));
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [],
      { find },
    );
    await settle(fixture);

    // The header's portrait is on this page too. Before round 6 the card
    // ran a second lookup (and a second checklist) of its own: two
    // requests per visit, and two answers that could disagree.
    expect(find).toHaveBeenCalledTimes(1);
    expect(
      (fixture.nativeElement as HTMLElement).getAttribute('data-completion'),
    ).toBe('open');
  });

  it('follows the shared lookup — a photo uploaded this session closes its item once the lookup re-runs', async () => {
    const find = vi
      .fn<FindAvatar>()
      .mockResolvedValueOnce(EcsResult.ok(null))
      .mockResolvedValue(
        EcsResult.ok({ url: 'http://avatar', path: 'avatars/user_1/original' }),
      );
    const fixture = await configure(
      accountStateStub({
        accountLoading: false,
        account: user('1990-05-05'),
      }),
      [],
      { find },
    );
    await settle(fixture);
    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-completion')).toBe('open');
    expect(
      host
        .querySelector('[data-testid="account-completion-photo"]')
        ?.getAttribute('data-done'),
    ).toBe('false');

    // What an upload does (the profile screen's store; onboarding's
    // avatar step): re-run the ONE lookup, and every reader follows.
    TestBed.inject(SessionIdentityService).refreshAvatar();
    await settle(fixture);

    expect(host.getAttribute('data-completion')).toBe('complete');
    expect(host.querySelector('[data-testid="account-completion"]')).toBeNull();
  });
});

/** The client's visit on 2026-09-20 at 10:00 — before the pinned now — as `lifecycle` left it. */
function pastVisit(
  id: string,
  lifecycle: BookingLifecycle = BookingLifecycle.complete(
    unwrapOk(
      ZonedTimeSystem.toUtc(
        unwrapOk(LocalDate.parse('2026-09-20')),
        minute(660),
        unwrapOk(ZonedTimeSystem.checkZone('Europe/Sofia')),
      ),
    ),
  ),
  seat = seatFixture(),
): Appointment {
  const day = unwrapOk(LocalDate.parse('2026-09-20'));
  return appointmentFixture({
    id: AppointmentId.of(id),
    ownerUserId: PRINCIPAL.userId,
    localDate: day,
    startMinutes: seat.startMinutes,
    endMinutes: Seat.endMinutes(seat),
    utcEpochMs: unwrapOk(
      ZonedTimeSystem.toUtc(
        day,
        seat.startMinutes,
        unwrapOk(ZonedTimeSystem.checkZone('Europe/Sofia')),
      ),
    ),
    seats: [seat],
    barberIds: [seat.barberId],
    busyKeys: [BusyKey.of(seat.barberId, day)],
    lifecycle,
  });
}

describe('ClientAccount — «Пак същото» when nothing is next (owner ruling Q6)', () => {
  const ready = () =>
    accountStateStub({ accountLoading: false, account: user() });

  it('leads with the last visit the person had: the cut, the barber, and the way to book it again', async () => {
    const fixture = await configure(ready(), [], {
      history: [pastVisit('appt_past')],
    });
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('empty');
    expect(host.getAttribute('data-lead')).toBe('same-again');
    // The shared card in its LAST slot, a card to read.
    const card = host.querySelector<HTMLElement>(
      '[data-testid="account-same-again"]',
    );
    expect(card?.getAttribute('role')).toBe('group');
    expect(card?.closest('lib-visit-card')?.getAttribute('data-kind')).toBe(
      'last',
    );
    expect(card?.querySelector('.visit-card__label')?.textContent?.trim()).toBe(
      'Пак същото',
    );
    expect(
      card?.querySelector('.visit-card__services')?.textContent?.trim(),
    ).toBe('Класическо подстригване');
    expect(card?.querySelector('.visit-card__face')).not.toBeNull();
    // Nothing changed, so nothing to say before the button.
    expect(
      host.querySelectorAll('[data-testid="account-same-again-note"]'),
    ).toHaveLength(0);
    const book = host.querySelector<HTMLAnchorElement>(
      '[data-testid="account-same-again-book"]',
    );
    expect(book?.textContent?.trim()).toBe('Запази пак същото');
    expect(book?.getAttribute('href')).toBe('/book?repeat=appt_past');
    // The waiting card has gone: the slot is filled once.
    expect(host.querySelector('[data-testid="account-upcoming"]')).toBeNull();
  });

  it('says so when the barber no longer takes online bookings — by name, read by id', async () => {
    const petar = barberFixture({
      id: BarberId.of('b-petar'),
      name: { bg: 'Петър', en: 'Petar' },
    });
    const services = [
      serviceFixture({
        offerings: [{ ...serviceFixture().offerings[0]!, barberId: petar.id }],
      }),
    ];
    const fixture = await configure(ready(), [], {
      history: [pastVisit('appt_past')],
      catalog: { services, barbers: [petar], locations: [locationFixture()] },
      offList: [barberFixture()],
    });
    await settle(fixture);

    const notes = [
      ...fixture.nativeElement.querySelectorAll(
        '[data-testid="account-same-again-note"]',
      ),
    ].map((note: Element) => note.textContent?.trim());
    expect(notes).toEqual([
      'Иван вече не приема онлайн часове — избери час при друг бръснар.',
    ]);
  });

  it('skips a newer visit that did not happen, and books from the one before it', async () => {
    const called = pastVisit(
      'appt_called',
      BookingLifecycle.cancel(
        memoryClockPorts().nowUtcMs(),
        CancellationReasonSet.of([CancellationReason.ClientUnwell]),
      ),
      seatFixture({ startMinutes: minute(900) }),
    );
    const fixture = await configure(ready(), [], {
      history: [called, pastVisit('appt_had')],
    });
    await settle(fixture);

    expect(
      fixture.nativeElement
        .querySelector('[data-testid="account-same-again-book"]')
        ?.getAttribute('href'),
    ).toBe('/book?repeat=appt_had');
  });

  it('keeps the honest empty state when nothing of the visit is offered any more', async () => {
    const fixture = await configure(ready(), [], {
      history: [pastVisit('appt_past')],
      catalog: {
        services: [],
        barbers: [barberFixture()],
        locations: [locationFixture()],
      },
    });
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-lead')).toBe('empty');
    expect(host.querySelector('[data-testid="account-same-again"]')).toBeNull();
    expect(
      host
        .querySelector('[data-testid="account-upcoming"]')
        ?.getAttribute('data-state'),
    ).toBe('empty');
    // Words alone (R1): the «Запази час» tile is the way to book, on
    // screen beside the empty card, so the card offers no button of its own.
    expect(
      host.querySelector('[data-testid="account-tile-book"]'),
    ).not.toBeNull();
    expect(
      host.querySelector(
        '[data-testid="account-upcoming"] a, [data-testid="account-upcoming"] button',
      ),
    ).toBeNull();
  });

  it('tells an account that has booked nothing yet so, and leaves the booking to the tile', async () => {
    const fixture = await configure(ready(), []);
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    const waiting = host.querySelector('[data-testid="account-upcoming"]');
    expect(waiting?.getAttribute('data-state')).toBe('empty');
    expect(waiting?.textContent).toContain('account.upcoming.none');
    // Words alone (R1): the «Запази час» tile is the way to book, on
    // screen beside the empty card, so the card offers no button of its own.
    expect(
      host.querySelector('[data-testid="account-tile-book"]'),
    ).not.toBeNull();
    expect(
      host.querySelector(
        '[data-testid="account-upcoming"] a, [data-testid="account-upcoming"] button',
      ),
    ).toBeNull();
  });

  it('holds the skeleton, never the empty state, while the history has not answered', async () => {
    const fixture = await configure(ready(), [], {
      observeHistory: () => NEVER,
    });
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-lead')).toBe('loading');
    expect(
      host.querySelector('[data-testid="account-upcoming-skeleton"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="account-upcoming"] ui-empty-state'),
    ).toBeNull();
  });

  it('keeps quick repeat available alongside the upcoming visit when the client has a past visit', async () => {
    const asked: number[] = [];
    const fixture = await configure(ready(), [appointment()], {
      history: [pastVisit('appt_past')],
      observeHistory: (_owner, limit) => {
        asked.push(limit);
        return of(EcsResult.ok([pastVisit('appt_past')]));
      },
    });
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-lead')).toBe('next');
    expect(
      host.querySelector('[data-testid="account-upcoming"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="account-upcoming-all"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="account-same-again"]'),
    ).not.toBeNull();
    expect(asked).toEqual([10]);
  });

  it('renders up to three follow-up upcoming visits as list rows beneath the featured lead card', async () => {
    const v1 = appointment('Europe/Sofia', {
      id: 'appt_1',
      startMinute: 600,
      localDate: '2030-01-01',
    });
    const v2 = appointment('Europe/Sofia', {
      id: 'appt_2',
      startMinute: 600,
      localDate: '2030-01-02',
    });
    const v3 = appointment('Europe/Sofia', {
      id: 'appt_3',
      startMinute: 600,
      localDate: '2030-01-03',
    });
    const v4 = appointment('Europe/Sofia', {
      id: 'appt_4',
      startMinute: 600,
      localDate: '2030-01-04',
    });
    const v5 = appointment('Europe/Sofia', {
      id: 'appt_5',
      startMinute: 600,
      localDate: '2030-01-05',
    });
    const fixture = await configure(ready(), [v3, v1, v5, v2, v4]);
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    const more = host.querySelectorAll(
      '[data-testid="account-upcoming-more"] lib-visit-row',
    );
    expect(more.length).toBe(3);
  });
});
