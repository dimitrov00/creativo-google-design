import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EnvironmentProviders, Injectable, signal } from '@angular/core';
import {
  TRANSLOCO_LOADER,
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { SHEET_STAGED } from '@creativo/ui/layout-and-organization';
import { NEVER, Observable, Subject, of } from 'rxjs';
import {
  APPOINTMENT_READ_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  FLAGS_PORTS,
  DEFAULT_LOCATION_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  REBOOK_TRIAL_CALL_PORTS,
  FEEDBACK_CALL_PORTS,
  INBOX_PORTS,
  LOCATION_LOAD_PORTS,
  MEDIA_RESOLVE_PORTS,
  SCHEDULING_READ_PORTS,
  WAITLIST_READ_PORTS,
} from '@creativo/infrastructure/ports';
import type {
  AppointmentReadPorts,
  WaitlistReadPorts,
} from '@creativo/domains/scheduling/ports';
import { Callables } from '@creativo/domains/contracts/ports';
import type { Appointment } from '@creativo/domains/booking/entities';
import { MoveSystem } from '@creativo/domains/booking/systems';
import type { Barber } from '@creativo/domains/team/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import {
  type BookingCall,
  BookingLifecycle,
  CancellationReason,
  CancellationReasonSet,
  Seat,
  SeatOccupant,
  SeatSubject,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import { type Principal, Role } from '@creativo/domains/identity/components';
import { E164 } from '@creativo/domains/foundation/components';
import {
  type WaitlistCall,
  WaitlistLifecycle,
} from '@creativo/domains/waitlist/components';
import {
  AppointmentId,
  BarberId,
  CartLineId,
  ClientOperationId,
  CustomerId,
  LocationId,
  Result,
  SeatId,
  SeatKeyText,
  ServiceId,
  UserId,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { CancellationRefusalCode } from '@creativo/domains/booking/errors';
import {
  PipelineError,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { LoadState } from '@creativo/shared/view-state';
import {
  FIXTURE_TIME_ZONE,
  minute,
  endMinute,
  hourCount,
  localDate,
  memoryIdPorts,
  memoryMediaResolvePorts,
  pinnedNowUtcMs,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  appointmentFixture,
  barberFixture,
  locationFixture,
  seatFixture,
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import {
  memoryAppointmentReadPorts,
  memoryWaitlistReadPorts,
  memorySchedulingReadPorts,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import {
  memoryCatalogReadPorts,
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { memoryInboxPorts } from '@creativo/domains/notifications/testing';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import { principalFixture } from '@creativo/domains/identity/testing';
import { AccountStateService } from '@creativo/features/session';
import { visitSectionLabel } from '@creativo/features/visit-browser';
import { ClientAppointments } from './client-appointments';

/** The signed-in client — an onboarded account. */
const PRINCIPAL = principalFixture.client(UserId.of('user_1'));

/*
 * Every clock is pinned (`pinnedNowUtcMs`): 2026-09-28 09:00 at the shop,
 * the default location's zone being the fixture's. These are the wall
 * times the specs measure against it.
 */

/** Two hours after the pinned now — inside the 24 h free window. */
const SOON = '2026-09-28T11:00:00';

/** The pinned now's month — the calendar's anchor. */
const THIS_MONTH = '2026-09';

/** Two years (730 days) before the pinned today, at noon. */
const LONG_AGO = '2024-09-28T12:00:00';

/** The cancel callable's answer to a cancel it took. */
function cancelled(
  input: BookingCall.Cancel,
): Result<BookingCall.Committed, PipelineError> {
  return Result.ok({ appointmentId: input.appointmentId });
}

/** The callable's refusal as the wire carries it, classified the one way. */
function refused(status: string, details?: unknown): PipelineError {
  return PipelineError.fromWire(status, details);
}

/** The server's refusal of a cancel whose free window closed meanwhile (24 h). */
function closedWindow(): Result<BookingCall.Committed, PipelineError> {
  return Result.err(
    refused('failed-precondition', {
      errorCode: CancellationRefusalCode.WindowClosed,
      windowHours: 24,
    }),
  );
}

/** An account seat's occupant: the uid and the client record beside it (D29). */
function accountSeat(
  uid: string,
  relationship: SubjectRelationship,
): SeatOccupant {
  return SeatOccupant.account(
    UserId.of(uid),
    CustomerId.of(`cus_${uid}`),
    relationship,
  );
}

/** The signed-in client's own seat — the default subject of every visit. */
const OWN_SEAT = accountSeat('user_1', SubjectRelationship.Self);

/** When a fixture's lifecycle was entered — any instant; nothing reads it. */
const STAMP = utcMs('2020-01-01T00:00:00.000+00:00');
const CONFIRMED = BookingLifecycle.confirm(STAMP);
const COMPLETED = BookingLifecycle.complete(STAMP);
const NO_SHOW = BookingLifecycle.noShow(STAMP);
function cancelledLifecycle(
  reason: CancellationReason = CancellationReason.Unspecified,
): BookingLifecycle {
  return BookingLifecycle.cancel(STAMP, CancellationReasonSet.of([reason]));
}

/**
 * A one-seat visit of the fixture service with the fixture barber at the
 * shop's wall time `wallStart` — `YYYY-MM-DDTHH:MM:SS` on the shop's clock,
 * or an instant with its offset — 30 minutes, 15,00 €.
 */
function appointment(
  id: string,
  wallStart: string,
  lifecycle: BookingLifecycle = CONFIRMED,
  subject: SeatOccupant = OWN_SEAT,
): Appointment {
  const start = ZonedTimeSystem.toLocal(
    unwrapOk(ZonedTimeSystem.parseIsoIn(wallStart, FIXTURE_TIME_ZONE)),
    FIXTURE_TIME_ZONE,
  );
  const seat = seatFixture({
    seatId: SeatId.of('seat_1'),
    serviceId: ServiceId.of('service_1'),
    barberId: BarberId.of('barber_1'),
    startMinutes: start.minute,
    terms: Seat.termsOf(termsFixture(1500, 30), termsFixture(1500, 30)),
    occupant: subject,
  });
  return appointmentFixture({
    id: AppointmentId.of(id),
    locationId: LocationId.of('location_1'),
    ownerUserId: UserId.of('user_1'),
    subjectUserIds:
      subject.seatSubject === SeatSubject.Account
        ? [subject.subjectUserId]
        : [],
    barberIds: [seat.barberId],
    busyKeys: [BusyKey.of(seat.barberId, start.localDate)],
    seats: [seat],
    localDate: start.localDate,
    startMinutes: seat.startMinutes,
    endMinutes: Seat.endMinutes(seat),
    utcEpochMs: unwrapOk(
      ZonedTimeSystem.toUtc(
        start.localDate,
        seat.startMinutes,
        FIXTURE_TIME_ZONE,
      ),
    ),
    lifecycle,
  });
}

/**
 * Stand-in copy for the sentences these specs read, one per key the page
 * can choose between, with the `{{reach}}` a sentence sends the client to
 * the shop with; every other key answers as itself.
 */
const COPY: Translation = {
  booking: { reach: { call: 'REACH:call', contact: 'REACH:contact' } },
  // The tile's month word — the one the far fixture visit's tile names.
  visits: { tile: { month: { '6': 'юни' } } },
  appointments: {
    cancel: { windowClosed: 'COPY:window-closed-page {{reach}}' },
    visit: { shopMoves: 'COPY:shop-moves {{reach}}' },
  },
  operation: { reference: 'REF:{{ref}}', referenceCopied: 'REF:copied' },
  errors: {
    BOOKING_CALL_FAILED: 'COPY:gateway-failed',
    BOOKING_CANCEL_POLICY_UNAVAILABLE: 'COPY:policy-unavailable',
    BOOKING_CANCEL_WINDOW_CLOSED:
      'COPY:window-closed {{windowHours}} {{reach}}',
  },
};

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of(COPY);
  }
}

/**
 * The app's own default language (`provideI18n`: `bg`) — the dates below
 * read in Bulgarian. The language is the bootstrap's choice; nothing forces
 * it once a view renders (`LanguageService` decides nothing when built).
 */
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

function accountStateStub(
  principal: Principal.Client | Principal.Staff = PRINCIPAL,
): AccountStateService {
  return {
    principal: signal(principal),
    roles: signal(principal.roles),
    userId: signal(principal.userId),
    account: signal(null),
    accountLoading: signal(false),
    // What `StaffAccessService` waits for (the header's menu asks it).
    accountSettled: signal(true),
  } as unknown as AccountStateService;
}

/**
 * The account's visits as the double stores them — the open bookings and
 * the past ones in one book, each once: its upcoming read answers the live
 * ones, its history the newest of them all.
 */
function appointmentReads(
  upcoming: readonly Appointment[],
  history: readonly Appointment[] = [],
): AppointmentReadPorts {
  const book = [...upcoming];
  for (const visit of history) {
    if (!book.some((entry) => entry.id === visit.id)) book.push(visit);
  }
  return memoryAppointmentReadPorts(book);
}

/** A read that failed for good — a rule denial. */
const DENIED = Result.err(RepositoryError.readFailed('appointments', 'denied'));

/** The visits' shop, as the catalogue lists it — with a number to call. */
function centerShop(): ShopLocation {
  return locationFixture({
    id: LocationId.of('location_1'),
    name: { en: 'Creativo · Center', bg: 'Креативо · Център' },
    address: { en: '1 Vitosha Blvd', bg: 'бул. Витоша 1' },
    phoneE164: E164.of('+359881234567'),
    phoneDisplay: '+359 88 123 4567',
    mapUrl: 'https://maps.example.com/center',
  });
}

/** The service every fixture visit books, as the catalogue names it. */
function fadeService(): Service {
  return serviceFixture({
    id: ServiceId.of('service_1'),
    name: { en: 'Skin fade', bg: 'Фейд' },
    description: { en: 'A skin fade.', bg: 'Фейд до кожата.' },
    ...termsFixture(1500, 30),
    offerings: [],
    locationIds: [],
    sortOrder: 1,
  });
}

/** The barber every fixture visit is cut by. */
function ivan(): Barber {
  return barberFixture({
    id: BarberId.of('barber_1'),
    bio: { en: 'Fades.', bg: 'Фейдове.' },
    yearsExperience: null,
    locationIds: [],
    sortOrder: 1,
  });
}

interface ConfigureExtras {
  readonly timedOffers?: boolean;
  readonly staged?: boolean;
  readonly waitlist?: WaitlistReadPorts;
  readonly leave?: (
    input: WaitlistCall.Cancel,
  ) =>
    | Result<WaitlistCall.Requested, PipelineError>
    | Promise<Result<WaitlistCall.Requested, PipelineError>>;
  /** The catalogue's services and barbers — none by default, see below. */
  readonly services?: readonly Service[];
  readonly barbers?: readonly Barber[];
  /** Replaces the upcoming read (a failure, a read that never answers). */
  readonly observeUpcoming?: AppointmentReadPorts['observeUpcoming'];
  /** Replaces the catalogue's words — a load the spec answers when it says so. */
  readonly translation?: Observable<Translation>;
  /** The person works the book (the shop's tabs, no «Часове» tab). */
  readonly worksTheBook?: boolean;
}

/** How the cancel callable answers one call. */
type CancelBehavior = (
  input: BookingCall.Cancel,
) =>
  | Result<BookingCall.Committed, PipelineError>
  | Promise<Result<BookingCall.Committed, PipelineError>>;

async function configure(
  upcoming: readonly Appointment[],
  cancelBehavior: CancelBehavior = cancelled,
  history: readonly Appointment[] = [],
  /** The shops the catalogue lists — none by default, see below. */
  locations: readonly ShopLocation[] = [],
  extras: ConfigureExtras = {},
): Promise<ComponentFixture<ClientAppointments>> {
  const reads = appointmentReads(upcoming, history);
  await TestBed.configureTestingModule({
    imports: [ClientAppointments],
    errorOnUnknownElements: true,
    errorOnUnknownProperties: true,
    providers: [
      {
        provide: FEEDBACK_CALL_PORTS,
        useValue: {
          visitFeedback: async () =>
            Result.ok({
              rows: [],
              recipient: null,
              leadName: null,
              assigned: false,
              more: false,
            }),
        },
      },
      { provide: SHEET_STAGED, useValue: extras.staged ?? false },
      provideRouter([]),
      ...provideTestI18n(),
      {
        // Who is signed in also decides the back on a phone: which tabs
        // the person has.
        provide: AccountStateService,
        useValue: accountStateStub(
          extras.worksTheBook
            ? principalFixture.staff(PRINCIPAL.userId, [Role.Barber])
            : PRINCIPAL,
        ),
      },
      {
        // The shell menu's notifications row reads the inbox.
        provide: REBOOK_TRIAL_CALL_PORTS,
        useValue: {
          rebookReminder: async () =>
            Result.ok({
              reminderEnabled: false,
              revision: 0,
              offer: false,
              finished: false,
            }),
        },
      },
      {
        provide: INBOX_PORTS,
        useValue: memoryInboxPorts(new Map()),
      },
      {
        provide: APPOINTMENT_READ_PORTS,
        useValue: {
          ...reads,
          observeUpcoming: extras.observeUpcoming ?? reads.observeUpcoming,
        } satisfies AppointmentReadPorts,
      },
      {
        // A row names its service and shows its barber's face — both come
        // from the catalog. An EMPTY catalog is the honest stub here: the
        // row must still render (with its fallback title) when the service
        // it names has since been retired.
        provide: CATALOG_PORTS,
        useValue: memoryCatalogReadPorts({
          services: extras.services ?? [],
          barbers: extras.barbers ?? [],
          locations,
        }),
      },
      { provide: MEDIA_RESOLVE_PORTS, useValue: memoryMediaResolvePorts() },
      {
        provide: FLAGS_PORTS,
        useValue: { flagOn: () => extras.timedOffers ?? true },
      },
      {
        provide: WAITLIST_READ_PORTS,
        useValue: extras.waitlist ?? memoryWaitlistReadPorts([]),
      },
      {
        // Cancellation is the CALLABLE's job; the web never writes an
        // appointment.
        provide: GATEWAY_PORTS,
        useValue: scriptedGatewayPorts({
          [Callables.CancelAppointment]: cancelBehavior,
          [Callables.CancelWaitlist]:
            extras.leave ?? ((input) => Result.ok(input)),
        }),
      },
      {
        // The page reads the policy only (the default 24 h window).
        provide: SCHEDULING_READ_PORTS,
        useValue: memorySchedulingReadPorts(),
      },
      { provide: CLOCK_PORTS, useValue: { nowUtcMs: pinnedNowUtcMs() } },
      // Names each cancel the store sends (WS-4.1).
      { provide: ID_PORTS, useValue: memoryIdPorts('cancel-operation') },
      {
        // "Today" is the default shop's day — the fixture shop, on the
        // fixture zone.
        provide: LOCATION_LOAD_PORTS,
        useValue: memoryLocationLoadPorts(
          memoryProgramsWorld({ locations: [locationFixture()] }),
        ),
      },
      {
        provide: DEFAULT_LOCATION_PORTS,
        useValue: memoryDefaultLocationPorts(),
      },
      ...(extras.translation === undefined
        ? []
        : [
            {
              provide: TRANSLOCO_LOADER,
              useValue: {
                getTranslation: () => extras.translation,
              } as TranslocoLoader,
            },
          ]),
    ],
  }).compileComponents();

  return TestBed.createComponent(ClientAppointments);
}

/** A control's accessible name: its label's title (the glyph shows alone). */
const nameOf = (el: Element | null | undefined) =>
  el?.querySelector('.ui-label__title')?.textContent?.trim() ?? null;

describe('ClientAppointments', () => {
  /** Settle the two live listeners and the first render. */
  async function render(fixture: ComponentFixture<ClientAppointments>) {
    fixture.detectChanges();
    // The default shop's zone — what "today" is read on — answers a turn later.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function click(host: HTMLElement, testId: string): void {
    (
      host.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement
    )?.click();
  }

  describe('waitlist requests', () => {
    const tomorrow = localDate('2026-09-29');
    const later = localDate('2026-10-02');
    const createdAtUtcMs = utcMs('2026-09-25T10:00:00.000+03:00');
    const seatKey = SeatKeyText.of('self');
    const request: WaitlistRequest = {
      id: WaitlistRequestId.of('wl-1'),
      offerLocationId: null,
      offerLocalDate: null,
      offerExpiresAtUtcMs: null,
      offerSeats: [],
      ownerUserId: PRINCIPAL.userId,
      locationId: centerShop().id,
      localDates: [tomorrow, later],
      utcEpochMs: ZonedTimeSystem.startOfLocalDay(tomorrow, FIXTURE_TIME_ZONE),
      createdAtUtcMs,
      cartSeats: [
        {
          seatKey,
          lines: [
            {
              seatKey,
              lineId: CartLineId.of('line-0'),
              serviceId: fadeService().id,
              variantId: null,
              barberId: ivan().id,
              locationId: null,
            },
          ],
        },
      ],
      cartNextSequence: 1,
      flexibleDays: [tomorrow, later].map((day) => ({
        localDate: day,
        windows: [],
      })),
      ...WaitlistLifecycle.open(createdAtUtcMs),
    };

    it('opens a resizable day chooser and replaces it with the selected request', async () => {
      const fixture = await configure(
        [appointment('appt_1', '2026-09-29T11:00:00')],
        cancelled,
        [],
        [centerShop()],
        {
          services: [fadeService()],
          barbers: [ivan()],
          waitlist: memoryWaitlistReadPorts([request]),
        },
      );
      const host = await render(fixture);
      click(host, 'appointments-view-calendar');
      await render(fixture);
      const day = host.querySelector<HTMLButtonElement>(
        '[data-testid="appointments-calendar-day"][data-day-key="2026-09-29"]',
      );
      expect(day).not.toBeNull();
      day?.click();
      await render(fixture);
      const chooser = host.querySelector('#visits-day');
      expect(chooser?.querySelector('ui-sheet-grabber')).toBeTruthy();
      expect(chooser?.querySelectorAll('button[uiListRow]')).toHaveLength(2);
      click(host, 'appointments-day-request');
      await render(fixture);
      expect(host.querySelector('#visits-day')).toBeNull();
      expect(
        host.querySelector('[data-testid="appointments-waitlist-sheet"]'),
      ).not.toBeNull();
    });

    it.each([true, false])(
      'keeps availability and withdrawal when timed offers are %s',
      async (timedOffers) => {
        const read = memoryWaitlistReadPorts([
          {
            ...request,
            waitlistStatus: WaitlistStatus.Matched,
            offerLocationId: centerShop().id,
            offerLocalDate: tomorrow,
            offerExpiresAtUtcMs: utcMs('2026-09-28T09:05:00.000+03:00'),
            offerSeats: [
              {
                lineId: CartLineId.of('line-0'),
                barberId: ivan().id,
                startMinutes: minute(600),
                endMinutes: endMinute(630),
                chairStartMinutes: minute(600),
                chairEndMinutes: endMinute(630),
              },
            ],
          },
        ]);
        let failed = true;
        const fixture = await configure(
          [appointment('appt_1', SOON)],
          cancelled,
          [],
          [centerShop()],
          {
            services: [fadeService()],
            barbers: [ivan()],
            timedOffers,
            waitlist: {
              ...read,
              observeMyWaitlistRequests: (owner) =>
                failed ? of(DENIED) : read.observeMyWaitlistRequests(owner),
            },
          },
        );
        const host = await render(fixture);
        expect(
          host.querySelector('[data-testid="appointment-row"]'),
        ).toBeTruthy();
        expect(
          host.querySelector('[data-testid="appointments-waitlist-retry"]'),
        ).toBeTruthy();
        failed = false;
        click(host, 'appointments-waitlist-retry');
        await render(fixture);
        const row = host.querySelector(
          '[data-testid="appointments-waitlist-row"]',
        );
        expect(
          row?.textContent?.includes('appointments.waitlist.matched'),
        ).toBe(timedOffers);
        click(host, 'appointments-waitlist-row');
        await render(fixture);
        if (!timedOffers) {
          expect(
            host.querySelector('[data-testid="appointments-offer"]'),
          ).toBeNull();
          expect(
            host.querySelector('a[href*="waitlist="]:not([href*="browse=1"])'),
          ).toBeNull();
          expect(host.textContent).toContain('booking.waitlisted.manualHint');
        }
        const links = host.querySelectorAll(
          '[data-testid="appointments-waitlist-check"]',
        );
        expect(links).toHaveLength(2);
        expect(links[0]?.getAttribute('href')).toContain(
          'waitlist=wl-1&day=2026-09-29',
        );
        expect(links[1]?.getAttribute('href')).toContain(
          'waitlist=wl-1&day=2026-10-02',
        );
        click(host, 'appointments-waitlist-leave');
        await render(fixture);
        click(host, 'appointments-waitlist-keep');
        await render(fixture);
        expect(
          host.querySelectorAll('[data-testid="appointments-waitlist-check"]'),
        ).toHaveLength(2);
        expect(
          host.querySelector('[data-testid="appointment-row"]'),
        ).toBeTruthy();
      },
    );

    it('guards repeated confirmations, offers a retry and only removes the chosen request', async () => {
      const calls: WaitlistCall.Cancel[] = [];
      const second = { ...request, id: WaitlistRequestId.of('wl-2') };
      const fixture = await configure(
        [appointment('appt_1', SOON)],
        cancelled,
        [],
        [],
        {
          waitlist: memoryWaitlistReadPorts([request, second]),
          leave: (input) => {
            calls.push(input);
            return calls.length === 1
              ? Result.err(refused('unavailable'))
              : Result.ok(input);
          },
        },
      );
      const host = await render(fixture);
      click(host, 'appointments-waitlist-row');
      await render(fixture);
      click(host, 'appointments-waitlist-leave');
      await render(fixture);
      click(host, 'appointments-waitlist-confirm');
      click(host, 'appointments-waitlist-confirm');
      await render(fixture);
      expect(calls).toEqual([{ requestId: second.id }]);
      expect(
        host.querySelector('[data-testid="appointments-waitlist-error"]'),
      ).toBeTruthy();
      click(host, 'appointments-waitlist-confirm');
      await render(fixture);
      expect(calls).toEqual([
        { requestId: second.id },
        { requestId: second.id },
      ]);
      expect(
        host.querySelector('[data-testid="appointments-waitlist-left"]'),
      ).toBeTruthy();
      expect(
        host.querySelectorAll('[data-testid="appointments-waitlist-row"]'),
      ).toHaveLength(1);
      expect(
        host.querySelector('[data-testid="appointments-waitlist-sheet"]'),
      ).toBeNull();
      expect(
        host.querySelector('[data-testid="appointment-row"]'),
      ).toBeTruthy();
      // The snapshot may still hold the withdrawn row when another one opens.
      click(host, 'appointments-waitlist-row');
      await render(fixture);
      expect(
        host.querySelectorAll('[data-testid="appointments-waitlist-row"]'),
      ).toHaveLength(1);
      expect(
        host
          .querySelector('[data-testid="appointments-waitlist-check"]')
          ?.getAttribute('href'),
      ).toContain('waitlist=wl-1&');
    });
  });

  /** Open a visit — the row is the only way in, and the sheet is where the
   *  cancel action and the window copy live. */
  async function openFirstVisit(
    fixture: ComponentFixture<ClientAppointments>,
    host: HTMLElement,
  ): Promise<void> {
    click(host, 'appointment-row');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('opens the heading, actions, facts and cancellation in successive renders', async () => {
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      undefined,
      [],
      [],
      {
        staged: true,
      },
    );
    const host = await render(fixture);
    const frame = () =>
      new Promise<void>((done) => requestAnimationFrame(() => done()));
    const advance = async () => {
      await frame();
      await frame();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    click(host, 'appointment-row');
    fixture.detectChanges();
    expect(host.querySelector('#appointment-visit-title')).not.toBeNull();
    expect(
      host.querySelector('[data-testid="appointment-actions"]'),
    ).toBeNull();
    await advance();
    expect(
      host.querySelector('[data-testid="appointment-actions"]'),
    ).not.toBeNull();
    expect(host.querySelector('[data-testid="appointment-facts"]')).toBeNull();
    await advance();
    expect(
      host.querySelector('[data-testid="appointment-facts"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="appointment-cancel-trigger"]'),
    ).toBeNull();
    await advance();
    expect(
      host.querySelector('[data-testid="appointment-cancel-trigger"]'),
    ).not.toBeNull();
  });

  it('shares one move decision across the action count, button and explanation', async () => {
    const fixture = await configure([
      appointment('appt_1', '2030-06-01T10:00:00'),
    ]);
    const host = await render(fixture);
    const move = vi.spyOn(MoveSystem, 'clientMove');
    try {
      await openFirstVisit(fixture, host);
      expect(
        host.querySelector('[data-testid="appointment-reschedule"]'),
      ).not.toBeNull();
      expect(
        host.querySelector('[data-testid="appointment-shop-moves"]'),
      ).toBeNull();
      expect(
        host.querySelector('[data-testid="appointment-cancel-trigger"]'),
      ).not.toBeNull();
      fixture.detectChanges();
      expect(move).toHaveBeenCalledTimes(1);
    } finally {
      move.mockRestore();
    }
  });

  describe('the way back (the tab bar, at every width since 2026-12-21)', () => {
    const back = (host: HTMLElement) =>
      host.querySelector('[data-testid="appointments-back"]');

    it('has none for a client, whose tab «Часове» is', async () => {
      const host = await render(await configure([]));
      expect(back(host)).toBeNull();
    });

    it('leads back to the Profile tab for one who works the book, who opens it from there', async () => {
      const host = await render(
        await configure([], cancelled, [], [], { worksTheBook: true }),
      );
      expect(back(host)?.getAttribute('href')).toBe('/account/profile');
    });
  });

  it('shows the empty state when there is nothing to show', async () => {
    const fixture = await configure([]);
    const host = await render(fixture);

    expect(host.getAttribute('data-state')).toBe('ready');
    expect(
      host.querySelector('[data-testid="appointments-empty"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="appointments-empty-cta"]'),
    ).not.toBeNull();
    // Nothing to jump to, so no pills at all — an option that leads nowhere
    // is the one thing this row must not have.
    expect(
      host.querySelectorAll('[data-testid="appointments-pill"]').length,
    ).toBe(0);
  });

  it('renders a row per visit and a pill per section that holds one', async () => {
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      undefined,
      [
        appointment('appt_past_1', '2020-07-04T10:00:00', COMPLETED),
        appointment('appt_past_2', '2020-06-02T10:00:00', COMPLETED),
      ],
    );
    const host = await render(fixture);

    const rows = host.querySelectorAll('[data-testid="appointment-row"]');
    expect(rows.length).toBe(3);
    expect(rows[0]?.getAttribute('data-status')).toBe('CONFIRMED');

    // Upcoming, then one per month that actually holds a visit — July and
    // June, newest first.
    const pills = [
      ...host.querySelectorAll('[data-testid="appointments-pill"]'),
    ];
    expect(pills.length).toBe(3);
    expect(pills.map((pill) => pill.getAttribute('data-section'))).toEqual([
      'upcoming',
      '2020-07',
      '2020-06',
    ]);
  });

  it('names a barber the catalogue no longer lists as one barber, never as a party of one', async () => {
    // The stubbed catalogue is empty, as it is for a barber who has left
    // (it lists active barbers only) and for every row before it answers.
    const fixture = await configure([
      appointment('appt_1', '2030-06-01T10:00:00'),
    ]);
    const host = await render(fixture);

    const row = host.querySelector('[data-testid="appointment-row"]');
    // The test catalogue is empty, so a key renders as itself.
    expect(row?.textContent).toContain('appointments.visit.barberRole');
    expect(row?.textContent).not.toContain('appointments.visit.severalBarbers');
  });

  it('counts every visit, upcoming and past', async () => {
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      undefined,
      [appointment('appt_past_1', '2020-07-04T10:00:00', COMPLETED)],
    );
    const host = await render(fixture);

    expect(
      host.querySelector('[data-testid="appointments-count"]'),
    ).not.toBeNull();
  });

  describe('the list: the shared visits browser, in the client’s perspective', () => {
    const FAR = '2030-06-01T10:00:00';

    function rowById(host: HTMLElement, id: string): HTMLElement | null {
      return host.querySelector<HTMLElement>(
        `[data-testid="appointment-row"][data-appointment-id="${id}"]`,
      );
    }

    const text = (element: Element | null | undefined) =>
      element?.textContent?.replace(/\s+/g, ' ').trim() ?? null;

    it('mounts the shared visits BROWSER (client-card revision 3 §3.11): the pills are its own now, under the same ids', async () => {
      const fixture = await configure([appointment('appt_1', FAR)], undefined, [
        appointment('appt_past', '2020-07-04T10:00:00', COMPLETED),
      ]);
      const host = await render(fixture);

      const browser = host.querySelector<HTMLElement>('lib-visits-browser');
      expect(browser?.getAttribute('data-perspective')).toBe('client');
      // On a page the rail bleeds to the viewport's edge, as the page's own
      // rail did. The clearance a jumped heading lands at is the page's
      // one hook on the browser (its length is the stylesheet's, measured
      // in the capture).
      expect(browser?.getAttribute('data-bleed')).toBe('viewport');
      expect(browser?.classList.contains('appointments__browser')).toBe(true);
      // The list and the rail are the browser's children.
      expect(browser?.querySelector('lib-visit-list')).not.toBeNull();
      expect(
        browser?.querySelector(
          'lib-visit-list [data-testid="appointments-list"]',
        ),
      ).not.toBeNull();
      const rail = browser?.querySelector('lib-visit-pills nav');
      expect(rail).not.toBeNull();
      expect(
        rail?.querySelector('[data-testid="appointments-pills"]'),
      ).not.toBeNull();
      const pills = [
        ...host.querySelectorAll<HTMLElement>(
          '[data-testid="appointments-pill"]',
        ),
      ];
      expect(pills.map((pill) => pill.getAttribute('data-section'))).toEqual([
        'upcoming',
        '2020-07',
      ]);
      // A pill is the SHARED one; nothing of the page's own pill is left.
      expect(host.querySelector('.appointments__pill')).toBeNull();
      expect(host.querySelector('.appointments__pills')).toBeNull();
      expect(
        pills.every((pill) => pill.classList.contains('visit-pills__pill')),
      ).toBe(true);
      // The first section is current until a scroll or a tap says otherwise:
      // a position, said with `aria-current`, never a pressed state.
      expect(pills[0]?.getAttribute('aria-current')).toBe('true');
      expect(pills[0]?.hasAttribute('data-selected')).toBe(true);
      expect(pills[1]?.hasAttribute('aria-current')).toBe(false);
      expect(pills[0]?.hasAttribute('aria-pressed')).toBe(false);
    });

    it('draws a visit as the shared row: the date tile, the service, «barber · weekday, time», the barber’s face', async () => {
      const fixture = await configure(
        [appointment('appt_1', FAR)],
        undefined,
        [],
        [],
        { services: [fadeService()], barbers: [ivan()] },
      );
      const host = await render(fixture);

      const row = rowById(host, 'appt_1');
      // Still the page's control — a button that opens the visit, named by
      // the words it prints (WCAG 2.5.3), not an aria-label — inside the
      // shared row.
      expect(row?.tagName).toBe('BUTTON');
      expect(row?.closest('lib-visit-row')).not.toBeNull();
      expect(row?.hasAttribute('aria-label')).toBe(false);

      // WHEN, as the DS's stamp, in the accent while the visit is still
      // ahead: «Предстоящи» names no period, so the tile names the month —
      // never the year, which the square cannot hold (OR-56 b, DEP-F39).
      const tile = row?.querySelector('ui-date-tile');
      expect(tile?.getAttribute('data-tone')).toBe('upcoming');
      expect(text(tile?.querySelector('.ui-date-tile__caption'))).toBe('юни');
      expect(text(tile?.querySelector('.ui-date-tile__day'))).toBe('1');
      // WHAT, then WITH WHOM and when in the week — in the shop's zone: the
      // weekday the tile gave up rides the line, joined to the time.
      expect(text(row?.querySelector('.staff-event-head__title'))).toBe('Фейд');
      expect(text(row?.querySelector('.staff-event-head__line'))).toBe(
        'Иван · сб, 10:00',
      );
      // The barber's face sits on the trailing edge.
      expect(
        row?.querySelector('ui-avatar[data-trailing="barber"]'),
      ).not.toBeNull();
    });

    it('heads each month with its year — two Julys are two headings — and the pills say what the headings say', async () => {
      const fixture = await configure([], undefined, [
        appointment('appt_jul_2021', '2021-07-03T10:00:00', COMPLETED),
        appointment('appt_jul_2020', '2020-07-04T10:00:00', COMPLETED),
      ]);
      const host = await render(fixture);

      const headings = [
        ...host.querySelectorAll<HTMLElement>(
          'lib-visit-list h3[data-section-key]',
        ),
      ];
      expect(headings.map((h) => h.getAttribute('data-section-key'))).toEqual([
        '2021-07',
        '2020-07',
      ]);
      // «Юли 2021 г.» — `Intl`'s own words, spaces read as spaces.
      expect(headings.map((h) => text(h))).toEqual(
        [
          visitSectionLabel('2021-07', 'bg'),
          visitSectionLabel('2020-07', 'bg'),
        ].map((label) => label.replace(/\s+/g, ' ')),
      );
      const pills = [
        ...host.querySelectorAll('[data-testid="appointments-pill"]'),
      ];
      expect(pills.map((pill) => text(pill))).toEqual(
        headings.map((h) => text(h)),
      );
      // Each month is one inset group, labelled by its heading.
      const groups = host.querySelectorAll('lib-visit-list ul[uilistgroup]');
      expect(groups.length).toBe(2);
      expect(groups[0]?.getAttribute('aria-labelledby')).toBe(headings[0]?.id);
    });

    it('strikes an hour that did not happen, in the full ink', async () => {
      const fixture = await configure([], undefined, [
        appointment('appt_missed', '2020-07-04T10:00:00', NO_SHOW),
        appointment(
          'appt_called_off',
          '2020-06-02T10:00:00',
          cancelledLifecycle(CancellationReason.ClientChangedPlans),
        ),
      ]);
      const host = await render(fixture);

      const missed = rowById(host, 'appt_missed');
      expect(
        missed
          ?.querySelector('lib-staff-event-head')
          ?.hasAttribute('data-struck'),
      ).toBe(true);
      expect(missed?.hasAttribute('data-receded')).toBe(false);
      expect(
        missed?.querySelector('ui-date-tile')?.getAttribute('data-tone'),
      ).toBe('hollow');

      const calledOff = rowById(host, 'appt_called_off');
      expect(
        calledOff
          ?.querySelector('lib-staff-event-head')
          ?.hasAttribute('data-struck'),
      ).toBe(true);
      // One mark for one fact: struck, never struck AND faded.
      expect(calledOff?.hasAttribute('data-receded')).toBe(false);
    });

    it('files an open booking whose hour has passed once, under its own month', async () => {
      // Never closed out by the shop: still `confirmed`, so the upcoming
      // read holds it, and already begun, so the history does too.
      const lingering = appointment('appt_lingering', '2020-05-05T10:00:00');
      const fixture = await configure([lingering], undefined, [lingering]);
      const host = await render(fixture);

      expect(
        host.querySelectorAll('[data-testid="appointment-row"]').length,
      ).toBe(1);
      expect(
        rowById(host, 'appt_lingering')
          ?.querySelector('ui-date-tile')
          ?.getAttribute('data-tone'),
      ).toBe('past');
      expect(
        [...host.querySelectorAll('lib-visit-list h3[data-section-key]')].map(
          (heading) => heading.getAttribute('data-section-key'),
        ),
      ).toEqual(['2020-05']);
      // One section: no rail repeats its heading (OR-56 c).
      expect(
        host.querySelectorAll('[data-testid="appointments-pill"]').length,
      ).toBe(0);
    });

    it('draws no rail over one section — a lone pill would repeat the heading under it (OR-56 c)', async () => {
      const single = await configure([appointment('appt_1', FAR)]);
      const host = await render(single);

      // The one section is there, under its heading…
      expect(
        [...host.querySelectorAll('lib-visit-list h3[data-section-key]')].map(
          (heading) => heading.getAttribute('data-section-key'),
        ),
      ).toEqual(['upcoming']);
      expect(rowById(host, 'appt_1')).not.toBeNull();
      // …and no rail over it: not a pill, not the band.
      expect(host.querySelector('lib-visit-pills')).toBeNull();
      expect(
        host.querySelector('[data-testid="appointments-pills"]'),
      ).toBeNull();
      // The funnel still stands in the bar. (Two sections draw the rail:
      // the browser case above, «upcoming» and «2020-07».)
      expect(
        host.querySelector('[data-testid="appointments-filter"]'),
      ).not.toBeNull();
    });

    it('jumps to a month’s heading when its pill is tapped — the browser’s jump, through the page’s ids', async () => {
      const fixture = await configure([appointment('appt_1', FAR)], undefined, [
        appointment('appt_past', '2020-07-04T10:00:00', COMPLETED),
      ]);
      const host = await render(fixture);
      const scrolled: string[] = [];
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (this: Element) {
        scrolled.push(this.getAttribute('data-section-key') ?? '');
      };
      try {
        (
          host.querySelector(
            '[data-testid="appointments-pill"][data-section="2020-07"]',
          ) as HTMLButtonElement
        ).click();
        fixture.detectChanges();
      } finally {
        Element.prototype.scrollIntoView = original;
      }

      expect(scrolled).toEqual(['2020-07']);
      expect(
        host
          .querySelector(
            '[data-testid="appointments-pill"][data-section="2020-07"]',
          )
          ?.hasAttribute('data-selected'),
      ).toBe(true);
    });

    it('words the list’s empty itself: a booking when there is nothing, the filter back when the funnel hides it', async () => {
      const fixture = await configure([], undefined, [
        appointment('appt_done', '2020-07-04T10:00:00', COMPLETED),
      ]);
      const host = await render(fixture);
      const empty = () =>
        host.querySelector('lib-visit-list [data-testid="appointments-empty"]');

      click(host, 'appointments-filter');
      fixture.detectChanges();
      click(host, 'appointments-filter-no_show');
      fixture.detectChanges();

      // The page's words and its way out, inside the list's own empty.
      expect(empty()?.tagName).toBe('UI-EMPTY-STATE');
      expect(text(empty()?.querySelector('p'))).toBe(
        'appointments.empty.filtered',
      );
      const clear = empty()?.querySelector<HTMLButtonElement>(
        '[data-testid="appointments-clear-filter"]',
      );
      expect(clear?.parentElement).toBe(empty());
      expect(clear?.hasAttribute('uiactions')).toBe(true);

      clear?.click();
      fixture.detectChanges();
      expect(empty()).toBeNull();
      expect(rowById(host, 'appt_done')).not.toBeNull();
      expect(
        host
          .querySelector('[data-testid="appointments-filter"]')
          ?.hasAttribute('data-filtering'),
      ).toBe(false);
    });

    it('shows the list’s placeholders under the title while the first read is on its way', async () => {
      const fixture = await configure([], undefined, [], [], {
        observeUpcoming: () => NEVER,
      });
      const host = await render(fixture);

      expect(host.getAttribute('data-state')).toBe('loading');
      expect(host.querySelector('h1')).not.toBeNull();
      expect(
        host.querySelector(
          'lib-visit-list [data-testid="appointments-skeleton"]',
        ),
      ).not.toBeNull();
      expect(
        host.querySelectorAll('[data-testid="appointments-pill"]').length,
      ).toBe(0);
      // The rail keeps its placeholders meanwhile: how many sections there
      // are is not known yet (OR-56 c decides once the list is drawn).
      expect(
        host.querySelector('[data-testid="appointments-pills-skeleton"]'),
      ).not.toBeNull();
    });

    it('stays loading, never empty, until the catalogue words load', async () => {
      // The read answers (the store is READY with one visit) while the
      // catalogue's words are still on their way: the rows cannot be worded
      // yet, so the list is still LOADING — never READY over no rows, which
      // would flash «no visits» before the one visit draws.
      const words = new Subject<Translation>();
      const fixture = await configure(
        [appointment('appt_1', FAR)],
        undefined,
        [],
        [],
        { translation: words },
      );
      const host = await render(fixture);
      const page = fixture.componentInstance;

      expect(page['store'].upcoming().loadState).toBe(LoadState.Ready);
      expect(page['listState']()).toBe(LoadState.Loading);
      expect(page['isEmpty']()).toBe(false);
      expect(
        host.querySelector('[data-testid="appointments-empty"]'),
      ).toBeNull();
      expect(
        host.querySelectorAll('[data-testid="appointment-row"]').length,
      ).toBe(0);

      words.next(COPY);
      words.complete();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(page['listState']()).toBe(LoadState.Ready);
      expect(host.getAttribute('data-state')).toBe('ready');
      expect(
        host.querySelector('[data-testid="appointments-empty"]'),
      ).toBeNull();
      expect(
        host.querySelectorAll('[data-testid="appointment-row"]').length,
      ).toBe(1);
      expect(rowById(host, 'appt_1')).not.toBeNull();
    });

    it('says the visits did not load, and «Опитай пак» reads them again', async () => {
      let reads = 0;
      const fixture = await configure(
        [appointment('appt_1', FAR)],
        undefined,
        [],
        [],
        {
          observeUpcoming: () => {
            reads += 1;
            return of(
              reads === 1 ? DENIED : Result.ok([appointment('appt_1', FAR)]),
            );
          },
        },
      );
      const host = await render(fixture);

      expect(host.getAttribute('data-state')).toBe('error');
      expect(
        host.querySelector('lib-visit-list [data-testid="appointments-error"]'),
      ).not.toBeNull();
      expect(
        host.querySelectorAll('[data-testid="appointment-row"]').length,
      ).toBe(0);

      click(host, 'appointments-retry');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(reads).toBe(2);
      expect(host.getAttribute('data-state')).toBe('ready');
      expect(
        host.querySelector('[data-testid="appointments-error"]'),
      ).toBeNull();
      expect(rowById(host, 'appt_1')).not.toBeNull();
    });

    it('offers the same retry in the calendar view', async () => {
      let reads = 0;
      const fixture = await configure([], undefined, [], [], {
        observeUpcoming: () => {
          reads += 1;
          return of(reads === 1 ? DENIED : Result.ok([]));
        },
      });
      const host = await render(fixture);
      click(host, 'appointments-view-calendar');
      fixture.detectChanges();

      expect(
        host.querySelector('ui-notice[data-testid="appointments-error"]'),
      ).not.toBeNull();
      click(host, 'appointments-retry');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(reads).toBe(2);
      expect(
        host.querySelector('[data-testid="appointments-calendar"]'),
      ).not.toBeNull();
    });
  });

  // The default policy's free-cancellation window is 24h. A visit inside it
  // must not OFFER a cancel the server would refuse — the button goes, and
  // the honest reason takes its place.
  it('opens the visit the route asks for (`?visit=<id>`, the `visit` input) — and only a visit it holds', async () => {
    const fixture = await configure([
      appointment('appt_1', '2030-06-01T10:00:00'),
    ]);
    fixture.componentRef.setInput('visit', 'appt_1');
    const host = await render(fixture);

    // The sheet is open on arrival: how `/account`'s «Предстоящ час» card
    // lands here.
    const sheet = host.querySelector('[data-testid="appointment-visit-sheet"]');
    expect(sheet).not.toBeNull();
    expect(
      host
        .querySelector('[data-testid="appointment-cancel-trigger"]')
        ?.getAttribute('data-appointment-id'),
    ).toBe('appt_1');

    // Dismissed like any other: the sheet goes, the list stays.
    const close = Array.from(
      sheet?.querySelectorAll<HTMLButtonElement>('button') ?? [],
    ).find((button) => nameOf(button) === 'appointments.visit.close');
    expect(close).toBeDefined();
    close?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(
      sheet?.querySelector('[role="dialog"]')?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(sheet?.querySelector('#appointment-visit-title')).toBeNull();
    expect(
      sheet?.querySelector('[data-testid="appointment-cancel-trigger"]'),
    ).toBeNull();
    await openFirstVisit(fixture, host);
    expect(host.querySelector('[data-testid="appointment-visit-sheet"]')).toBe(
      sheet,
    );
    expect(sheet?.querySelector('#appointment-visit-title')).not.toBeNull();
    expect(
      host.querySelectorAll('[data-testid="appointment-row"]').length,
    ).toBe(1);
  });

  it('opens nothing for a visit the route names that the lists do not hold', async () => {
    const fixture = await configure([
      appointment('appt_1', '2030-06-01T10:00:00'),
    ]);
    fixture.componentRef.setInput('visit', 'appt_gone');
    const host = await render(fixture);

    expect(host.querySelector('#appointment-visit-title')).toBeNull();
    expect(host.querySelector('[aria-modal="true"]')).toBeNull();
    expect(host.getAttribute('data-state')).toBe('ready');
  });

  it('keeps the original shorter notice on Visits even after the shop tightens the policy', async () => {
    const booked = {
      ...appointment('appt_agreed', SOON),
      agreedCancellationWindowHours: hourCount(1),
    };
    const fixture = await configure([booked]);
    const host = await render(fixture);
    await openFirstVisit(fixture, host);
    expect(
      host.querySelector('[data-testid="appointment-cancel-trigger"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="appointment-cancel-deadline"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="appointment-cancel-window-closed"]'),
    ).toBeNull();
  });

  it('hides the cancel button inside the window and explains why', async () => {
    const fixture = await configure([appointment('appt_soon', SOON)]);
    const host = await render(fixture);
    await openFirstVisit(fixture, host);

    expect(
      host.querySelector('[data-testid="appointment-cancel-trigger"]'),
    ).toBeNull();
    // No shop number in this empty catalogue: the copy promises no call.
    expect(
      host
        .querySelector('[data-testid="appointment-cancel-window-closed"]')
        ?.textContent?.trim(),
    ).toBe('COPY:window-closed-page REACH:contact');
  });

  it('says "call" about the closed window only beside the sheet’s own call verb', async () => {
    const fixture = await configure(
      [appointment('appt_soon', SOON)],
      undefined,
      [],
      [centerShop()],
    );
    const host = await render(fixture);
    await openFirstVisit(fixture, host);

    expect(
      host.querySelector('[data-testid="appointment-call"]'),
    ).not.toBeNull();
    expect(
      host
        .querySelector('[data-testid="appointment-cancel-window-closed"]')
        ?.textContent?.trim(),
    ).toBe('COPY:window-closed-page REACH:call');
  });

  it('shows the free-cancellation deadline while cancelling is still open', async () => {
    const fixture = await configure([
      appointment('appt_far', '2030-06-01T10:00:00'),
    ]);
    const host = await render(fixture);
    await openFirstVisit(fixture, host);

    // A destructive ROW in a group of its own (≙ Calendar's «Delete Event»,
    // O12), never a pill; the free window is that section's footer.
    const trigger = host.querySelector(
      '[data-testid="appointment-cancel-trigger"]',
    );
    expect(trigger?.classList).toContain('ui-list-row');
    expect(trigger?.classList).not.toContain('ui-button');
    expect(trigger?.getAttribute('data-role')).toBe('destructive');
    expect(trigger?.parentElement?.children.length).toBe(1);
    const deadline = host.querySelector(
      '[data-testid="appointment-cancel-deadline"]',
    );
    expect(deadline?.classList).toContain('ui-list-group__footer');
    expect(deadline?.previousElementSibling).toBe(trigger?.parentElement);
  });

  describe('the sheet’s verbs: the DS quick actions, one column per verb the visit has', () => {
    const FAR = '2030-06-01T10:00:00';

    function verbs(host: HTMLElement) {
      const run = host.querySelector<HTMLElement>(
        '[data-testid="appointment-actions"]',
      );
      return {
        run,
        columns: run?.style.getPropertyValue('--ui-quick-actions-columns'),
        tiles: [...(run?.querySelectorAll('.ui-quick-action') ?? [])].map(
          (tile) => tile.getAttribute('data-testid'),
        ),
      };
    }

    it('offers a visit ahead its calendar and its move — and the shop’s place and number when the catalogue knows them', async () => {
      const fixture = await configure(
        [appointment('appt_far', FAR)],
        undefined,
        [],
        [centerShop()],
      );
      const host = await render(fixture);
      await openFirstVisit(fixture, host);

      const { run, columns, tiles } = verbs(host);
      expect(run?.tagName).toBe('UI-QUICK-ACTIONS');
      expect(run?.getAttribute('role')).toBe('group');
      expect(run?.getAttribute('aria-label')).toBe(
        'appointments.visit.actions',
      );
      expect(tiles).toEqual([
        'appointment-add-to-calendar',
        'appointment-reschedule',
        'appointment-directions',
        'appointment-call',
      ]);
      expect(columns).toBe('4');
    });

    it('draws every verb as a glyph on its disc with its word under it, and promotes the one the sheet leads with — the calendar, for a visit ahead', async () => {
      const fixture = await configure(
        [appointment('appt_far', FAR)],
        undefined,
        [],
        [centerShop()],
      );
      const host = await render(fixture);
      await openFirstVisit(fixture, host);

      const actions = [
        ...host.querySelectorAll<HTMLElement>(
          '[data-testid="appointment-actions"] > .ui-quick-action',
        ),
      ];
      expect(actions.length).toBe(4);
      for (const action of actions) {
        // The DS's disc (revision 3 §3.1, D1): the glyph on its disc, the
        // word in its own span — no tile face, no state on the host.
        expect(
          action.querySelector(
            ':scope > .ui-quick-action__disc > ui-icon.ui-quick-action__glyph',
          ),
        ).not.toBeNull();
        expect(
          action
            .querySelector(':scope > .ui-quick-action__label')
            ?.textContent?.trim(),
        ).toBeTruthy();
        expect(action.hasAttribute('data-interactive')).toBe(false);
      }
      // ONE promoted verb per run (R2-B, G1-1): the first, which is what
      // the sheet leads with — «В календара» while the visit is ahead.
      expect(
        actions.map((action) => action.getAttribute('data-prominence')),
      ).toEqual(['accent', 'standard', 'standard', 'standard']);
      expect(actions[0]?.getAttribute('data-testid')).toBe(
        'appointment-add-to-calendar',
      );
    });

    it('promotes «Пак същото» on a visit that has happened — the one verb a good haircut earns', async () => {
      const fixture = await configure(
        [],
        undefined,
        [appointment('appt_done', '2020-07-04T10:00:00', COMPLETED)],
        [centerShop()],
      );
      const host = await render(fixture);
      await openFirstVisit(fixture, host);

      const actions = [
        ...host.querySelectorAll<HTMLElement>(
          '[data-testid="appointment-actions"] > .ui-quick-action',
        ),
      ];
      expect(
        actions.map((action) => action.getAttribute('data-testid')),
      ).toEqual([
        'appointment-book-again',
        'appointment-directions',
        'appointment-call',
      ]);
      expect(
        actions.map((action) => action.getAttribute('data-prominence')),
      ).toEqual(['accent', 'standard', 'standard']);
    });

    it('closes up around the verbs a past visit has not got', async () => {
      const fixture = await configure([], undefined, [
        appointment('appt_done', '2020-07-04T10:00:00', COMPLETED),
      ]);
      const host = await render(fixture);
      await openFirstVisit(fixture, host);

      // No shop in the empty catalogue, nothing to move: «Пак същото» alone,
      // one column wide — never a run with holes in it.
      const { columns, tiles } = verbs(host);
      expect(tiles).toEqual(['appointment-book-again']);
      expect(columns).toBe('1');
      expect(
        host
          .querySelector('[data-testid="appointment-book-again"]')
          ?.getAttribute('href'),
      ).toBe('/book?repeat=appt_done');
    });
  });

  describe('«Премести» — only for a visit the client can move', () => {
    const FAR = '2030-06-01T10:00:00';

    function query(host: HTMLElement, testId: string): Element | null {
      return host.querySelector(`[data-testid="${testId}"]`);
    }

    it('offers the move for a visit holding the client’s own seat', async () => {
      const fixture = await configure([appointment('appt_own', FAR)]);
      const host = await render(fixture);
      await openFirstVisit(fixture, host);

      expect(query(host, 'appointment-reschedule')).not.toBeNull();
      expect(query(host, 'appointment-shop-moves')).toBeNull();
    });

    it('offers no move for a visit only the shop can move — and says why instead of a dead end', async () => {
      // Staff removed the client's own seat; the son they added is all that
      // is left. A move link here could only ever be refused.
      const son = accountSeat('user_son', SubjectRelationship.Companion);
      const fixture = await configure([
        appointment('appt_son', FAR, CONFIRMED, son),
      ]);
      const host = await render(fixture);
      await openFirstVisit(fixture, host);

      expect(query(host, 'appointment-reschedule')).toBeNull();
      // No shop number in this empty catalogue, so the copy promises no call.
      expect(query(host, 'appointment-shop-moves')?.textContent?.trim()).toBe(
        'COPY:shop-moves REACH:contact',
      );
      // Cancelling is still the client's: the visit is still theirs.
      expect(query(host, 'appointment-cancel-trigger')).not.toBeNull();
    });

    it('points at the call verb when the catalogue knows the shop — «Обади се» stands where «Премести» would', async () => {
      const son = accountSeat('user_son', SubjectRelationship.Companion);
      const fixture = await configure(
        [appointment('appt_son', FAR, CONFIRMED, son)],
        undefined,
        [],
        [centerShop()],
      );
      const host = await render(fixture);
      await openFirstVisit(fixture, host);

      expect(query(host, 'appointment-reschedule')).toBeNull();
      expect(query(host, 'appointment-call')?.getAttribute('href')).toBe(
        'tel:+359881234567',
      );
      // One sentence, parametrized: the call it names is the verb above.
      expect(query(host, 'appointment-shop-moves')?.textContent?.trim()).toBe(
        'COPY:shop-moves REACH:call',
      );
    });

    it('treats a `self` seat bound to another account as the shop’s — the same rule the server moves by', async () => {
      const foreign = accountSeat('user_other', SubjectRelationship.Self);
      const fixture = await configure([
        appointment('appt_foreign', FAR, CONFIRMED, foreign),
      ]);
      const host = await render(fixture);
      await openFirstVisit(fixture, host);

      expect(query(host, 'appointment-reschedule')).toBeNull();
      expect(query(host, 'appointment-shop-moves')).not.toBeNull();
    });

    it('says nothing about who moves it once the window has closed — that has its own reason', async () => {
      const son = accountSeat('user_son', SubjectRelationship.Companion);
      const fixture = await configure([
        appointment('appt_soon', SOON, CONFIRMED, son),
      ]);
      const host = await render(fixture);
      await openFirstVisit(fixture, host);

      expect(query(host, 'appointment-reschedule')).toBeNull();
      expect(query(host, 'appointment-shop-moves')).toBeNull();
      expect(query(host, 'appointment-cancel-window-closed')).not.toBeNull();
    });
  });

  it('marks the filter button while it is narrowing, and names the option', async () => {
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      undefined,
      [
        appointment('appt_past_1', '2020-07-04T10:00:00', COMPLETED),
        appointment(
          'appt_past_2',
          '2020-06-02T10:00:00', // The variant carries its reason — a cancelled status without one is
          // not representable, which is the whole point of the union.
          cancelledLifecycle(CancellationReason.ClientChangedPlans),
        ),
      ],
    );
    const host = await render(fixture);

    const filterButton = () =>
      host.querySelector('[data-testid="appointments-filter"]');
    expect(filterButton()?.hasAttribute('data-filtering')).toBe(false);

    click(host, 'appointments-filter');
    fixture.detectChanges();
    click(host, 'appointments-filter-cancelled');
    fixture.detectChanges();

    // The dot is CSS; what the DOM has to carry is the state it hangs on —
    // and the accessible name, because a coloured mark says nothing to a
    // screen reader.
    expect(filterButton()?.hasAttribute('data-filtering')).toBe(true);
    expect(nameOf(filterButton())).toContain(':');

    const rows = host.querySelectorAll('[data-testid="appointment-row"]');
    expect(rows.length).toBe(1);
    expect(rows[0]?.getAttribute('data-status')).toBe('CANCELLED');
    // The sections follow the narrowed list — June is all that is left, and
    // one section draws no rail (OR-56 c).
    expect(
      [...host.querySelectorAll('lib-visit-list h3[data-section-key]')].map(
        (heading) => heading.getAttribute('data-section-key'),
      ),
    ).toEqual(['2020-06']);
    expect(
      host.querySelectorAll('[data-testid="appointments-pill"]').length,
    ).toBe(0);
  });

  it('offers the filter back when nothing matches it', async () => {
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      undefined,
      [appointment('appt_past_1', '2020-07-04T10:00:00', COMPLETED)],
    );
    const host = await render(fixture);

    click(host, 'appointments-filter');
    fixture.detectChanges();
    click(host, 'appointments-filter-no_show');
    fixture.detectChanges();

    // Empty BECAUSE of the funnel: the way out is the filter, not a booking.
    expect(
      host.querySelector('[data-testid="appointments-clear-filter"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="appointments-empty-cta"]'),
    ).toBeNull();
  });

  it('switches to the calendar view and renders the months a visit falls in', async () => {
    const fixture = await configure([
      appointment('appt_1', '2030-06-01T10:00:00'),
    ]);
    const host = await render(fixture);

    click(host, 'appointments-view-calendar');
    fixture.detectChanges();

    expect(
      host.querySelector('[data-testid="appointments-calendar"]'),
    ).not.toBeNull();
    // From today through the month the visit lands in — every month in
    // between, so scrolling never falls off the run.
    expect(
      host.querySelectorAll('[data-testid="appointments-month-label"]').length,
    ).toBeGreaterThan(0);
    expect(
      host.querySelector('[data-testid="appointments-calendar-day"]'),
    ).not.toBeNull();
  });

  it('renders months around TODAY, not merely the ones a visit falls in', async () => {
    // A calendar you cannot scroll past your own history feels broken. The
    // run opens half a year either side of now, whether or not anything
    // happened in those months.
    const fixture = await configure([]);
    const host = await render(fixture);

    click(host, 'appointments-view-calendar');
    fixture.detectChanges();

    const months = [...host.querySelectorAll('[data-month-key]')].map((month) =>
      month.getAttribute('data-month-key'),
    );
    expect(months.length).toBe(13);
    // Half a year either side of the pinned today's month, in order.
    expect(months[0]).toBe('2026-03');
    expect(months[6]).toBe(THIS_MONTH);
    expect(months.at(-1)).toBe('2027-03');
  });

  it('widens the run to reach a visit outside the default window', async () => {
    // Two years back — well outside the six months the calendar opens with,
    // and therefore unreachable unless the window stretches to hold it.
    const longAgo = LONG_AGO;

    const fixture = await configure([], undefined, [
      appointment('appt_ancient', longAgo, COMPLETED),
    ]);
    const host = await render(fixture);

    click(host, 'appointments-view-calendar');
    fixture.detectChanges();

    const months = [...host.querySelectorAll('[data-month-key]')].map((month) =>
      month.getAttribute('data-month-key'),
    );
    expect(months[0]).toBe(longAgo.slice(0, 7));
  });

  it('keeps the today anchor on screen in the calendar view, and only there', async () => {
    const fixture = await configure([]);
    const host = await render(fixture);

    // The list has its own way home — the pills — so the anchor belongs to
    // the calendar alone.
    expect(
      host.querySelector('[data-testid="appointments-scroll-today"]'),
    ).toBeNull();

    click(host, 'appointments-view-calendar');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // ALWAYS, not "once today scrolls away": a control that comes and goes
    // cannot be reached for without looking, and the booking calendar's own
    // twin is always there.
    expect(
      host.querySelector('[data-testid="appointments-scroll-today"]'),
    ).not.toBeNull();
  });

  /*
   * The «Днес» bar stands on the tab bar's top edge
   * (`--cr-tab-bar-inset`), a compact breath above it as the schedule's ＋
   * is. The inset already holds the home indicator's strip, so the bar's
   * own floor (`max(compact, the safe area)`) must not count it again: that
   * stood the button 34px over the tabs on a notched phone and 8px over
   * them on one without. Where no tab bar stands the inset is 0, and the
   * safe area left over it is the bar's own floor again.
   */
  it('stands the today anchor a compact step over the tab bar, with a home indicator and without', () => {
    const css = readFileSync(
      resolve(__dirname, 'client-appointments.css'),
      'utf8',
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\( /g, '(')
      .replace(/ \)/g, ')');
    const at = css.indexOf('.appointments__anchor {');
    expect(at).toBeGreaterThan(-1);
    const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
    const declared = new Map(
      body
        .split(';')
        .map((part) => part.trim())
        .filter((part) => part.includes(':'))
        .map((part) => {
          const colon = part.indexOf(':');
          return [part.slice(0, colon).trim(), part.slice(colon + 1).trim()];
        }),
    );

    expect(declared.get('inset-block-end')).toBe('0');
    expect(declared.get('padding-block-end')).toBe(
      'calc(var(--cr-tab-bar-inset, 0px) + max(var(--sys-space-compact), env(safe-area-inset-bottom, 0px) - var(--cr-tab-bar-inset, 0px)))',
    );
  });

  it('keeps the weekday key in the bar for as long as the calendar is open', async () => {
    const fixture = await configure([]);
    const host = await render(fixture);

    // A list has no columns to label.
    expect(
      host.querySelector('[data-testid="appointments-chrome-weekdays"]'),
    ).toBeNull();

    click(host, 'appointments-view-calendar');
    fixture.detectChanges();

    // In the BAR, not closing the heading: the run opens on today's month
    // and grows backwards whenever its top comes near, so a key in the
    // heading was never on screen and every month read as seven unlabelled
    // columns.
    const key = host.querySelector(
      'ui-toolbar [data-testid="appointments-chrome-weekdays"]',
    );
    expect(key).not.toBeNull();
    const labels = [...(key?.querySelectorAll('[uiweekday]') ?? [])].map(
      (label) => label.textContent?.trim() ?? '',
    );
    expect(labels).toHaveLength(7);
    expect(labels.every((label) => label.length > 0)).toBe(true);
    // ONE key: the heading no longer carries a second copy of it.
    expect(host.querySelectorAll('[uicalendarlede] [uiweekday]').length).toBe(
      0,
    );

    click(host, 'appointments-view-list');
    fixture.detectChanges();
    expect(
      host.querySelector('[data-testid="appointments-chrome-weekdays"]'),
    ).toBeNull();
  });

  it('switches views with the design system’s segmented control: a named radio group of two glyphs, one tab stop', async () => {
    const fixture = await configure([
      appointment('appt_1', '2030-06-01T10:00:00'),
    ]);
    const host = await render(fixture);
    const toggle = host.querySelector('ui-segmented-control');
    expect(toggle?.getAttribute('role')).toBe('radiogroup');
    expect(toggle?.getAttribute('aria-label')).toBeTruthy();
    // Nothing on the page claims to be a tab: a tab owns a panel.
    expect(host.querySelector('[role="tablist"], [role="tab"]')).toBeNull();
    const list = host.querySelector<HTMLElement>(
      '[data-testid="appointments-view-list"]',
    );
    const calendar = host.querySelector<HTMLElement>(
      '[data-testid="appointments-view-calendar"]',
    );
    expect(list?.getAttribute('role')).toBe('radio');
    expect(list?.getAttribute('aria-checked')).toBe('true');
    // A glyph alone, so each segment is named by its word.
    expect(list?.getAttribute('aria-label')).toBeTruthy();
    expect(calendar?.getAttribute('aria-label')).toBeTruthy();
    expect(list?.getAttribute('tabindex')).toBe('0');
    expect(calendar?.getAttribute('tabindex')).toBe('-1');

    // The arrow keys move the choice, as in every radio group of the DS.
    list?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    fixture.detectChanges();
    expect(calendar?.getAttribute('aria-checked')).toBe('true');
    expect(calendar?.getAttribute('tabindex')).toBe('0');
    expect(
      (fixture.nativeElement as HTMLElement).getAttribute('data-view'),
    ).toBe('calendar');
  });

  describe('the bar', () => {
    /** The page's own top toolbar. */
    const bar = (host: HTMLElement) => host.querySelector('ui-toolbar');

    it('stands as a pinned header over the calendar and as a scrim over the list', async () => {
      const fixture = await configure([]);
      const host = await render(fixture);

      // The list's large title dissolves into the scrim on its way under.
      expect(bar(host)?.getAttribute('data-toolbar-background')).toBe('scrim');

      // A bar with the weekday key in it is a header, and a header is solid
      // (≙ iOS Calendar's month view): no row of dates shows through the
      // controls.
      click(host, 'appointments-view-calendar');
      fixture.detectChanges();
      expect(bar(host)?.getAttribute('data-toolbar-background')).toBe(
        'pinnedHeader',
      );

      click(host, 'appointments-view-list');
      fixture.detectChanges();
      expect(bar(host)?.getAttribute('data-toolbar-background')).toBe('scrim');
    });

    it('centres the view switch as the bar’s principal item at the regular bar rung', async () => {
      const host = await render(await configure([]));

      const toggle = bar(host)?.querySelector(
        '.ui-toolbar__principal > ui-segmented-control',
      );
      expect(toggle).not.toBeNull();
      // R4 revised: the bar gives its switch the rung of its buttons.
      expect(toggle?.getAttribute('data-control-size')).toBe('regular');
    });

    it('docks booking as the bottom action bar’s primary action', async () => {
      const host = await render(await configure([]));

      const book = host.querySelector('[data-testid="appointments-book-cta"]');
      expect(
        book?.closest('ui-toolbar[data-placement="bottom"]'),
      ).not.toBeNull();
      expect(book?.hasAttribute('data-primary-action')).toBe(true);
      expect(book?.getAttribute('data-button-style')).toBe('borderedProminent');
      expect(book?.getAttribute('href')).toBe('/book');
    });
  });

  it('cancels an own visit through the sheet', async () => {
    const cancelCalls: BookingCall.Cancel[] = [];
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      (request) => {
        cancelCalls.push(request);
        return cancelled(request);
      },
    );
    const host = await render(fixture);
    await openFirstVisit(fixture, host);

    click(host, 'appointment-cancel-trigger');
    fixture.detectChanges();
    expect(
      host.querySelector('[data-testid="appointment-cancel-sheet"]'),
    ).not.toBeNull();

    click(host, 'appointment-cancel-confirm');
    await fixture.whenStable();
    fixture.detectChanges();

    // Nothing typed, nothing claimed: the cancel is filed as UNSPECIFIED,
    // under the name the store minted for it (WS-4.1).
    expect(cancelCalls).toEqual([
      {
        appointmentId: 'appt_1',
        reason: CancellationReason.Unspecified,
        operationId: 'cancel-operation-1',
      },
    ]);
  });

  it('files the reason the client typed as their own words (OTHER), and only that', async () => {
    const cancelCalls: BookingCall.Cancel[] = [];
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      (request) => {
        cancelCalls.push(request);
        return cancelled(request);
      },
    );
    const host = await render(fixture);
    await openFirstVisit(fixture, host);

    click(host, 'appointment-cancel-trigger');
    fixture.detectChanges();
    const reason = host.querySelector(
      '[data-testid="appointment-cancel-reason"]',
    ) as HTMLTextAreaElement;
    // The field opens empty — the label already says it is optional.
    expect(reason.value).toBe('');
    reason.value = 'Болен съм';
    reason.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    click(host, 'appointment-cancel-confirm');
    await fixture.whenStable();
    fixture.detectChanges();

    // The words are the client's own: the call files them as OTHER (D23).
    expect(cancelCalls).toEqual([
      {
        appointmentId: 'appt_1',
        reason: CancellationReason.Other,
        operationId: 'cancel-operation-1',
      },
    ]);
  });

  it('shows a translated error when cancellation fails', async () => {
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      // A transport failure: no server code, so the surface's own words.
      () => Result.err(refused('unavailable')),
    );
    const host = await render(fixture);
    await openFirstVisit(fixture, host);

    click(host, 'appointment-cancel-trigger');
    fixture.detectChanges();
    click(host, 'appointment-cancel-confirm');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(
      host
        .querySelector('[data-testid="appointment-cancel-error"]')
        ?.textContent?.trim(),
    ).toBe('COPY:gateway-failed');
  });

  /*
   * THE REFERENCE UNDER THE REFUSAL (audit-hardening WS-4.5): a refused
   * cancel that carries its call's operation id prints it beside the
   * sentence — a sibling, the sentence unchanged — and copies it on a tap;
   * a refusal without one prints no line.
   */
  it('prints a refused cancel’s reference beside its sentence and copies it; none without an id', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const operationId = unwrapOk(ClientOperationId.parse('cancel-operation-1'));
    const answers: readonly Result<BookingCall.Committed, PipelineError>[] = [
      Result.err(
        PipelineError.withOperation(refused('unavailable'), operationId),
      ),
      Result.err(refused('unavailable')),
    ];
    let calls = 0;
    try {
      const fixture = await configure(
        [appointment('appt_1', '2030-06-01T10:00:00')],
        (request) => answers[calls++] ?? cancelled(request),
      );
      const host = await render(fixture);
      await openFirstVisit(fixture, host);
      const reference = () =>
        host.querySelector('[data-testid="appointment-cancel-reference"]');

      click(host, 'appointment-cancel-trigger');
      fixture.detectChanges();
      click(host, 'appointment-cancel-confirm');
      await fixture.whenStable();
      fixture.detectChanges();

      expect(
        host
          .querySelector('[data-testid="appointment-cancel-error"]')
          ?.textContent?.trim(),
      ).toBe('COPY:gateway-failed');
      const line = reference()?.querySelector<HTMLButtonElement>(
        '.ui-reference__line',
      );
      expect(line?.textContent?.trim()).toBe('REF:cancel-operation-1');
      line?.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(writeText).toHaveBeenCalledWith('cancel-operation-1');
      expect(reference()?.querySelector('[role="status"]')?.textContent).toBe(
        'REF:copied',
      );

      // The same refusal with no id: the sentence, and no line.
      click(host, 'appointment-cancel-confirm');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(calls).toBe(2);
      expect(
        host
          .querySelector('[data-testid="appointment-cancel-error"]')
          ?.textContent?.trim(),
      ).toBe('COPY:gateway-failed');
      expect(reference()).toBeNull();
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('says to try again in a moment when the terms could not be read — and the same button does', async () => {
    const answers: readonly Result<BookingCall.Committed, PipelineError>[] = [
      Result.err(
        refused('unavailable', {
          errorCode: CancellationRefusalCode.PolicyUnavailable,
        }),
      ),
    ];
    let calls = 0;
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      (request) => answers[calls++] ?? cancelled(request),
    );
    const host = await render(fixture);
    await openFirstVisit(fixture, host);

    click(host, 'appointment-cancel-trigger');
    fixture.detectChanges();
    click(host, 'appointment-cancel-confirm');
    await fixture.whenStable();
    fixture.detectChanges();

    // The server's own words, not "something went wrong" — and the sheet
    // stays open on the button that retries.
    const error = () =>
      host.querySelector('[data-testid="appointment-cancel-error"]');
    expect(error()?.textContent?.trim()).toBe('COPY:policy-unavailable');
    expect(
      host.querySelector('[data-testid="appointment-cancel-confirm"]'),
    ).not.toBeNull();

    click(host, 'appointment-cancel-confirm');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(calls).toBe(2);
    expect(error()).toBeNull();
  });

  /** A cancel the server refuses because the free window closed meanwhile. */
  async function refusedAsClosed(
    locations: readonly ShopLocation[],
  ): Promise<HTMLElement> {
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      () => closedWindow(),
      [],
      locations,
    );
    const host = await render(fixture);
    await openFirstVisit(fixture, host);

    click(host, 'appointment-cancel-trigger');
    fixture.detectChanges();
    click(host, 'appointment-cancel-confirm');
    await fixture.whenStable();
    fixture.detectChanges();
    return host;
  }

  it('names the closed window in the server’s words, with its hours — and no call it cannot place', async () => {
    const host = await refusedAsClosed([]);

    expect(
      host
        .querySelector('[data-testid="appointment-cancel-error"]')
        ?.textContent?.trim(),
    ).toBe('COPY:window-closed 24 REACH:contact');
    expect(
      host.querySelector('[data-testid="appointment-cancel-call"]'),
    ).toBeNull();
    // No number to lead with, and still nothing another press could change.
    expect(
      (
        host.querySelector(
          '[data-testid="appointment-cancel-confirm"]',
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    // With no call to take its place, «Запази го» stays: the bar keeps a
    // control to press, not only the disabled confirm.
    const keep = host.querySelector<HTMLButtonElement>(
      '[data-testid="appointment-cancel-dismiss"]',
    );
    expect(keep).not.toBeNull();
    expect(keep?.disabled).toBe(false);
    expect(keep?.getAttribute('data-button-style')).toBe('glass');
  });

  it('puts the call beside the closed window when the catalogue knows the shop', async () => {
    const host = await refusedAsClosed([centerShop()]);

    expect(
      host
        .querySelector('[data-testid="appointment-cancel-error"]')
        ?.textContent?.trim(),
    ).toBe('COPY:window-closed 24 REACH:call');
    expect(
      host
        .querySelector('[data-testid="appointment-cancel-call"]')
        ?.getAttribute('href'),
    ).toBe('tel:+359881234567');
  });

  it('offers no call beside a failure a retry fixes', async () => {
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      () =>
        Result.err(
          refused('unavailable', {
            errorCode: CancellationRefusalCode.PolicyUnavailable,
          }),
        ),
      [],
      [centerShop()],
    );
    const host = await render(fixture);
    await openFirstVisit(fixture, host);

    click(host, 'appointment-cancel-trigger');
    fixture.detectChanges();
    click(host, 'appointment-cancel-confirm');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(
      host.querySelector('[data-testid="appointment-cancel-error"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="appointment-cancel-call"]'),
    ).toBeNull();
    // …and the confirm stays what it was: pressing it again IS the retry.
    const confirm = host.querySelector(
      '[data-testid="appointment-cancel-confirm"]',
    ) as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    expect(confirm.getAttribute('data-button-style')).toBe('borderedProminent');
  });

  it('leads with the call once the window has closed, and disables the confirm that could only be refused again', async () => {
    let calls = 0;
    const fixture = await configure(
      [appointment('appt_1', '2030-06-01T10:00:00')],
      () => {
        calls += 1;
        return closedWindow();
      },
      [],
      [centerShop()],
    );
    const host = await render(fixture);
    await openFirstVisit(fixture, host);
    click(host, 'appointment-cancel-trigger');
    fixture.detectChanges();

    const confirm = () =>
      host.querySelector(
        '[data-testid="appointment-cancel-confirm"]',
      ) as HTMLButtonElement;
    const call = () =>
      host.querySelector('[data-testid="appointment-cancel-call"]');
    const keep = () =>
      host.querySelector('[data-testid="appointment-cancel-dismiss"]');
    // Before the refusal: the destructive confirm is the action, «Запази го»
    // the other answer — a non-primary control of a bar over content, on
    // glass at the bar's size (R13), from the bar, not written on it.
    expect(confirm().disabled).toBe(false);
    expect(confirm().getAttribute('data-button-style')).toBe(
      'borderedProminent',
    );
    expect(call()).toBeNull();
    expect(keep()?.getAttribute('data-ui-context')).toBe('floatingBar');
    expect(keep()?.getAttribute('data-button-style')).toBe('glass');
    expect(keep()?.getAttribute('data-control-size')).toBe('large');
    // It leads, so the confirm keeps the bar's trailing edge: what follows
    // the primary travels with it to the thumb side.
    expect(
      (keep()?.compareDocumentPosition(confirm()) ?? 0) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    click(host, 'appointment-cancel-confirm');
    await fixture.whenStable();
    fixture.detectChanges();

    // After it: the call is the prominent action, and it comes first.
    expect(call()?.getAttribute('href')).toBe('tel:+359881234567');
    expect(call()?.getAttribute('data-button-style')).toBe('borderedProminent');
    expect(
      (call()?.compareDocumentPosition(confirm()) ?? 0) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The confirm steps back — no longer the bar's primary, so the bar
    // draws it on glass as its other controls (R13), still in its red —
    // and pressing it asks the server nothing.
    expect(confirm().disabled).toBe(true);
    expect(confirm().hasAttribute('data-primary-action')).toBe(false);
    expect(confirm().getAttribute('data-button-style')).toBe('glass');
    expect(confirm().getAttribute('data-role')).toBe('destructive');
    confirm().click();
    await fixture.whenStable();
    expect(calls).toBe(1);
    // The call takes «Запази го»'s place on the bar (three overran it), and
    // the sheet's ✕, named the same, is the way out.
    expect(keep()).toBeNull();
    const sheet = host.querySelector(
      '[data-testid="appointment-cancel-sheet"]',
    );
    expect(
      Array.from(sheet?.querySelectorAll('button') ?? []).some(
        (button) => nameOf(button) === 'appointments.cancel.dismiss',
      ),
    ).toBe(true);
  });

  it('asks afresh on the next cancel sheet — one visit’s closed window never disables another’s', async () => {
    const fixture = await configure(
      [
        appointment('appt_1', '2030-06-01T10:00:00'),
        appointment('appt_2', '2030-06-08T10:00:00'),
      ],
      (request) =>
        request.appointmentId === 'appt_1'
          ? closedWindow()
          : cancelled(request),
      [],
      [centerShop()],
    );
    const host = await render(fixture);
    await openFirstVisit(fixture, host);
    click(host, 'appointment-cancel-trigger');
    fixture.detectChanges();
    click(host, 'appointment-cancel-confirm');
    await fixture.whenStable();
    fixture.detectChanges();
    // Refused for good, the sheet goes by its ✕.
    Array.from(
      host
        .querySelector('[data-testid="appointment-cancel-sheet"]')
        ?.querySelectorAll<HTMLButtonElement>('button') ?? [],
    )
      .find((button) => nameOf(button) === 'appointments.cancel.dismiss')
      ?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    (
      host.querySelectorAll('[data-testid="appointment-row"]')[1] as
        HTMLElement | undefined
    )?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    click(host, 'appointment-cancel-trigger');
    fixture.detectChanges();

    expect(
      host.querySelector('[data-testid="appointment-cancel-error"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="appointment-cancel-call"]'),
    ).toBeNull();
    expect(
      (
        host.querySelector(
          '[data-testid="appointment-cancel-confirm"]',
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });
});
