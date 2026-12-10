import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  Actor,
  AppliedOperation,
  type BookingCall,
  BookingPolicy,
  CancellationReason,
  type DocBody,
  MinuteRange,
  Placement,
  RequestedSubjectRole,
  Seat,
  SeatSubject,
  type ServiceTerms,
  ShiftSegment,
  SubjectRelationship,
} from '@core/components';
import {
  AppointmentId,
  AttendanceState,
  BarberId,
  BookingStatus,
  BusyKey,
  ClientOperationId,
  type LocalDate,
  MinuteCount,
  type MinuteOfDay,
  OperationId,
  Result,
  ServiceId,
  UserId,
  UtcEpochMs,
  Weekday,
} from '@core/primitives';
import {
  BookingErrorCode,
  CancellationRefusalCode,
  RepositoryErrorCode,
} from '@core/errors';
import { type Appointment, Collections } from '@core/entities';
import { IntervalSetSystem, MoveSystem, ZonedTimeSystem } from '@core/systems';
import {
  appointmentMirrorFaults,
  at,
  barberFixture,
  barberScheduleFixture,
  bodyOf,
  busyProjectionFaults,
  type ChairClash,
  chairClashes,
  deepFreeze,
  endMinute,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  FIXTURE_TODAY,
  fixtureWalkInHash,
  localDate,
  locationFixture,
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
  memoryProgramsWorld,
  memoryStore,
  memoryTxPorts,
  minute,
  minuteCount,
  minuteDelta,
  recordingTelemetry,
  seatedTwiceFaults,
  sequentialIds,
  serviceFixture,
  storedAppointments,
  storedBusyDays,
  storeDelta,
  termsFixture,
  until,
  unwrapOk,
} from '@core/testing';
import {
  bookAppointment,
  type BookAppointmentCommand,
} from './book-appointment.pipeline';
import {
  cancelAppointment,
  type CancelAppointmentCommand,
} from './cancel-appointment.pipeline';
import { rebuildBusy } from './rebuild-busy.pipeline';
import {
  rescheduleAppointment,
  type RescheduleAppointmentCommand,
} from './reschedule-appointment.pipeline';

/*
 * THE SCHEDULING SIMULATION — a model-based test of the scheduling write
 * paths. Every other spec here runs ONE scenario through one pipeline; this
 * one runs long random sequences of commands through `bookAppointment`,
 * `rescheduleAppointment` and `cancelAppointment` against one small shop in
 * the in-memory store, delivers the appointment trigger's `rebuildBusy` in
 * any order (late, twice, or only at the end), and after EVERY step holds
 * the whole store to its invariants and the answer to a small model of the
 * book.
 *
 * The world: one shop and three barbers — Ivan and Petar (09:00–18:00; Petar
 * keeps ten minutes between unrelated clients) and Maria (Tuesday and
 * Wednesday, 12:00–16:00) — three services on their own terms per barber
 * (one with setup and cleanup around it), three accounts, three shop days
 * (the pinned Monday and the two after it), and starts drawn from a short
 * list so that commands collide.
 *
 * THE INVARIANTS, as the code guarantees them (`@core/testing`,
 * `scheduling-invariants.ts`), after every step:
 *
 * 1. NO BARBER IN TWO CHAIRS (`chairClashes`) — seats of different live
 *    visits stay the barber's turnaround apart on chair time (setup,
 *    service, cleanup); the seats of one visit only on their SOLD slots.
 * 2. THE BUSY PROJECTION (`busyProjectionFaults`) — a commit only ADDS its
 *    chair time to the busy day it read; what a cancel or a move hands back
 *    is taken out by the trigger's rebuild. So a stored busy day always
 *    COVERS the live chair time on it, and EQUALS `BusySystem.rebuild` on
 *    every key with no rebuild outstanding; once every trigger is delivered
 *    the whole projection equals the rebuild.
 * 3. A REFUSED COMMAND WRITES NOTHING — the store holds the very same
 *    document bodies as before it.
 * 4. A REPLAY WRITES NOTHING, and answers by the command's own rule: a
 *    booking attempt that landed answers its visit (`replayed`), whatever
 *    the cart says now; a named move still in the visit's ledger (its last
 *    `AppliedOperation.CAP` moves) answers the revision it stamped — or is
 *    refused when the same name carries another cart — and one the ledger
 *    has let go is still never applied twice; a landed cancel sent again is
 *    REFUSED (`not cancellable`): the cancel keeps no memory of the act,
 *    the status graph answers.
 *
 * And beside them: a landed command changes only its own visit, its busy
 * days, its audit rows and its accounts' first client records; a visit's
 * mirrors follow its seats (`appointmentMirrorFaults`); no person of a visit
 * is sold two chairs at once (`seatedTwiceFaults`); a client's placement
 * sits inside the barber's shift, after the notice the shop is owed; a
 * cancel lands exactly when the caller owns a live visit whose free window
 * is open; a move never lands on a cancelled visit or after that window
 * closed. And the plain case — a client's own one-seat booking, a one-seat
 * visit moved — lands EXACTLY when the model finds the chair free in the
 * stored projection: nothing taken is given twice, and nothing valid is
 * turned away.
 *
 * ONE DEFECT is found by the simulation and NOT fixed with it — see
 * `CROSS_DAY_RELEASE_OPEN` and the counter-example at the end of this file.
 *
 * The model follows the code where the code surprised it, and says so where
 * it does: a visit's owner is the account of its `SELF` seat and nobody
 * else, so a client's cart without one — guests only, or another account
 * seated as a companion — is stored with no owner, and its booker can
 * neither move nor cancel it; a move whose cart leaves the booker's seat
 * out does the same to a visit that had one.
 */

/**
 * KNOWN DEFECT, OPEN — found by this simulation, not fixed with it.
 *
 * A client's move hands the visit's own chair time back to the decision
 * (`MovePlan.release`: a barber and minutes — no day), so that the visit may
 * land on itself. `rescheduleAppointment` hands it back on whatever day the
 * move lands, and `AvailabilitySystem.paddedBusy` takes those minutes out of
 * the busy day it read. On ANOTHER shop day those minutes are not the
 * visit's own: they are whoever's sits there with the same barber — and the
 * move is accepted on top of that visit: one barber, two chairs.
 *
 * While this is `true` the simulation tolerates exactly that and nothing
 * else (`crossDayRelease`), must still FIND it, and the counter-example at
 * the end of this file pins what the code does today. Fixing the defect
 * turns both red: set this to `false` then, and the same two hold the fix.
 */
const CROSS_DAY_RELEASE_OPEN = true as boolean;

/* ── The world ──────────────────────────────────────────────────────────── */

const ZONE = FIXTURE_TIME_ZONE;
const SHOP = FIXTURE_IDS.location;

const IVAN = FIXTURE_IDS.barber;
const PETAR = BarberId.of('b-petar');
const MARIA = BarberId.of('b-maria');
const BARBERS = [IVAN, PETAR, MARIA] as const;

const CUT = FIXTURE_IDS.service;
const BEARD = ServiceId.of('svc-beard');
const COLOUR = ServiceId.of('svc-colour');
const SERVICES = [CUT, BEARD, COLOUR] as const;

const ANNA = UserId.of('u-anna');
const BORIS = UserId.of('u-boris');
const VERA = UserId.of('u-vera');
const CLIENTS = [ANNA, BORIS, VERA] as const;
const DESK = UserId.of('u-desk');

const MONDAY = FIXTURE_TODAY;
const TUESDAY = localDate('2026-09-29');
const WEDNESDAY = localDate('2026-09-30');
const DAYS = [MONDAY, TUESDAY, WEDNESDAY] as const;

/** Who performs what, on which terms — the catalogue the server reads. */
const OFFERED: readonly {
  readonly serviceId: ServiceId;
  readonly barberId: BarberId;
  readonly terms: ServiceTerms;
}[] = [
  { serviceId: CUT, barberId: IVAN, terms: termsFixture(2800, 30) },
  { serviceId: CUT, barberId: PETAR, terms: termsFixture(3200, 45) },
  { serviceId: CUT, barberId: MARIA, terms: termsFixture(2800, 30) },
  { serviceId: BEARD, barberId: IVAN, terms: termsFixture(1500, 15) },
  { serviceId: BEARD, barberId: PETAR, terms: termsFixture(1500, 15) },
  { serviceId: COLOUR, barberId: PETAR, terms: termsFixture(6000, 60, 5, 10) },
  { serviceId: COLOUR, barberId: MARIA, terms: termsFixture(6500, 60, 5, 10) },
];

function termsOf(serviceId: string, barberId: string): ServiceTerms | null {
  for (const offer of OFFERED) {
    if (offer.serviceId === serviceId && offer.barberId === barberId) {
      return offer.terms;
    }
  }
  return null;
}

/** Ivan and Petar work 09:00–18:00 on every simulated day; Maria on Tuesday and Wednesday, 12:00–16:00. */
const FULL_SHIFT = MinuteRange.of(at(9), until(18));
const MARIA_SHIFT = MinuteRange.of(at(12), until(16));

function shiftOf(barberId: string, day: LocalDate): MinuteRange | null {
  if (barberId !== MARIA) return FULL_SHIFT;
  return day === MONDAY ? null : MARIA_SHIFT;
}

/** Petar keeps ten minutes between unrelated clients; the others none. */
const PETAR_TURNAROUND = minuteCount(10);

function turnaroundOf(barberId: string): MinuteCount {
  return barberId === PETAR ? PETAR_TURNAROUND : MinuteCount.ZERO;
}

function serviceOf(serviceId: ServiceId) {
  const offers = OFFERED.filter((offer) => offer.serviceId === serviceId);
  const first = offers[0];
  if (first === undefined) throw new Error('a service nobody performs');
  return serviceFixture({
    id: serviceId,
    ...first.terms,
    offerings: offers.map((offer) => ({
      barberId: offer.barberId,
      overrides: [],
      ...offer.terms,
    })),
  });
}

/** The catalogue every run starts from — and ends with, untouched. */
const CATALOGUE: readonly {
  readonly path: readonly string[];
  readonly body: DocBody;
}[] = deepFreeze([
  { path: [Collections.Locations, SHOP], body: bodyOf(locationFixture()) },
  ...SERVICES.map((id) => ({
    path: [Collections.Services, id],
    body: bodyOf(serviceOf(id)),
  })),
  ...BARBERS.map((id) => ({
    path: [Collections.Barbers, id],
    body: bodyOf(barberFixture({ id })),
  })),
  {
    path: [Collections.BarberSchedules, IVAN],
    body: bodyOf(barberScheduleFixture()),
  },
  {
    path: [Collections.BarberSchedules, PETAR],
    body: bodyOf(
      barberScheduleFixture({
        id: PETAR,
        turnaroundMinutes: PETAR_TURNAROUND,
      }),
    ),
  },
  {
    path: [Collections.BarberSchedules, MARIA],
    body: bodyOf(
      barberScheduleFixture({
        id: MARIA,
        versions: [
          {
            seq: 1,
            effectiveFromLocalDate: localDate('2026-01-01'),
            effectiveToLocalDate: null,
            segments: [Weekday.Tue, Weekday.Wed].map((day) =>
              ShiftSegment.of(
                day,
                SHOP,
                MARIA_SHIFT.startMinutes,
                MARIA_SHIFT.endMinutes,
              ),
            ),
            breaks: [],
          },
        ],
      }),
    ),
  },
]);

/** The shop: the four pipelines over one store and one clock. */
function openShop(nowUtcMs: () => UtcEpochMs) {
  const store = memoryStore(CATALOGUE);
  const tx = memoryTxPorts(store, {
    nowUtcMs,
    nextId: sequentialIds('sim-seat'),
  });
  const telemetry = recordingTelemetry();
  const loadPolicy = async () => Result.ok(BookingPolicy.DEFAULT);
  return {
    store,
    book: bookAppointment({
      ...tx,
      ...telemetry,
      loadPolicy,
      walkInHash: fixtureWalkInHash,
      loadAccountContacts: async () => Result.ok(new Map()),
    }),
    move: rescheduleAppointment({ ...tx, ...telemetry, loadPolicy }),
    cancel: cancelAppointment({ ...tx, ...telemetry, loadPolicy }),
    /** What the appointment trigger runs after every write. */
    rebuild: rebuildBusy({
      ...tx,
      ...telemetry,
      ...memoryLocationLoadPorts(
        memoryProgramsWorld({ locations: [locationFixture()] }),
      ),
      ...memoryDefaultLocationPorts(),
    }),
  };
}

/* ── The commands on the wire ───────────────────────────────────────────── */

const SELF: BookingCall.SubjectInput = {
  requestedSubjectRole: RequestedSubjectRole.Self,
};

function guest(label: string): BookingCall.SubjectInput {
  return {
    requestedSubjectRole: RequestedSubjectRole.Guest,
    label,
    guestKey: null,
    contact: null,
  };
}

function seatInput(
  index: number,
  barberId: BarberId,
  serviceId: ServiceId,
  startMinutes: number | null,
  subject: BookingCall.SubjectInput,
): BookingCall.SeatInput {
  return {
    lineId: `line-${index}`,
    serviceId,
    variantId: null,
    barberId,
    barberPreference: null,
    startMinutes,
    subject,
  };
}

function bookingOf(
  owner: UserId,
  attemptId: AppointmentId,
  day: LocalDate,
  seats: readonly BookingCall.SeatInput[],
  staffPlacement = false,
): BookAppointmentCommand {
  return {
    locationId: SHOP,
    localDate: day,
    seats,
    attemptId,
    operationId: OperationId.of(attemptId),
    bookedFromAppointmentId: null,
    contact: null,
    ownerUserId: owner,
    staffPlacement,
    actor: staffPlacement ? Actor.staff(DESK, []) : Actor.user(owner),
  };
}

function moveOf(
  appointmentId: AppointmentId,
  caller: UserId,
  attemptId: ClientOperationId,
  day: LocalDate,
  seats: readonly BookingCall.SeatInput[],
): RescheduleAppointmentCommand {
  return {
    appointmentId,
    callerUserId: caller,
    locationId: SHOP,
    localDate: day,
    seats,
    attemptId,
    operationId: OperationId.of(attemptId),
    actor: Actor.user(caller),
  };
}

/* ── The steps a run is made of ─────────────────────────────────────────── */

/** What one step of a run does — the generated script's own tags. */
const SimStep = {
  Book: 'BOOK',
  Move: 'MOVE',
  Cancel: 'CANCEL',
  /** An earlier command sent again, byte for byte — same attempt, same cart. */
  Replay: 'REPLAY',
  /** One appointment write's trigger delivered to `rebuildBusy`. */
  Deliver: 'DELIVER',
  /** The clock moves on. */
  Tick: 'TICK',
} as const;

/** Who a generated seat is for. */
const SeatFor = {
  Self: 'SELF',
  Kid: 'KID',
  Dad: 'DAD',
  /** The next account — a companion with an account of their own. */
  Friend: 'FRIEND',
} as const;
type SeatFor = (typeof SeatFor)[keyof typeof SeatFor];

/** Where a generated seat after the first starts. */
const SeatPlacing = {
  /** Side by side with the first seat. */
  Beside: 'BESIDE',
  /** Straight after the seat before it. */
  After: 'AFTER',
  /** At a start of its own. */
  Apart: 'APART',
} as const;
type SeatPlacing = (typeof SeatPlacing)[keyof typeof SeatPlacing];

type SeatIntent = {
  readonly barberId: BarberId;
  readonly serviceId: ServiceId;
  readonly seatFor: SeatFor;
  readonly seatPlacing: SeatPlacing;
  readonly start: number | null;
};

/** Which visit a step is about. */
type VisitPick = {
  readonly nth: number;
  /** Any visit at all — else one somebody can still act on: live, and owned. */
  readonly any: boolean;
};

type BookStep = {
  readonly simStep: typeof SimStep.Book;
  readonly client: number;
  readonly day: number;
  readonly cart: readonly SeatIntent[];
  /** The shop placing its own book, for that client. */
  readonly staff: boolean;
  /** Send it under an EARLIER booking's attempt id (`null`: a fresh one). */
  readonly reuse: number | null;
};

type Step =
  | BookStep
  | {
      readonly simStep: typeof SimStep.Move;
      readonly visit: VisitPick;
      /** Somebody else's account calls, not the visit's owner. */
      readonly stranger: boolean;
      /**
       * The cart says the visit's own seats again, each `nudge` minutes
       * later — the plain "same barber, a little later" or "same time,
       * another day"; with no nudge on its own day it asks for nothing.
       */
      readonly sameSeats: boolean;
      readonly nudge: number;
      readonly day: number;
      readonly cart: readonly SeatIntent[];
      /** Send it under the name of an EARLIER move of this visit (`null`: a fresh one). */
      readonly reuse: number | null;
    }
  | {
      readonly simStep: typeof SimStep.Cancel;
      readonly visit: VisitPick;
      readonly stranger: boolean;
      readonly reason: CancellationReason;
    }
  | {
      readonly simStep: typeof SimStep.Replay;
      readonly nth: number;
      /** Pick among the commands that LANDED, not among everything sent. */
      readonly landed: boolean;
    }
  | {
      readonly simStep: typeof SimStep.Deliver;
      readonly nth: number;
      /** The event stays queued: a trigger delivers at least once. */
      readonly again: boolean;
    }
  | { readonly simStep: typeof SimStep.Tick; readonly minutes: number };

/** Constants drawn by weight. */
function weighted<T>(
  ...options: readonly (readonly [weight: number, value: T])[]
): fc.Arbitrary<T> {
  return fc.oneof(
    ...options.map(([weight, value]) => ({
      weight,
      arbitrary: fc.constant(value),
    })),
  );
}

/** 11:00 … 14:00, close enough together that carts collide and touch. */
const STARTS = [660, 675, 690, 700, 720, 750, 780, 840] as const;
/** The day's edges: before opening, the first slot, the last ones, past midnight, no minute at all. */
const EDGE_STARTS = [520, 540, 1050, 1065, 1425, 1500, null] as const;

const startArb: fc.Arbitrary<number | null> = fc.oneof(
  { weight: 12, arbitrary: fc.constantFrom(...STARTS) },
  { weight: 1, arbitrary: fc.constantFrom(...EDGE_STARTS) },
);

/** A barber with a service they perform — Ivan's cut most of all; rarely a pair nobody offers. */
const pairArb: fc.Arbitrary<{
  readonly barberId: BarberId;
  readonly serviceId: ServiceId;
}> = fc.oneof(
  { weight: 8, arbitrary: fc.constant({ barberId: IVAN, serviceId: CUT }) },
  {
    weight: 16,
    arbitrary: fc
      .constantFrom(...OFFERED)
      .map(({ barberId, serviceId }) => ({ barberId, serviceId })),
  },
  {
    weight: 1,
    arbitrary: fc.constantFrom(
      { barberId: IVAN, serviceId: COLOUR },
      { barberId: MARIA, serviceId: BEARD },
    ),
  },
);

function seatArb(seatFor: fc.Arbitrary<SeatFor>): fc.Arbitrary<SeatIntent> {
  return fc
    .record({
      pair: pairArb,
      seatFor,
      seatPlacing: fc.constantFrom(
        SeatPlacing.Beside,
        SeatPlacing.After,
        SeatPlacing.Apart,
      ),
      start: startArb,
    })
    .map(({ pair, ...rest }) => ({ ...pair, ...rest }));
}

const { Self, Kid, Dad, Friend } = SeatFor;
/** A cart is the booker's own seat first, nearly always — then guests and companions. */
const cartArb = fc
  .tuple(
    seatArb(weighted([12, Self], [1, Kid], [1, Friend])),
    fc.array(seatArb(weighted([1, Self], [3, Kid], [2, Dad], [3, Friend])), {
      maxLength: 2,
    }),
  )
  .map(([first, more]) => [first, ...more]);
/** A move's cart names the booker and their guests; a companion on it is refused. */
const moveCartArb = fc.array(
  seatArb(weighted([8, Self], [2, Kid], [1, Dad], [1, Friend])),
  { minLength: 1, maxLength: 2 },
);

/** Tuesday and Wednesday mostly: the pinned Monday's free window is already closed. */
const dayArb = weighted([3, 1], [3, 2], [1, 0]);
const rarely = weighted([6, false], [1, true]);
/** An index into what was sent before — rarely; `null` is a fresh attempt. */
const reuseArb: fc.Arbitrary<number | null> = fc.oneof(
  { weight: 8, arbitrary: fc.constant(null) },
  { weight: 1, arbitrary: fc.nat(40) },
);
const visitArb: fc.Arbitrary<VisitPick> = fc.record({
  nth: fc.nat(40),
  any: weighted([3, false], [1, true]),
});

const bookArb: fc.Arbitrary<BookStep> = fc.record({
  simStep: fc.constant(SimStep.Book),
  client: fc.nat(CLIENTS.length - 1),
  day: dayArb,
  cart: cartArb,
  staff: rarely,
  reuse: reuseArb,
});

const stepArb: fc.Arbitrary<Step> = fc.oneof(
  { weight: 8, arbitrary: bookArb },
  {
    weight: 8,
    arbitrary: fc.record({
      simStep: fc.constant(SimStep.Move),
      visit: visitArb,
      stranger: rarely,
      sameSeats: weighted([2, false], [1, true]),
      nudge: fc.constantFrom(0, 0, 15, -15, 30),
      day: dayArb,
      cart: moveCartArb,
      reuse: reuseArb,
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      simStep: fc.constant(SimStep.Cancel),
      visit: visitArb,
      stranger: rarely,
      reason: fc.constantFrom(
        CancellationReason.ClientChangedPlans,
        CancellationReason.ClientUnwell,
      ),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      simStep: fc.constant(SimStep.Replay),
      nth: fc.nat(200),
      landed: fc.boolean(),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      simStep: fc.constant(SimStep.Deliver),
      nth: fc.nat(40),
      again: fc.boolean(),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      simStep: fc.constant(SimStep.Tick),
      minutes: fc.constantFrom(30, 90, 180, 360),
    }),
  },
);

/** A run: a few bookings to open the book, then anything, in any order. */
const runArb: fc.Arbitrary<readonly Step[]> = fc
  .tuple(
    fc.array(bookArb, { maxLength: 4, size: 'max' }),
    fc.array(stepArb, { maxLength: 80, size: 'max' }),
  )
  .map(([opening, rest]) => [...opening, ...rest]);

/* ── From a step to its cart ────────────────────────────────────────────── */

function pick<T>(items: readonly T[], index: number): T {
  const item = items[index % items.length];
  if (item === undefined) throw new Error('a pick from an empty list');
  return item;
}

function subjectOf(seatFor: SeatFor, booker: number): BookingCall.SubjectInput {
  switch (seatFor) {
    case SeatFor.Self:
      return SELF;
    case SeatFor.Friend:
      return {
        requestedSubjectRole: RequestedSubjectRole.Companion,
        companionUserId: pick(CLIENTS, booker + 1),
      };
    case SeatFor.Kid:
      return guest('Kid');
    case SeatFor.Dad:
      return guest('Dad');
  }
}

/**
 * A generated cart as the seats on the wire: the first seat at its own
 * start; each later one beside it, straight after the seat before it (by the
 * catalogue's duration), or at a start of its own.
 */
function seatsOf(
  cart: readonly SeatIntent[],
  booker: number,
): readonly BookingCall.SeatInput[] {
  const seats: BookingCall.SeatInput[] = [];
  let firstStart: number | null = null;
  let previousEnd: number | null = null;
  for (const [index, intent] of cart.entries()) {
    const { barberId, serviceId } = intent;
    const start: number | null =
      index === 0 || intent.seatPlacing === SeatPlacing.Apart
        ? intent.start
        : intent.seatPlacing === SeatPlacing.Beside
          ? firstStart
          : previousEnd;
    if (index === 0) firstStart = start;
    const terms = termsOf(serviceId, barberId);
    previousEnd =
      start === null ? null : start + (terms?.durationMinutes ?? 30);
    seats.push(
      seatInput(
        index,
        barberId,
        serviceId,
        start,
        subjectOf(intent.seatFor, booker),
      ),
    );
  }
  return seats;
}

/** Stored seats said again as a cart, each `nudge` minutes later — none: exactly where they already are. */
function restated(
  seats: readonly Seat[],
  nudge: number,
): readonly BookingCall.SeatInput[] {
  return seats.map((seat, index) =>
    seatInput(
      index,
      seat.barberId,
      seat.serviceId,
      seat.startMinutes + nudge,
      seat.seatSubject === SeatSubject.Account ? SELF : guest(seat.guestLabel),
    ),
  );
}

/* ── Asked against stored ───────────────────────────────────────────────── */

/** Who a stored seat is for, spelled as {@link askedOccupant} spells a request. */
function storedOccupant(seat: Seat): string {
  return seat.seatSubject === SeatSubject.Account
    ? `${seat.subjectRelationship}:${seat.subjectUserId}`
    : `${seat.seatSubject}:${seat.guestLabel}`;
}

function askedOccupant(
  subject: BookingCall.SubjectInput,
  owner: UserId | null,
): string {
  switch (subject.requestedSubjectRole) {
    case RequestedSubjectRole.Self:
      return `${SubjectRelationship.Self}:${owner}`;
    case RequestedSubjectRole.Companion:
      return `${SubjectRelationship.Companion}:${subject.companionUserId}`;
    case RequestedSubjectRole.Guest:
      return `${SeatSubject.Anonymous}:${subject.label}`;
  }
}

/** A stored seat's placement, terms and occupant — what a cart seat decides. */
function storedPlacing(seat: Seat) {
  return {
    barberId: seat.barberId,
    serviceId: seat.serviceId,
    startMinutes: seat.startMinutes,
    priceCents: seat.priceCents,
    currency: seat.currency,
    durationMinutes: seat.durationMinutes,
    setupMinutes: seat.setupMinutes,
    cleanupMinutes: seat.cleanupMinutes,
    occupant: storedOccupant(seat),
  };
}

/** The same for a cart seat, on the CATALOGUE's terms — the server derives them again. */
function askedPlacing(seat: BookingCall.SeatInput, owner: UserId | null) {
  return {
    barberId: seat.barberId,
    serviceId: seat.serviceId,
    startMinutes: seat.startMinutes,
    ...termsOf(seat.serviceId, seat.barberId),
    occupant: askedOccupant(seat.subject, owner),
  };
}

/** WHO sits WHERE and WHEN, as one comparable word. */
function spotOf(placing: {
  readonly barberId: string;
  readonly serviceId: string;
  readonly startMinutes: number | null;
  readonly occupant: string;
}): string {
  return `${placing.occupant} ${placing.serviceId} ${placing.barberId} @${placing.startMinutes}`;
}

function hasSelfSeat(seats: readonly BookingCall.SeatInput[]): boolean {
  return seats.some(
    (seat) => seat.subject.requestedSubjectRole === RequestedSubjectRole.Self,
  );
}

/** Every start is a minute of the day — what the edge's frame demands before anything is decided. */
function wellFramed(seats: readonly BookingCall.SeatInput[]): boolean {
  return seats.every(
    (seat) =>
      seat.startMinutes !== null &&
      seat.startMinutes >= 0 &&
      seat.startMinutes < 1440,
  );
}

function earliestStart(
  seats: readonly { readonly startMinutes: MinuteOfDay }[],
): MinuteOfDay {
  const first = seats[0];
  if (first === undefined) throw new Error('no seat to start from');
  let earliest = first.startMinutes;
  for (const seat of seats) {
    if (seat.startMinutes < earliest) earliest = seat.startMinutes;
  }
  return earliest;
}

/** The busy days a visit's seats sit on — restated from the seats, sorted. */
function busyKeysOf(visit: Appointment | null): readonly BusyKey[] {
  if (visit === null) return [];
  const keys: BusyKey[] = [];
  for (const seat of visit.seats) {
    const key = BusyKey.of(seat.barberId, visit.localDate);
    if (!keys.includes(key)) keys.push(key);
  }
  return keys.sort();
}

function busyPaths(keys: readonly BusyKey[]): readonly string[] {
  return keys.map((key) => `${Collections.BarberBusy}/${key}`);
}

/** `ERROR_CODE`, or `ERROR_CODE:field` — a refusal in one word; `null` for an answer. */
function refusalOf(
  answer: Result<unknown, { readonly errorCode: string }>,
): string | null {
  if (answer.ok) return null;
  const error: { readonly errorCode: string; readonly field?: unknown } =
    answer.error;
  return typeof error.field === 'string'
    ? `${error.errorCode}:${error.field}`
    : error.errorCode;
}

const NOT_YOURS = `${BookingErrorCode.InvalidInput}:appointmentId`;
const ANOTHER_CART = `${BookingErrorCode.InvalidInput}:attemptId`;
const BAD_FRAME = `${BookingErrorCode.InvalidInput}:startMinutes`;
const LET_GO_ALREADY = `${BookingErrorCode.InvalidInput}:status`;
const NOTHING_WRITTEN = { created: [], rewritten: [], deleted: [] };

/** The root fields a move sets; every other field is the visit's identity and its history. */
const PLACEMENT_FIELDS: readonly string[] = [
  'locationId',
  'seats',
  'localDate',
  'startMinutes',
  'endMinutes',
  'utcEpochMs',
  'ownerUserId',
  'subjectUserIds',
  'ownerCustomerId',
  'subjectCustomerIds',
  'barberIds',
  'busyKeys',
  'revision',
  'appliedOperations',
  'writeOperationId',
];

/** A visit without the fields a move sets — what a move must leave as it found it. */
function besidePlacement(visit: Appointment): DocBody {
  return Object.fromEntries(
    Object.entries(visit).filter(
      ([field]) => !PLACEMENT_FIELDS.includes(field),
    ),
  );
}

/* ── What the runs saw — so that "holds" is never "nothing happened" ────── */

function newTally() {
  return {
    /** Every counter here must be above zero once the runs are over. */
    seen: {
      booksLanded: 0,
      booksLandedByTheDesk: 0,
      partiesLanded: 0,
      booksRefused: 0,
      plainBooksLanded: 0,
      plainBooksRefused: 0,
      bookReplays: 0,
      bookReplaysWithAnotherCart: 0,
      movesLanded: 0,
      movesToAnotherDay: 0,
      movesOnTheSameDay: 0,
      movesCarryingACompanion: 0,
      movesUnchanged: 0,
      movesUnchangedAfterTheWindowClosed: 0,
      movesRefused: 0,
      plainMovesLanded: 0,
      plainMovesRefused: 0,
      plainMovesOntoTheirOwnTime: 0,
      movesRefusedOnACancelledVisit: 0,
      moveReplays: 0,
      moveReplaysOnACancelledVisit: 0,
      moveNamesWithAnotherCart: 0,
      cancelsLanded: 0,
      cancelsRefusedWindowClosed: 0,
      cancelReplaysRefused: 0,
      notTheOwnerRefused: 0,
      rebuilds: 0,
      rebuildsThatReleased: 0,
      rebuildsDeliveredAgain: 0,
      rebuildsAtTheEnd: 0,
    },
    /** The known defect (`CROSS_DAY_RELEASE_OPEN`), each time a run met it. */
    crossDayRelease: 0,
    /** A named move sent again after the ledger let its name go — only a scripted run gets that far. */
    forgottenMoveNames: 0,
    /** Every refusal the model does not predict by name, counted by its code. */
    refusals: new Map<string, number>(),
  };
}
type Tally = ReturnType<typeof newTally>;

/* ── One run ────────────────────────────────────────────────────────────── */

/** What the model keeps of a booked visit — independent of the store. */
type KnownVisit = {
  readonly id: AppointmentId;
  /** The account that sent the booking. */
  readonly bookedBy: UserId;
  /** Who may move or cancel it: the account of its `SELF` seat, if it has one. */
  readonly ownerUserId: UserId | null;
  readonly cancelled: boolean;
  readonly revision: number;
  /** Every named move that landed, oldest first — the visit's ledger before its cap. */
  readonly moves: readonly {
    readonly attemptId: ClientOperationId;
    readonly revision: number;
    readonly cart: string;
  }[];
};

const SentCommand = { Book: 'BOOK', Move: 'MOVE', Cancel: 'CANCEL' } as const;

type SentBook = {
  readonly sentCommand: typeof SentCommand.Book;
  readonly cmd: BookAppointmentCommand;
};
type SentMove = {
  readonly sentCommand: typeof SentCommand.Move;
  readonly cmd: RescheduleAppointmentCommand;
};
type SentCancel = {
  readonly sentCommand: typeof SentCommand.Cancel;
  readonly cmd: CancelAppointmentCommand;
};
type Sent = SentBook | SentMove | SentCancel;

/** One appointment write, as its trigger hands it to `rebuildBusy`. */
type TriggerEvent = {
  readonly before: Appointment | null;
  readonly after: Appointment | null;
};

function seatsWording(
  seats: readonly BookingCall.SeatInput[],
  owner: UserId | null,
): string {
  return seats.map((seat) => spotOf(askedPlacing(seat, owner))).join(' + ');
}

function wording(command: Sent): string {
  switch (command.sentCommand) {
    case SentCommand.Book:
      return `BOOK ${command.cmd.attemptId} by ${command.cmd.ownerUserId}${command.cmd.staffPlacement ? ' (placed by the desk)' : ''} on ${command.cmd.localDate}: ${seatsWording(command.cmd.seats, command.cmd.ownerUserId)}`;
    case SentCommand.Move:
      return `MOVE ${command.cmd.appointmentId} as ${command.cmd.attemptId} by ${command.cmd.callerUserId} to ${command.cmd.localDate}: ${seatsWording(command.cmd.seats, command.cmd.callerUserId)}`;
    case SentCommand.Cancel:
      return `CANCEL ${command.cmd.appointmentId} by ${command.cmd.callerUserId}`;
  }
}

function simulation(tally: Tally) {
  let nowUtcMs = FIXTURE_NOW_UTC_MS;
  const shop = openShop(() => nowUtcMs);
  const { store } = shop;

  /* The model. */
  const visits = new Map<AppointmentId, KnownVisit>();
  const sent: Sent[] = [];
  /** The commands among them that landed — each a write of its own. */
  const landed: Sent[] = [];
  /** Busy days a cancel or a move released time on, their rebuild not yet delivered. */
  const awaitingRebuild = new Set<BusyKey>();
  const undelivered: TriggerEvent[] = [];
  const trace: string[] = [];
  /** The command being sent — named in the trace even when its step fails. */
  let inFlight: string | null = null;
  let minted = 0;

  const mint = (prefix: string) =>
    `${prefix}-${String(++minted).padStart(8, '0')}`;

  function storedVisit(id: AppointmentId): Appointment {
    const visit = storedAppointments(store).find((one) => one.id === id);
    if (visit === undefined)
      throw new Error(`appointments/${id} is not stored`);
    return visit;
  }

  function knownVisit(id: AppointmentId): KnownVisit {
    const known = visits.get(id);
    if (known === undefined) throw new Error(`the model holds no ${id}`);
    return known;
  }

  /** The free window: open until 24 hours before the visit's earliest seat, that instant included. */
  function windowOpen(visit: Appointment): boolean {
    const start = unwrapOk(
      ZonedTimeSystem.toUtc(visit.localDate, earliestStart(visit.seats), ZONE),
    );
    const deadline = UtcEpochMs.plusHours(start, -24);
    return UtcEpochMs.compare(nowUtcMs, deadline) <= 0;
  }

  function countRefusal(refusal: string | null): void {
    if (refusal === null) return;
    tally.refusals.set(refusal, (tally.refusals.get(refusal) ?? 0) + 1);
  }

  /**
   * A landed command touched only what is its own: the documents named,
   * plus — created, never rewritten — its audit rows and the first client
   * record of an account it seats.
   */
  function expectFrame(
    delta: ReturnType<typeof storeDelta>,
    own: {
      readonly create: readonly string[];
      readonly rewrite: readonly string[];
    },
  ): void {
    const record = (key: string) =>
      key.startsWith(`${Collections.AuditLog}/`) ||
      key.startsWith(`${Collections.Customers}/`);
    expect({
      created: delta.created.filter(
        (key) => !own.create.includes(key) && !record(key),
      ),
      rewritten: delta.rewritten.filter((key) => !own.rewrite.includes(key)),
      deleted: delta.deleted,
    }).toEqual(NOTHING_WRITTEN);
  }

  /**
   * A CLIENT's placement, as the decision must have found it at `nowUtcMs`:
   * every seat's chair time inside its barber's shift that day, and no start
   * sooner than the notice the shop is owed.
   */
  function expectClientPlacement(visit: Appointment): void {
    const notBefore = UtcEpochMs.plusMinutes(
      nowUtcMs,
      minuteDelta(BookingPolicy.DEFAULT.minLeadMinutes),
    );
    for (const seat of visit.seats) {
      const shift = shiftOf(seat.barberId, visit.localDate);
      expect(
        shift !== null && MinuteRange.contains(shift, Seat.chairTime(seat)),
        `${seat.seatId} sits outside ${seat.barberId}'s shift`,
      ).toBe(true);
      const start = unwrapOk(
        ZonedTimeSystem.toUtc(visit.localDate, seat.startMinutes, ZONE),
      );
      expect(
        UtcEpochMs.compare(start, notBefore) >= 0,
        `${seat.seatId} starts inside the minimum notice`,
      ).toBe(true);
    }
  }

  /**
   * Whether a client may place ONE seat there, as the store stands — the
   * decision's own questions, asked again by the model: the barber performs
   * the service, the start is a minute of the day the service ends within,
   * the shop gets its notice, the chair time (setup, service, cleanup) lies
   * inside the barber's shift, and it stays the barber's turnaround clear of
   * every span of the STORED busy day — less `handedBack`, the visit's own
   * chair time on a move. The projection is what the decision reads: time a
   * cancel freed is free once its rebuild has run, not before.
   */
  function freeFor(
    seat: BookingCall.SeatInput,
    askedDay: string,
    handedBack: readonly MinuteRange[],
  ): boolean {
    // A command names its day as text; the runs only ever name these three.
    const day = DAYS.find((one) => one === askedDay);
    const terms = termsOf(seat.serviceId, seat.barberId);
    const start = seat.startMinutes;
    if (day === undefined || terms === null) return false;
    if (start === null || start < 0 || start >= 1440) return false;
    if (start + terms.durationMinutes > 1440) return false;
    const notBefore = UtcEpochMs.plusMinutes(
      nowUtcMs,
      minuteDelta(BookingPolicy.DEFAULT.minLeadMinutes),
    );
    const startsAt = unwrapOk(ZonedTimeSystem.toUtc(day, minute(start), ZONE));
    if (UtcEpochMs.compare(startsAt, notBefore) < 0) return false;
    const chair = MinuteRange.of(
      minute(Math.max(0, start - terms.setupMinutes)),
      endMinute(
        Math.min(1440, start + terms.durationMinutes + terms.cleanupMinutes),
      ),
    );
    const shift = shiftOf(seat.barberId, day);
    if (shift === null || !MinuteRange.contains(shift, chair)) return false;
    const busy = storedBusyDays(store).find(
      (one) => one.barberId === seat.barberId && one.localDate === day,
    );
    const turnaround = turnaroundOf(seat.barberId);
    return IntervalSetSystem.subtract(
      busy === undefined ? [] : busy.blocks,
      handedBack,
    ).every(
      (span) =>
        !MinuteRange.overlaps(
          MinuteRange.pad(span, turnaround, turnaround),
          chair,
        ),
    );
  }

  /** The cart's one seat, when it is the booker's own and the only one — the plain case the model decides whole. */
  function onlyOwnSeat(
    seats: readonly BookingCall.SeatInput[],
  ): BookingCall.SeatInput | null {
    const [only, ...more] = seats;
    return only !== undefined &&
      more.length === 0 &&
      only.subject.requestedSubjectRole === RequestedSubjectRole.Self
      ? only
      : null;
  }

  async function sendBook(command: SentBook): Promise<string> {
    const { cmd } = command;
    const known = visits.get(cmd.attemptId);
    const plain = cmd.staffPlacement ? null : onlyOwnSeat(cmd.seats);
    const free = plain === null ? null : freeFor(plain, cmd.localDate, []);
    const before = new Map(store);
    const answer = await shop.book(cmd);
    const delta = storeDelta(before, store);

    if (known !== undefined) {
      // INVARIANT 4 — an attempt that landed answers its visit and writes
      // nothing, whoever asks and whatever the cart says now.
      expect(answer).toEqual(
        Result.ok({ appointmentId: cmd.attemptId, replayed: true }),
      );
      expect(delta).toEqual(NOTHING_WRITTEN);
      tally.seen.bookReplays++;
      return 'replayed';
    }
    if (free !== null) {
      // A client's own one-seat booking lands exactly when the chair is
      // free: nothing valid is turned away, nothing taken is given twice.
      expect(answer.ok, 'lands exactly when the chair is free').toBe(free);
      if (free) tally.seen.plainBooksLanded++;
      else tally.seen.plainBooksRefused++;
    }
    if (!answer.ok) {
      // INVARIANT 3 — a refusal writes nothing.
      expect(delta).toEqual(NOTHING_WRITTEN);
      tally.seen.booksRefused++;
      countRefusal(refusalOf(answer));
      return `refused ${refusalOf(answer)}`;
    }
    expect(answer.value).toEqual({
      appointmentId: cmd.attemptId,
      replayed: false,
    });
    const visit = storedVisit(cmd.attemptId);
    // The owner is the account of the cart's SELF seat — a cart without one
    // is stored with no owner at all.
    const ownerUserId = hasSelfSeat(cmd.seats) ? cmd.ownerUserId : null;
    expect(visit).toMatchObject({
      locationId: SHOP,
      localDate: cmd.localDate,
      bookingStatus: BookingStatus.Confirmed,
      confirmedAtUtcMs: nowUtcMs,
      bookedAtUtcMs: nowUtcMs,
      placement: cmd.staffPlacement ? Placement.Staff : Placement.Self,
      ownerUserId,
      revision: 0,
      appliedOperations: [],
      writeOperationId: cmd.operationId,
    });
    expect(visit.seats.map(storedPlacing)).toEqual(
      cmd.seats.map((seat) => askedPlacing(seat, cmd.ownerUserId)),
    );
    if (!cmd.staffPlacement) expectClientPlacement(visit);
    const mine = `${Collections.Appointments}/${visit.id}`;
    expect(delta.created).toContain(mine);
    expectFrame(delta, {
      create: [mine, ...busyPaths(busyKeysOf(visit))],
      rewrite: busyPaths(busyKeysOf(visit)),
    });

    visits.set(visit.id, {
      id: visit.id,
      bookedBy: cmd.ownerUserId ?? DESK,
      ownerUserId,
      cancelled: false,
      revision: 0,
      moves: [],
    });
    undelivered.push({ before: null, after: visit });
    landed.push(command);
    tally.seen.booksLanded++;
    if (visit.seats.length > 1) tally.seen.partiesLanded++;
    if (cmd.staffPlacement) tally.seen.booksLandedByTheDesk++;
    return 'landed';
  }

  /**
   * Is `clashes` — what a move left in the store — the known defect
   * (`CROSS_DAY_RELEASE_OPEN`) and nothing else? The move changed the shop
   * day, and every clash is the moved visit against ANOTHER visit on the day
   * it moved to that exists only by the minutes handed back: take the moved
   * visit's old chair time with that barber out of theirs, and what is left
   * — all the decision saw of them — no longer comes within the barber's
   * turnaround of ours. A clash that survives that is a new finding.
   */
  function crossDayRelease(
    stored: Appointment,
    moved: Appointment,
    clashes: readonly ChairClash[],
  ): boolean {
    if (stored.localDate === moved.localDate) return false;
    const release = MoveSystem.release(stored);
    return clashes.every((clash) => {
      const first = clash.appointmentId === moved.id;
      const second = clash.otherAppointmentId === moved.id;
      if (first === second || clash.localDate !== moved.localDate) return false;
      const ours = first ? clash.chairTime : clash.otherChairTime;
      const theirs = first ? clash.otherChairTime : clash.chairTime;
      const turnaround = turnaroundOf(clash.barberId);
      const seen = IntervalSetSystem.subtract(
        [theirs],
        release.filter((chair) => chair.barberId === clash.barberId),
      );
      return seen.every(
        (span) =>
          !MinuteRange.overlaps(
            MinuteRange.pad(span, turnaround, turnaround),
            ours,
          ),
      );
    });
  }

  async function sendMove(command: SentMove): Promise<string> {
    const { cmd } = command;
    const known = knownVisit(cmd.appointmentId);
    const stored = storedVisit(cmd.appointmentId);
    // The plain case: a one-seat visit, the booker's own, moved as one seat.
    const [sole, ...others] = stored.seats;
    const plain =
      sole === undefined || others.length > 0 ? null : onlyOwnSeat(cmd.seats);
    const sameDay = cmd.localDate === stored.localDate;
    // Its own chair time is handed back — on its own day, with its own barber.
    const handedBack =
      plain !== null &&
      sole !== undefined &&
      sameDay &&
      plain.barberId === sole.barberId
        ? [Seat.chairTime(sole)]
        : [];
    const free =
      plain === null ? null : freeFor(plain, cmd.localDate, handedBack);
    const freeWithoutItsOwnTime =
      plain === null ? null : freeFor(plain, cmd.localDate, []);
    const before = new Map(store);
    const answer = await shop.move(cmd);
    const delta = storeDelta(before, store);
    const refusal = refusalOf(answer);

    if (cmd.callerUserId !== known.ownerUserId) {
      // Only the owner — a visit with no owner is nobody's to move, its
      // booker's included.
      expect(refusal).toBe(NOT_YOURS);
      expect(delta).toEqual(NOTHING_WRITTEN);
      tally.seen.notTheOwnerRefused++;
      return `refused ${NOT_YOURS}`;
    }

    const cart = JSON.stringify([cmd.locationId, cmd.localDate, cmd.seats]);
    const applied = known.moves
      .slice(-AppliedOperation.CAP)
      .find((entry) => entry.attemptId === cmd.attemptId);
    if (applied !== undefined) {
      // INVARIANT 4 — a named move the ledger still holds writes nothing,
      // whatever became of the visit since: the same cart answers the
      // revision it stamped, another cart under that name is refused.
      expect(delta).toEqual(NOTHING_WRITTEN);
      if (applied.cart !== cart) {
        expect(refusal).toBe(ANOTHER_CART);
        tally.seen.moveNamesWithAnotherCart++;
        return `refused ${ANOTHER_CART}`;
      }
      expect(answer).toEqual(
        Result.ok({
          appointmentId: stored.id,
          revision: applied.revision,
          replayed: true,
        }),
      );
      tally.seen.moveReplays++;
      if (known.cancelled) tally.seen.moveReplaysOnACancelledVisit++;
      return `replayed, revision ${applied.revision}`;
    }

    if (known.cancelled) {
      // The graph does not let a cancelled visit go a second time — asked
      // before anything about the cart but its frame.
      expect(refusal).toBe(wellFramed(cmd.seats) ? LET_GO_ALREADY : BAD_FRAME);
      expect(delta).toEqual(NOTHING_WRITTEN);
      tally.seen.movesRefusedOnACancelledVisit++;
      return `refused ${refusal}`;
    }

    const movable = stored.seats.filter((seat) =>
      Seat.isMovableByBooker(seat, known.ownerUserId),
    );
    const asked = cmd.seats
      .map((seat) => spotOf(askedPlacing(seat, known.ownerUserId)))
      .sort();
    const held = movable.map((seat) => spotOf(storedPlacing(seat))).sort();
    if (
      cmd.localDate === stored.localDate &&
      asked.join(' + ') === held.join(' + ')
    ) {
      // The cart asks for exactly where the visit already is: a retry or a
      // no-op, answered as one — nothing written, nothing remembered, even
      // after the free window closed.
      expect(answer).toEqual(
        Result.ok({
          appointmentId: stored.id,
          revision: known.revision,
          replayed: true,
        }),
      );
      expect(delta).toEqual(NOTHING_WRITTEN);
      tally.seen.movesUnchanged++;
      if (!windowOpen(stored)) tally.seen.movesUnchangedAfterTheWindowClosed++;
      return 'unchanged — it already sits there';
    }

    if (known.moves.some((entry) => entry.attemptId === cmd.attemptId)) {
      // INVARIANT 4, past the ledger's cap — a name that landed once and
      // that the ledger has since let go. The move is decided afresh, but
      // the audit rows the act wrote under its name are still there: they
      // name everyone on the visit before and after it, its owner among
      // them both times, so a second landing meets them and is refused
      // whole. Whatever the cart, a named move is never applied twice —
      // given an actor to write rows for, which every command here carries
      // as every verified caller's does at the callable edge (an act with
      // no actor plans no row, and has no such guard).
      expect(answer.ok, 'a forgotten name never lands again').toBe(false);
      expect(delta).toEqual(NOTHING_WRITTEN);
      if (free === true && windowOpen(stored)) {
        expect(refusal).toBe(RepositoryErrorCode.AlreadyExists);
      }
      tally.forgottenMoveNames++;
      return `refused ${refusal}`;
    }

    if (free !== null) {
      // A one-seat visit moves exactly when its free window is open and the
      // chair is free — its own time handed back on its own day. On another
      // day the known defect lets more through, so only "nothing valid is
      // turned away" is held there while it is open.
      const lands = windowOpen(stored) && free;
      if (sameDay || !CROSS_DAY_RELEASE_OPEN) {
        expect(
          answer.ok,
          'lands exactly when the window is open and the chair is free',
        ).toBe(lands);
      } else if (lands) {
        expect(
          answer.ok,
          'lands when the window is open and the chair is free',
        ).toBe(true);
      }
      if (lands) tally.seen.plainMovesLanded++;
      else tally.seen.plainMovesRefused++;
      // Landed only because its own chair time was handed back first.
      if (lands && freeWithoutItsOwnTime === false) {
        tally.seen.plainMovesOntoTheirOwnTime++;
      }
    }

    if (!answer.ok) {
      // INVARIANT 3 — a refusal writes nothing.
      expect(delta).toEqual(NOTHING_WRITTEN);
      tally.seen.movesRefused++;
      countRefusal(refusal);
      return `refused ${refusal}`;
    }

    const moved = storedVisit(stored.id);
    const clashes = chairClashes(store);
    if (
      CROSS_DAY_RELEASE_OPEN &&
      clashes.length > 0 &&
      crossDayRelease(stored, moved, clashes)
    ) {
      // The known defect and nothing else: put the store back, so the run
      // goes on from a sound book and every invariant stays strict.
      store.clear();
      for (const [key, body] of before) store.set(key, body);
      tally.crossDayRelease++;
      return `KNOWN DEFECT — landed on ${clashes[0]?.barberId}'s taken chair on ${moved.localDate}; put back`;
    }

    // A move gives up the slot it holds, as a cancel does: never once the
    // free window has closed.
    expect(windowOpen(stored)).toBe(true);
    const revision = known.revision + 1;
    expect(answer.value).toEqual({
      appointmentId: stored.id,
      revision,
      replayed: false,
    });
    // The visit keeps its identity and its history: only the placement moved.
    expect(besidePlacement(moved)).toStrictEqual(besidePlacement(stored));
    // The owner follows the cart's SELF seat — a cart without one leaves
    // the visit with no owner.
    const ownerUserId = hasSelfSeat(cmd.seats) ? known.ownerUserId : null;
    expect(moved).toMatchObject({
      locationId: SHOP,
      localDate: cmd.localDate,
      ownerUserId,
      revision,
      writeOperationId: cmd.operationId,
    });
    expect(moved.appliedOperations.at(-1)).toMatchObject({
      operationId: `move:${cmd.attemptId}`,
      revision,
    });
    // The cart stands in for the booker's own seats; everybody else is
    // carried — the same seat on the terms it was sold at, at its distance
    // from the booker.
    const carried = stored.seats.filter((seat) => !movable.includes(seat));
    const placed = moved.seats.slice(0, cmd.seats.length);
    expect(placed.map(storedPlacing)).toEqual(
      cmd.seats.map((seat) => askedPlacing(seat, known.ownerUserId)),
    );
    const shift = earliestStart(placed) - earliestStart(movable);
    expect(moved.seats.slice(cmd.seats.length)).toEqual(
      carried.map((seat) => ({
        ...seat,
        startMinutes: seat.startMinutes + shift,
      })),
    );
    expectClientPlacement(moved);
    const mine = `${Collections.Appointments}/${moved.id}`;
    expect(delta.rewritten).toContain(mine);
    expectFrame(delta, {
      create: busyPaths(busyKeysOf(moved)),
      rewrite: [mine, ...busyPaths(busyKeysOf(moved))],
    });

    visits.set(known.id, {
      ...known,
      ownerUserId,
      revision,
      moves: [...known.moves, { attemptId: cmd.attemptId, revision, cart }],
    });
    // The chair time it left stays in the projection until the trigger's rebuild.
    for (const key of busyKeysOf(stored)) awaitingRebuild.add(key);
    undelivered.push({ before: stored, after: moved });
    landed.push(command);
    tally.seen.movesLanded++;
    if (stored.localDate === moved.localDate) tally.seen.movesOnTheSameDay++;
    else tally.seen.movesToAnotherDay++;
    if (carried.length > 0) tally.seen.movesCarryingACompanion++;
    return `landed, revision ${revision}`;
  }

  async function sendCancel(command: SentCancel): Promise<string> {
    const { cmd } = command;
    const known = knownVisit(cmd.appointmentId);
    const stored = storedVisit(cmd.appointmentId);
    const before = new Map(store);
    const answer = await shop.cancel(cmd);
    const delta = storeDelta(before, store);

    // The whole rule: the caller owns a live visit whose free window is open.
    const expected =
      cmd.callerUserId !== known.ownerUserId
        ? NOT_YOURS
        : known.cancelled
          ? CancellationRefusalCode.NotCancellable
          : windowOpen(stored)
            ? null
            : CancellationRefusalCode.WindowClosed;
    if (expected !== null) {
      // INVARIANTS 3 and 4 — a refusal writes nothing, and a landed cancel
      // sent again is one: `not cancellable`.
      expect(refusalOf(answer)).toBe(expected);
      expect(delta).toEqual(NOTHING_WRITTEN);
      if (expected === CancellationRefusalCode.WindowClosed) {
        tally.seen.cancelsRefusedWindowClosed++;
      } else if (expected === CancellationRefusalCode.NotCancellable) {
        tally.seen.cancelReplaysRefused++;
      } else {
        tally.seen.notTheOwnerRefused++;
      }
      return `refused ${expected}`;
    }
    expect(answer).toEqual(Result.ok({ appointmentId: stored.id }));
    const cancelled = storedVisit(stored.id);
    expect(cancelled).toMatchObject({
      bookingStatus: BookingStatus.Cancelled,
      cancelledAtUtcMs: nowUtcMs,
      // Where it was and what points at it are untouched.
      localDate: stored.localDate,
      startMinutes: stored.startMinutes,
      endMinutes: stored.endMinutes,
      utcEpochMs: stored.utcEpochMs,
      busyKeys: stored.busyKeys,
      ownerUserId: stored.ownerUserId,
      revision: stored.revision,
      appliedOperations: stored.appliedOperations,
      writeOperationId: cmd.operationId,
    });
    expect(cancelled.seats.map(storedPlacing)).toEqual(
      stored.seats.map(storedPlacing),
    );
    for (const seat of cancelled.seats) {
      expect(seat.attendanceState).toBe(AttendanceState.Cancelled);
    }
    expectFrame(delta, {
      create: [],
      rewrite: [`${Collections.Appointments}/${stored.id}`],
    });

    visits.set(known.id, { ...known, cancelled: true });
    // A cancel never touches the projection: its time is the trigger's to free.
    for (const key of busyKeysOf(stored)) awaitingRebuild.add(key);
    undelivered.push({ before: stored, after: cancelled });
    landed.push(command);
    tally.seen.cancelsLanded++;
    return 'landed';
  }

  /** One trigger delivery: every busy day either side of the write, computed again. */
  async function deliver(event: TriggerEvent): Promise<string> {
    const keys = [
      ...new Set([...busyKeysOf(event.before), ...busyKeysOf(event.after)]),
    ].sort();
    const before = new Map(store);
    const answer = await shop.rebuild({
      ...event,
      salvagedKeys: [],
      salvagedLocationId: null,
      refusal: null,
    });
    expect(answer).toEqual(
      Result.ok({ rebuiltKeys: keys, failures: [], attemptFailure: null }),
    );
    // It writes its own busy days and nothing else.
    const delta = storeDelta(before, store);
    expect(
      [...delta.created, ...delta.rewritten, ...delta.deleted].filter(
        (key) => !busyPaths(keys).includes(key),
      ),
    ).toEqual([]);
    let released = 0;
    for (const key of keys) if (awaitingRebuild.delete(key)) released++;
    tally.seen.rebuilds++;
    if (released > 0) tally.seen.rebuildsThatReleased++;
    return `rebuilt ${keys.join(', ')}`;
  }

  function send(command: Sent): Promise<string> {
    inFlight = wording(command);
    switch (command.sentCommand) {
      case SentCommand.Book:
        return sendBook(command);
      case SentCommand.Move:
        return sendMove(command);
      case SentCommand.Cancel:
        return sendCancel(command);
    }
  }

  /** A fresh command: frozen (a pipeline never writes into its command), remembered, sent. */
  function sendNew(command: Sent): Promise<string> {
    sent.push(deepFreeze(command));
    return send(command);
  }

  /** The visit a step is about — `null` before anything was booked. */
  function someVisit(choice: VisitPick): KnownVisit | null {
    const all = [...visits.values()];
    const actionable = all.filter(
      (visit) => !visit.cancelled && visit.ownerUserId !== null,
    );
    const from = choice.any || actionable.length === 0 ? all : actionable;
    return from.length === 0 ? null : pick(from, choice.nth);
  }

  /** Who calls about a visit: its owner (its booker, when it has none), or somebody else. */
  function callerOf(visit: KnownVisit, stranger: boolean): UserId {
    const owner = visit.ownerUserId ?? visit.bookedBy;
    return stranger ? pick(CLIENTS, CLIENTS.indexOf(owner) + 1) : owner;
  }

  async function act(step: Step): Promise<string> {
    switch (step.simStep) {
      case SimStep.Book: {
        const earlier = sent.filter(
          (command): command is SentBook =>
            command.sentCommand === SentCommand.Book,
        );
        const reused =
          step.reuse === null || earlier.length === 0
            ? null
            : pick(earlier, step.reuse);
        const command: Sent = {
          sentCommand: SentCommand.Book,
          cmd: bookingOf(
            pick(CLIENTS, step.client),
            reused?.cmd.attemptId ?? AppointmentId.of(mint('sim-visit')),
            pick(DAYS, step.day),
            seatsOf(step.cart, step.client),
            step.staff,
          ),
        };
        const outcome = await sendNew(command);
        if (reused !== null && outcome === 'replayed') {
          tally.seen.bookReplaysWithAnotherCart++;
        }
        return `${wording(command)} ⇒ ${outcome}`;
      }
      case SimStep.Move: {
        const visit = someVisit(step.visit);
        if (visit === null) return 'MOVE — nothing booked yet';
        // A name to send it under: a fresh one — or, rarely, the name of a
        // move this visit already took (else of one it was refused).
        const taken: readonly ClientOperationId[] =
          visit.moves.length > 0
            ? visit.moves.map((entry) => entry.attemptId)
            : sent
                .filter(
                  (command): command is SentMove =>
                    command.sentCommand === SentCommand.Move &&
                    command.cmd.appointmentId === visit.id,
                )
                .map((command) => command.cmd.attemptId);
        const attemptId =
          step.reuse === null || taken.length === 0
            ? unwrapOk(ClientOperationId.parse(mint('sim-move')))
            : pick(taken, step.reuse);
        const command: Sent = {
          sentCommand: SentCommand.Move,
          cmd: moveOf(
            visit.id,
            callerOf(visit, step.stranger),
            attemptId,
            pick(DAYS, step.day),
            step.sameSeats
              ? restated(
                  storedVisit(visit.id).seats.filter((seat) =>
                    Seat.isMovableByBooker(seat, visit.ownerUserId),
                  ),
                  step.nudge,
                )
              : seatsOf(step.cart, CLIENTS.indexOf(visit.bookedBy)),
          ),
        };
        return `${wording(command)} ⇒ ${await sendNew(command)}`;
      }
      case SimStep.Cancel: {
        const visit = someVisit(step.visit);
        if (visit === null) return 'CANCEL — nothing booked yet';
        const caller = callerOf(visit, step.stranger);
        const command: Sent = {
          sentCommand: SentCommand.Cancel,
          cmd: {
            appointmentId: visit.id,
            callerUserId: caller,
            reason: step.reason,
            operationId: OperationId.of(mint('sim-cancel')),
            actor: Actor.user(caller),
          },
        };
        return `${wording(command)} ⇒ ${await sendNew(command)}`;
      }
      case SimStep.Replay: {
        const from = step.landed && landed.length > 0 ? landed : sent;
        if (from.length === 0) return 'REPLAY — nothing sent yet';
        const command = pick(from, step.nth);
        return `REPLAY ${wording(command)} ⇒ ${await send(command)}`;
      }
      case SimStep.Deliver: {
        if (undelivered.length === 0) return 'DELIVER — no trigger waits';
        const index = step.nth % undelivered.length;
        const event = undelivered.at(index);
        if (event === undefined) throw new Error('a trigger that is not there');
        if (step.again) tally.seen.rebuildsDeliveredAgain++;
        else undelivered.splice(index, 1);
        return `DELIVER ${await deliver(event)}`;
      }
      case SimStep.Tick:
        nowUtcMs = UtcEpochMs.plusMinutes(nowUtcMs, minuteDelta(step.minutes));
        return `TICK ${step.minutes} minutes`;
    }
  }

  /** The whole store against its invariants, and against the model. */
  function checkWorld(): void {
    // INVARIANT 1 — no barber in two chairs.
    expect(chairClashes(store)).toEqual([]);
    // INVARIANT 2 — the busy projection covers the truth, and equals it
    // wherever no rebuild is outstanding.
    expect(busyProjectionFaults(store, ZONE, awaitingRebuild)).toEqual([]);
    expect(appointmentMirrorFaults(store, ZONE)).toEqual([]);
    // And no person of a visit in two chairs.
    expect(seatedTwiceFaults(store)).toEqual([]);
    // The catalogue is nobody's to write.
    for (const doc of CATALOGUE) {
      expect(store.get(doc.path.join('/')), doc.path.join('/')).toBe(doc.body);
    }
    // The book is the model's: the same visits, owned, live, revised and
    // remembered alike (the ledger keeps a visit's last named moves).
    expect(
      storedAppointments(store).map((visit) => ({
        id: visit.id,
        ownerUserId: visit.ownerUserId,
        cancelled: visit.bookingStatus === BookingStatus.Cancelled,
        live: visit.bookingStatus === BookingStatus.Confirmed,
        revision: visit.revision,
        ledger: visit.appliedOperations.map((entry) => entry.operationId),
      })),
    ).toEqual(
      [...visits.values()]
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .map((known) => ({
          id: known.id,
          ownerUserId: known.ownerUserId,
          cancelled: known.cancelled,
          live: !known.cancelled,
          revision: known.revision,
          ledger: known.moves
            .slice(-AppliedOperation.CAP)
            .map((entry) => `move:${entry.attemptId}`),
        })),
    );
  }

  async function run(step: Step): Promise<void> {
    const before = new Map(store);
    const nth = String(trace.length + 1).padStart(2);
    inFlight = null;
    let line: string;
    try {
      line = await act(step);
    } catch (error) {
      trace.push(`${nth}. ${inFlight ?? step.simStep} ⇒ FAILED HERE`);
      throw error;
    }
    trace.push(`${nth}. ${line}`);
    // What the step wrote is frozen: a stored body is never written into
    // again, which is what lets a delta be read off object identity.
    for (const [key, body] of store) {
      if (before.get(key) !== body) deepFreeze(body);
    }
    checkWorld();
  }

  /** Every trigger that still waits is delivered: the projection IS the rebuild. */
  async function settle(): Promise<void> {
    for (const event of undelivered.splice(0)) {
      trace.push(`    at the end: ${await deliver(event)}`);
      tally.seen.rebuildsAtTheEnd++;
    }
    expect([...awaitingRebuild]).toEqual([]);
    checkWorld();
  }

  return { run, settle, trace };
}

/** Fixed seed: a run that fails must fail the same way for everyone. */
const RUNS = { seed: 20261210, numRuns: 150 } as const;
/** About a second here; room for a CPU-starved CI runner (see `streak.system.spec.ts`). */
const PROPERTY = { timeout: 60_000 } as const;

describe('the scheduling write paths, simulated', () => {
  it(
    'hold every invariant after every step of a random run of commands',
    PROPERTY,
    async () => {
      const tally = newTally();
      await fc.assert(
        fc.asyncProperty(runArb, async (steps) => {
          const world = simulation(tally);
          try {
            for (const step of steps) await world.run(step);
            await world.settle();
          } catch (error) {
            throw new Error(
              `${error instanceof Error ? error.message : String(error)}\n\nThe run:\n${world.trace.join('\n')}`,
              { cause: error },
            );
          }
        }),
        RUNS,
      );

      // The runs were not vacuous: every outcome the tally names was reached.
      for (const [outcome, count] of Object.entries(tally.seen)) {
        expect(count, outcome).toBeGreaterThan(0);
      }
      // No command ever collided with another on a document.
      expect(
        [...tally.refusals.keys()].filter((code) =>
          code.startsWith('REPOSITORY_'),
        ),
      ).toEqual([]);
      // The known defect is still there to be found — or is gone for good.
      expect(tally.crossDayRelease > 0).toBe(CROSS_DAY_RELEASE_OPEN);
      // No visit took enough moves to lose a name: the scripted run below does.
      expect(tally.forgottenMoveNames).toBe(0);
    },
  );

  /*
   * The one place a random run does not reach: a visit's ledger keeps its
   * last `AppliedOperation.CAP` named moves. A scripted run through the same
   * model and the same checks — one visit moved back and forth, the trigger
   * run after every write, until its first two moves have left the ledger;
   * then those two sent again, byte for byte, and the first one's name once
   * more on another cart.
   */
  it('never apply a named move twice, even once the ledger has let its name go', async () => {
    const tally = newTally();
    const world = simulation(tally);
    const WEDNESDAY_INDEX = DAYS.indexOf(WEDNESDAY);
    const ownCutWithIvan = (start: number): SeatIntent => ({
      barberId: IVAN,
      serviceId: CUT,
      seatFor: SeatFor.Self,
      seatPlacing: SeatPlacing.Apart,
      start,
    });
    // The time a move left is free again only once its rebuild has run.
    const rebuilt: Step = { simStep: SimStep.Deliver, nth: 0, again: false };
    await world.run({
      simStep: SimStep.Book,
      client: CLIENTS.indexOf(ANNA),
      day: WEDNESDAY_INDEX,
      cart: [ownCutWithIvan(660)],
      staff: false,
      reuse: null,
    });
    await world.run(rebuilt);
    // 11:30, 11:00, 11:30 … each under a fresh name, two more than the
    // ledger holds: the visit ends at 11:00.
    const moves = AppliedOperation.CAP + 2;
    for (let nth = 1; nth <= moves; nth++) {
      await world.run({
        simStep: SimStep.Move,
        visit: { nth: 0, any: false },
        stranger: false,
        sameSeats: false,
        nudge: 0,
        day: WEDNESDAY_INDEX,
        cart: [ownCutWithIvan(nth % 2 === 1 ? 690 : 660)],
        reuse: null,
      });
      await world.run(rebuilt);
    }
    expect(tally.seen.movesLanded).toBe(moves);

    // The FIRST move again (the booking was sent first): to 11:30, where the
    // visit no longer sits. It would land — and meets the rows it wrote.
    await world.run({ simStep: SimStep.Replay, nth: 1, landed: false });
    expect(world.trace.at(-1)).toContain(
      `@690 ⇒ refused ${RepositoryErrorCode.AlreadyExists}`,
    );
    // The SECOND move again: to 11:00, where the visit sits — nothing to
    // do, answered with the revision the visit has NOW, not the one that
    // move stamped.
    await world.run({ simStep: SimStep.Replay, nth: 2, landed: false });
    expect(world.trace.at(-1)).toContain('@660 ⇒ unchanged');
    // And the first move's NAME on another cart, to 12:00: no ledger entry
    // is left to call it a mismatch, and it meets the same rows.
    await world.run({
      simStep: SimStep.Move,
      visit: { nth: 0, any: false },
      stranger: false,
      sameSeats: false,
      nudge: 0,
      day: WEDNESDAY_INDEX,
      cart: [ownCutWithIvan(720)],
      reuse: 0,
    });
    expect(world.trace.at(-1)).toContain(
      `@720 ⇒ refused ${RepositoryErrorCode.AlreadyExists}`,
    );

    expect(tally.forgottenMoveNames).toBe(2);
    expect(tally.seen.moveReplays).toBe(0);
    expect(tally.seen.movesLanded).toBe(moves);
    await world.settle();
  });

  /*
   * The simulation's counter-example, shrunk by hand to three commands: Anna
   * holds Ivan's 11:00 on Tuesday, Boris holds Ivan's 11:00 on Wednesday,
   * and Anna moves her visit to Wednesday at 11:00.
   */
  it(
    CROSS_DAY_RELEASE_OPEN
      ? 'KNOWN DEFECT, open: a move to another day lands on the chair another visit holds there'
      : 'a move to another day never lands on the chair another visit holds there',
    async () => {
      const shop = openShop(() => FIXTURE_NOW_UTC_MS);
      const cutWithIvanAtEleven = [seatInput(0, IVAN, CUT, 660, SELF)];
      const annas = AppointmentId.of('pinned-visit-anna');
      const boriss = AppointmentId.of('pinned-visit-boris');
      expect(
        await shop.book(bookingOf(ANNA, annas, TUESDAY, cutWithIvanAtEleven)),
      ).toEqual(Result.ok({ appointmentId: annas, replayed: false }));
      expect(
        await shop.book(
          bookingOf(BORIS, boriss, WEDNESDAY, cutWithIvanAtEleven),
        ),
      ).toEqual(Result.ok({ appointmentId: boriss, replayed: false }));
      const before = new Map(shop.store);

      const answer = await shop.move(
        moveOf(
          annas,
          ANNA,
          unwrapOk(ClientOperationId.parse('pinned-move-00000001')),
          WEDNESDAY,
          cutWithIvanAtEleven,
        ),
      );

      if (CROSS_DAY_RELEASE_OPEN) {
        // What the code does TODAY — not what it should do: the move lands,
        // and Ivan has two clients in his chair on Wednesday at 11:00.
        expect(answer).toEqual(
          Result.ok({ appointmentId: annas, revision: 1, replayed: false }),
        );
        expect(chairClashes(shop.store)).toMatchObject([
          {
            barberId: IVAN,
            localDate: WEDNESDAY,
            appointmentId: annas,
            chairTime: { startMinutes: 660, endMinutes: 690 },
            otherAppointmentId: boriss,
            otherChairTime: { startMinutes: 660, endMinutes: 690 },
          },
        ]);
      } else {
        expect(refusalOf(answer)).toBe(BookingErrorCode.SlotUnavailable);
        expect(storeDelta(before, shop.store)).toEqual(NOTHING_WRITTEN);
        expect(chairClashes(shop.store)).toEqual([]);
      }
    },
  );
});
