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
  CUSTOMER_PORTS,
  DEFAULT_LOCATION_PORTS,
  FLAGS_PORTS,
  GATEWAY_PORTS,
  INBOX_PORTS,
  INVITED_FRIENDS_PORTS,
  LOCATION_LOAD_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  MEDIA_RESOLVE_PORTS,
  STREAK_DEFINITION_PORTS,
  TEAM_BARBER_PORTS,
} from '@creativo/infrastructure/ports';
import { ShopZoneService } from '@creativo/features/shop-time';
import type { AppointmentReadPorts } from '@creativo/domains/scheduling/ports';
import type { FindAvatar } from '@creativo/domains/contracts/ports';
import type { LoadLocation } from '@creativo/domains/catalog/ports';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { Barber } from '@creativo/domains/team/entities';
import type { User } from '@creativo/domains/identity/entities';
import { BirthDate } from '@creativo/domains/foundation/components';
import {
  BookingLifecycle,
  CancellationReason,
  CancellationReasonSet,
  Seat,
  SeatLabel,
  SeatOccupant,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import { FlagName } from '@creativo/domains/contracts/components';
import type { Principal } from '@creativo/domains/identity/components';
import {
  AppointmentId,
  BarberId,
  CustomerId,
  LocalDate,
  LocationId,
  MediaRefId,
  ServiceId,
  ServiceVariantId,
  Result as EcsResult,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { PointsAwardSystem } from '@creativo/domains/loyalty/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  FIXTURE_NOW_UTC_MS,
  memoryAvatarPorts,
  memoryClockPorts,
  memoryFlagsPorts,
  memoryMediaResolvePorts,
  minute,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  FIXTURE_TERMS,
  appointmentFixture,
  barberFixture,
  locationFixture,
  seatFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  type LoyaltyWorld,
  loyaltyAccountFixtures,
  loyaltyCatalogFixture,
  memoryInvitedFriendsPorts,
  memoryLoyaltyAccountReadPorts,
  memoryLoyaltyWorld,
  memoryStreakDefinitionPorts,
  memoryStreakWorld,
} from '@creativo/domains/loyalty/testing';
import {
  customerFixture,
  memoryAuthSessionPorts,
  memoryCustomerPorts,
  principalFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  memoryAppointmentReadPorts,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import {
  memoryCatalogReadPorts,
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { memoryInboxPorts } from '@creativo/domains/notifications/testing';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import { AccountStateService } from '@creativo/features/session';
import { SessionIdentityService } from '@creativo/features/shell';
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
        '../../../../../infrastructure/i18n/src/assets/i18n/bg.json',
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
    // by, the Loyalty links and the app's own error words.
    const catalogue = bgCatalogue();
    const account = catalogue['account'] as Translation;
    return of({
      errors: catalogue['errors'],
      account: {
        upcoming: {
          title: 'Предстоящ час',
          failed: 'Предстоящият час не се зареди.',
        },
        sameAgain: account['sameAgain'],
        loyalty: account['loyalty'],
        rhythm: account['rhythm'],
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
    /** The client's own loyalty, unbound unless a spec names it. */
    readonly loyalty?: LoyaltyWorld;
    /** The switches that are on — every other is off. */
    readonly flags?: readonly FlagName[];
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
      { provide: FLAGS_PORTS, useValue: memoryFlagsPorts(options.flags ?? []) },
      { provide: GATEWAY_PORTS, useValue: scriptedGatewayPorts() },
      {
        provide: INVITED_FRIENDS_PORTS,
        useValue: memoryInvitedFriendsPorts(new Map()),
      },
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
      ...(options.loyalty === undefined
        ? []
        : [
            {
              provide: CUSTOMER_PORTS,
              useValue: memoryCustomerPorts([
                customerFixture({
                  id: loyaltyAccountFixtures.georgi.customerId,
                  userId: PRINCIPAL.userId,
                }),
              ]),
            },
            {
              provide: LOYALTY_ACCOUNT_READ_PORTS,
              useValue: memoryLoyaltyAccountReadPorts(options.loyalty),
            },
            {
              provide: STREAK_DEFINITION_PORTS,
              useValue: memoryStreakDefinitionPorts(
                memoryStreakWorld({ heads: loyaltyCatalogFixture().streaks }),
              ),
            },
          ]),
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
          // No photo unless a spec says so — keeps the completion row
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
    expectBookNow(host);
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

    const upcoming = host.querySelector('[data-testid="account-upcoming"]');
    expect(upcoming?.getAttribute('data-state')).toBe('empty');
    expect(host.getAttribute('data-upcoming')).toBe('empty');
    // Nothing to book again: «Запази час» is the page's primary
    // action, and the only way to book on screen.
    expectBookNow(host);
  });

  it('keeps the completion ring decorative — the progress line says it in words', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [],
    );
    fixture.detectChanges();
    await fixture.whenStable();
    // The row waits for the avatar existence answer (a microtask).
    await Promise.resolve();
    fixture.detectChanges();

    const ring = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="finish-profile"] ui-progress-ring',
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
    expectBookNow(host);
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
    expectBookNow(host);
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
    // Nothing to book again: «Запази час» is the page's primary
    // action, and the only way to book on screen.
    expectBookNow(host);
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

  it('says on the host whether the profile is complete, with the row gone once it is', async () => {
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
    expect(host.querySelector('[data-testid="finish-profile"]')).toBeNull();
  });

  it('asks to finish the profile in ONE quiet row, the page’s last: how far along, and the way to the first step still open (2026-12-22)', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [],
    );
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    const row = host.querySelector('[data-testid="finish-profile"]');
    // The whole row is the link, with the house hover and press.
    expect(row?.tagName).toBe('A');
    expect(row?.hasAttribute('data-interactive')).toBe(true);
    expect(row?.getAttribute('href')).toBe(
      '/onboarding?phase=personalize&step=birthday',
    );
    // Name and phone are in from registration: two of the four.
    const ring = row?.querySelector<HTMLElement>('ui-progress-ring');
    expect(ring?.style.getPropertyValue('--ui-progress-ring-value')).toBe(
      '0.5',
    );
    expect(row?.textContent).toContain('account.completion.progress');
    expect(row?.querySelectorAll('[uiname="nav.disclosure"]').length).toBe(1);
    // No checklist under it, and nothing after it.
    expect(row?.querySelector('a, button, [role="list"]')).toBeNull();
    expect(
      row?.closest('cr-finish-profile-row')?.nextElementSibling,
    ).toBeNull();
  });

  it('keeps the brand and inbox in a sticky toolbar without repeating the tab destinations', async () => {
    const fixture = await configure(
      accountStateStub({ accountLoading: false, account: user() }),
      [],
    );
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelectorAll('h1')).toHaveLength(1);
    expect(
      host.querySelector('ui-toolbar[data-sticky] h1 ui-logo'),
    ).not.toBeNull();
    expect(
      host
        .querySelector('[data-testid="account-notifications"]')
        ?.getAttribute('href'),
    ).toBe('/account/notifications');
    expect(host.querySelector('cr-site-header')).toBeNull();
    // «Часове» and «Профил» are tabs, so no tile on the page opens them.
    expect(host.querySelector('[data-testid="account-tiles"]')).toBeNull();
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
    expect(host.querySelector('[data-testid="finish-profile"]')).not.toBeNull();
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

  it('follows the shared lookup — a photo uploaded this session finishes the profile once the lookup re-runs', async () => {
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
    // The birthday is in, so the row resumes at the photo.
    expect(
      host
        .querySelector('[data-testid="finish-profile"]')
        ?.getAttribute('href'),
    ).toContain('step=avatar');

    // What an upload does (the profile screen's store; onboarding's
    // avatar step): re-run the ONE lookup, and every reader follows.
    TestBed.inject(SessionIdentityService).refreshAvatar();
    await settle(fixture);

    expect(host.getAttribute('data-completion')).toBe('complete');
    expect(host.querySelector('[data-testid="finish-profile"]')).toBeNull();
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
  more: readonly Seat[] = [],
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
    seats: [seat, ...more],
    barberIds: [seat.barberId],
    busyKeys: [BusyKey.of(seat.barberId, day)],
    lifecycle,
  });
}

/** Without a visit or a repeat, the client can book even while reads settle. */
function expectBookNow(host: HTMLElement): void {
  const links = host.querySelectorAll<HTMLAnchorElement>('a[href="/book"]');
  expect(links).toHaveLength(1);
  const book = links.item(0);
  expect(book.dataset['testid']).toBe('account-book');
  expect(book.hasAttribute('uiButton')).toBe(true);
  expect(book.hasAttribute('uiPrimaryAction')).toBe(true);
  expect(book.getAttribute('data-button-style')).toBe('borderedProminent');
  expect(host.querySelector('[data-testid="account-book-else"]')).toBeNull();
  expect(
    host.querySelector('[data-testid="account-same-again-book"]'),
  ).toBeNull();
}

/** A fresh booking is a single list row after the visit and repeat cards. */
function expectBookElse(host: HTMLElement): void {
  const links = host.querySelectorAll<HTMLAnchorElement>('a[href="/book"]');
  expect(links).toHaveLength(1);
  const row = links.item(0);
  expect(row.dataset['testid']).toBe('account-book-else');
  expect(row.hasAttribute('uiListRow')).toBe(true);
  expect(row.hasAttribute('uiPrimaryAction')).toBe(false);
  expect(row.textContent).toContain('account.book.else');
  expect(row.textContent).toContain('account.book.elseHint');
  expect(host.querySelector('[data-testid="account-book"]')).toBeNull();
  const cards = host.querySelectorAll(
    '[data-testid="account-upcoming-section"], [data-testid="account-same-again"]',
  );
  expect(cards.length).toBeGreaterThan(0);
  for (const card of cards) {
    expect(
      card.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  }
}

function textsOf(root: Element | null | undefined, testId: string): string[] {
  return [...(root?.querySelectorAll(`[data-testid="${testId}"]`) ?? [])].map(
    (element) => element.textContent?.trim() ?? '',
  );
}

describe('ClientAccount — «Запази пак», the last visit offered again (owner ruling Q6)', () => {
  const ready = () =>
    accountStateStub({ accountLoading: false, account: user() });

  it('leads with the last visit the person had: when it was, the cut, the barber, and the way to book it again', async () => {
    const fixture = await configure(ready(), [], {
      history: [pastVisit('appt_past')],
    });
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-upcoming')).toBe('empty');
    expect(host.getAttribute('data-lead')).toBe('same-again');
    const card = host.querySelector<HTMLElement>(
      '[data-testid="account-same-again"]',
    );
    expect(card).not.toBeNull();
    // The day is said as the LAST VISIT, never a bare date that could
    // read as the one being booked.
    expect(
      card
        ?.querySelector('[data-testid="account-same-again-when"]')
        ?.textContent?.trim(),
    ).toBe('Последно посещение: 20 септември');
    expect(
      card?.querySelectorAll('[data-testid="account-same-again-person"]'),
    ).toHaveLength(1);
    expect(textsOf(card, 'account-same-again-service')).toEqual([
      'Класическо подстригване',
    ]);
    // One person: no «за кого», just the barber — once, by a small face
    // (his monogram while he has no photo) beside his name.
    expect(textsOf(card, 'account-same-again-for')).toEqual([]);
    expect(textsOf(card, 'account-same-again-who')).toEqual(['с Иван']);
    expect(
      card?.querySelector(
        '[data-testid="account-same-again-barber"] ui-avatar',
      ),
    ).not.toBeNull();
    // The service's own picture leads its line: its placeholder while it
    // has none.
    expect(
      card?.querySelector('[data-testid="account-same-again-cover"]'),
    ).not.toBeNull();
    expect(card?.querySelector('img')).toBeNull();
    // The repeat button is the card's primary action.
    const book = card?.querySelector<HTMLAnchorElement>(
      '[data-testid="account-same-again-book"]',
    );
    expect(book?.tagName.toLowerCase()).toBe('a');
    expect(book?.hasAttribute('uiButton')).toBe(true);
    expect(book?.hasAttribute('uiPrimaryAction')).toBe(true);
    expect(book?.getAttribute('data-button-style')).toBe('borderedProminent');
    expect(book?.textContent?.trim()).toBe('Запази пак');
    expect(book?.getAttribute('href')).toBe('/book?repeat=appt_past');
    expect(card?.closest('a')).toBeNull();
    // Nothing changed, so no notice.
    expect(
      card?.querySelector('[data-testid="account-same-again-notice"]'),
    ).toBeNull();
    // The waiting card has gone: the slot is filled once.
    expect(host.querySelector('[data-testid="account-upcoming"]')).toBeNull();
    expectBookElse(host);
  });

  it('draws the barber’s face when he has a photo, resolved once', async () => {
    const fixture = await configure(ready(), [], {
      history: [pastVisit('appt_past')],
      catalog: {
        services: [serviceFixture()],
        barbers: [
          barberFixture({
            avatarMediaId: MediaRefId.of('face-ivan'),
            avatarMediaPath: 'barbers/ivan.jpg',
            avatarMediaWidth: 400,
            avatarMediaHeight: 400,
          }),
        ],
        locations: [locationFixture()],
      },
    });
    await settle(fixture);

    const card = fixture.nativeElement.querySelector(
      '[data-testid="account-same-again"]',
    );
    expect(
      card
        ?.querySelector('[data-testid="account-same-again-barber"] img')
        ?.getAttribute('src'),
    ).toBe('https://media.test/barbers/ivan.jpg');
  });

  it('draws the service’s cover beside the words, resolved once', async () => {
    const fixture = await configure(ready(), [], {
      history: [pastVisit('appt_past')],
      catalog: {
        services: [
          serviceFixture({
            coverMediaId: MediaRefId.of('cover-cut'),
            coverMediaPath: 'services/cut.jpg',
            coverMediaWidth: 800,
            coverMediaHeight: 800,
          }),
        ],
        barbers: [barberFixture()],
        locations: [locationFixture()],
      },
    });
    await settle(fixture);

    const card = fixture.nativeElement.querySelector(
      '[data-testid="account-same-again"]',
    );
    expect(
      card
        ?.querySelector('[data-testid="account-same-again-cover"] img')
        ?.getAttribute('src'),
    ).toBe('https://media.test/services/cut.jpg');
  });

  it('gives two distinct services two pictures, never one for both', async () => {
    const kids = ServiceId.of('svc-kids');
    const pictured = (id: ServiceId, path: string, bg: string) =>
      serviceFixture({
        id,
        name: { bg, en: bg },
        coverMediaId: MediaRefId.of(`cover-${path}`),
        coverMediaPath: `services/${path}.jpg`,
        coverMediaWidth: 800,
        coverMediaHeight: 800,
      });
    const fixture = await configure(ready(), [], {
      history: [
        pastVisit('appt_past', undefined, seatFixture(), [
          seatFixture({ serviceId: kids, startMinutes: minute(690) }),
        ]),
      ],
      catalog: {
        services: [
          pictured(serviceFixture().id, 'cut', 'Класическо подстригване'),
          pictured(kids, 'kids', 'Детско подстригване'),
        ],
        barbers: [barberFixture()],
        locations: [locationFixture()],
      },
    });
    await settle(fixture);

    const card = fixture.nativeElement.querySelector(
      '[data-testid="account-same-again"]',
    );
    expect(textsOf(card, 'account-same-again-service')).toEqual([
      'Класическо подстригване',
      'Детско подстригване',
    ]);
    expect(
      [
        ...(card?.querySelectorAll(
          '[data-testid="account-same-again-cover"] img',
        ) ?? []),
      ].map((img) => img.getAttribute('src')),
    ).toEqual([
      'https://media.test/services/cut.jpg',
      'https://media.test/services/kids.jpg',
    ]);
  });

  it('names the variant chosen within the service, beside it', async () => {
    const long = ServiceVariantId.of('var-long');
    const fixture = await configure(ready(), [], {
      history: [
        pastVisit('appt_past', undefined, seatFixture({ variantId: long })),
      ],
      catalog: {
        services: [
          serviceFixture({
            variants: [
              {
                variantId: long,
                variantIcon: null,
                name: { bg: 'Дълга коса', en: 'Long hair' },
                ...FIXTURE_TERMS,
              },
            ],
          }),
        ],
        barbers: [barberFixture()],
        locations: [locationFixture()],
      },
    });
    await settle(fixture);

    const card = fixture.nativeElement.querySelector(
      '[data-testid="account-same-again"]',
    );
    expect(textsOf(card, 'account-same-again-service')).toEqual([
      'Класическо подстригване',
    ]);
    expect(textsOf(card, 'account-same-again-variant')).toEqual(['Дълга коса']);
  });

  it('a party with one barber: each person named, the barber said once', async () => {
    const mine = seatFixture({
      occupant: SeatOccupant.account(
        PRINCIPAL.userId,
        CustomerId.of('cus_jane'),
        SubjectRelationship.Self,
      ),
    });
    const martin = seatFixture({
      occupant: SeatOccupant.anonymous(SeatLabel.of('Мартин')),
      startMinutes: minute(690),
    });
    const fixture = await configure(ready(), [], {
      history: [pastVisit('appt_past', undefined, mine, [martin])],
    });
    await settle(fixture);

    const card = fixture.nativeElement.querySelector(
      '[data-testid="account-same-again"]',
    );
    expect(
      card.querySelectorAll(
        '[data-testid="account-same-again-person"] ui-avatar[aria-hidden="true"]',
      ),
    ).toHaveLength(2);
    expect(textsOf(card, 'account-same-again-for')).toEqual([
      'За теб',
      'За Мартин',
    ]);
    expect(textsOf(card, 'account-same-again-who')).toEqual(['с Иван']);
  });

  it('says so in a warning notice when the barber no longer takes online bookings — by name, read by id', async () => {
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

    const card = fixture.nativeElement.querySelector(
      '[data-testid="account-same-again"]',
    );
    const notice = card?.querySelector(
      '[data-testid="account-same-again-notice"]',
    );
    expect(notice?.getAttribute('data-tone')).toBe('warning');
    expect(notice?.querySelector('[uiNoticeTitle]')?.textContent?.trim()).toBe(
      'Какво ще е различно',
    );
    expect(textsOf(card, 'account-same-again-note')).toEqual([
      'Иван вече не приема онлайн часове, затова ще избереш час при друг бръснар.',
    ]);
    // The row says what will be booked: the barber left open.
    expect(textsOf(card, 'account-same-again-who')).toEqual([
      'с първия свободен бръснар',
    ]);
  });

  it('books again from a visit still ahead, said as the upcoming one', async () => {
    // The person's own visit (the history reads by owner), still ahead.
    const ahead: Appointment = {
      ...appointment('Europe/Sofia', { id: 'appt_ahead', startMinute: 600 }),
      ownerUserId: PRINCIPAL.userId,
    };
    const fixture = await configure(ready(), [ahead], {
      history: [ahead, pastVisit('appt_past')],
    });
    await settle(fixture);

    const card = fixture.nativeElement.querySelector(
      '[data-testid="account-same-again"]',
    );
    expect(textsOf(card, 'account-same-again-when')[0]).toMatch(
      /^Предстоящ час: 1 януари 2030/,
    );
    expect(
      card
        ?.querySelector('[data-testid="account-same-again-book"]')
        ?.getAttribute('href'),
    ).toBe('/book?repeat=appt_ahead');
    expect(card?.tagName).toBe('UI-CARD');
    expect(
      card?.closest('[data-testid="account-upcoming-section"]'),
    ).toBeNull();
    expect(
      card
        ?.querySelector('[data-testid="account-same-again-book"]')
        ?.getAttribute('data-button-style'),
    ).toBe('borderedProminent');
    expectBookElse(fixture.nativeElement);
  });

  it('offers the fresh booking row below an upcoming visit even when there is nothing to copy', async () => {
    const fixture = await configure(ready(), [
      appointment('Europe/Sofia', { id: 'appt_next', startMinute: 600 }),
    ]);
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-lead')).toBe('next');
    expect(host.querySelector('[data-testid="account-same-again"]')).toBeNull();
    expectBookElse(host);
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
    // Nothing to book again: «Запази час» is the page's primary
    // action, and the only way to book on screen.
    expectBookNow(host);
  });

  it('tells an account that has booked nothing yet so, «Запази час» its primary action', async () => {
    const fixture = await configure(ready(), []);
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    const waiting = host.querySelector('[data-testid="account-upcoming"]');
    expect(waiting?.getAttribute('data-state')).toBe('empty');
    expect(waiting?.textContent).toContain('account.upcoming.none');
    // Nothing to book again: «Запази час» is the page's primary
    // action, and the only way to book on screen.
    expectBookNow(host);
  });

  it('holds the skeleton, never the empty state, while the history has not answered', async () => {
    const fixture = await configure(ready(), [], {
      observeHistory: () => NEVER,
    });
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    expect(host.getAttribute('data-lead')).toBe('loading');
    expectBookNow(host);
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
    const cards = host.querySelectorAll(
      'ui-card[data-testid="account-upcoming-section"], ui-card[data-testid="account-same-again"]',
    );
    expect([...cards].map((card) => card.getAttribute('data-testid'))).toEqual([
      'account-upcoming-section',
      'account-same-again',
    ]);
    expect(
      cards.item(1).querySelector('a[uiPrimaryAction]')?.getAttribute('href'),
    ).toBe('/book?repeat=appt_past');
    expectBookElse(host);
    expect(asked).toEqual([10]);
  });

  it('invites a friend only where the shop offers referrals: the invitations and the points, both', async () => {
    const drawn = async (flags: readonly FlagName[]) => {
      const fixture = await configure(ready(), [], { flags });
      await settle(fixture);
      const host: HTMLElement = fixture.nativeElement;
      const card = host.querySelector('[data-testid="client-referral"]');
      TestBed.resetTestingModule();
      return card !== null;
    };
    expect(await drawn([])).toBe(false);
    expect(await drawn([FlagName.LoyaltyPoints])).toBe(false);
    expect(await drawn([FlagName.ReferralsInvitations])).toBe(false);
    expect(
      await drawn([FlagName.ReferralsInvitations, FlagName.LoyaltyPoints]),
    ).toBe(true);
  });

  it('groups the closest visit and three ordered follow-ups, each with a photo and a way to open it', async () => {
    const visit = (day: number) =>
      appointment('Europe/Sofia', {
        id: `appt_${day}`,
        startMinute: 600,
        localDate: `2030-01-0${day}`,
      });
    const fixture = await configure(ready(), [3, 1, 5, 2, 4].map(visit), {
      catalog: {
        services: [serviceFixture()],
        barbers: [
          barberFixture({
            avatarMediaId: MediaRefId.of('face-ivan'),
            avatarMediaPath: 'barbers/ivan.jpg',
            avatarMediaWidth: 400,
            avatarMediaHeight: 400,
          }),
        ],
        locations: [locationFixture()],
      },
    });
    await settle(fixture);

    const host: HTMLElement = fixture.nativeElement;
    const group = host.querySelector(
      'ui-card[data-testid="account-upcoming-section"]',
    );
    expect(group?.querySelectorAll('lib-visit-card')).toHaveLength(1);
    expect(
      group
        ?.querySelector('[data-testid="account-upcoming-all"]')
        ?.getAttribute('href'),
    ).toBe('/account/appointments');
    expectBookElse(host);

    const followups = () =>
      group?.querySelectorAll<HTMLButtonElement>(
        '[data-testid="account-upcoming-more"] lib-visit-row button[data-appointment-id]',
      ) ?? [];
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(followups()).toHaveLength(3);
    });
    const rows = [...followups()];
    expect(rows.map((row) => row.dataset['appointmentId'])).toEqual([
      'appt_2',
      'appt_3',
      'appt_4',
    ]);
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    const lead = group?.querySelector<HTMLButtonElement>(
      '[data-testid="account-upcoming"]',
    );
    for (const [index, control] of [lead, ...rows].entries()) {
      expect(control?.querySelectorAll('ui-avatar')).toHaveLength(1);
      expect(control?.querySelector('ui-avatar img')?.getAttribute('src')).toBe(
        'https://media.test/barbers/ivan.jpg',
      );
      control?.click();
      expect(navigate).toHaveBeenNthCalledWith(
        index + 1,
        ['/account/appointments'],
        {
          queryParams: { visit: `appt_${index + 1}` },
        },
      );
    }
    expect(navigate).toHaveBeenCalledTimes(4);
  });
});

describe('the Home rhythm shortcut (`loyalty.selfView`)', () => {
  async function home(loyalty: LoyaltyWorld, enabled = true) {
    const state = accountStateStub({ accountLoading: false, account: user() });
    const fixture = await configure(state, [], {
      loyalty,
      flags: enabled ? [FlagName.LoyaltySelfView] : [],
    });
    const definitions = TestBed.inject(STREAK_DEFINITION_PORTS);
    const observeHead = vi.spyOn(definitions, 'observeStreakDefinitionHead');
    const listVersions = vi.spyOn(definitions, 'listStreakDefinitionVersions');
    await settle(fixture);
    const host: HTMLElement = fixture.nativeElement;
    return { fixture, host, observeHead, listVersions };
  }

  it('shows the saved count once and labels the shortcut with its Loyalty destination', async () => {
    const { georgi } = loyaltyAccountFixtures;
    const world = memoryLoyaltyWorld([georgi]);
    const { fixture, host, observeHead, listVersions } = await home(world);
    // Achievements is a page inside Loyalty, which the streak already opens.
    expect(
      [...host.querySelectorAll('[data-testid="account-bar"] a')].map((a) =>
        a.getAttribute('href'),
      ),
    ).toEqual(['/account/loyalty', '/account/notifications']);
    expect(
      host
        .querySelector('[data-testid="account-loyalty"]')
        ?.getAttribute('href'),
    ).toBe('/account/loyalty');
    const shortcut = host.querySelector<HTMLAnchorElement>(
      '[data-testid="account-bar"] a[data-testid="account-rhythm"]',
    );
    expect(
      host.querySelectorAll('[data-testid="account-rhythm"]'),
    ).toHaveLength(1);
    expect(shortcut?.textContent?.trim()).toBe('24');
    expect(shortcut?.getAttribute('href')).toBe('/account/loyalty');
    expect(shortcut?.getAttribute('aria-label')).toBe(
      'Твоят ритъм · 24 посещения',
    );
    expect(shortcut?.getAttribute('aria-description')).toBe('Лоялност');
    expect(shortcut?.hasAttribute('aria-haspopup')).toBe(false);
    expect(await fixture.getDeferBlocks()).toHaveLength(0);
    expect(observeHead).not.toHaveBeenCalled();
    expect(listVersions).not.toHaveBeenCalled();
    expect(world.calls).toEqual([
      { port: 'loadLoyaltyAccount', customerId: georgi.customerId },
    ]);
  });

  it('gives the accent to a live streak alone', async () => {
    const { georgi } = loyaltyAccountFixtures;
    const symbolAt = async (current: number) => {
      TestBed.resetTestingModule();
      const { host } = await home(
        memoryLoyaltyWorld([
          {
            ...georgi,
            account: {
              ...georgi.account,
              streaks: georgi.account.streaks.map((streak) => ({
                ...streak,
                current,
              })),
            },
          },
        ]),
      );
      const icon = host.querySelector('[data-testid="account-rhythm"] ui-icon');
      return [
        icon?.getAttribute('data-name'),
        icon?.getAttribute('data-foreground-style'),
      ];
    };
    expect(await symbolAt(24)).toEqual(['loyalty.rhythm.active', 'accent']);
    expect(await symbolAt(0)).toEqual(['loyalty.category.rhythm', null]);
  });

  it('opens Loyalty with Home as the return destination without loading a guide on Home', async () => {
    const world = memoryLoyaltyWorld([loyaltyAccountFixtures.georgi]);
    const { fixture, host, observeHead, listVersions } = await home(world);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    host
      .querySelector<HTMLAnchorElement>('[data-testid="account-rhythm"]')
      ?.click();
    await settle(fixture);

    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate.mock.calls[0]?.[0].toString()).toBe('/account/loyalty');
    expect(navigate.mock.calls[0]?.[1]?.state).toEqual({ from: '/account' });
    expect(
      document.querySelector('[data-testid="client-rhythm-details"]'),
    ).toBeNull();
    expect(world.calls).toHaveLength(1);
    expect(observeHead).not.toHaveBeenCalled();
    expect(listVersions).not.toHaveBeenCalled();
  });

  it('keeps the Loyalty entry without a shortcut when the client has no loyalty account', async () => {
    const world = memoryLoyaltyWorld();
    const { host, observeHead } = await home(world);
    expect(world.calls).toHaveLength(1);
    expect(
      host
        .querySelector('[data-testid="account-loyalty"]')
        ?.getAttribute('href'),
    ).toBe('/account/loyalty');
    expect(host.querySelector('[data-testid="account-rhythm"]')).toBeNull();
    expect(observeHead).not.toHaveBeenCalled();
  });

  it('skips the shortcut and guide for a client with referral points alone', async () => {
    const { georgi } = loyaltyAccountFixtures;
    // As `trackReferrals` opens it: a balance, and no visit behind it.
    const account = {
      ...PointsAwardSystem.open(
        georgi.customerId,
        loyaltyCatalogFixture().tiers,
        FIXTURE_NOW_UTC_MS,
      ),
      balance: 30,
      lifetimeEarned: 30,
    };
    const world = memoryLoyaltyWorld([{ ...georgi, account }]);
    const { fixture, host, observeHead } = await home(world);
    expect(world.calls).toHaveLength(1);
    expect(host.getAttribute('data-state')).toBe('ready');
    expect(
      host.querySelector('[data-testid="account-loyalty"]'),
    ).not.toBeNull();
    expect(host.querySelector('[data-testid="account-rhythm"]')).toBeNull();
    expect(observeHead).not.toHaveBeenCalled();
    expect(await fixture.getDeferBlocks()).toHaveLength(0);
  });

  it('reads nothing and draws nothing where it is off', async () => {
    const world = memoryLoyaltyWorld([loyaltyAccountFixtures.georgi]);
    const { host, observeHead, listVersions } = await home(world, false);
    expect(world.calls).toEqual([]);
    expect(observeHead).not.toHaveBeenCalled();
    expect(listVersions).not.toHaveBeenCalled();
    expect(host.querySelector('[data-testid="account-rhythm"]')).toBeNull();
    expect(host.querySelector('[data-testid="account-loyalty"]')).toBeNull();
  });
});
