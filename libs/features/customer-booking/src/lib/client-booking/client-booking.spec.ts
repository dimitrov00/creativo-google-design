import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, convertToParamMap, provideRouter } from '@angular/router';
import type { Translation } from '@jsverse/transloco';
import { BehaviorSubject, NEVER, Observable, Subject, filter, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BOOKING_LINK_CALL_PORTS,
  CATALOG_PORTS,
  SCHEDULING_READ_PORTS,
} from '@creativo/infrastructure/ports';
import {
  BookingLinkEvent,
  type BookingLinkCall,
} from '@creativo/domains/analytics/components';
import type { BookingLinkCallPorts } from '@creativo/domains/analytics/ports';
import { Callables } from '@creativo/domains/contracts/ports';
import type { CatalogReadPorts } from '@creativo/domains/catalog/ports';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { Barber } from '@creativo/domains/team/entities';
import type {
  BarberBusyDay,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import {
  BlockKind,
  E164,
  MinuteBlock,
} from '@creativo/domains/foundation/components';
import {
  BookingContact,
  BookingDraft,
  BookingFlowStep,
  BookingPolicy,
  Party,
  ScheduleSelection,
  Seat,
  SeatOccupant,
  SeatSubject,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import {
  FlexibleWhen,
  WaitlistLifecycle,
} from '@creativo/domains/waitlist/components';
import {
  DayHours,
  ShiftSegment,
} from '@creativo/domains/scheduling/components';
import type { Principal } from '@creativo/domains/identity/components';
import {
  AppointmentId,
  BarberBusyDayId,
  BarberId,
  CartLineId,
  CustomerId,
  LocalDate,
  LocationId,
  MinuteCount,
  Result,
  SeatId,
  SeatKeyText,
  ServiceId,
  ServiceVariantId,
  UserId,
  WaitlistRequestId,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  FIXTURE_TIME_ZONE,
  endMinute,
  localDate,
  minute,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  type SchedulingReadState,
  memorySchedulingReadPorts,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import {
  appointmentFixture,
  at,
  barberFixture,
  barberScheduleFixture,
  locationFixture,
  seatFixture,
  serviceFixture,
  termsFixture,
  until,
} from '@creativo/domains/booking/testing';
import { memoryCatalogReadPorts } from '@creativo/domains/catalog/testing';
import {
  bookingPortProviders,
  provideBookingTestI18n,
  signedIn,
} from '../../testing/booking-shell.rig';
import { BookingFlowStore } from '../booking-flow.store';
import { BookingLink, readBookingLink } from '../booking-link';
import { BookingChromeService } from '../chrome/booking-chrome.service';
import { ClientBooking } from './client-booking';

/**
 * Stand-in copy for the one sentence these specs read: the move-refused
 * panel's body, with the `{{reach}}` it sends the client to the shop with.
 * Everything else answers as its own key.
 */
const COPY: Translation = {
  booking: {
    moveRefused: {
      companions_only: { body: 'BODY:companions_only {{reach}}' },
      carried_out_of_reach: { body: 'BODY:out_of_reach {{reach}}' },
    },
    reach: { call: 'REACH:call', contact: 'REACH:contact' },
  },
};

/**
 * The day documents of `/book` the grid reads (`memorySchedulingReadPorts`)
 * — none by default: no barber is rostered on any day, the policy is the
 * default one, and no capacity month has ever been rebuilt (every day the
 * projection answers is "full").
 */
type SchedulingDocs = Partial<
  Pick<SchedulingReadState, 'schedules' | 'busyDays'>
>;

/**
 * The shell over the booking ports' doubles — the draft a `sessionStorage`
 * round trip, not a fake: the draft round-trip IS one of the behaviours
 * under test, and a fake would prove only that the store calls a method.
 */
async function renderShell(
  /**
   * The query the shell is entered with. A draft resumes ONLY on a
   * continuation, and every continuation says so in the URL — so a spec that
   * means "mid-flow reload" has to arrive the way a reload does, carrying the
   * step the machine had written. Bare (the default) is a fresh "Book now".
   */
  entryParams: Record<string, string> = {},
  /**
   * Who is signed in, and what the owner-scoped visit read answers. The
   * defaults are the anonymous visitor and "no such visit" — every deep-link
   * landing waits on an ACTIVE principal, so a spec about one says so.
   */
  options: {
    readonly principal?: Principal;
    readonly track?: BookingLinkCallPorts['trackBookingLink'];
    readonly visit?: Appointment | null;
    /** The caller's own waitlist requests. None by default. */
    readonly waitlists?: readonly WaitlistRequest[];
    /**
     * The live catalogue. Empty by default; `'pending'` barbers never
     * answer, the way a cold listener waits, and `'failed'` ones answer
     * with an error. A stream is the live list, changing as the test says.
     */
    readonly catalog?: {
      readonly services?: readonly Service[];
      readonly barbers?:
        | readonly Barber[]
        | 'pending'
        | 'failed'
        | Observable<Result<readonly Barber[], RepositoryError>>;
      /** The same, for the shops: `'pending'` never answers, `'failed'` errs. */
      readonly locations?: readonly ShopLocation[] | 'pending' | 'failed';
    };
    /** The day documents the grid reads. No barber rostered by default. */
    readonly scheduling?: SchedulingDocs;
    /** The server's answer to a move. Never asked by default. */
    readonly reschedule?: () => Result<
      { readonly appointmentId: AppointmentId },
      never
    >;
  } = {},
): Promise<ComponentFixture<ClientBooking>> {
  const catalog = options.catalog ?? {};
  const unavailable = Result.err(RepositoryError.unavailable());
  const barbersStream =
    catalog.barbers instanceof Observable ? catalog.barbers : null;
  await TestBed.configureTestingModule({
    imports: [ClientBooking],
    providers: [
      provideRouter([]),
      ...provideBookingTestI18n(COPY),
      ...bookingPortProviders({
        principal: options.principal,
        // `?repeat=` / `?reschedule=` read the visit they land; the shell
        // injects the reads whether or not a spec exercises that path.
        visits: options.visit ? [options.visit] : [],
        waitlists: options.waitlists,
        // The store holds the gateway because `commit()` is the only way an
        // appointment is created; these specs never reach the review step,
        // so every callable but a scripted move answers PIPELINE_UNKNOWN.
        gateway: scriptedGatewayPorts(
          options.reschedule === undefined
            ? {}
            : { [Callables.RescheduleAppointment]: options.reschedule },
        ),
      }),
      {
        provide: BOOKING_LINK_CALL_PORTS,
        useValue: {
          trackBookingLink:
            options.track ?? (async () => Result.ok({ accepted: true })),
        },
      },
      {
        // A landed move opens on the schedule step, which reads the grid's
        // raw day documents. None by default: these specs are about the
        // shell, not the grid.
        provide: SCHEDULING_READ_PORTS,
        useValue: memorySchedulingReadPorts(options.scheduling),
      },
      {
        // The services step reads the live catalog. These specs are about
        // the shell and the party step, so an EMPTY catalog is the honest
        // stub — the services step's own behaviour has its own spec.
        // The double, with the one member a spec fails or holds wrapped.
        provide: CATALOG_PORTS,
        useValue: {
          ...memoryCatalogReadPorts({
            services: catalog.services ?? [],
            barbers: Array.isArray(catalog.barbers) ? catalog.barbers : [],
            locations: Array.isArray(catalog.locations)
              ? catalog.locations
              : [],
          }),
          ...(catalog.barbers === 'pending'
            ? { observeBarbers: () => NEVER }
            : catalog.barbers === 'failed'
              ? { observeBarbers: () => of(unavailable) }
              : barbersStream !== null
                ? { observeBarbers: () => barbersStream }
                : {}),
          ...(catalog.locations === 'pending'
            ? { observeLocations: () => NEVER }
            : catalog.locations === 'failed'
              ? { observeLocations: () => of(unavailable) }
              : {}),
        } satisfies CatalogReadPorts,
      },
    ],
  }).compileComponents();

  // The URL is read in the shell's constructor, so it has to be in place
  // BEFORE the component exists — same as a real navigation.
  if (Object.keys(entryParams).length > 0) {
    await TestBed.inject(Router).navigate([], { queryParams: entryParams });
  }

  const fixture = TestBed.createComponent(ClientBooking);
  // The app binds the deep-link params to inputs (`withComponentInputBinding`);
  // the harness does it by hand, for the ones a spec actually sends.
  const params = new Map(Object.entries(entryParams));
  for (const name of ['repeat', 'reschedule', 'waitlist', 'day'] as const) {
    const value = params.get(name);
    if (value !== undefined) fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

/**
 * The shell, walked past WHERE.
 *
 * Step 1 is optional, so this takes the "any shop" default — every case below
 * is about what FOLLOWS the location step, and `renderShell` is what tests the
 * step itself.
 */
async function render(): Promise<ComponentFixture<ClientBooking>> {
  const fixture = await renderShell();
  click(fixture, 'booking-location-continue');
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function host(fixture: ComponentFixture<ClientBooking>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function click(fixture: ComponentFixture<ClientBooking>, testId: string): void {
  host(fixture)
    .querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)
    ?.click();
  fixture.detectChanges();
}

/**
 * Open a person's options: SELECT them, then press again.
 *
 * The first press on someone you are not on is a scope change; only a press
 * on the person you are already on offers what else can be done with them.
 */
function openSeatMenu(
  fixture: ComponentFixture<ClientBooking>,
  key: string,
): void {
  click(fixture, `booking-seat-${key}`);
  click(fixture, `booking-seat-${key}`);
}

/** Guest ids, in DOM order — from the seat pills `booking-seat-<key>`. */
function guestIds(fixture: ComponentFixture<ClientBooking>): string[] {
  return [
    ...host(fixture).querySelectorAll('[data-testid^="booking-seat-guest-"]'),
  ]
    .map((element) => element.getAttribute('data-testid') ?? '')
    .filter((testId) => /^booking-seat-guest-\d+$/.test(testId))
    .map((testId) => testId.replace('booking-seat-', ''));
}

/** An account seat's occupant — the uid and the client record beside it (D29). */
function account(uid: string, relationship: SubjectRelationship): SeatOccupant {
  return SeatOccupant.account(
    UserId.of(uid),
    CustomerId.of(`cus_${uid}`),
    relationship,
  );
}

/** One seat of a fixture visit: who, with whom, on what, and when. */
interface VisitSeat {
  readonly occupant: SeatOccupant;
  readonly barberId: string;
  /** Minutes from the shop's midnight. */
  readonly startMinutes: number;
  readonly serviceId?: string;
}

/**
 * A visit of `client-1`'s at the Center on the shop day `localDate`, as
 * stored: every seat a 45-minute fade sold at 28,00 €, the envelope and its
 * instant derived from the seats (the shop's zone placing it once).
 */
function visitOf(
  id: string,
  localDate: string,
  seats: readonly VisitSeat[],
): Appointment {
  const day = unwrapOk(LocalDate.parse(localDate));
  const stored = seats.map((seat, index) =>
    seatFixture({
      seatId: SeatId.of(`${id}-seat-${index + 1}`),
      serviceId: ServiceId.of(seat.serviceId ?? 'svc-fade'),
      barberId: BarberId.of(seat.barberId),
      startMinutes: at(0, seat.startMinutes),
      terms: Seat.termsOf(termsFixture(2800, 45), termsFixture(2800, 45)),
      occupant: seat.occupant,
    }),
  );
  const starts = stored.map((seat) => seat.startMinutes);
  const start = at(0, Math.min(...starts));
  const barberIds = [...new Set(stored.map((seat) => seat.barberId))];
  return appointmentFixture({
    id: AppointmentId.of(id),
    locationId: LocationId.of('loc-center'),
    ownerUserId: UserId.of('client-1'),
    subjectUserIds: stored.flatMap((seat) =>
      seat.seatSubject === SeatSubject.Account ? [seat.subjectUserId] : [],
    ),
    barberIds,
    busyKeys: barberIds.map((barberId) => BusyKey.of(barberId, day)),
    seats: stored,
    localDate: day,
    startMinutes: start,
    endMinutes: until(
      0,
      Math.max(...stored.map((seat) => Seat.endMinutes(seat))),
    ),
    utcEpochMs: unwrapOk(ZonedTimeSystem.toUtc(day, start, FIXTURE_TIME_ZONE)),
  });
}

/** A past visit of `client-1`'s: one fade with Ivan. */
function pastVisit(id: string): Appointment {
  return visitOf(id, '2026-07-20', [
    {
      occupant: account('client-1', SubjectRelationship.Self),
      barberId: 'ivan',
      startMinutes: 10 * 60,
    },
  ]);
}

/**
 * An upcoming visit of `client-1`'s that holds only their son — staff
 * removed the father's own seat. Only the shop can move it.
 */
function sonOnlyVisit(id: string): Appointment {
  return visitOf(id, '2026-08-20', [
    {
      occupant: account('client-son', SubjectRelationship.Companion),
      barberId: 'petar',
      startMinutes: 10 * 60,
    },
  ]);
}

/**
 * An upcoming visit of `client-1`'s with the son the shop seated beside him
 * — somebody a move carries rather than rebuilds.
 */
function fatherAndSonVisit(
  id: string,
  /** Where the son sits: Petar at 10:00, unless staff re-seated him. */
  son: { readonly barberId: string; readonly minute: number } = {
    barberId: 'petar',
    minute: 0,
  },
  /** Further companions the shop seated beside them, each on their own service. */
  others: readonly {
    readonly userId: string;
    readonly serviceId: string;
    readonly barberId: string;
  }[] = [],
): Appointment {
  return visitOf(id, '2026-08-20', [
    {
      occupant: account('client-1', SubjectRelationship.Self),
      barberId: 'ivan',
      startMinutes: 10 * 60,
    },
    {
      occupant: account('client-son', SubjectRelationship.Companion),
      barberId: son.barberId,
      startMinutes: 10 * 60 + son.minute,
    },
    ...others.map((other) => ({
      occupant: account(other.userId, SubjectRelationship.Companion),
      barberId: other.barberId,
      startMinutes: 10 * 60,
      serviceId: other.serviceId,
    })),
  ]);
}

/**
 * A live catalogue service — the fade everybody on these visits is sold, at
 * `locationIds` (every shop by default).
 */
function catalogService(
  id = 'svc-fade',
  variants: readonly {
    readonly id: string;
    readonly name: { readonly bg: string; readonly en: string };
  }[] = [],
  locationIds: readonly string[] = [],
): Service {
  return serviceFixture({
    id: ServiceId.of(id),
    name: { bg: 'Фейд', en: 'Fade' },
    description: { bg: '—', en: '—' },
    ...termsFixture(2800, 45),
    offerings: [],
    locationIds: locationIds.map((shopId) => LocationId.of(shopId)),
    variants: variants.map((variant) => ({
      variantId: ServiceVariantId.of(variant.id),
      variantIcon: null,
      name: variant.name,
      ...termsFixture(2800, 45),
    })),
    sortOrder: 1,
  });
}

/** A barber on the ACTIVE list. */
function activeBarber(id: string): Barber {
  return barberFixture({
    id: BarberId.of(id),
    name: { bg: id, en: id },
    bio: { bg: '—', en: '—' },
    yearsExperience: null,
    locationIds: [],
    sortOrder: 1,
  });
}

/** The visit's shop, with a number to dial. */
function centerShop(): ShopLocation {
  return activeShop('loc-center', {
    en: 'Creativo · Center',
    bg: 'Креативо · Център',
  });
}

/** The other active shop. */
function mladostShop(): ShopLocation {
  return activeShop('loc-mladost', {
    en: 'Creativo · Mladost',
    bg: 'Креативо · Младост',
  });
}

/** An ACTIVE shop, open 09:00–20:00 Monday to Saturday. */
function activeShop(
  id: string,
  name: { readonly en: string; readonly bg: string },
): ShopLocation {
  const open = DayHours.open(at(9), until(20));
  return locationFixture({
    id: LocationId.of(id),
    name,
    address: { en: '1 Vitosha Blvd', bg: 'бул. Витоша 1' },
    phoneE164: E164.of('+359881234567'),
    phoneDisplay: '+359 88 123 4567',
    mapUrl: `https://maps.example.com/${id}`,
    openingHours: [open, open, open, open, open, open, DayHours.closed()],
  });
}

/** Let an async landing (an owner-scoped read, then the store) finish. */
async function settle(fixture: ComponentFixture<ClientBooking>): Promise<void> {
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
}

describe('ClientBooking', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  describe('public booking links', () => {
    const fade = {
      ...catalogService(),
      offerings: [
        {
          barberId: BarberId.of('ivan'),
          overrides: [],
          ...termsFixture(2800, 45),
        },
      ],
    };
    const catalog = {
      services: [fade, catalogService('cut')],
      barbers: [activeBarber('ivan'), activeBarber('niko')],
      locations: [centerShop()],
    };
    const pair = { service: 'svc-fade', barber: 'ivan' };
    it('keeps the reloadable address until the roster resolves, then consumes the link once across Back', async () => {
      const roster = new Subject<Result<readonly Barber[], RepositoryError>>();
      const sent: BookingLinkCall[] = [];
      const fixture = await renderShell(pair, {
        catalog: { ...catalog, barbers: roster },
        track: async (call) => {
          sent.push(call);
          return Result.ok({ accepted: true });
        },
      });
      const router = TestBed.inject(Router);
      expect(router.url).toContain('service=svc-fade');
      expect(sent).toEqual([]);
      roster.next(Result.ok(catalog.barbers));
      await settle(fixture);
      expect(router.url).toContain('step=services');
      expect(router.url).not.toContain('service=');
      click(fixture, 'booking-add-to-bag');
      const store = fixture.debugElement.injector.get(BookingFlowStore);
      const linked = store.bookingLink;
      fixture.componentRef.setInput('step', 'services');
      await settle(fixture);
      store.next();
      await settle(fixture);
      fixture.componentRef.setInput('step', 'schedule');
      await settle(fixture);
      fixture.componentRef.setInput('step', 'services');
      await settle(fixture);
      expect(store.step()).toBe(BookingFlowStep.Services);
      expect(store.bookingLink).toEqual(linked);
      expect(sent.map((call) => call.event)).toEqual([BookingLinkEvent.Open]);
    });

    it('credits a pair once only when the booked line has both requested choices', async () => {
      const sent: BookingLinkCall[] = [];
      const track = async (call: BookingLinkCall) => {
        sent.push(call);
        return Result.ok({ accepted: true });
      };
      const fixture = await renderShell(pair, { catalog, track });
      const attribution = fixture.debugElement.injector.get(BookingLink);
      const store = fixture.debugElement.injector.get(BookingFlowStore);
      const origin = store.bookingLink;
      const visit = AppointmentId.of('link-visit');
      const slot = {
        lineId: CartLineId.of('line-0'),
        barberId: BarberId.of('ivan'),
        startMinutes: minute(600),
        endMinutes: endMinute(645),
      };
      const mark = vi.fn();
      vi.stubGlobal('performance', { mark });
      try {
        attribution.confirm(visit, FADE_BAG, [
          { ...slot, barberId: BarberId.of('niko') },
          { ...slot, lineId: CartLineId.of('line-1') },
        ]);
        expect(mark).not.toHaveBeenCalled();
        store.rememberLink(origin);
        attribution.confirm(visit, FADE_BAG, [slot]);
        attribution.confirm(visit, FADE_BAG, [slot]);
        expect(mark.mock.calls).toEqual([['booking-link.both.confirmed']]);
      } finally {
        vi.unstubAllGlobals();
      }
      await settle(fixture);
      expect(sent).toEqual([
        {
          event: BookingLinkEvent.Open,
          attemptId: origin?.linkAttemptId,
          serviceId: pair.service,
          barberId: pair.barber,
          appointmentId: null,
        },
        {
          event: BookingLinkEvent.Confirmed,
          attemptId: origin?.linkAttemptId,
          serviceId: pair.service,
          barberId: pair.barber,
          appointmentId: visit,
        },
      ]);
    });

    it('resumes one anonymous link on sign-in and retries a lost reply using the same key', async () => {
      const sent: BookingLinkCall[] = [];
      const track = async (call: BookingLinkCall) => {
        sent.push(call);
        if (sent.length === 3) throw new Error('lost confirmation reply');
        return Result.ok({ accepted: true });
      };
      const first = await renderShell(
        { ...pair, campaign: 'never-record-this' },
        { catalog, track },
      );
      click(first, 'booking-add-to-bag');
      const origin =
        first.debugElement.injector.get(BookingFlowStore).bookingLink;
      expect(origin).not.toBeNull();
      TestBed.resetTestingModule();
      const resumed = await renderShell(
        { step: 'services' },
        {
          catalog,
          track,
          principal: signedIn('client-1'),
        },
      );
      const flow = resumed.debugElement.injector.get(BookingFlowStore);
      expect(flow.bookingLink).toEqual(origin);
      expect(sent.map((call) => call.event)).toEqual([
        BookingLinkEvent.Open,
        BookingLinkEvent.Open,
      ]);
      const link = resumed.debugElement.injector.get(BookingLink);
      const appointmentId = AppointmentId.of('confirmed-link');
      const slot = {
        lineId: CartLineId.of('line-0'),
        barberId: BarberId.of('ivan'),
        startMinutes: minute(600),
        endMinutes: endMinute(645),
      };
      link.confirm(appointmentId, FADE_BAG, [slot]);
      link.confirm(appointmentId, FADE_BAG, [slot]);
      await settle(resumed);
      const open = {
        event: BookingLinkEvent.Open,
        attemptId: origin?.linkAttemptId,
        serviceId: pair.service,
        barberId: pair.barber,
        appointmentId: null,
      };
      const confirmed = {
        ...open,
        event: BookingLinkEvent.Confirmed,
        appointmentId,
      };
      expect(sent).toEqual([open, open, confirmed, confirmed]);
      expect(flow.bookingLink).toBeNull();
    });

    it('forgets a linked draft if another signed-in account takes over', async () => {
      const first = await renderShell(pair, {
        catalog,
        principal: signedIn('client-1'),
      });
      click(first, 'booking-add-to-bag');
      expect(
        first.debugElement.injector.get(BookingFlowStore).bookingLink,
      ).not.toBeNull();
      TestBed.resetTestingModule();
      const other = await renderShell(
        { step: 'services' },
        {
          catalog,
          principal: signedIn('client-2'),
        },
      );
      expect(
        other.debugElement.injector.get(BookingFlowStore).bookingLink,
      ).toBeNull();
    });

    it('sends only parseable stale targets and never credits a recovered booking', async () => {
      const sent: BookingLinkCall[] = [];
      const track = async (call: BookingLinkCall) => {
        sent.push(call);
        return Result.ok({ accepted: true });
      };
      const stale = await renderShell(
        { service: 'removed', campaign: 'private' },
        { catalog, track },
      );
      expect(
        stale.debugElement.injector.get(BookingFlowStore).bookingLink,
      ).toBeNull();
      TestBed.resetTestingModule();
      await renderShell(
        { service: 'bad/path', barber: 'ivan' },
        { catalog, track },
      );
      expect(sent).toEqual([
        {
          event: BookingLinkEvent.Stale,
          attemptId: expect.any(String),
          serviceId: 'removed',
          barberId: null,
          appointmentId: null,
        },
      ]);
    });

    it('drops another account’s saved party and bag on a public link', async () => {
      const previous = await renderShell(pair, {
        catalog,
        principal: signedIn('client-1'),
      });
      click(previous, 'booking-add-to-bag');
      const store = previous.debugElement.injector.get(BookingFlowStore);
      store.addGuest('Private guest');
      expect(store.lineCount()).toBe(1);
      TestBed.resetTestingModule();
      const next = await renderShell(pair, {
        catalog,
        principal: signedIn('client-2'),
      });
      const fresh = next.debugElement.injector.get(BookingFlowStore);
      expect(fresh.lineCount()).toBe(0);
      expect(fresh.party()?.members).toHaveLength(1);
    });
    const button = (fixture: ComponentFixture<ClientBooking>, name: string) =>
      host(fixture).querySelector<HTMLButtonElement>(
        '[data-testid="' + name + '"]',
      );

    it('opens the requested service but still asks for its performer and waits for Add', async () => {
      const fixture = await renderShell({ service: pair.service }, { catalog });
      expect(
        button(fixture, 'booking-barber-menu')?.hasAttribute('data-unset'),
      ).toBe(true);
      expect(button(fixture, 'booking-add-to-bag')?.disabled).toBe(true);
      expect(
        host(fixture).querySelector('[data-testid="share-booking-link"]'),
      ).not.toBeNull();
      expect(
        fixture.debugElement.injector.get(BookingFlowStore).lineCount(),
      ).toBe(0);
    });

    it('lands a public pair once and preserves a same-tab bag when the next link is opened', async () => {
      const fixture = await renderShell(pair, { catalog });
      expect(button(fixture, 'booking-barber-menu')?.textContent).toContain(
        'ivan',
      );
      expect(TestBed.inject(Router).url).not.toContain('barber=');
      click(fixture, 'booking-add-to-bag');
      const before = fixture.debugElement.injector.get(BookingFlowStore);
      expect(before.lineCount()).toBe(1);
      const cart = before.cart();
      TestBed.resetTestingModule();
      const other = await renderShell({ service: 'cut' }, { catalog });
      expect(other.debugElement.injector.get(BookingFlowStore).cart()).toEqual(
        cart,
      );
      expect(button(other, 'booking-barber-menu')).not.toBeNull();
    });

    it('filters a barber’s public shelf, offers a way back to all services and honors the clear', async () => {
      const fixture = await renderShell({ barber: 'ivan' }, { catalog });
      expect(button(fixture, 'service-card-cut')).toBeNull();
      expect(button(fixture, 'service-card-svc-fade')).not.toBeNull();
      click(fixture, 'booking-link-clear');
      await settle(fixture);
      expect(
        fixture.debugElement.injector.get(BookingFlowStore).bookingLink,
      ).toBeNull();
      expect(button(fixture, 'service-card-cut')).not.toBeNull();
      click(fixture, 'service-card-svc-fade');
      await settle(fixture);
      expect(
        button(fixture, 'booking-barber-menu')?.hasAttribute('data-unset'),
      ).toBe(true);
    });

    it('waits for the public roster and recovers when the linked performer leaves', async () => {
      const roster = new BehaviorSubject(Result.ok(catalog.barbers));
      const fixture = await renderShell(pair, {
        catalog: { ...catalog, barbers: roster },
      });
      expect(button(fixture, 'booking-add-to-bag')?.disabled).toBe(false);
      roster.next(Result.ok([activeBarber('niko')]));
      await settle(fixture);
      expect(button(fixture, 'booking-add-to-bag')).toBeNull();
      expect(button(fixture, 'booking-link-stale')).not.toBeNull();
      expect(
        fixture.debugElement.injector.get(BookingFlowStore).bookingLink,
      ).toBeNull();
      click(fixture, 'service-card-cut');
      await settle(fixture);
      expect(button(fixture, 'booking-barber-menu')).not.toBeNull();
    });

    const unavailable: Record<string, string>[] = [
      { service: 'removed' },
      { service: 'bad/id' },
      { service: 'addon' },
      { barber: 'former' },
      { service: pair.service, barber: 'niko' },
    ];
    it.each(unavailable)(
      'falls back to the public shelf for %j',
      async (params) => {
        const addon = { ...catalogService('addon'), upsellOnly: true };
        const fixture = await renderShell(params, {
          catalog: { ...catalog, services: [...catalog.services, addon] },
        });
        expect(button(fixture, 'booking-link-stale')).not.toBeNull();
        expect(button(fixture, 'service-card-svc-fade')).not.toBeNull();
        expect(button(fixture, 'booking-add-to-bag')).toBeNull();
      },
    );

    it('never applies a public hint over a private continuation or trusts a repeated id', () => {
      for (const key of ['step', 'repeat', 'waitlist', 'reschedule']) {
        expect(
          readBookingLink(convertToParamMap({ ...pair, [key]: 'private' })),
        ).toBeNull();
      }
      const duplicate = convertToParamMap({ service: ['cut', 'svc-fade'] });
      expect(readBookingLink(duplicate)?.invalid).toBe(true);
    });

    it('allows manual copying if both browser handoff options are missing', async () => {
      const fixture = await renderShell(pair, { catalog });
      click(fixture, 'share-booking-link');
      await settle(fixture);
      const field = host(fixture).querySelector<HTMLInputElement>(
        '[data-testid="share-booking-address"]',
      );
      expect(field?.readOnly).toBe(true);
      expect(field?.value).toBe(
        window.location.origin + '/book?service=svc-fade&barber=ivan',
      );
    });
  });

  it('binds the v2 E2E selector contract (blueprint §5.3)', async () => {
    const fixture = await render();
    // `booking-machine`, not `booking-page` — the blueprint pins this name.
    expect(host(fixture).getAttribute('data-testid')).toBe('booking-machine');
    expect(host(fixture).getAttribute('data-state')).toBe('services');
  });

  it('lands on the catalog straight after WHERE — nobody else to declare', async () => {
    // A screen whose only question is "anyone else?" is one most bookings
    // walk past, so it is gone: the party is assembled on the catalog itself.
    const fixture = await render();
    expect(guestIds(fixture)).toHaveLength(0);
    expect(
      host(fixture).querySelector('[data-testid="booking-catalog"]'),
    ).not.toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-back"]'),
    ).not.toBeNull();
  });

  it('opens on WHERE — a map, a list, and no way back from step one', async () => {
    // `render()` walks past this step because everything else is about what
    // follows it; this case is the step itself.
    const fixture = await renderShell();

    expect(host(fixture).getAttribute('data-state')).toBe('location');
    expect(
      host(fixture).querySelector('[data-testid="booking-location-map"]'),
    ).not.toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-location-sheet"]'),
    ).not.toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-back"]'),
    ).toBeNull();
  });

  it('reuses one map for Back but removes location controls while shopping', async () => {
    const fixture = await renderShell();
    const map = host(fixture).querySelector(
      '[data-testid="booking-location-map"]',
    );
    expect(map).not.toBeNull();
    click(fixture, 'booking-location-continue');
    const step = map?.closest('lib-booking-location-step');
    expect(step?.hasAttribute('inert')).toBe(true);
    expect(
      host(fixture).querySelector('[data-testid="booking-location-row"]'),
    ).toBeNull();
    click(fixture, 'booking-back');
    expect(
      host(fixture).querySelector('[data-testid="booking-location-map"]'),
    ).toBe(map);
    // The map stays inert while WebGL loads or is unavailable. The list
    // must return to the tab order immediately, even in jsdom.
    expect(step?.hasAttribute('inert')).toBe(false);
    const row = host(fixture).querySelector(
      '[data-testid="booking-location-row"]',
    );
    expect(row).not.toBeNull();
    expect(row?.closest('[inert]')).toBeNull();
  });

  it('offers "any shop" as a first-class row, selected until told otherwise', async () => {
    // Optional means answerable, not skippable: the row names what happens
    // ("wherever is soonest") instead of naming what you are avoiding.
    const fixture = await renderShell();

    const rows = [
      ...host(fixture).querySelectorAll('[data-testid="booking-location-row"]'),
    ];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.getAttribute('data-location')).toBe('any');
    expect(rows[0]?.getAttribute('aria-pressed')).toBe('true');
  });

  it('says the shops did not load, with a retry — not a list of «any shop» alone', async () => {
    // A failed read is neither "no shop" nor "still loading", and the times
    // after this step are judged on shops it never brought.
    const fixture = await renderShell({}, { catalog: { locations: 'failed' } });

    expect(
      host(fixture).querySelector('[data-testid="booking-location-error"]'),
    ).not.toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-location-retry"]'),
    ).not.toBeNull();
    expect(
      host(fixture).querySelectorAll('[data-testid="booking-location-row"]'),
    ).toHaveLength(0);
    expect(
      host(fixture).querySelector('[data-testid="booking-location-continue"]'),
    ).toBeNull();
  });

  it('hides the person scope until there IS a party, then shows everyone', async () => {
    // A scope control with one option asks a question that has one answer.
    const fixture = await render();
    expect(
      host(fixture).querySelector('[data-testid="booking-seat-scope"]'),
    ).toBeNull();

    click(fixture, 'booking-add-guest');
    expect(
      host(fixture).querySelector('[data-testid="booking-seat-scope"]'),
    ).not.toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-seat-self"]'),
    ).not.toBeNull();
    expect(guestIds(fixture)).toEqual(['guest-0']);
  });

  it('adds a guest and hands the catalog straight to them', async () => {
    // Adding someone and then having to find them is a second step wearing
    // the first one's clothes.
    const fixture = await render();
    click(fixture, 'booking-add-guest');

    expect(
      host(fixture)
        .querySelector('[data-testid="booking-seat-guest-0"]')
        ?.hasAttribute('data-selected'),
    ).toBe(true);
  });

  it('never resurrects a guest id after add → remove → add (§7.7)', async () => {
    const fixture = await render();
    click(fixture, 'booking-add-guest');
    expect(guestIds(fixture)).toEqual(['guest-0']);

    openSeatMenu(fixture, 'guest-0');
    click(fixture, 'booking-seat-remove-guest-0');
    expect(guestIds(fixture)).toHaveLength(0);

    click(fixture, 'booking-add-guest');
    // guest-1, NOT guest-0 — the roster length went 1 → 0 → 1 exactly as in
    // v2's bug, and the id must still move forward.
    expect(guestIds(fixture)).toEqual(['guest-1']);
  });

  it('stops at the party cap and says why instead of leaving a dead control', async () => {
    const fixture = await render();
    // The booker holds one seat, so MAX - 1 taps fill the party.
    const max = BookingPolicy.DEFAULT.maxPartySize;
    for (let i = 0; i < max - 1; i++) {
      click(fixture, 'booking-add-guest');
    }
    expect(guestIds(fixture)).toHaveLength(max - 1);

    // No disabled control left hanging — the button is simply gone.
    expect(
      host(fixture).querySelector('[data-testid="booking-add-guest"]'),
    ).toBeNull();
  });

  it('advances to services and reveals the back affordance', async () => {
    const fixture = await render();

    expect(host(fixture).getAttribute('data-state')).toBe('services');
    expect(
      host(fixture).querySelector('[data-testid="booking-back"]'),
    ).not.toBeNull();

    // Back from the catalog is WHERE now — the party step it used to land on
    // is gone.
    click(fixture, 'booking-back');
    expect(host(fixture).getAttribute('data-state')).toBe('location');
  });

  // Regression: the URL→state effect used to read the store's own signals
  // WITHOUT `untracked`, so it re-ran on every state change. At the instant
  // `next()` advanced, the `?step=` input still held the previous step, and
  // the effect read that lag as a browser-Back and rewound the advance it
  // had just seen — the wizard could not leave step 1. Caught in the
  // browser, not here, because the input never changes in a bare TestBed.
  it('does not rewind an advance while the ?step= param is still catching up', async () => {
    const fixture = await renderShell();
    // The URL is where it was before the tap…
    fixture.componentRef.setInput('step', 'location');
    fixture.detectChanges();

    // …and the tap advances the machine ahead of it.
    click(fixture, 'booking-location-continue');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host(fixture).getAttribute('data-state')).toBe('services');
  });

  it('rewinds exactly one step when ?step= moves backward (browser Back)', async () => {
    const fixture = await render();
    // The URL catches up with the advance first — otherwise this is the
    // lagging-param case above, not a Back.
    fixture.componentRef.setInput('step', 'services');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host(fixture).getAttribute('data-state')).toBe('services');

    fixture.componentRef.setInput('step', 'location');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host(fixture).getAttribute('data-state')).toBe('location');
  });

  it('ignores a ?step= that runs AHEAD — a URL cannot skip the wizard', async () => {
    const fixture = await render();

    // Hand-typed, or a browser Forward after a Back. Every forward
    // transition has a precondition the machine checks; an address bar
    // cannot satisfy one.
    fixture.componentRef.setInput('step', 'review');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host(fixture).getAttribute('data-state')).toBe('services');
  });

  it('persists the party AND the monotonic counter across a remount', async () => {
    const fixture = await render();
    click(fixture, 'booking-add-guest');
    click(fixture, 'booking-add-guest');
    openSeatMenu(fixture, 'guest-0');
    click(fixture, 'booking-seat-remove-guest-0');
    expect(guestIds(fixture)).toEqual(['guest-1']);

    // Remount against the same sessionStorage — what a mid-flow reload does,
    // landing on the URL the machine had written.
    TestBed.resetTestingModule();
    const restored = await renderShell({ step: 'services' });
    expect(guestIds(restored)).toEqual(['guest-1']);

    // The counter survived too: without it the next guest would be handed
    // `guest-0`, the id that was already removed.
    click(restored, 'booking-add-guest');
    expect(guestIds(restored)).toEqual(['guest-1', 'guest-2']);
  });

  it('starts a FRESH booking when /book is entered with no step in the URL', async () => {
    const fixture = await render();
    click(fixture, 'booking-add-guest');
    expect(guestIds(fixture)).toEqual(['guest-0']);

    // Tapping "Book now" — a bare `/book`, the same tab, a draft still in
    // storage. Landing three steps into someone else's half-finished booking
    // is the wizard answering a question nobody asked.
    TestBed.resetTestingModule();
    const entered = await renderShell();

    expect(host(entered).getAttribute('data-state')).toBe('location');
    expect(guestIds(entered)).toEqual([]);
  });

  it('drops the stale draft on a fresh entry, so the next reload cannot resurrect it', async () => {
    const fixture = await render();
    click(fixture, 'booking-add-guest');
    expect(guestIds(fixture)).toEqual(['guest-0']);

    TestBed.resetTestingModule();
    await renderShell();

    // A reload right after the fresh entry: the URL says continuation, but
    // there is nothing left to continue — the party is empty, not the one
    // abandoned two mounts ago.
    TestBed.resetTestingModule();
    const reloaded = await renderShell({ step: 'services' });
    expect(guestIds(reloaded)).toEqual([]);
  });
});

describe('ClientBooking — the sign-in round trip keeps the booking source', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('restores the draft on a continuation that still carries ?repeat — it used to throw it away', async () => {
    const fixture = await render();
    click(fixture, 'booking-add-guest');
    expect(guestIds(fixture)).toEqual(['guest-0']);

    // Back from /auth: `?step=` says continuation, `?repeat=` rides along.
    TestBed.resetTestingModule();
    const back = await renderShell({ step: 'services', repeat: 'appt-source' });

    expect(host(back).getAttribute('data-state')).toBe('services');
    expect(guestIds(back)).toEqual(['guest-0']);
  });

  it('still starts fresh on a ?repeat arrival with no step — a new prefilled flow', async () => {
    const fixture = await render();
    click(fixture, 'booking-add-guest');

    TestBed.resetTestingModule();
    const entered = await renderShell({ repeat: 'appt-source' });

    expect(guestIds(entered)).toEqual([]);
  });

  // pass D, D-4: `?repeat=` is parsed ONCE, at the shell's edge. Text that
  // is no appointment id reads no visit — the silent fall-through to the
  // ordinary entry it always was.
  it('falls through to the ordinary entry for a ?repeat whose text is no appointment id', async () => {
    const fixture = await renderShell(
      { repeat: 'appt/source' },
      { principal: signedIn('client-1'), visit: pastVisit('appt-source') },
    );
    await settle(fixture);

    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(store.bookedFrom()).toBeNull();
    expect(store.lineCount()).toBe(0);
    expect(host(fixture).getAttribute('data-state')).toBe('location');
  });

  it('attaches the repeated visit once signed in, without replacing the bag the person built', async () => {
    const fixture = await render();
    click(fixture, 'booking-add-guest');

    TestBed.resetTestingModule();
    const back = await renderShell(
      { step: 'services', repeat: 'appt-source' },
      { principal: signedIn('client-1'), visit: pastVisit('appt-source') },
    );
    await settle(back);

    const store = back.debugElement.injector.get(BookingFlowStore);
    expect(store.bookedFrom()).toBe('appt-source');
    // Their party, not the old visit's: nobody's bag was overwritten.
    expect(guestIds(back)).toEqual(['guest-0']);
    expect(host(back).getAttribute('data-state')).toBe('services');
  });
});

describe('ClientBooking — «the same again» books what today’s catalogue can', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  /** The landed bag's lines, as service and barber (`null`: no barber chosen). */
  function landedLines(fixture: ComponentFixture<ClientBooking>): readonly {
    readonly serviceId: string;
    readonly barberId: string | null;
  }[] {
    const cart = fixture.debugElement.injector.get(BookingFlowStore).cart();
    return (cart?.cartSeats ?? []).flatMap((seat) =>
      seat.lines.map((line) => ({
        serviceId: line.serviceId,
        barberId: line.barberId,
      })),
    );
  }

  it('keeps the barber who did it while he is listed and performs the service', async () => {
    const fixture = await renderShell(
      { repeat: 'appt-source' },
      {
        principal: signedIn('client-1'),
        visit: pastVisit('appt-source'),
        catalog: {
          services: [catalogService()],
          barbers: [activeBarber('ivan')],
        },
      },
    );
    await settle(fixture);

    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(store.bookedFrom()).toBe('appt-source');
    expect(landedLines(fixture)).toEqual([
      { serviceId: 'svc-fade', barberId: 'ivan' },
    ]);
  });

  it('leaves the barber open when he is off the public list — never a chair nobody can book', async () => {
    const fixture = await renderShell(
      { repeat: 'appt-source' },
      {
        principal: signedIn('client-1'),
        visit: pastVisit('appt-source'),
        catalog: {
          services: [catalogService()],
          barbers: [activeBarber('petar')],
        },
      },
    );
    await settle(fixture);

    expect(landedLines(fixture)).toEqual([
      { serviceId: 'svc-fade', barberId: null },
    ]);
  });

  it('falls through to the ordinary entry when nothing of the visit is offered any more', async () => {
    const fixture = await renderShell(
      { repeat: 'appt-source' },
      {
        principal: signedIn('client-1'),
        visit: pastVisit('appt-source'),
        catalog: {
          services: [catalogService('svc-other')],
          barbers: [activeBarber('ivan')],
        },
      },
    );
    await settle(fixture);

    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(store.lineCount()).toBe(0);
    expect(store.bookedFrom()).toBeNull();
  });

  it('waits for the barbers before it rebuilds the bag, then books what it can', async () => {
    const barbers = new BehaviorSubject<
      Result<readonly Barber[], RepositoryError> | undefined
    >(undefined);
    const fixture = await renderShell(
      { repeat: 'appt-source' },
      {
        principal: signedIn('client-1'),
        visit: pastVisit('appt-source'),
        catalog: {
          services: [catalogService()],
          barbers: barbers.pipe(
            filter(
              (answer): answer is Result<readonly Barber[], RepositoryError> =>
                answer !== undefined,
            ),
          ),
        },
      },
    );
    await settle(fixture);
    expect(landedLines(fixture)).toEqual([]);

    barbers.next(Result.ok([activeBarber('ivan')]));
    await settle(fixture);
    expect(landedLines(fixture)).toEqual([
      { serviceId: 'svc-fade', barberId: 'ivan' },
    ]);
  });
});

describe('ClientBooking — a move link that cannot move', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  function refusal(fixture: ComponentFixture<ClientBooking>): Element | null {
    return host(fixture).querySelector('[data-testid="booking-move-refused"]');
  }

  it('says the shop moves a visit that holds only a companion — instead of opening a flow that would book a second one', async () => {
    const fixture = await renderShell(
      { reschedule: 'appt-son' },
      { principal: signedIn('client-1'), visit: sonOnlyVisit('appt-son') },
    );
    await settle(fixture);

    expect(refusal(fixture)?.getAttribute('data-reason')).toBe(
      'companions_only',
    );
    // No wizard under it: nothing to continue, nothing to confirm.
    expect(
      host(fixture).querySelector('[data-testid="booking-location-continue"]'),
    ).toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-back"]'),
    ).toBeNull();
    // The way out that always exists; the call needs the shop's number,
    // which this empty catalogue does not have.
    expect(
      host(fixture).querySelector(
        '[data-testid="booking-move-refused-appointments"]',
      ),
    ).not.toBeNull();
    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(store.isRescheduling()).toBe(false);
    expect(store.lineCount()).toBe(0);
  });

  it('says to GET IN TOUCH, not to call, when the page has no number to dial', async () => {
    // The shop is missing from this (empty) catalogue, so no call button —
    // and the copy must not promise one.
    const fixture = await renderShell(
      { reschedule: 'appt-son' },
      { principal: signedIn('client-1'), visit: sonOnlyVisit('appt-son') },
    );
    await settle(fixture);

    expect(
      host(fixture)
        .querySelector('[data-testid="booking-move-refused-body"]')
        ?.textContent?.trim(),
    ).toBe('BODY:companions_only REACH:contact');
    expect(
      host(fixture).querySelector('[data-testid="booking-move-refused-call"]'),
    ).toBeNull();
  });

  it('says to CALL — beside the call button — once the catalogue knows the shop', async () => {
    const fixture = await renderShell(
      { reschedule: 'appt-son' },
      {
        principal: signedIn('client-1'),
        visit: sonOnlyVisit('appt-son'),
        catalog: { locations: [centerShop()] },
      },
    );
    await settle(fixture);

    expect(
      host(fixture)
        .querySelector('[data-testid="booking-move-refused-body"]')
        ?.textContent?.trim(),
    ).toBe('BODY:companions_only REACH:call');
    expect(
      host(fixture)
        .querySelector('[data-testid="booking-move-refused-call"]')
        ?.getAttribute('href'),
    ).toBe('tel:+359881234567');
  });

  it('refuses a move link whose visit cannot be read, rather than falling through to a blank bookable flow', async () => {
    const fixture = await renderShell(
      { reschedule: 'appt-gone' },
      { principal: signedIn('client-1'), visit: null },
    );
    await settle(fixture);

    expect(refusal(fixture)?.getAttribute('data-reason')).toBe('unavailable');
    expect(
      host(fixture).querySelector('[data-testid="booking-location-continue"]'),
    ).toBeNull();
  });

  // pass D, D-4: the shell parses `?reschedule=` ONCE, at its edge
  // (`AppointmentId.parse`). Text that is no appointment id — a `/` in it,
  // or nothing but blanks — is refused exactly as a visit that cannot be
  // read always was: the refusal panel, never a bookable flow.
  it.each(['appt/moving', ' '])(
    'refuses a move link whose text is no appointment id (%j), as a visit that cannot be read',
    async (link) => {
      const fixture = await renderShell(
        { reschedule: link },
        { principal: signedIn('client-1'), visit: pastVisit('appt-moving') },
      );
      await settle(fixture);

      expect(refusal(fixture)?.getAttribute('data-reason')).toBe('unavailable');
      expect(
        host(fixture).querySelector(
          '[data-testid="booking-location-continue"]',
        ),
      ).toBeNull();
      const store = fixture.debugElement.injector.get(BookingFlowStore);
      expect(store.isRescheduling()).toBe(false);
    },
  );

  it('never reuses a restored move another account read — it is re-read, and refused for this one', async () => {
    // client-1 lands the move; the tab then comes back signed in as client-2.
    const first = await renderShell(
      { reschedule: 'appt-moving' },
      { principal: signedIn('client-1'), visit: pastVisit('appt-moving') },
    );
    await settle(first);
    expect(
      first.debugElement.injector.get(BookingFlowStore).rescheduleOf(),
    ).toBe('appt-moving');

    TestBed.resetTestingModule();
    const fixture = await renderShell(
      { step: 'schedule', reschedule: 'appt-moving' },
      // The owner-scoped read answers nothing for somebody else's visit.
      { principal: signedIn('client-2'), visit: null },
    );
    await settle(fixture);

    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(store.isRescheduling()).toBe(false);
    expect(refusal(fixture)?.getAttribute('data-reason')).toBe('unavailable');
  });

  it('re-reads a restored move’s facts from the stored visit on a reload, and keeps the bag', async () => {
    const catalog = {
      services: [catalogService()],
      barbers: [
        activeBarber('ivan'),
        activeBarber('petar'),
        activeBarber('niko'),
      ],
    };
    const first = await renderShell(
      { reschedule: 'appt-moving' },
      {
        principal: signedIn('client-1'),
        visit: fatherAndSonVisit('appt-moving'),
        catalog,
      },
    );
    await settle(first);
    expect(
      first.debugElement.injector
        .get(BookingFlowStore)
        .moveRiders()
        .map((rider) => rider.barberId),
    ).toEqual(['petar']);

    // The tab reloads after staff re-seated the son: Niko, at 10:30.
    TestBed.resetTestingModule();
    const rebuilt = vi.spyOn(BookingFlowStore.prototype, 'rescheduleFrom');
    const fixture = await renderShell(
      { step: 'schedule', reschedule: 'appt-moving' },
      {
        principal: signedIn('client-1'),
        visit: fatherAndSonVisit('appt-moving', {
          barberId: 'niko',
          minute: 30,
        }),
        catalog,
      },
    );
    await settle(fixture);

    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(store.rescheduleOf()).toBe('appt-moving');
    expect(
      store.moveRiders().map((rider) => [rider.barberId, rider.offsetMinutes]),
    ).toEqual([['niko', 30]]);
    // The restored bag stands: the move's facts were re-read, not the bag
    // rebuilt over what the client had.
    expect(rebuilt).not.toHaveBeenCalled();
    rebuilt.mockRestore();
  });

  it('moves a visit the cart CAN name exactly as before — no refusal', async () => {
    const fixture = await renderShell(
      { reschedule: 'appt-moving' },
      { principal: signedIn('client-1'), visit: pastVisit('appt-moving') },
    );
    await settle(fixture);

    expect(refusal(fixture)).toBeNull();
    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(store.rescheduleOf()).toBe('appt-moving');
    expect(host(fixture).getAttribute('data-state')).toBe('schedule');
  });
});

// The FEATURE half of the rider filter: the schedule step hands the carried
// seats to the day query, pinned and measured. Whether the grid then drops a
// time is the engine's (`availability.spec.ts`, riders) and the use case's to
// forward — pinned there, not here.
describe('ClientBooking — a move asks the grid to keep room for who it carries', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function landMove(): Promise<ComponentFixture<ClientBooking>> {
    const fixture = await renderShell(
      { reschedule: 'appt-moving' },
      {
        principal: signedIn('client-1'),
        visit: fatherAndSonVisit('appt-moving'),
        // Everybody still served here, so the move opens on its grid.
        catalog: {
          services: [catalogService()],
          barbers: [activeBarber('ivan'), activeBarber('petar')],
          locations: [centerShop()],
        },
      },
    );
    await settle(fixture);
    return fixture;
  }

  // Every day query of the move (the calendar's exact days, the time sheet)
  // reads its riders and its release off the store — `DayQuery.riders` /
  // `.release` are `availabilityRiders()` / `moveRelease()` — so what the
  // store holds once the move landed is what each query is asked with.
  it('sends the son the server carries with every day query of the move', async () => {
    const fixture = await landMove();

    expect(host(fixture).getAttribute('data-state')).toBe('schedule');
    expect(
      host(fixture).querySelector('[data-testid="booking-move-refused"]'),
    ).toBeNull();
    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(
      store.availabilityRiders().map((rider) => ({
        barberId: rider.barberId,
        offsetMinutes: rider.offsetMinutes,
        durationMinutes: rider.terms.durationMinutes,
      })),
    ).toEqual([{ barberId: 'petar', offsetMinutes: 0, durationMinutes: 45 }]);
  });

  it('hands the visit’s own chairs back on every day query, so they never block its move', async () => {
    const fixture = await landMove();

    // Both chairs — the father's the cart rebuilds AND the son's it carries:
    // the server subtracts the whole visit before it re-places it. Minutes
    // of the visit's own shop day.
    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(store.moveLocalDate()).toBe('2026-08-20');
    expect(
      store.moveRelease().map((chair) => [chair.barberId, chair.startMinutes]),
    ).toEqual([
      ['ivan', 10 * 60],
      ['petar', 10 * 60],
    ]);
  });
});

describe('ClientBooking — the moved visit’s own day on the calendar', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  function day(
    fixture: ComponentFixture<ClientBooking>,
    key: string,
  ): HTMLButtonElement | null {
    return host(fixture).querySelector<HTMLButtonElement>(
      `[data-testid="booking-day"][data-day-key="${key}"]`,
    );
  }

  /**
   * The visit's day as the documents store it: Ivan and Petar rostered
   * 10:00–10:45 at Center on Thursdays and nothing else, both taken by the
   * visit's own chairs on 2026-08-20. With `neighbour`, somebody ELSE is
   * booked straight after on both chairs and each barber needs a quarter of
   * an hour to turn the chair round: the visit's chairs handed back still
   * leave too little for a 45-minute cut — the day is genuinely full.
   */
  function visitDay(neighbour: boolean): SchedulingDocs {
    const visitDate = unwrapOk(LocalDate.parse('2026-08-20'));
    const ids = ['ivan', 'petar'].map((id) => BarberId.of(id));
    return {
      schedules: ids.map((id) =>
        barberScheduleFixture({
          id,
          turnaroundMinutes: unwrapOk(MinuteCount.of(neighbour ? 15 : 0)),
          versions: [
            {
              seq: 1,
              effectiveFromLocalDate: unwrapOk(LocalDate.parse('2026-01-01')),
              effectiveToLocalDate: null,
              breaks: [],
              segments: [
                ShiftSegment.of(
                  Weekday.Thu,
                  LocationId.of('loc-center'),
                  at(10),
                  until(10, 45),
                ),
              ],
            },
          ],
        }),
      ),
      busyDays: ids.map((id): BarberBusyDay => ({
        holds: [],
        id: BarberBusyDayId.of(BusyKey.of(id, visitDate)),
        barberId: id,
        localDate: visitDate,
        utcEpochMs: ZonedTimeSystem.startOfLocalDay(
          visitDate,
          FIXTURE_TIME_ZONE,
        ),
        blocks: [
          MinuteBlock.of(at(10), until(10, 45), BlockKind.Busy),
          ...(neighbour
            ? [MinuteBlock.of(at(10, 45), until(11), BlockKind.Busy)]
            : []),
        ],
      })),
    };
  }

  async function landMove(
    neighbour: boolean,
  ): Promise<ComponentFixture<ClientBooking>> {
    // No capacity month was ever rebuilt: every day the projection answers
    // is "full", the visit's own chairs included.
    const fixture = await renderShell(
      { reschedule: 'appt-moving' },
      {
        principal: signedIn('client-1'),
        visit: fatherAndSonVisit('appt-moving'),
        catalog: {
          services: [catalogService()],
          barbers: [activeBarber('ivan'), activeBarber('petar')],
          locations: [centerShop()],
        },
        scheduling: visitDay(neighbour),
      },
    );
    await settle(fixture);
    return fixture;
  }

  it('keeps the day the visit sits on tappable when its own chairs are all that fill it', async () => {
    const fixture = await landMove(false);

    // Only the exact query can see it: the visit's chairs handed back, the
    // father and the son fit where they sit now.
    expect(day(fixture, '2026-08-20')?.disabled).toBe(false);
    // Any other day is still the projection's to answer.
    expect(day(fixture, '2026-08-21')?.disabled).toBe(true);
    day(fixture, '2026-08-20')?.click();
    await settle(fixture);
    click(fixture, 'booking-time-pick');
    await settle(fixture);
    expect(
      host(fixture).querySelector('[data-testid="booking-time"]'),
    ).not.toBeNull();
    // A waitlist request would lose both the appointment and its riders.
    expect(
      host(fixture).querySelector('[data-testid="booking-time-watch"]'),
    ).toBeNull();
  });

  it('greys that day when something else still fills it — never a tappable day with an empty sheet', async () => {
    // The day answers what its sheet would show — nothing — rather than a
    // tappable day with an empty sheet.
    const fixture = await landMove(true);

    expect(day(fixture, '2026-08-20')?.disabled).toBe(true);
  });
});

describe('ClientBooking — a companion the shop can no longer serve here', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  function refusal(fixture: ComponentFixture<ClientBooking>): Element | null {
    return host(fixture).querySelector('[data-testid="booking-move-refused"]');
  }

  async function landMove(
    catalog: {
      readonly services?: readonly Service[];
      readonly barbers?: readonly Barber[] | 'pending' | 'failed';
      /** The Center alone by default. */
      readonly locations?: readonly ShopLocation[] | 'pending' | 'failed';
    },
    visit: Appointment = fatherAndSonVisit('appt-moving'),
  ): Promise<ComponentFixture<ClientBooking>> {
    const fixture = await renderShell(
      { reschedule: 'appt-moving' },
      {
        principal: signedIn('client-1'),
        visit,
        catalog: { locations: [centerShop()], ...catalog },
      },
    );
    await settle(fixture);
    return fixture;
  }

  /**
   * The father, the son on a fade with Petar, and the daughter the shop
   * seated beside them on braids with Niko.
   */
  function familyVisit(): Appointment {
    return fatherAndSonVisit('appt-moving', undefined, [
      { userId: 'client-daughter', serviceId: 'svc-braids', barberId: 'niko' },
    ]);
  }

  const FAMILY_BARBERS = [
    activeBarber('ivan'),
    activeBarber('petar'),
    activeBarber('niko'),
  ];

  it('ends in the call panel when the son’s barber is off the active list — not in an empty grid', async () => {
    const fixture = await landMove({
      services: [catalogService()],
      // Petar left: no day would ever read his chair.
      barbers: [activeBarber('ivan')],
    });

    expect(refusal(fixture)?.getAttribute('data-reason')).toBe(
      'carried_out_of_reach',
    );
    // The call leads — only the shop can re-seat him — and nothing of the
    // wizard is left to confirm a move the server would refuse.
    expect(
      host(fixture)
        .querySelector('[data-testid="booking-move-refused-call"]')
        ?.getAttribute('href'),
    ).toBe('tel:+359881234567');
    expect(
      host(fixture)
        .querySelector('[data-testid="booking-move-refused-body"]')
        ?.textContent?.trim(),
    ).toBe('BODY:out_of_reach REACH:call');
    expect(
      host(fixture).querySelector('[data-testid="booking-schedule-step"]'),
    ).toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-back"]'),
    ).toBeNull();
  });

  it('ends in the call panel when the son’s service is retired', async () => {
    const fixture = await landMove({
      services: [catalogService('svc-other')],
      barbers: [activeBarber('ivan'), activeBarber('petar')],
    });

    expect(refusal(fixture)?.getAttribute('data-reason')).toBe(
      'carried_out_of_reach',
    );
  });

  // The grid runs only shops that offer every service on the visit
  // (`shopsServingParty`). A fade offered only at a shop that has since
  // closed is served at no shop at all: every sheet would be empty, and the
  // server refuses the son wherever the move goes. That is the call panel,
  // not a calendar of empty days.
  it('ends in the call panel when no ACTIVE shop offers the son’s service any more', async () => {
    const fixture = await landMove({
      services: [catalogService('svc-fade', [], ['loc-closed'])],
      barbers: [activeBarber('ivan'), activeBarber('petar')],
    });

    expect(refusal(fixture)?.getAttribute('data-reason')).toBe(
      'carried_out_of_reach',
    );
    expect(
      host(fixture).querySelector('[data-testid="booking-schedule-step"]'),
    ).toBeNull();
  });

  // The carried seats move together, to ONE shop. The son's fade is offered
  // only at the Center and the daughter's braids only in Mladost: each is
  // served somewhere, never together. The grid runs no shop for the party,
  // and the schedule step's «Промени услугите» cannot change a companion's
  // service, so the move ends at the shop, not at that notice.
  it('ends in the call panel when no ONE active shop serves every companion it carries', async () => {
    const fixture = await landMove(
      {
        services: [
          catalogService('svc-fade', [], ['loc-center']),
          catalogService('svc-braids', [], ['loc-mladost']),
        ],
        barbers: FAMILY_BARBERS,
        locations: [centerShop(), mladostShop()],
      },
      familyVisit(),
    );

    expect(refusal(fixture)?.getAttribute('data-reason')).toBe(
      'carried_out_of_reach',
    );
    expect(
      host(fixture).querySelector('[data-testid="booking-schedule-step"]'),
    ).toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-shop-scope"]'),
    ).toBeNull();
  });

  it('opens the grid when one active shop serves every companion it carries', async () => {
    const fixture = await landMove(
      {
        services: [
          catalogService('svc-fade', [], ['loc-center', 'loc-mladost']),
          catalogService('svc-braids', [], ['loc-mladost']),
        ],
        barbers: FAMILY_BARBERS,
        locations: [centerShop(), mladostShop()],
      },
      familyVisit(),
    );

    expect(refusal(fixture)).toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-schedule-step"]'),
    ).not.toBeNull();
  });

  it.each(['pending', 'failed'] as const)(
    'asks no shop question while the shop read is %s — a list that never arrived is not “no shop”',
    async (locations) => {
      // The son's fade is offered only at a shop that has since closed: once
      // the shops answer, that is the call panel (above). Before, it is not.
      const fixture = await landMove({
        services: [catalogService('svc-fade', [], ['loc-closed'])],
        barbers: [activeBarber('ivan'), activeBarber('petar')],
        locations,
      });

      expect(refusal(fixture)).toBeNull();
      expect(
        host(fixture).querySelector('[data-testid="booking-schedule-step"]'),
      ).not.toBeNull();
    },
  );

  it('still asks after the barbers while the shops are pending', async () => {
    const fixture = await landMove({
      services: [catalogService()],
      barbers: [activeBarber('ivan')],
      locations: 'pending',
    });

    expect(refusal(fixture)?.getAttribute('data-reason')).toBe(
      'carried_out_of_reach',
    );
  });

  it('ends in the call panel when the shops have answered with no active shop — nowhere to seat the son', async () => {
    const fixture = await landMove({
      services: [catalogService()],
      barbers: [activeBarber('ivan'), activeBarber('petar')],
      locations: [],
    });

    expect(refusal(fixture)?.getAttribute('data-reason')).toBe(
      'carried_out_of_reach',
    );
    // No shop, so no number to dial: the copy says to get in touch.
    expect(
      host(fixture).querySelector('[data-testid="booking-move-refused-call"]'),
    ).toBeNull();
    expect(
      host(fixture)
        .querySelector('[data-testid="booking-move-refused-body"]')
        ?.textContent?.trim(),
    ).toBe('BODY:out_of_reach REACH:contact');
  });

  it('opens the grid when one active shop still offers the son’s service', async () => {
    const fixture = await landMove({
      services: [catalogService('svc-fade', [], ['loc-center'])],
      barbers: [activeBarber('ivan'), activeBarber('petar')],
    });

    expect(refusal(fixture)).toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-schedule-step"]'),
    ).not.toBeNull();
  });

  it('says nothing until the barbers have ANSWERED — an unanswered read is not “nobody”', async () => {
    const fixture = await landMove({
      services: [catalogService()],
      barbers: 'pending',
    });

    expect(refusal(fixture)).toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-schedule-step"]'),
    ).not.toBeNull();
  });

  it('says nothing when a catalogue read FAILS — a list that never arrived is not “nobody”', async () => {
    const fixture = await landMove({
      services: [catalogService()],
      barbers: 'failed',
    });

    expect(refusal(fixture)).toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-schedule-step"]'),
    ).not.toBeNull();
  });

  it('never replaces a confirmed move with the call panel when the catalogue changes afterwards', async () => {
    const barbers = new BehaviorSubject<
      Result<readonly Barber[], RepositoryError>
    >(Result.ok([activeBarber('ivan'), activeBarber('petar')]));
    const fixture = await renderShell(
      { reschedule: 'appt-moving' },
      {
        principal: signedIn('client-1'),
        visit: fatherAndSonVisit('appt-moving'),
        catalog: {
          services: [catalogService()],
          barbers,
          locations: [centerShop()],
        },
        reschedule: () =>
          Result.ok({ appointmentId: AppointmentId.of('appt-moving') }),
      },
    );
    await settle(fixture);

    // The move goes through: Ivan at 14:00 for the father, on the 21st.
    const store = fixture.debugElement.injector.get(BookingFlowStore);
    const day = localDate('2026-08-21');
    const center = LocationId.of('loc-center');
    store.selectDay(day);
    store.selectStart(minute(14 * 60), center);
    const selection = ScheduleSelection.of(
      center,
      day,
      (store.cart()?.cartSeats ?? [])
        .flatMap((seat) => seat.lines)
        .map((line) => ({
          lineId: line.lineId,
          barberId: BarberId.of('ivan'),
          startMinutes: minute(14 * 60),
          endMinutes: endMinute(15 * 60),
        })),
    );
    if (selection === null) throw new Error('fixture setup failed');
    store.selectSchedule(selection);
    await store.commit();
    await settle(fixture);
    expect(host(fixture).getAttribute('data-state')).toBe('confirmed');

    // …and THEN Petar leaves the active list.
    barbers.next(Result.ok([activeBarber('ivan')]));
    await settle(fixture);

    expect(refusal(fixture)).toBeNull();
    expect(host(fixture).getAttribute('data-state')).toBe('confirmed');
  });

  it('opens the grid as before when everybody it carries is still served', async () => {
    const fixture = await landMove({
      services: [catalogService()],
      barbers: [activeBarber('ivan'), activeBarber('petar')],
    });

    expect(refusal(fixture)).toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-schedule-step"]'),
    ).not.toBeNull();
  });
});

/** The bag a draft or a request holds: the booker's fade, with anyone. */
const FADE_BAG = {
  cartSeats: [
    {
      seatKey: SeatKeyText.of('self'),
      lines: [
        {
          lineId: CartLineId.of('line-0'),
          seatKey: SeatKeyText.of('self'),
          serviceId: ServiceId.of('svc-fade'),
          variantId: null,
          barberId: null,
          locationId: null,
        },
      ],
    },
  ],
  cartNextSequence: 1,
};

// The draft holds no zone (Law 7.2), so a restore cannot tell on its own
// whether its day has gone by: the schedule step settles it with the shop's
// TODAY — the pinned clock, read in the default location's zone here.
describe('ClientBooking — a restored day that has gone by', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  /** A tab's draft on the schedule step, with `day` picked. */
  function storeDraft(day: string): void {
    const draft = BookingDraft.fresh(
      {
        bookingFlowStep: BookingFlowStep.Schedule,
        party: Party.anonymous(),
        cart: FADE_BAG,
        locationId: null,
        when: FlexibleWhen.empty(),
      },
      BookingContact.NONE,
      localDate(day),
    );
    sessionStorage.setItem('creativo.booking-draft/v2', JSON.stringify(draft));
  }

  it('drops the picked day once the schedule step knows the shop’s today', async () => {
    storeDraft('2026-08-01');
    const fixture = await renderShell({ step: 'schedule' });
    await settle(fixture);

    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(host(fixture).getAttribute('data-state')).toBe('schedule');
    expect(store.selectedLocalDate()).toBeNull();
  });

  // The step decides where it opens AFTER the settle: a resumed flow whose
  // day has gone by has no day, so it opens on today — as one with no day
  // picked does — rather than wherever the stale day left it.
  it('opens on today when the settle drops the picked day', async () => {
    storeDraft('2026-08-01');
    const scrolled: { readonly key: string | null; readonly block: unknown }[] =
      [];
    const scrollIntoView = vi.fn(function (
      this: Element,
      options?: ScrollIntoViewOptions,
    ) {
      scrolled.push({
        key: this.getAttribute('data-day-key'),
        block: options?.block,
      });
    });
    const original = Object.getOwnPropertyDescriptor(
      Element.prototype,
      'scrollIntoView',
    );
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      const fixture = await renderShell({ step: 'schedule' });
      await settle(fixture);
      await settle(fixture);

      const store = fixture.debugElement.injector.get(BookingFlowStore);
      expect(store.selectedLocalDate()).toBeNull();
      // The pinned clock's shop today, the minimum scroll — once.
      expect(scrolled).toEqual([{ key: '2026-08-03', block: 'nearest' }]);
    } finally {
      if (original === undefined) {
        delete (Element.prototype as Partial<Element>).scrollIntoView;
      } else {
        Object.defineProperty(Element.prototype, 'scrollIntoView', original);
      }
    }
  });

  it('keeps a picked day that has not gone by', async () => {
    storeDraft('2026-08-05');
    const fixture = await renderShell({ step: 'schedule' });
    await settle(fixture);

    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(store.selectedLocalDate()).toBe('2026-08-05');
  });
});

// The bar is a scrim — the location step's map runs under it — until the
// schedule step's weekday key rides in it: a bar with a header in it is a
// header (`pinnedHeader`), as the visits calendar's bar. The collapse is an
// IntersectionObserver jsdom lacks, so these cases say it through the
// chrome the steps report to, as the title directive would.
describe('ClientBooking — the wizard bar’s background', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  const background = (fixture: ComponentFixture<ClientBooking>) =>
    host(fixture)
      .querySelector('ui-toolbar')
      ?.getAttribute('data-toolbar-background');

  function collapse(fixture: ComponentFixture<ClientBooking>): void {
    fixture.debugElement.injector.get(BookingChromeService).setCollapsed(true);
    fixture.detectChanges();
  }

  it('stays a scrim on a step with no key, collapsed or not', async () => {
    const fixture = await render();
    expect(host(fixture).getAttribute('data-state')).toBe('services');
    expect(background(fixture)).toBe('scrim');

    collapse(fixture);
    expect(
      host(fixture).querySelector('[data-testid="booking-collapsed-title"]'),
    ).not.toBeNull();
    expect(background(fixture)).toBe('scrim');
  });

  it('turns a pinned header once the schedule step’s weekday key rides in it', async () => {
    const draft = BookingDraft.fresh(
      {
        bookingFlowStep: BookingFlowStep.Schedule,
        party: Party.anonymous(),
        cart: FADE_BAG,
        locationId: null,
        when: FlexibleWhen.empty(),
      },
      BookingContact.NONE,
      null,
    );
    sessionStorage.setItem('creativo.booking-draft/v2', JSON.stringify(draft));
    const fixture = await renderShell({ step: 'schedule' });
    await settle(fixture);
    expect(host(fixture).getAttribute('data-state')).toBe('schedule');

    // At rest the heading still carries the key: the bar is a scrim.
    expect(background(fixture)).toBe('scrim');

    collapse(fixture);
    expect(
      host(fixture).querySelector('[data-testid="booking-chrome-accessory"]'),
    ).not.toBeNull();
    expect(background(fixture)).toBe('pinnedHeader');

    // The heading back on screen: the key leaves the bar, and so does the
    // header's fill.
    fixture.debugElement.injector.get(BookingChromeService).setCollapsed(false);
    fixture.detectChanges();
    expect(background(fixture)).toBe('scrim');
  });
});

describe('ClientBooking — a waitlist match’s deep link', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  const watched = localDate('2026-08-25');
  const createdAtUtcMs = utcMs('2026-08-03T08:00:00.000+03:00');
  /** `client-1`'s open request at the Center for the 25th, its fade frozen. */
  const request: WaitlistRequest = {
    offerLocationId: null,
    offerLocalDate: null,
    offerExpiresAtUtcMs: null,
    offerSeats: [],
    id: WaitlistRequestId.of('wl-1'),
    ownerUserId: UserId.of('client-1'),
    locationId: LocationId.of('loc-center'),
    localDates: [watched],
    utcEpochMs: ZonedTimeSystem.startOfLocalDay(watched, FIXTURE_TIME_ZONE),
    createdAtUtcMs,
    ...FADE_BAG,
    flexibleDays: [{ localDate: watched, windows: [] }],
    ...WaitlistLifecycle.open(createdAtUtcMs),
  };

  it('lands on the freed day of the request it names, the bag and the shop rebuilt', async () => {
    const fixture = await renderShell(
      { waitlist: 'wl-1', day: '2026-08-25' },
      { principal: signedIn('client-1'), waitlists: [request] },
    );
    await settle(fixture);

    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(host(fixture).getAttribute('data-state')).toBe('schedule');
    expect(store.selectedLocalDate()).toBe('2026-08-25');
    expect(store.locationId()).toBe('loc-center');
    expect(store.lineCount()).toBe(1);
    expect(
      host(fixture).querySelector('[data-testid="booking-time-watch"]'),
    ).toBeNull();
    expect(
      host(fixture).querySelector('[data-testid="booking-manage-waitlist"]'),
    ).toBeTruthy();
  });

  // pass D, D-4: `?day=` is parsed ONCE, at the shell's edge — three
  // answers, as the landing always read the link.
  it('lands on the earliest day the request watches when the link names no day', async () => {
    const fixture = await renderShell(
      { waitlist: 'wl-1' },
      { principal: signedIn('client-1'), waitlists: [request] },
    );
    await settle(fixture);

    const store = fixture.debugElement.injector.get(BookingFlowStore);
    expect(host(fixture).getAttribute('data-state')).toBe('schedule');
    expect(store.selectedLocalDate()).toBe('2026-08-25');
  });

  it.each(['2026-02-30', 'someday'])(
    'lands on no day when the link’s day (%j) is no day, the flow rebuilt all the same',
    async (day) => {
      const fixture = await renderShell(
        { waitlist: 'wl-1', day },
        { principal: signedIn('client-1'), waitlists: [request] },
      );
      await settle(fixture);

      const store = fixture.debugElement.injector.get(BookingFlowStore);
      expect(host(fixture).getAttribute('data-state')).toBe('schedule');
      expect(store.selectedLocalDate()).toBeNull();
      expect(store.lineCount()).toBe(1);
    },
  );

  // `?waitlist=` is parsed ONCE too: text that is no request id names none
  // of the caller's requests — the silent fall-through it always was.
  it('falls through to the ordinary entry for a request id that is no id at all', async () => {
    const fixture = await renderShell(
      { waitlist: 'wl/1', day: '2026-08-25' },
      { principal: signedIn('client-1'), waitlists: [request] },
    );
    await settle(fixture);

    expect(host(fixture).getAttribute('data-state')).toBe('location');
  });

  it('falls through to the ordinary entry even if the caller can read a different owner’s request', async () => {
    const fixture = await renderShell(
      { waitlist: request.id },
      { principal: signedIn('client-2'), waitlists: [request] },
    );
    await settle(fixture);

    expect(host(fixture).getAttribute('data-state')).toBe('location');
  });

  it('falls through to the ordinary entry for a missing request', async () => {
    const fixture = await renderShell(
      { waitlist: 'wl-other' },
      { principal: signedIn('client-1'), waitlists: [request] },
    );
    await settle(fixture);

    expect(host(fixture).getAttribute('data-state')).toBe('location');
  });
});
