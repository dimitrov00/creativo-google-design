import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BarberPreference,
  BookingCall,
  BookingLifecycle,
  BookingPolicy,
  CancellationReason,
  CancellationReasonSet,
  ClientMove,
  type MoveRider,
  PlacementPolicy,
  RequestedSubjectRole,
  Seat,
  SeatLabel,
  SeatOccupant,
  SeatOutcome,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import {
  type ChairTime,
  ScheduleVersion,
  ShiftSegment,
} from '@creativo/domains/scheduling/components';
import { LedgerVerdict } from '@creativo/domains/customers/components';
import {
  ServiceTerms,
  StaffTermsOverride,
} from '@creativo/domains/catalog/components';
import {
  Weekday,
  Currency,
  DurationMinutes,
  MinuteCount,
  MinuteDelta,
  BarberId,
  CustomerId,
  LocationId,
  OperationId,
  SeatId,
  SeatKeyText,
  ServiceId,
  ServiceVariantId,
  UserId,
  LocalDate,
  type MinuteOfDay,
  PriceCents,
  CartLineId,
  Result,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  BookingError,
  CarriedSeatRefusal,
  MoveErrorCode,
  MoveRefusal,
  ShopUnavailableReason,
} from '@creativo/domains/booking/errors';
import { SchedulingError } from '@creativo/domains/scheduling/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import {
  FIXTURE_NOW,
  FIXTURE_TODAY,
  deepFreeze,
  endMinute,
  localDate,
  minute,
  unwrapErr,
  unwrapOk,
  utcMs,
  resolvedCustomerIds,
  customerOf,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import {
  serviceFixture,
  type SeatFixtureOverrides,
  appointmentFixture,
  seatFixture,
  until,
  barberFixture,
  FIXTURE_TERMS,
} from '@creativo/domains/booking/testing';
import { AppointmentEditSystem } from './appointment-edit.system';
import { BookingDecisionSystem } from './booking-decision.system';
import { type MovePlan, MoveSystem } from './move.system';

/*
 * The cases of the legacy scheduling `move-shift.spec.ts` (deleted in Phase 4b;
 * ledger `docs/architecture/flips/phase-4b-delete.md` §11.1),
 * libs/features/customer-booking/.../rider-placement.spec.ts and
 * .../carried-reach.spec.ts, the booker's-seats and chair-time cases of the
 * legacy `appointment.spec.ts`, and the plan's math of
 * apps/functions/src/use-cases/reschedule-booking.use-case.spec.ts — copied
 * while the originals still ran against their shims, on the ONE shop day a move
 * lands on (wall-clock minutes, F-6). The decision itself (is the chair free?)
 * is BookingDecisionSystem's and its own spec's; here the plan it is decided
 * with, and the refusal a carried seat's failure becomes.
 */

const at = (hour: number, min = 0): MinuteOfDay => minute(hour * 60 + min);
const delta = (minutes: number): MinuteDelta =>
  unwrapOk(MinuteDelta.of(minutes));

/** A minute of a shop day where every shift below stays on that day. */
const midday = fc.integer({ min: 600, max: 800 }).map(minute);

describe('the move shift — where a carried seat lands', () => {
  it('moves a carried seat by exactly as far as the cart’s earliest seat moved (property)', () => {
    fc.assert(
      fc.property(midday, midday, midday, (anchor, seatStart, cartEarliest) => {
        const offset = MoveSystem.carriedOffsetMinutes(seatStart, anchor);
        expect(MoveSystem.carriedStartMinutes(cartEarliest, offset)).toBe(
          seatStart + (cartEarliest - anchor),
        );
      }),
    );
  });

  it('keeps every carried seat’s distance from every other — the party moves rigidly (property)', () => {
    fc.assert(
      fc.property(
        midday,
        fc.array(fc.integer({ min: -600, max: 600 }), {
          minLength: 2,
          maxLength: 5,
        }),
        midday,
        (anchor, offsets, cartEarliest) => {
          const before = offsets.map((minutes) => minute(anchor + minutes));
          const after = before.map((start) =>
            MoveSystem.carriedStartMinutes(
              cartEarliest,
              MoveSystem.carriedOffsetMinutes(start, anchor),
            ),
          );
          for (const [index, start] of after.entries()) {
            expect((start as number) - (after[0] as number)).toBe(
              (before.at(index) as number) - (before[0] as number),
            );
          }
        },
      ),
    );
  });

  it('changes nothing when the cart lands where it already was (property)', () => {
    fc.assert(
      fc.property(midday, midday, (anchor, seatStart) => {
        expect(
          MoveSystem.carriedStartMinutes(
            anchor,
            MoveSystem.carriedOffsetMinutes(seatStart, anchor),
          ),
        ).toBe(seatStart);
      }),
    );
  });

  it('keeps the offset in whole minutes, negative when the carried seat goes first', () => {
    const anchor = at(10);
    expect(MoveSystem.carriedOffsetMinutes(at(10, 45), anchor)).toBe(45);
    expect(MoveSystem.carriedOffsetMinutes(at(9, 30), anchor)).toBe(-30);
    // Minutes of the wall clock are whole by construction: a stray second
    // never becomes a fractional offset the draft or the engine would carry.
    expect(
      Number.isInteger(MoveSystem.carriedOffsetMinutes(at(10, 45), anchor)),
    ).toBe(true);
  });

  it('never lands a carried seat off the shop day — the plan refuses it instead', () => {
    expect(MoveSystem.carriedStartMinutes(at(0, 10), delta(-30))).toBeNull();
    expect(MoveSystem.carriedStartMinutes(at(23, 50), delta(15))).toBeNull();
  });
});

/* ── The review card (rider-placement.spec.ts) ───────────────────────── */

function rider(
  offsetMinutes: number,
  overrides: Partial<MoveRider> = {},
): MoveRider {
  return {
    serviceId: ServiceId.of('svc-beard'),
    variantId: null,
    barberId: BarberId.of('petar'),
    offsetMinutes: delta(offsetMinutes),
    durationMinutes: unwrapOk(DurationMinutes.of(30)),
    setupMinutes: MinuteCount.ZERO,
    cleanupMinutes: MinuteCount.ZERO,
    ...overrides,
  };
}

describe('MoveSystem.placeRiders — the server’s shift, restated for the review card', () => {
  it('seats a side-by-side companion at the booker’s new start', () => {
    const [placed] = MoveSystem.placeRiders(
      [{ startMinutes: at(14) }],
      [rider(0)],
    );
    expect(placed?.startMinutes).toBe(at(14));
  });

  it('keeps a companion straight after the booker straight after them', () => {
    const [placed] = MoveSystem.placeRiders(
      [{ startMinutes: at(14) }],
      [rider(45)],
    );
    expect(placed?.startMinutes).toBe(at(14, 45));
  });

  it('anchors on the EARLIEST seat the cart holds, whatever order it lists them in', () => {
    const [placed] = MoveSystem.placeRiders(
      [{ startMinutes: at(15) }, { startMinutes: at(14, 30) }],
      [rider(-30)],
    );
    expect(placed?.startMinutes).toBe(at(14));
  });

  it('places nobody when there is no seat to anchor to', () => {
    expect(MoveSystem.placeRiders([], [rider(0)])).toEqual([]);
  });

  it('preserves every rider’s distance from the cart’s first seat (property)', () => {
    fc.assert(
      fc.property(
        fc
          .integer({ min: 9 * 4, max: 17 * 4 })
          .map((quarters) => quarters * 15),
        fc.array(
          fc.integer({ min: -24, max: 24 }).map((steps) => steps * 5),
          { maxLength: 4 },
        ),
        (startMinutes, offsets) => {
          const start = minute(startMinutes);
          const placed = MoveSystem.placeRiders(
            [{ startMinutes: start }],
            offsets.map((o) => rider(o)),
          );
          expect(
            placed.map((entry) => (entry.startMinutes as number) - start),
          ).toEqual(offsets);
        },
      ),
    );
  });
});

/*
 * OR-7 — the client time sheet frames the WHOLE party: every start a pick
 * would seat somebody at, the cart's own seats and the carried companions,
 * so a start the zone erases for any one of them is never offered.
 */
describe('MoveSystem.partyStarts — every start the party would sit at', () => {
  it('is the assignments’ own starts, in order, with no rider', () => {
    expect(
      MoveSystem.partyStarts(
        [{ startMinutes: at(15) }, { startMinutes: at(14, 30) }],
        [],
      ),
    ).toEqual([at(15), at(14, 30)]);
  });

  it('puts a rider who goes first BEFORE the earliest seat (a negative offset)', () => {
    expect(
      MoveSystem.partyStarts(
        [{ startMinutes: at(15) }, { startMinutes: at(14, 30) }],
        [rider(-30)],
      ),
    ).toEqual([at(15), at(14, 30), at(14)]);
  });

  it('puts a rider who goes after at their distance after the earliest seat', () => {
    expect(
      MoveSystem.partyStarts([{ startMinutes: at(14) }], [rider(45), rider(0)]),
    ).toEqual([at(14), at(14, 45), at(14)]);
  });

  it('answers null for a rider its kept distance pushes off the shop day', () => {
    expect(
      MoveSystem.partyStarts(
        [{ startMinutes: at(0, 10) }],
        [rider(-30), rider(15)],
      ),
    ).toEqual([at(0, 10), null, at(0, 25)]);
    expect(
      MoveSystem.partyStarts([{ startMinutes: at(23, 50) }], [rider(15)]),
    ).toEqual([at(23, 50), null]);
  });

  it('seats every rider where placeRiders does — one shift', () => {
    const assignments = [
      { startMinutes: at(15) },
      { startMinutes: at(14, 30) },
    ];
    const riders = [rider(-30), rider(45), rider(-900)];
    expect(
      MoveSystem.partyStarts(assignments, riders).slice(assignments.length),
    ).toEqual(
      MoveSystem.placeRiders(assignments, riders).map(
        (placed) => placed.startMinutes,
      ),
    );
  });

  it('frames nobody when there is no seat to anchor to', () => {
    expect(MoveSystem.partyStarts([], [rider(0)])).toEqual([]);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const assignments = deepFreeze([
      { startMinutes: at(15) },
      { startMinutes: at(14, 30) },
    ]);
    const riders = deepFreeze([rider(-30), rider(45)]);
    const once = MoveSystem.partyStarts(assignments, riders);
    expect(MoveSystem.partyStarts(assignments, riders)).toEqual(once);
    expect(assignments).toEqual([
      { startMinutes: at(15) },
      { startMinutes: at(14, 30) },
    ]);
    expect(riders).toEqual([rider(-30), rider(45)]);
  });
});

describe('MoveSystem.cartRiders — the riders as the day query takes them', () => {
  it('keeps each carried seat on its barber, at its distance, on its SOLD chair time and service', () => {
    const sold = rider(-30, {
      barberId: BarberId.of('ivan'),
      setupMinutes: unwrapOk(MinuteCount.of(5)),
      cleanupMinutes: unwrapOk(MinuteCount.of(10)),
    });
    expect(MoveSystem.cartRiders([sold, rider(45)])).toEqual([
      {
        serviceId: ServiceId.of('svc-beard'),
        barberId: BarberId.of('ivan'),
        offsetMinutes: delta(-30),
        terms: {
          durationMinutes: unwrapOk(DurationMinutes.of(30)),
          padBeforeMinutes: unwrapOk(MinuteCount.of(5)),
          padAfterMinutes: unwrapOk(MinuteCount.of(10)),
        },
      },
      {
        serviceId: ServiceId.of('svc-beard'),
        barberId: BarberId.of('petar'),
        offsetMinutes: delta(45),
        terms: {
          durationMinutes: unwrapOk(DurationMinutes.of(30)),
          padBeforeMinutes: MinuteCount.ZERO,
          padAfterMinutes: MinuteCount.ZERO,
        },
      },
    ]);
  });

  it('has no rider for a move that carries nobody, and leaves its input as it was', () => {
    expect(MoveSystem.cartRiders([])).toEqual([]);
    const riders = [rider(15)];
    const before = structuredClone(riders);
    MoveSystem.cartRiders(riders);
    expect(riders).toEqual(before);
  });
});

/* ── Is the carried party still in reach (carried-reach.spec.ts) ─────── */

function offered(
  id: string,
  locationIds: readonly string[] = [],
  variants: readonly string[] = [],
): Service {
  return serviceFixture({
    id: ServiceId.of(id),
    locationIds: locationIds.map(LocationId.of),
    variants: variants.map((variant) => ({
      variantId: ServiceVariantId.of(variant),
      variantIcon: null,
      name: { bg: variant, en: variant },
      ...FIXTURE_TERMS,
    })),
  });
}

function beard(
  variants: readonly string[] = [],
  locationIds: readonly string[] = [],
): Service {
  return offered('svc-beard', locationIds, variants);
}

const petar = [{ id: BarberId.of('petar') }];

function son(overrides: Partial<MoveRider> = {}): MoveRider {
  return rider(0, overrides);
}
describe('MoveSystem.carriedSeatsInReach — can the shop still serve who a move carries?', () => {
  const inReach = MoveSystem.carriedSeatsInReach;
  const shops = (...ids: string[]) =>
    ids.map((id) => ({ id: LocationId.of(id) }));

  it('is true when the barber is active and the service (and its variant) still offered', () => {
    expect(inReach([son()], petar, [beard()], null)).toBe(true);
    expect(
      inReach(
        [son({ variantId: ServiceVariantId.of('v-long') })],
        petar,
        [beard(['v-short', 'v-long'])],
        null,
      ),
    ).toBe(true);
  });

  it('is true for a move that carries nobody', () => {
    expect(inReach([], [], [], null)).toBe(true);
  });

  it('is false when the barber is off the active list', () => {
    expect(
      inReach([son()], [{ id: BarberId.of('ivan') }], [beard()], null),
    ).toBe(false);
  });

  it('is false when the service is retired', () => {
    expect(inReach([son()], petar, [], null)).toBe(false);
  });

  it('is false when only the VARIANT the seat was sold as is retired — the server refuses that too', () => {
    expect(
      inReach(
        [son({ variantId: ServiceVariantId.of('v-long') })],
        petar,
        [beard(['v-short'])],
        null,
      ),
    ).toBe(false);
  });

  it('keeps a seat sold before its service had variants — the server keeps its stored terms', () => {
    expect(inReach([son()], petar, [beard(['v-short'])], null)).toBe(true);
  });

  it('is false when ANY one of several carried seats is out of reach', () => {
    expect(
      inReach(
        [son(), son({ barberId: BarberId.of('niko') })],
        petar,
        [beard()],
        null,
      ),
    ).toBe(false);
  });

  it('is false when no ACTIVE shop offers the carried seat’s service any more', () => {
    expect(
      inReach(
        [son()],
        petar,
        [beard([], ['loc-closed'])],
        shops('loc-center', 'loc-mladost'),
      ),
    ).toBe(false);
  });

  it('is true while ONE active shop still offers it — which shop is the schedule step’s to say', () => {
    expect(
      inReach(
        [son()],
        petar,
        [beard([], ['loc-center'])],
        shops('loc-center', 'loc-mladost'),
      ),
    ).toBe(true);
    expect(inReach([son()], petar, [beard()], shops('loc-mladost'))).toBe(true);
  });

  it('does not ask about shops before the shop read has answered — a list that has not arrived is not “no shop”', () => {
    expect(inReach([son()], petar, [beard([], ['loc-closed'])], null)).toBe(
      true,
    );
  });

  it('is false when the shop read has answered with no active shop — there is nowhere to seat him', () => {
    expect(inReach([son()], petar, [beard()], [])).toBe(false);
  });

  it('is false when every carried seat is served somewhere but no ONE active shop serves them all', () => {
    const riders = [
      son({ serviceId: ServiceId.of('svc-fade') }),
      son({
        serviceId: ServiceId.of('svc-braids'),
        barberId: BarberId.of('niko'),
      }),
    ];
    const services = [
      offered('svc-fade', ['loc-center']),
      offered('svc-braids', ['loc-mladost']),
    ];
    const barbers = [{ id: BarberId.of('petar') }, { id: BarberId.of('niko') }];
    const active = shops('loc-center', 'loc-mladost');
    expect(inReach(riders, barbers, services, active)).toBe(false);
    for (const one of riders) {
      expect(inReach([one], barbers, services, active)).toBe(true);
    }
  });

  it('is true when one active shop serves every carried seat, whatever else each is offered at', () => {
    expect(
      inReach(
        [
          son({ serviceId: ServiceId.of('svc-fade') }),
          son({
            serviceId: ServiceId.of('svc-braids'),
            barberId: BarberId.of('niko'),
          }),
        ],
        [{ id: BarberId.of('petar') }, { id: BarberId.of('niko') }],
        [
          offered('svc-fade', ['loc-center', 'loc-mladost']),
          offered('svc-braids', ['loc-mladost']),
        ],
        shops('loc-center', 'loc-mladost'),
      ),
    ).toBe(true);
  });

  it('is true exactly when some active shop offers every carried service', () => {
    const SHOP_IDS = ['loc-a', 'loc-b', 'loc-c'] as const;
    const SERVICE_IDS = ['svc-1', 'svc-2', 'svc-3', 'svc-4'] as const;
    const reachOf = fc.subarray([...SHOP_IDS, 'loc-closed']);
    fc.assert(
      fc.property(
        fc.tuple(reachOf, reachOf, reachOf, reachOf),
        fc.subarray([...SHOP_IDS]),
        fc.array(fc.constantFrom(...SERVICE_IDS), {
          minLength: 1,
          maxLength: 4,
        }),
        (reaches, activeShops, carriedServices) => {
          const reachById = new Map(
            SERVICE_IDS.map((id, index) => [id, reaches.at(index) ?? []]),
          );
          const services = SERVICE_IDS.map((id) =>
            offered(id, reachById.get(id)),
          );
          const riders = carriedServices.map((serviceId) =>
            son({ serviceId: ServiceId.of(serviceId) }),
          );
          const servesAt = (
            serviceId: (typeof SERVICE_IDS)[number],
            shopId: string,
          ): boolean => {
            const reach = reachById.get(serviceId) ?? [];
            return reach.length === 0 || reach.includes(shopId);
          };
          const expected = activeShops.some((shopId) =>
            carriedServices.every((serviceId) => servesAt(serviceId, shopId)),
          );
          expect(
            inReach(
              riders,
              petar,
              services,
              activeShops.map((id) => ({ id: LocationId.of(id) })),
            ),
          ).toBe(expected);
        },
      ),
    );
  });
});

/* ── Whose seats the booker can move (appointment.spec.ts) ───────────── */

const OWNER = UserId.of('user-owner');
const SON = UserId.of('user-son');

function guest(label: string): SeatOccupant {
  return SeatOccupant.anonymous(unwrapOk(SeatLabel.parse(label)));
}

/** Seats an hour apart from 10:00, so the party is valid whoever sits where. */
function visitOf(...occupants: SeatOccupant[]): Appointment {
  return appointmentFixture({
    ownerUserId: OWNER,
    seats: occupants.map((occupant, index) =>
      seatFixture({
        seatId: SeatId.of(`seat-${index}`),
        occupant,
        barberId: BarberId.of(`barber-${index}`),
        startMinutes: at(10 + index),
      }),
    ),
  });
}

describe('MoveSystem — which seats the booker can move', () => {
  it('names the booker’s own seat and every anonymous guest, in seat order — never the companion', () => {
    const visit = visitOf(
      SeatOccupant.account(OWNER, customerOf(OWNER), SubjectRelationship.Self),
      SeatOccupant.account(SON, customerOf(SON), SubjectRelationship.Companion),
      guest('Мария'),
    );
    expect(
      visit.seats
        .filter((seat) => Seat.isMovableByBooker(seat, OWNER))
        .map((seat) => seat.seatSubject),
    ).toEqual(['ACCOUNT', 'ANONYMOUS']);
    expect(MoveSystem.hasSeatTheBookerCanMove(visit, OWNER)).toBe(true);
  });

  it('has nothing for the booker once only a companion is left — the shop moves that visit', () => {
    const visit = visitOf(
      SeatOccupant.account(SON, customerOf(SON), SubjectRelationship.Companion),
    );
    expect(MoveSystem.hasSeatTheBookerCanMove(visit, OWNER)).toBe(false);
  });

  it('does not hand the booker a `SELF` seat that belongs to another account', () => {
    const visit = visitOf(
      SeatOccupant.account(SON, customerOf(SON), SubjectRelationship.Self),
    );
    expect(MoveSystem.hasSeatTheBookerCanMove(visit, OWNER)).toBe(false);
  });

  it('measures a move from the booker’s EARLIEST seat — a companion going first does not move the anchor', () => {
    const visit = visitOf(
      SeatOccupant.account(SON, customerOf(SON), SubjectRelationship.Companion),
      SeatOccupant.account(OWNER, customerOf(OWNER), SubjectRelationship.Self),
      guest('Мария'),
    );
    expect(MoveSystem.moveAnchor(visit, OWNER)).toBe(at(11));
  });

  it('has no anchor when nothing is the booker’s', () => {
    const visit = visitOf(
      SeatOccupant.account(SON, customerOf(SON), SubjectRelationship.Companion),
    );
    expect(MoveSystem.moveAnchor(visit, OWNER)).toBeNull();
  });
});

function terms(
  price: number,
  duration: number,
  setup = 0,
  cleanup = 0,
): ServiceTerms {
  return ServiceTerms.of(
    unwrapOk(PriceCents.of(price)),
    Currency.EUR,
    unwrapOk(DurationMinutes.of(duration)),
    unwrapOk(MinuteCount.of(setup)),
    unwrapOk(MinuteCount.of(cleanup)),
  );
}

describe('MoveSystem.release — what a move hands back before it re-places the visit', () => {
  it('holds each seat’s barber for setup, the service and cleanup — the span the busy projection records', () => {
    const ivan = BarberId.of('ivan');
    const niko = BarberId.of('niko');
    const visit = appointmentFixture({
      seats: [
        seatFixture({
          seatId: SeatId.of('a'),
          barberId: ivan,
          terms: Seat.termsOf(terms(2500, 45, 5, 10), null),
          startMinutes: at(10),
        }),
        seatFixture({
          seatId: SeatId.of('b'),
          barberId: niko,
          startMinutes: at(10, 30),
        }),
      ],
    });
    const chairs = MoveSystem.release(visit);
    expect(chairs.map((chair) => chair.barberId)).toEqual([ivan, niko]);
    expect(chairs[0]).toMatchObject({
      startMinutes: at(9, 55),
      endMinutes: 655,
    });
    expect(chairs[1]).toMatchObject({
      startMinutes: at(10, 30),
      endMinutes: 660,
    });
  });
});

describe('MoveSystem.facts — what the booking flow decides a move with', () => {
  it('carries the shop’s seats by their distance from the anchor, on their sold terms, and every chair', () => {
    const visit = visitOf(
      SeatOccupant.account(OWNER, customerOf(OWNER), SubjectRelationship.Self),
      SeatOccupant.account(SON, customerOf(SON), SubjectRelationship.Companion),
    );
    const facts = MoveSystem.facts(visit, OWNER);
    expect(facts?.riders).toEqual([
      {
        serviceId: visit.seats[1]?.serviceId,
        variantId: null,
        barberId: BarberId.of('barber-1'),
        offsetMinutes: 60,
        durationMinutes: 30,
        setupMinutes: 0,
        cleanupMinutes: 0,
      },
    ]);
    expect(facts?.release).toEqual(MoveSystem.release(visit));
    expect(
      MoveSystem.facts(
        visitOf(
          SeatOccupant.account(
            SON,
            customerOf(SON),
            SubjectRelationship.Companion,
          ),
        ),
        OWNER,
      ),
    ).toBeNull();
  });
});

/* ── The plan of a client's move (reschedule-booking.use-case.spec.ts) ─ */

const IVAN = BarberId.of('ivan');
const PETAR = BarberId.of('petar');
const CUT = ServiceId.of('svc-cut');
const BEARD = ServiceId.of('svc-beard');
const CENTER = LocationId.of('loc-center');

function seat(id: string, overrides: SeatFixtureOverrides = {}): Seat {
  return seatFixture({ ...overrides, seatId: SeatId.of(id) });
}

/** The father at 10:00 with Ivan and his son beside him with Petar. */
function party(
  sonOffsetMinutes = 0,
  sonOccupant?: SeatOccupant,
  lifecycle?: BookingLifecycle,
): Appointment {
  return appointmentFixture({
    locationId: CENTER,
    ownerUserId: OWNER,
    ...(lifecycle === undefined ? {} : { lifecycle }),
    seats: [
      seat('seat-father', {
        serviceId: CUT,
        barberId: IVAN,
        barberPreference: BarberPreference.Specific,
        startMinutes: at(10),
        occupant: SeatOccupant.account(
          OWNER,
          customerOf(OWNER),
          SubjectRelationship.Self,
        ),
      }),
      seat('seat-son', {
        serviceId: BEARD,
        barberId: PETAR,
        barberPreference: BarberPreference.Any,
        startMinutes: minute(600 + sonOffsetMinutes),
        terms: Seat.termsOf(terms(1500, 30), null),
        occupant:
          sonOccupant ??
          SeatOccupant.account(
            SON,
            customerOf(SON),
            SubjectRelationship.Companion,
          ),
      }),
    ],
  });
}

function cartSeat(
  startMinutes: MinuteOfDay,
  overrides: Partial<BookingCall.Seat> = {},
): BookingCall.Seat {
  return {
    lineId: CartLineId.of('line-1'),
    subject: BookingCall.selfSubject(),
    serviceId: CUT,
    variantId: null,
    barberId: IVAN,
    barberPreference: BarberPreference.Specific,
    startMinutes,
    ...overrides,
  };
}

function plan(
  appointment: Appointment,
  seats: readonly BookingCall.Seat[],
  locationId: LocationId = CENTER,
  localDate: LocalDate = FIXTURE_TODAY,
) {
  return MoveSystem.plan(appointment, OWNER, { locationId, localDate, seats });
}

describe('MoveSystem.plan — a companion the cart cannot express', () => {
  it('carries the companion forward with their identity and facts, beside the client at the new time', () => {
    const planned = unwrapOk(plan(party(), [cartSeat(at(14))]));
    expect(planned.carried).toHaveLength(1);
    const carriedSon = planned.carried[0];
    expect(carriedSon?.seat.seatId).toBe('seat-son');
    expect(carriedSon?.userId).toBe(SON);
    expect(carriedSon?.seat.serviceId).toBe(BEARD);
    expect(carriedSon?.seat.barberId).toBe(PETAR);
    expect(carriedSon?.seat.barberPreference).toBe('ANY');
    // The terms he was SOLD at — a move is not a re-sale.
    expect(carriedSon?.seat).toMatchObject({
      priceCents: 1500,
      durationMinutes: 30,
    });
    // Parallel stays parallel.
    expect(carriedSon?.startMinutes).toBe(at(14));
    expect(planned.unchanged).toBe(false);
  });

  it('keeps a sequential party sequential — the companion moves by exactly what the client moved', () => {
    // The legacy `sequentialParty()`: the son in Ivan's chair after his
    // father, 10:00 → 14:00 for the father; 10:55 → 14:55 for the son,
    // same chair.
    const sequential = {
      ...party(55),
      seats: [
        party().seats[0] as Seat,
        { ...(party(55).seats[1] as Seat), barberId: IVAN },
      ],
    };
    const planned = unwrapOk(plan(sequential, [cartSeat(at(14))]));
    expect(planned.carried[0]?.startMinutes).toBe(at(14, 55));
    expect(planned.carried[0]?.seat.barberId).toBe('ivan');
  });

  it('carries a `SELF` seat bound to ANOTHER account — `SELF` alone is not the owner’s', () => {
    const foreignSelf = SeatOccupant.account(
      SON,
      customerOf(SON),
      SubjectRelationship.Self,
    );
    const planned = unwrapOk(plan(party(55, foreignSelf), [cartSeat(at(14))]));
    expect(planned.replaced.map((s) => s.seatId)).toEqual(['seat-father']);
    expect(
      planned.carried.map((line) => SeatOccupant.sliceOf(line.seat)),
    ).toEqual([foreignSelf]);
    expect(planned.carried[0]?.startMinutes).toBe(at(14, 55));
  });

  it('preserves any relative offset, early or late, parallel or sequential (property)', () => {
    fc.assert(
      fc.property(
        fc
          .integer({ min: 9 * 4, max: 15 * 4 })
          .map((quarters) => quarters * 15),
        fc.integer({ min: -12, max: 12 }).map((steps) => steps * 5),
        (targetMinutes, offsetMinutes) => {
          const target = minute(targetMinutes);
          const planned = unwrapOk(
            plan(party(offsetMinutes), [cartSeat(target)]),
          );
          expect((planned.carried[0]?.startMinutes ?? 0) - target).toBe(
            offsetMinutes,
          );
        },
      ),
      { numRuns: 60 },
    );
  });

  it('refuses a visit that holds nobody but a companion — the shop moves it', () => {
    const onlySon = { ...party(), seats: [party().seats[1] as Seat] };
    expect(unwrapErr(plan(onlySon, [cartSeat(at(14))]))).toEqual({
      errorCode: MoveErrorCode.CarriedSeatUnplaceable,
      refusal: CarriedSeatRefusal.ShopOnly,
      seatIds: ['seat-son'],
    });
  });

  it('refuses a carried seat its kept distance would take off the shop day', () => {
    // The son sits half an hour before his father; the father moves to
    // 00:10, so the son would start at 23:40 the day before.
    expect(unwrapErr(plan(party(-30), [cartSeat(at(0, 10))]))).toEqual({
      errorCode: MoveErrorCode.CarriedSeatUnplaceable,
      refusal: CarriedSeatRefusal.BarberUnavailable,
      seatIds: ['seat-son'],
    });
  });

  it('never lets a client payload seat another account', () => {
    expect(
      unwrapErr(
        plan(party(), [
          cartSeat(at(14), {
            subject: BookingCall.companionSubject(UserId.of('u-companion')),
          }),
        ]),
      ),
    ).toEqual(BookingError.invalidInput('subject'));
  });

  it('never lets a cart line borrow a carried seat’s terms by naming its line — the server re-keys both', () => {
    const planned = unwrapOk(
      plan(party(), [cartSeat(at(14)), cartSeat(at(15))]),
    );
    expect(planned.cart.map((line) => line.lineId)).toEqual([
      'cart-0',
      'cart-1',
    ]);
    expect(planned.carried.map((line) => line.lineId)).toEqual(['carried-0']);
  });
});

describe('MoveSystem.plan — the self and guest seats behave as before', () => {
  it('answers a retried move as the move it already was — nothing changes', () => {
    const planned = unwrapOk(plan(party(), [cartSeat(at(10))]));
    expect(planned.unchanged).toBe(true);
    expect(planned.carried[0]?.startMinutes).toBe(at(10));
  });

  it('is not the move it already was on ANOTHER day at the same minute', () => {
    const tomorrow = LocalDate.addDays(FIXTURE_TODAY, 1);
    expect(
      unwrapOk(plan(party(), [cartSeat(at(10))], CENTER, tomorrow)).unchanged,
    ).toBe(false);
  });

  it('answers a retried move with a NAMED guest as a replay — the guest travels under the label the visit stored', () => {
    const withGuest = {
      ...party(),
      seats: [
        party().seats[0] as Seat,
        seat('seat-guest', {
          serviceId: BEARD,
          barberId: PETAR,
          barberPreference: null,
          startMinutes: at(10),
          occupant: guest('Синът'),
        }),
      ],
    };
    const cart = [
      cartSeat(at(10)),
      cartSeat(at(10), {
        subject: BookingCall.guestSubject(' Синът ', null),
        serviceId: BEARD,
        barberId: PETAR,
        barberPreference: null,
      }),
    ];
    expect(unwrapOk(plan(withGuest, cart)).unchanged).toBe(true);
    expect(
      unwrapOk(plan(withGuest, cart, LocationId.of('loc-mladost'))).unchanged,
    ).toBe(false);
  });

  it('reads a walk-in the shop keeps a record for as the guest it is — a retried move with them is a replay, never the booker’s seat (OR-26)', () => {
    const withWalkIn = {
      ...party(),
      seats: [
        party().seats[0] as Seat,
        seat('seat-walk-in', {
          serviceId: BEARD,
          barberId: PETAR,
          barberPreference: null,
          startMinutes: at(10),
          occupant: SeatOccupant.walkIn(
            CustomerId.of('cus_0123456789abcdef0123'),
            SeatLabel.of('Мария'),
          ),
        }),
      ],
    };
    const cart = [
      cartSeat(at(10)),
      cartSeat(at(10), {
        subject: BookingCall.guestSubject('Мария', null),
        serviceId: BEARD,
        barberId: PETAR,
        barberPreference: null,
      }),
    ];
    const planned = unwrapOk(plan(withWalkIn, cart));
    expect(planned.unchanged).toBe(true);
    // The booker's cart names the walk-in: nobody is carried by the server.
    expect(planned.carried).toEqual([]);
  });

  it('still refuses a party with a resolved seat — unless nothing would change', () => {
    const served = {
      ...party(),
      seats: [
        party().seats[0] as Seat,
        Seat.withOutcome(
          party().seats[1] as Seat,
          SeatOutcome.worked(utcMs('2026-09-28T10:30:00+03:00')),
        ),
      ],
    };
    expect(unwrapErr(plan(served, [cartSeat(at(14))]))).toEqual(
      BookingError.invalidInput('seat_resolved'),
    );
    expect(plan(served, [cartSeat(at(10))]).ok).toBe(true);
  });

  it('refuses a visit the graph will not let go, and an empty cart', () => {
    const done = party(
      0,
      undefined,
      BookingLifecycle.complete(utcMs('2026-09-28T11:00:00+03:00')),
    );
    expect(unwrapErr(plan(done, [cartSeat(at(14))]))).toEqual(
      BookingError.invalidInput('status'),
    );
    expect(unwrapErr(plan(party(), []))).toEqual(
      BookingError.invalidInput('seats'),
    );
  });

  it('hands back every chair the visit holds before it is placed again — on its own shop day', () => {
    const planned = unwrapOk(plan(party(), [cartSeat(at(14))]));
    expect(planned.release).toEqual(MoveSystem.release(party()));
    expect(planned.release).toHaveLength(2);
  });

  it('hands back NOTHING when the move lands on another shop day — those minutes are somebody else’s there', () => {
    // The chairs are minutes of the visit's own day (2026-09-28): on the
    // 29th the same minutes with the same barbers are whoever sits there.
    const planned = unwrapOk(
      plan(party(), [cartSeat(at(14))], CENTER, localDate('2026-09-29')),
    );
    expect(planned.release).toEqual([]);
    // The plan is otherwise the same one: the cart re-keyed, the son carried.
    expect(planned.cart).toHaveLength(1);
    expect(planned.carried).toHaveLength(1);
    expect(planned.unchanged).toBe(false);
  });
});

describe('MoveSystem.carriedRefusalOf — what the client is told to phone about', () => {
  it('names the barber, the service, the window or the party, from the commit refusal', () => {
    const cases: readonly [BookingError, string][] = [
      [
        BookingError.slotUnavailable(PETAR, FIXTURE_TODAY, at(14), 1),
        'barber_unavailable',
      ],
      [
        BookingError.barberNotRostered(PETAR, FIXTURE_TODAY),
        'barber_unavailable',
      ],
      [BookingError.unknownService('svc-beard'), 'service_unavailable'],
      [
        BookingError.serviceNotAtLocation('svc-beard', 'loc-center'),
        'service_unavailable',
      ],
      [
        BookingError.tooSoon(unwrapOk(MinuteCount.of(120))),
        'outside_booking_window',
      ],
      [BookingError.beyondHorizon(2), 'outside_booking_window'],
      [BookingError.invalidInput('variantId'), 'service_unavailable'],
      [BookingError.invalidInput('person_overlap'), 'party_conflict'],
      [
        BookingError.invariantViolated([
          SchedulingError.appointmentPastStartTime(),
        ]),
        'outside_booking_window',
      ],
      [
        BookingError.invariantViolated([
          SchedulingError.appointmentBarberDoubleBooked(PETAR),
        ]),
        'party_conflict',
      ],
      [BookingError.partyTooLarge(5), 'party_conflict'],
    ];
    for (const [error, refusal] of cases) {
      expect(MoveSystem.carriedRefusalOf(error)).toBe(refusal);
    }
  });
});

/* ── The plan, decided (reschedule-booking.use-case.spec.ts L421, L699) ── */

describe('MoveSystem.plan → BookingDecisionSystem.decide', () => {
  const MONDAY_09_18 = (barberId: BarberId) => ({
    id: barberId,
    versions: ScheduleVersion.startingWith(
      [ShiftSegment.of(Weekday.Mon, CENTER, at(9), endMinute(18 * 60))],
      localDate('2026-01-01'),
    ),
    turnaroundMinutes: MinuteCount.ZERO,
  });
  const servedBoth = (id: ServiceId, minutes: number): Service => {
    const sold = terms(2500, minutes);
    return serviceFixture({
      id,
      ...sold,
      offerings: [
        { barberId: IVAN, overrides: [], ...sold },
        { barberId: PETAR, overrides: [], ...sold },
      ],
      locationIds: [CENTER],
    });
  };

  /**
   * The request the pipeline decides a plan with: the cart's lines first
   * (the owner, or a guest by label), then the carried seats as their
   * stored people at their shifted starts, at the terms they were sold at.
   */
  function decide(planned: MovePlan) {
    const cart: BookingCall.SeatInput[] = planned.cart.map((line) => ({
      lineId: line.lineId,
      serviceId: line.seat.serviceId,
      variantId: line.seat.variantId,
      barberId: line.seat.barberId,
      barberPreference: line.seat.barberPreference,
      startMinutes: line.seat.startMinutes,
      subject:
        line.seat.subject.requestedSubjectRole === RequestedSubjectRole.Guest
          ? {
              requestedSubjectRole: RequestedSubjectRole.Guest,
              label: line.seat.subject.label,
              guestKey: null,
              contact: null,
            }
          : { requestedSubjectRole: RequestedSubjectRole.Self },
    }));
    const carried: BookingCall.SeatInput[] = planned.carried.map((line) => ({
      lineId: line.lineId,
      serviceId: line.seat.serviceId,
      variantId: line.seat.variantId,
      barberId: line.seat.barberId,
      barberPreference: line.seat.barberPreference,
      startMinutes: line.startMinutes,
      subject:
        line.userId === null
          ? {
              requestedSubjectRole: RequestedSubjectRole.Guest,
              label: 'Гост',
              guestKey: null,
              contact: null,
            }
          : {
              requestedSubjectRole: RequestedSubjectRole.Companion,
              companionUserId: line.userId,
            },
    }));
    let counter = 0;
    return BookingDecisionSystem.decide(
      {
        locationId: CENTER,
        localDate: FIXTURE_TODAY,
        seats: [...cart, ...carried],
        attemptId: null,
        bookedFromAppointmentId: null,
        contact: null,
        placement: null,
      },
      {
        bookingPaused: false,
        shopHours: [],
        services: [servedBoth(CUT, 45), servedBoth(BEARD, 30)],
        barbers: [barberFixture({ id: IVAN }), barberFixture({ id: PETAR })],
        schedules: [MONDAY_09_18(IVAN), MONDAY_09_18(PETAR)],
        busy: [],
        exceptions: [],
      },
      BookingPolicy.DEFAULT,
      PlacementPolicy.clientDefault(),
      planned.release,
      {
        now: FIXTURE_NOW,
        startUtcMs: utcMs('2026-09-28T14:00:00+03:00'),
        nextId: () => `seat-${counter++}`,
        ownerUserId: OWNER,
        customerIds: resolvedCustomerIds([OWNER, SON]),
        termsOverrides: planned.carried.map((line) =>
          StaffTermsOverride.of(SeatKeyText.of(line.lineId), line.seat),
        ),
        standing: [],
        stood: [],
        parsePhone: () => null,
        walkIns: [],
      },
    );
  }

  it('seats that foreign `SELF` BESIDE the owner at the new time — two accounts, two chairs, not one person twice', () => {
    // Side by side with Petar. The rebuilt owner seat and the carried one
    // both said `SELF`; the person is the ACCOUNT, so they are two people.
    const foreignSelf = SeatOccupant.account(
      SON,
      customerOf(SON),
      SubjectRelationship.Self,
    );
    const planned = unwrapOk(plan(party(0, foreignSelf), [cartSeat(at(14))]));
    const carriedSon = planned.carried[0];
    expect(
      carriedSon === undefined ? null : SeatOccupant.sliceOf(carriedSon.seat),
    ).toEqual(foreignSelf);
    expect(carriedSon?.seat.barberId).toBe('petar');
    expect(carriedSon?.startMinutes).toBe(at(14));

    const decided = unwrapOk(decide(planned));
    const seated = decided.appointment.seats.map((seat) => [
      seat.barberId,
      seat.startMinutes,
    ]);
    expect(seated).toEqual([
      ['ivan', at(14)],
      ['petar', at(14)],
    ]);
  });

  it('refuses when the shift would sit the companion on the client’s own chair', () => {
    // Side by side: the father with Petar, the son with Ivan. The client
    // re-picks Ivan for himself, and the son — carried at the same start —
    // would share Ivan's chair with him.
    const swapped = {
      ...party(),
      seats: [
        { ...(party().seats[0] as Seat), barberId: PETAR },
        { ...(party().seats[1] as Seat), barberId: IVAN },
      ],
    };
    const planned = unwrapOk(
      plan(swapped, [cartSeat(at(14), { barberId: IVAN })]),
    );
    expect(planned.carried[0]?.startMinutes).toBe(at(14));
    const refused = unwrapErr(decide(planned));
    expect(MoveSystem.carriedRefusalOf(refused)).toBe(
      CarriedSeatRefusal.PartyConflict,
    );
    // The cart alone places cleanly — the carried party is to blame.
    expect(decide({ ...planned, carried: [] }).ok).toBe(true);
  });
});

describe('MoveSystem — a named move remembers its name', () => {
  it('answers a replay from the ledger, and refuses the same name on a DIFFERENT move', () => {
    const request = {
      locationId: CENTER,
      localDate: FIXTURE_TODAY,
      seats: [cartSeat(at(14))],
    };
    const name = OperationId.of('move:a1');
    const digest = MoveSystem.digestBasis(request);
    expect(digest).toBe(MoveSystem.digestBasis({ ...request }));
    const ledger = AppointmentEditSystem.record([], name, 4, digest);
    expect(
      AppointmentEditSystem.ledgerVerdict(ledger, name, digest).ledgerVerdict,
    ).toBe(LedgerVerdict.Replay);
    const other = MoveSystem.digestBasis({
      ...request,
      seats: [cartSeat(at(15))],
    });
    expect(
      AppointmentEditSystem.ledgerVerdict(ledger, name, other).ledgerVerdict,
    ).toBe(LedgerVerdict.Mismatch);
  });

  it('keeps a first-time no-op unproven — a new name for where the visit already is wrote nothing', () => {
    // reschedule-booking.use-case.spec.ts L1317: the visit already sits
    // where the cart asks (`unchanged`), and the ledger has never heard the
    // new name — the pipeline answers "nothing to do" and stamps nothing,
    // so a later DIFFERENT move under that name is not taken for a replay.
    const planned = unwrapOk(plan(party(), [cartSeat(at(10))]));
    expect(planned.unchanged).toBe(true);
    const digest = MoveSystem.digestBasis({
      locationId: CENTER,
      localDate: FIXTURE_TODAY,
      seats: [cartSeat(at(10))],
    });
    const ledger = AppointmentEditSystem.record(
      [],
      OperationId.of('move:a1'),
      4,
      digest,
    );
    expect(
      AppointmentEditSystem.ledgerVerdict(
        ledger,
        OperationId.of('move:another'),
        digest,
      ).ledgerVerdict,
    ).toBe(LedgerVerdict.New);
  });

  // reschedule-booking.use-case.spec.ts L1332 ('treats a name that is not an
  // operation id as no name — no stamp') is the PIPELINE's edge guard: the
  // shape of a client operation id (`isClientOperationId`) is validated
  // where the payload is read, before any system sees a name.
});

describe('MoveSystem — purity', () => {
  it('is pure: same input → same output, inputs untouched', () => {
    const appointment = deepFreeze(party(55));
    const cart = deepFreeze([cartSeat(at(14))]);
    const request = {
      locationId: CENTER,
      localDate: FIXTURE_TODAY,
      seats: cart,
    };
    const once = MoveSystem.plan(appointment, OWNER, request);
    const twice = MoveSystem.plan(appointment, OWNER, request);
    expect(twice).toEqual(once);
    expect(appointment.seats[1]?.startMinutes).toBe(at(10, 55));
  });
});

/* ── Pass C: the client's move verdicts, the ladder and the read helpers ── */

describe('MoveSystem.releaseOn — a held chair on the shop’s wall clock', () => {
  const NIKO = BarberId.of('niko');
  const chair = (
    start: number,
    end: number,
    barberId: BarberId = IVAN,
  ): ChairTime => ({
    barberId,
    startMinutes: minute(start),
    endMinutes: until(0, end),
  });
  const TUESDAY = localDate('2026-09-29');

  it('hands back the chairs of the visit’s own day, as they are, and nothing on another day', () => {
    const chairs = [chair(600, 645), chair(600, 645, NIKO)];
    expect(MoveSystem.releaseOn(chairs, TUESDAY, TUESDAY)).toEqual([
      { barberId: IVAN, startMinutes: 600, endMinutes: 645 },
      { barberId: NIKO, startMinutes: 600, endMinutes: 645 },
    ]);
    expect(
      MoveSystem.releaseOn(chairs, TUESDAY, localDate('2026-09-30')),
    ).toEqual([]);
  });

  it('keeps a chair ending at the closing midnight whole', () => {
    expect(
      MoveSystem.releaseOn([chair(23 * 60 + 30, 24 * 60)], TUESDAY, TUESDAY),
    ).toEqual([
      { barberId: IVAN, startMinutes: 23 * 60 + 30, endMinutes: 1440 },
    ]);
  });

  it('hands back nothing on a new booking — no visit, no day', () => {
    expect(MoveSystem.releaseOn([], null, TUESDAY)).toEqual([]);
  });
});

describe('MoveSystem.refusalOf — the landing’s refusal first, then the carried seats’ reach', () => {
  const stored = MoveRefusal.companionsOnly(CENTER);
  const MLADOST = LocationId.of('loc-mladost');

  it('answers what the landing decided, whatever the reach says', () => {
    expect(MoveSystem.refusalOf(stored, false, MLADOST)).toBe(stored);
    expect(MoveSystem.refusalOf(stored, true, MLADOST)).toBe(stored);
  });

  it('refuses a move whose carried seats are out of reach, at the flow’s shop', () => {
    expect(MoveSystem.refusalOf(null, false, MLADOST)).toEqual({
      errorCode: MoveErrorCode.CarriedOutOfReach,
      locationId: MLADOST,
    });
    expect(MoveSystem.refusalOf(null, false, null)).toEqual({
      errorCode: MoveErrorCode.CarriedOutOfReach,
      locationId: null,
    });
  });

  it('refuses nothing when the landing did not and everyone carried is in reach', () => {
    expect(MoveSystem.refusalOf(null, true, MLADOST)).toBeNull();
  });
});

describe('MoveSystem.clientMove — what the client may do about moving a visit', () => {
  const HOUR = 3_600_000;
  /** The father-and-son visit, its start `hours` after the pinned now. */
  const startingIn = (hours: number, visit: Appointment = party()) => ({
    ...visit,
    utcEpochMs: UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, hours * HOUR),
  });
  const policy = BookingPolicy.DEFAULT; // 24-hour free window
  const onlySon = (): Appointment => {
    const visit = party();
    return { ...visit, seats: [visit.seats[1] as Seat] };
  };

  it('offers the move while the window allows it and a seat is the booker’s', () => {
    expect(
      MoveSystem.clientMove(startingIn(72), policy, FIXTURE_NOW_UTC_MS, OWNER),
    ).toEqual({ clientMove: ClientMove.Movable, windowClosed: false });
  });

  it('leaves the move to the shop when nothing on the visit is the booker’s', () => {
    expect(
      MoveSystem.clientMove(
        startingIn(72, onlySon()),
        policy,
        FIXTURE_NOW_UTC_MS,
        OWNER,
      ),
    ).toEqual({ clientMove: ClientMove.ShopOnly, windowClosed: false });
    // Nobody to name the seats for: no owner, no seat of theirs.
    expect(
      MoveSystem.clientMove(startingIn(72), policy, FIXTURE_NOW_UTC_MS, null),
    ).toEqual({ clientMove: ClientMove.ShopOnly, windowClosed: false });
  });

  it('offers no move once the free window has closed — and says it closed', () => {
    expect(
      MoveSystem.clientMove(startingIn(2), policy, FIXTURE_NOW_UTC_MS, OWNER),
    ).toEqual({ clientMove: ClientMove.None, windowClosed: true });
  });

  it('holds the deadline itself free, a millisecond past it closed', () => {
    const atDeadline = startingIn(24);
    expect(
      MoveSystem.clientMove(atDeadline, policy, FIXTURE_NOW_UTC_MS, OWNER),
    ).toEqual({ clientMove: ClientMove.Movable, windowClosed: false });
    expect(
      MoveSystem.clientMove(
        atDeadline,
        policy,
        UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 1),
        OWNER,
      ),
    ).toEqual({ clientMove: ClientMove.None, windowClosed: true });
  });

  it('offers nothing and closes no window on a visit no longer live', () => {
    const cancelled = startingIn(
      72,
      party(
        0,
        undefined,
        BookingLifecycle.cancel(
          FIXTURE_NOW_UTC_MS,
          CancellationReasonSet.of([CancellationReason.Other]),
        ),
      ),
    );
    expect(
      MoveSystem.clientMove(cancelled, policy, FIXTURE_NOW_UTC_MS, OWNER),
    ).toEqual({ clientMove: ClientMove.None, windowClosed: false });
  });

  it('reads a start that is no instant exactly as the sheet did: isLive ∧ ¬mayCancelAt', () => {
    const noInstant = {
      ...party(),
      utcEpochMs: Number.NaN as UtcEpochMs,
    };
    // `mayCancel` skips the window on a non-finite start; `mayCancelAt`
    // compares through `UtcEpochMs.compare`, which reads NaN as "equal".
    const answer = MoveSystem.clientMove(
      noInstant,
      policy,
      FIXTURE_NOW_UTC_MS,
      OWNER,
    );
    expect(answer.clientMove).toBe(ClientMove.Movable);
    expect(answer.windowClosed).toBe(
      BookingLifecycle.isLive(noInstant) &&
        !BookingPolicy.mayCancelAt(
          policy,
          noInstant.utcEpochMs,
          FIXTURE_NOW_UTC_MS,
        ),
    );
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const visit = deepFreeze(startingIn(72));
    const frozenPolicy = deepFreeze(policy);
    const once = MoveSystem.clientMove(
      visit,
      frozenPolicy,
      FIXTURE_NOW_UTC_MS,
      OWNER,
    );
    const twice = MoveSystem.clientMove(
      visit,
      frozenPolicy,
      FIXTURE_NOW_UTC_MS,
      OWNER,
    );
    expect(twice).toEqual(once);
  });
});

describe('MoveSystem.plan — a move INTO another shop is asked what a new booking is', () => {
  const MLADOST = LocationId.of('loc-mladost');

  it('refuses a move to an UNLISTED other shop — never a door to a hidden shop', () => {
    expect(
      unwrapErr(
        MoveSystem.plan(
          party(),
          OWNER,
          {
            locationId: MLADOST,
            localDate: FIXTURE_TODAY,
            seats: [cartSeat(at(14))],
          },
          false,
        ),
      ),
    ).toEqual(
      BookingError.shopUnavailable(MLADOST, ShopUnavailableReason.Unlisted),
    );
  });

  it('moves a visit within its own shop, listed or not — a shop hidden since still moves its visits', () => {
    expect(
      MoveSystem.plan(
        party(),
        OWNER,
        {
          locationId: CENTER,
          localDate: FIXTURE_TODAY,
          seats: [cartSeat(at(14))],
        },
        false,
      ).ok,
    ).toBe(true);
  });

  it('admits a listed other shop, and is listed when the caller says nothing', () => {
    const request = {
      locationId: MLADOST,
      localDate: FIXTURE_TODAY,
      seats: [cartSeat(at(14))],
    };
    expect(MoveSystem.plan(party(), OWNER, request, true).ok).toBe(true);
    expect(MoveSystem.plan(party(), OWNER, request)).toEqual(
      MoveSystem.plan(party(), OWNER, request, true),
    );
  });

  it('refuses a mid-service party before it asks about the shop (the stored order)', () => {
    const served = {
      ...party(),
      seats: [
        party().seats[0] as Seat,
        Seat.withOutcome(
          party().seats[1] as Seat,
          SeatOutcome.worked(utcMs('2026-09-28T10:30:00+03:00')),
        ),
      ],
    };
    expect(
      unwrapErr(
        MoveSystem.plan(
          served,
          OWNER,
          {
            locationId: MLADOST,
            localDate: FIXTURE_TODAY,
            seats: [cartSeat(at(14))],
          },
          false,
        ),
      ),
    ).toEqual(BookingError.invalidInput('seat_resolved'));
  });
});

describe('MoveSystem.decideCarried — the whole party, else the cart alone', () => {
  const OFFERED = [{ id: CUT }, { id: BEARD }];
  type Calls = (readonly string[])[];

  /** A decision stub: records which carried lines it was handed, answers `answer(carried)`. */
  function stub(
    answer: (carried: readonly string[]) => Result<string, BookingError>,
  ) {
    const calls: Calls = [];
    const decide = (
      carried: readonly { readonly seat: { readonly seatId: SeatId } }[],
    ) => {
      const ids = carried.map((line) => line.seat.seatId as string);
      calls.push(ids);
      return answer(ids);
    };
    return { calls, decide };
  }

  const planned = (): MovePlan => unwrapOk(plan(party(), [cartSeat(at(14))]));

  it('decides the whole party once and answers it when it fits', () => {
    const { calls, decide } = stub(() => Result.ok('whole'));
    expect(MoveSystem.decideCarried(planned(), OFFERED, decide)).toEqual(
      Result.ok('whole'),
    );
    expect(calls).toEqual([['seat-son']]);
  });

  it('names a carried seat whose service is retired, after the cart alone fits — never deciding the whole party', () => {
    const { calls, decide } = stub(() => Result.ok('cart'));
    expect(
      unwrapErr(MoveSystem.decideCarried(planned(), [{ id: CUT }], decide)),
    ).toEqual({
      errorCode: MoveErrorCode.CarriedSeatUnplaceable,
      refusal: CarriedSeatRefusal.ServiceUnavailable,
      seatIds: ['seat-son'],
    });
    expect(calls).toEqual([[]]);
  });

  it('answers the cart’s own refusal when the cart alone does not fit', () => {
    const cartRefusal = BookingError.invalidInput('cart');
    const { calls, decide } = stub((carried) =>
      Result.err(
        carried.length === 0 ? cartRefusal : BookingError.invalidInput('party'),
      ),
    );
    expect(
      unwrapErr(MoveSystem.decideCarried(planned(), OFFERED, decide)),
    ).toEqual(cartRefusal);
    expect(calls).toEqual([['seat-son'], []]);
  });

  it('makes a carried refusal the client’s call to the shop, naming every carried seat', () => {
    const { calls, decide } = stub((carried) =>
      carried.length === 0
        ? Result.ok('cart')
        : Result.err(BookingError.invalidInput('subject')),
    );
    expect(
      unwrapErr(MoveSystem.decideCarried(planned(), OFFERED, decide)),
    ).toEqual({
      errorCode: MoveErrorCode.CarriedSeatUnplaceable,
      refusal: MoveSystem.carriedRefusalOf(
        BookingError.invalidInput('subject'),
      ),
      seatIds: ['seat-son'],
    });
    expect(calls).toEqual([['seat-son'], []]);
  });

  it('answers a party with nobody carried as the decision did, without a second try', () => {
    const alone = { ...planned(), carried: [] };
    const refusal = BookingError.invalidInput('startMinutes');
    const { calls, decide } = stub(() => Result.err(refusal));
    expect(unwrapErr(MoveSystem.decideCarried(alone, [], decide))).toEqual(
      refusal,
    );
    expect(calls).toEqual([[]]);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const frozen = deepFreeze(planned());
    const offered = deepFreeze([{ id: CUT }]);
    const decide = () => Result.ok('cart');
    const once = MoveSystem.decideCarried(frozen, offered, decide);
    const twice = MoveSystem.decideCarried(frozen, offered, decide);
    expect(twice).toEqual(once);
  });
});

describe('MoveSystem.seatsAfter — the cart as decided, the carried seats as they were but their start', () => {
  it('keeps the decided cart seat and moves only the carried seat’s start', () => {
    const planned = unwrapOk(plan(party(), [cartSeat(at(14))]));
    const newCut = seat('seat-new', {
      serviceId: CUT,
      barberId: IVAN,
      startMinutes: at(14),
    });
    const decidedSon = {
      ...(planned.carried[0]?.seat as Seat),
      seatId: SeatId.of('seat-decided'),
      startMinutes: at(14),
      priceCents: unwrapOk(PriceCents.of(9999)),
    };
    const after = MoveSystem.seatsAfter(
      { appointment: { seats: [newCut, decidedSon] } },
      planned,
    );
    expect(after[0]).toBe(newCut);
    expect(after[1]).toEqual({
      ...(planned.carried[0]?.seat as Seat),
      startMinutes: at(14),
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const planned = deepFreeze(unwrapOk(plan(party(), [cartSeat(at(14))])));
    const decided = deepFreeze({ appointment: { seats: party().seats } });
    expect(MoveSystem.seatsAfter(decided, planned)).toEqual(
      MoveSystem.seatsAfter(decided, planned),
    );
  });
});
