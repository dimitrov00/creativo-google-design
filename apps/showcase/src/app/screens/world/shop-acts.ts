import {
  BarberPreference,
  BookingCart,
  BookingCall,
  BookingContact,
  CancellationReason,
  Placement,
} from '@creativo/domains/booking/components';
import { BarberStatus } from '@creativo/domains/team/components';
import { DayWindows } from '@creativo/domains/scheduling/components';
import { MinuteRange } from '@creativo/domains/foundation/components';
import {
  Callables,
  type CallableName,
  type CallableWire,
} from '@creativo/domains/contracts/ports';
import { waitlistRequestIdOf } from '@creativo/domains/waitlist/pipelines';
import {
  AppointmentId,
  BarberId,
  CartLineId,
  ClientOperationId,
  LocalDate,
  SeatKeyText,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  ANALYTICS_FIXTURE_BARBERS,
  ANALYTICS_FIXTURE_SHOPS,
} from '@creativo/domains/analytics/testing';
import {
  FIXTURE_IDS,
  minute,
  endMinute,
  fixtureHash,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { at } from '@creativo/domains/booking/testing';
import { Persona } from './frame-settings';
import { PEOPLE } from './people';
import { SHOWCASE_CLOCK } from './showcase-clock';

/**
 * ONE THING SOMEBODY DID IN THE APP — a callable sent as one of the shop's
 * people, by the name its call carries. What a phone saves is kept as an
 * act (`shop-journal.ts`), and a phone opens by replaying the acts before
 * it over the starting shop (`shop-server.ts` `perform`), so every phone
 * that replays the same acts reads the same shop.
 *
 * Plain data, as the app sends it: an act survives a round trip through
 * JSON, which is how the phones of one page share theirs.
 */
export type ShopAct = {
  readonly [N in CallableName]: {
    readonly persona: Persona;
    readonly callable: N;
    readonly input: CallableWire[N]['input'];
    /** The act's name: the operation id its call carries, or the one it was given. */
    readonly operationId: string;
  };
}[CallableName];

/** An act of the library, named — its call's operation id is its name. */
function act<N extends CallableName>(
  persona: Persona,
  callable: N,
  operationId: string,
  input: (id: ClientOperationId) => CallableWire[N]['input'],
): ShopAct {
  const parsed = ClientOperationId.parse(operationId);
  if (!parsed.ok) throw new Error(`an act named ${operationId}`);
  return {
    persona,
    callable,
    input: input(parsed.value),
    operationId,
  } as ShopAct;
}

const { ivan } = ANALYTICS_FIXTURE_BARBERS;
const { centre } = ANALYTICS_FIXTURE_SHOPS;
const FADE = ServiceId.of('svc-fade');
const CUT = FIXTURE_IDS.service;
/** The contact the review step sends for a signed-in client: the account's own details. */
function ownContact(persona: Persona): BookingContact.Input | null {
  const user = PEOPLE[persona].user;
  if (user === null || user.phone === null) return null;
  return {
    name: [user.firstName, user.lastName].filter(Boolean).join(' '),
    phone: user.phone,
    email: user.email,
    note: null,
  };
}

/** The showcase's today (`showcase-clock.ts`): the fixtures' Monday, moved. */
const TODAY = SHOWCASE_CLOCK.today;
/** Far enough ahead that the shop's 24-hour window still lets Petar cancel. */
const TOMORROW = LocalDate.addDays(TODAY, 1);
/** A week from today: the weekday the fixtures' Monday became. */
const NEXT_WEEK = LocalDate.addDays(TODAY, 7);

// The shifted Saturday. Centre is open but Ivan has no shift. This is
// the same single cut the booking screen restores from an-august.
const waitlistCart = unwrapOk(
  BookingCart.addLine(BookingCart.empty(), SeatKeyText.of('self'), {
    serviceId: CUT,
    variantId: null,
    barberId: ivan,
    locationId: null,
  }),
);
const waitlistAsk = {
  locationId: centre,
  days: [DayWindows.wholeDay(LocalDate.addDays(TODAY, 5))],
  cart: waitlistCart,
  priorWithdrawals: 0,
};

function firstWaitlistId() {
  const petar = PEOPLE[Persona.Client].user;
  if (petar === null)
    throw new Error('The waitlist journey needs a client account');
  return waitlistRequestIdOf(
    {
      ownerUserId: petar.id,
      locationId: centre,
      flexibleDays: waitlistAsk.days,
      ...waitlistCart,
    },
    fixtureHash,
  );
}

/** A booking's one seat: `serviceId` with `barberId` by name, at `hour` o'clock. */
function seat(
  serviceId: ServiceId,
  barberId: BarberId,
  hour: number,
  subject: BookingCall.Subject,
): BookingCall.Seat {
  return {
    lineId: CartLineId.forSequence(1),
    serviceId,
    variantId: null,
    barberId,
    barberPreference: BarberPreference.Specific,
    startMinutes: at(hour),
    subject,
  };
}

/**
 * THE ACTS THE JOURNEYS ARE MADE OF (`journeys.ts`), each by name. Every
 * one lands on the shop it is replayed over — `screens.spec.ts` replays
 * each journey and fails on the first act the server refuses, so a fixture
 * that moves under a journey is found by name.
 *
 * «Now» is the showcase's today at 09:00 in Sofia (`showcase-clock.ts`;
 * the fixtures' Monday, 28 September 2026, under the specs). Ivan works the
 * Centre shop 09:00–18:00 today and tomorrow, his break at 13:00; the shop
 * lets a client cancel up to 24 hours ahead.
 */
export const SHOP_ACTS = {
  /** Petar books a skin fade with Ivan, tomorrow at 15:00, as the booking flow sends it. */
  'petar-books-a-fade': act(
    Persona.Client,
    Callables.CommitBooking,
    'journey-petar-books-a-fade',
    (attemptId) => ({
      locationId: centre,
      localDate: TOMORROW,
      seats: [seat(FADE, ivan, 15, BookingCall.selfSubject())],
      attemptId,
      contact: ownContact(Persona.Client),
      waitlistRequestId: null,
      offerExpiresAtUtcMs: null,
      ...BookingCall.single,
      bookedFromAppointmentId: null,
      placement: Placement.Self,
      onBehalfOfUserId: null,
    }),
  ),
  /** Petar cancels that fade from his Visits page. */
  'petar-cancels-the-fade': act(
    Persona.Client,
    Callables.CancelAppointment,
    'journey-petar-cancels-the-fade',
    (operationId) => ({
      appointmentId: AppointmentId.of('journey-petar-books-a-fade'),
      reason: CancellationReason.ClientChangedPlans,
      operationId,
    }),
  ),
  'petar-watches-two-days': act(
    Persona.Client,
    Callables.RequestWaitlist,
    'journey-petar-watches-two-days',
    () => ({
      ...waitlistAsk,
      days: [
        DayWindows.of(TOMORROW, [
          MinuteRange.of(minute(600), endMinute(780)),
          MinuteRange.of(minute(900), endMinute(1140)),
        ]),
        ...waitlistAsk.days,
      ],
    }),
  ),
  'petar-joins-waitlist': act(
    Persona.Client,
    Callables.RequestWaitlist,
    'journey-petar-joins-waitlist',
    () => waitlistAsk,
  ),
  'petar-leaves-waitlist': act(
    Persona.Client,
    Callables.CancelWaitlist,
    'journey-petar-leaves-waitlist',
    () => ({ requestId: firstWaitlistId() }),
  ),
  'petar-rejoins-waitlist': act(
    Persona.Client,
    Callables.RequestWaitlist,
    'journey-petar-rejoins-waitlist',
    () => ({ ...waitlistAsk, priorWithdrawals: 1 }),
  ),
  /** Elena at the desk seats a walk-in in Ivan's chair, now: a cut at 09:00. */
  'desk-seats-a-walk-in': act(
    Persona.Receptionist,
    Callables.CommitBooking,
    'journey-desk-seats-a-walk-in',
    (attemptId) => ({
      locationId: centre,
      localDate: TODAY,
      seats: [
        seat(CUT, ivan, 9, BookingCall.staffGuestSubject('Walk-in', null)),
      ],
      attemptId,
      contact: null,
      waitlistRequestId: null,
      offerExpiresAtUtcMs: null,
      ...BookingCall.single,
      bookedFromAppointmentId: null,
      placement: Placement.Staff,
      onBehalfOfUserId: null,
    }),
  ),
  /** Ivan marks the walk-in arrived. */
  'ivan-marks-the-walk-in-arrived': act(
    Persona.Barber,
    Callables.MarkArrived,
    'journey-ivan-marks-the-walk-in-arrived',
    (operationId) => ({
      appointmentId: AppointmentId.of('journey-desk-seats-a-walk-in'),
      operationId,
    }),
  ),
  /** Ivan finishes the walk-in's cut: the visit is done. */
  'ivan-finishes-the-walk-in': act(
    Persona.Barber,
    Callables.TransitionAppointment,
    'journey-ivan-finishes-the-walk-in',
    (operationId) => ({
      appointmentId: AppointmentId.of('journey-desk-seats-a-walk-in'),
      repeatSeriesId: null,
      expectedVersion: null,
      toBookingStatus: BookingStatus.Completed,
      cancellationReason: null,
      seatId: null,
      operationId,
    }),
  ),
  /** The owner adds Ana, a new barber at the Centre, starting a week from today. */
  'owner-adds-ana': act(
    Persona.Owner,
    Callables.AddBarber,
    'journey-owner-adds-ana',
    (operationId) => ({
      name: { bg: 'Ана', en: 'Ana' },
      locationIds: [centre],
      barberStartsLocalDate: NEXT_WEEK,
      barberLastWorkingLocalDate: null,
      barberDraftTargetStatus: BarberStatus.Public,
      barberJoinsAnyPool: true,
      operationId,
    }),
  ),
} as const satisfies Readonly<Record<string, ShopAct>>;

export type ShopActName = keyof typeof SHOP_ACTS;

/** The acts named, in order; a name the library does not hold is left out. */
export function actsNamed(names: readonly string[]): readonly ShopAct[] {
  const library: Readonly<Record<string, ShopAct>> = SHOP_ACTS;
  return names.flatMap((name) => {
    const found = library[name];
    return found === undefined ? [] : [found];
  });
}
