import { describe, expect, it } from 'vitest';
import {
  AppointmentId,
  BarberId,
  CustomerId,
  LocationId,
  ServiceId,
  ServiceVariantId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  BookingLifecycle,
  CancellationReason,
  CancellationReasonSet,
  RebookFor,
  SameAgainReach,
  SameAgainWhen,
  SeatLabel,
  type Seat,
  SeatOccupant,
  SeatRebook,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import type { ShopNow } from '@creativo/domains/foundation/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  FIXTURE_IDS,
  FIXTURE_NOW,
  FIXTURE_NOW_UTC_MS,
  deepFreeze,
  localDate,
  minute,
} from '@creativo/domains/contracts/testing';
import {
  appointmentFixture,
  barberFixture,
  seatFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { SameAgainSystem } from './same-again.system';

const S = SameAgainSystem;
const HOUR_MS = 3_600_000;

const IVAN = FIXTURE_IDS.barber;
const PETAR = BarberId.of('b-petar');
const CUT = FIXTURE_IDS.service;
const BEARD = ServiceId.of('svc-beard');
const LONG = ServiceVariantId.of('var-long');
const OTHER_SHOP = LocationId.of('loc-north');

/** A visit `hoursAgo` before the pinned now, on the fixture shop's calendar. */
function visit(
  id: string,
  hoursAgo: number,
  lifecycle: BookingLifecycle,
  overrides: Partial<Appointment> = {},
): Appointment {
  const at = UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -hoursAgo * HOUR_MS);
  const start = 540 - hoursAgo * 60;
  return appointmentFixture({
    id: AppointmentId.of(id),
    utcEpochMs: at,
    // Within the pinned day while the start stays at or after midnight;
    // the day before otherwise — what `whenOf` reads is the wall clock.
    localDate: start >= 0 ? FIXTURE_NOW.localDate : localDate('2026-09-20'),
    startMinutes: minute(start >= 0 ? start : 600),
    lifecycle,
    ...overrides,
  });
}

const completed = BookingLifecycle.complete(FIXTURE_NOW_UTC_MS);
const confirmed = BookingLifecycle.confirm(FIXTURE_NOW_UTC_MS);
const cancelled = (): BookingLifecycle =>
  BookingLifecycle.cancel(
    FIXTURE_NOW_UTC_MS,
    CancellationReasonSet.of([CancellationReason.ClientUnwell]),
  );

/** Every shop on the fixture clock. */
const everywhere = (): ShopNow | null => FIXTURE_NOW;

describe('SameAgainSystem.stands', () => {
  it('a completed, confirmed or pending booking stands, whatever its hour', () => {
    const pending = BookingLifecycle.pending(FIXTURE_NOW_UTC_MS);
    expect(S.stands(visit('a', 30, completed))).toBe(true);
    expect(S.stands(visit('a', 1, confirmed))).toBe(true);
    expect(S.stands(appointmentFixture({ lifecycle: confirmed }))).toBe(true);
    expect(S.stands(visit('a', 5, pending))).toBe(true);
  });

  it('a no-show and a cancelled visit do not', () => {
    const noShow = BookingLifecycle.noShow(FIXTURE_NOW_UTC_MS);
    expect(S.stands(visit('a', 5, noShow))).toBe(false);
    expect(S.stands(visit('a', 5, cancelled()))).toBe(false);
  });
});

describe('SameAgainSystem.whenOf', () => {
  it('completed is behind, whatever its hour', () => {
    expect(S.whenOf(visit('a', 30, completed), FIXTURE_NOW)).toBe(
      SameAgainWhen.Past,
    );
    const later = appointmentFixture({ lifecycle: completed });
    expect(S.whenOf(later, FIXTURE_NOW)).toBe(SameAgainWhen.Past);
  });

  it('a confirmed visit is behind once it began on its shop’s clock, ahead before', () => {
    expect(S.whenOf(visit('a', 1, confirmed), FIXTURE_NOW)).toBe(
      SameAgainWhen.Past,
    );
    // Its start minute is the shop's "now": begun.
    expect(S.whenOf(visit('a', 0, confirmed), FIXTURE_NOW)).toBe(
      SameAgainWhen.Past,
    );
    const later = appointmentFixture({ lifecycle: confirmed });
    expect(S.whenOf(later, FIXTURE_NOW)).toBe(SameAgainWhen.Upcoming);
  });
});

describe('SameAgainSystem.sourceOf', () => {
  it('picks the latest booking that stands, in any input order', () => {
    const older = visit('older', 30, completed);
    const newer = visit('newer', 2, confirmed);
    expect(S.sourceOf([older, newer], everywhere)?.id).toBe('newer');
    expect(S.sourceOf([newer, older], everywhere)?.id).toBe('newer');
  });

  it('a visit still ahead counts — the client lines several up at once', () => {
    const had = visit('had', 30, completed);
    const ahead = appointmentFixture({
      id: AppointmentId.of('ahead'),
      lifecycle: confirmed,
    });
    expect(S.sourceOf([had, ahead], everywhere)?.id).toBe('ahead');
  });

  it('skips a newer visit that was called off or missed', () => {
    const had = visit('had', 30, completed);
    const called = visit('called', 2, cancelled());
    const missed = visit(
      'missed',
      3,
      BookingLifecycle.noShow(FIXTURE_NOW_UTC_MS),
    );
    expect(S.sourceOf([called, missed, had], everywhere)?.id).toBe('had');
  });

  it('skips a visit at a shop with no clock', () => {
    const elsewhere = visit('elsewhere', 2, completed, {
      locationId: OTHER_SHOP,
    });
    const here = visit('here', 30, completed);
    const nowOf = (locationId: LocationId): ShopNow | null =>
      locationId === OTHER_SHOP ? null : FIXTURE_NOW;
    expect(S.sourceOf([elsewhere, here], nowOf)?.id).toBe('here');
  });

  it('on an equal instant the smaller id wins', () => {
    const b = visit('b', 3, completed);
    const a = visit('a', 3, completed);
    expect(S.sourceOf([b, a], everywhere)?.id).toBe('a');
  });

  it('answers null when nothing stands', () => {
    expect(S.sourceOf([], everywhere)).toBeNull();
    expect(S.sourceOf([visit('c', 2, cancelled())], everywhere)).toBeNull();
  });
});

describe('SameAgainSystem.reachOf', () => {
  const ivan = barberFixture();
  const petar = barberFixture({ id: PETAR });
  const cut = serviceFixture();
  const beard = serviceFixture({ id: BEARD });

  it('SAME when every barber is listed and performs the service', () => {
    const reach = S.reachOf([seatFixture()], [ivan], [cut]);
    expect(reach).toEqual({
      sameAgainReach: SameAgainReach.Same,
      seatRebooks: [SeatRebook.Kept],
      awayBarberIds: [],
      goneServiceIds: [],
    });
  });

  it('a service with no listed performer is everyone’s', () => {
    const open = serviceFixture({ offerings: [] });
    const reach = S.reachOf([seatFixture()], [ivan], [open]);
    expect(reach.seatRebooks).toEqual([SeatRebook.Kept]);
  });

  it('a barber off the public list leaves the barber open', () => {
    const reach = S.reachOf([seatFixture()], [petar], [cut]);
    expect(reach.sameAgainReach).toBe(SameAgainReach.Changed);
    expect(reach.seatRebooks).toEqual([SeatRebook.AnyBarber]);
    expect(reach.awayBarberIds).toEqual([IVAN]);
  });

  it('a listed barber who no longer performs the service leaves it open too', () => {
    const petarsCut = serviceFixture({
      offerings: [{ ...cut.offerings[0]!, barberId: PETAR }],
    });
    const reach = S.reachOf([seatFixture()], [ivan, petar], [petarsCut]);
    expect(reach.seatRebooks).toEqual([SeatRebook.AnyBarber]);
  });

  it('a service no longer offered, or a retired variant, is gone', () => {
    const variantSeat = seatFixture({ variantId: LONG });
    expect(S.reachOf([seatFixture()], [ivan], [beard])).toEqual({
      sameAgainReach: SameAgainReach.None,
      seatRebooks: [SeatRebook.Gone],
      awayBarberIds: [],
      goneServiceIds: [CUT],
    });
    expect(S.reachOf([variantSeat], [ivan], [cut]).seatRebooks).toEqual([
      SeatRebook.Gone,
    ]);
  });

  it('a variant still offered is kept', () => {
    const withLong = serviceFixture({
      variants: [{ variantId: LONG } as never],
    });
    const seat = seatFixture({ variantId: LONG });
    expect(S.reachOf([seat], [ivan], [withLong]).seatRebooks).toEqual([
      SeatRebook.Kept,
    ]);
  });

  it('a party: CHANGED, each away barber and gone service once, in seat order', () => {
    const seats = [
      seatFixture(),
      seatFixture({ serviceId: BEARD }),
      seatFixture({
        serviceId: BEARD,
        occupant: SeatOccupant.anonymous(SeatLabel.of('Иван (син)')),
      }),
      seatFixture({ barberId: PETAR }),
    ];
    const bothCut = serviceFixture({
      offerings: [...cut.offerings, { ...cut.offerings[0]!, barberId: PETAR }],
    });
    const reach = S.reachOf(seats, [petar], [bothCut]);
    expect(reach).toEqual({
      sameAgainReach: SameAgainReach.Changed,
      seatRebooks: [
        SeatRebook.AnyBarber,
        SeatRebook.Gone,
        SeatRebook.Gone,
        SeatRebook.Kept,
      ],
      awayBarberIds: [IVAN],
      goneServiceIds: [BEARD],
    });
  });

  it('no seats: NONE', () => {
    expect(S.reachOf([], [ivan], [cut]).sameAgainReach).toBe(
      SameAgainReach.None,
    );
  });
});

describe('SameAgainSystem.layoutOf', () => {
  const ivan = barberFixture();
  const petar = barberFixture({ id: PETAR });
  // No listed performer: everyone's, so Петър keeps his seats too.
  const cut = serviceFixture({ offerings: [] });
  const beard = serviceFixture({ id: BEARD, offerings: [] });
  const me = FIXTURE_IDS.client;
  const guest = (n: number) => `Гост ${n}`;
  const martin = SeatOccupant.anonymous(SeatLabel.of('Мартин'));
  const companion = SeatOccupant.account(
    UserId.of('u-companion'),
    CustomerId.of('c-companion'),
    SubjectRelationship.Companion,
  );
  const layoutOf = (seats: readonly Seat[], barbers = [ivan, petar]) =>
    S.layoutOf(seats, S.reachOf(seats, barbers, [cut, beard]), me, guest);

  it('one person, one barber: one group of the booker, the barber said once', () => {
    expect(
      layoutOf([seatFixture(), seatFixture({ serviceId: BEARD })]),
    ).toEqual({
      sameAgainParty: false,
      sameAgainOneBarber: true,
      sameAgainPeople: [
        {
          rebookFor: RebookFor.Booker,
          personGroups: [{ groupBarberId: IVAN, groupSeatIndexes: [0, 1] }],
        },
      ],
    });
  });

  it('one person, two barbers: a group per barber', () => {
    const layout = layoutOf([
      seatFixture(),
      seatFixture({ serviceId: BEARD, barberId: PETAR }),
    ]);
    expect(layout.sameAgainParty).toBe(false);
    expect(layout.sameAgainOneBarber).toBe(false);
    expect(
      layout.sameAgainPeople[0]?.personGroups.map((g) => g.groupBarberId),
    ).toEqual([IVAN, PETAR]);
  });

  it('a party with one barber: a person each, the barber still said once', () => {
    const layout = layoutOf([
      seatFixture(),
      seatFixture({ occupant: martin }),
      seatFixture({ serviceId: BEARD }),
    ]);
    expect(layout).toEqual({
      sameAgainParty: true,
      sameAgainOneBarber: true,
      sameAgainPeople: [
        {
          rebookFor: RebookFor.Booker,
          personGroups: [{ groupBarberId: IVAN, groupSeatIndexes: [0, 2] }],
        },
        {
          rebookFor: RebookFor.Guest,
          rebookGuestLabel: 'Мартин',
          personGroups: [{ groupBarberId: IVAN, groupSeatIndexes: [1] }],
        },
      ],
    });
  });

  it('a party with two barbers: the barber said per group', () => {
    const layout = layoutOf([
      seatFixture(),
      seatFixture({ occupant: martin, barberId: PETAR }),
    ]);
    expect(layout.sameAgainOneBarber).toBe(false);
  });

  it('someone the reader cannot name takes the first placeholder no stored guest holds', () => {
    const taken = SeatOccupant.anonymous(SeatLabel.of('Гост 1'));
    const layout = layoutOf([
      seatFixture(),
      seatFixture({ occupant: companion }),
      seatFixture({ occupant: taken }),
    ]);
    expect(
      layout.sameAgainPeople.map((person) =>
        person.rebookFor === RebookFor.Guest ? person.rebookGuestLabel : 'me',
      ),
    ).toEqual(['me', 'Гост 2', 'Гост 1']);
  });

  it('a barber who left opens the group; a gone seat is left out', () => {
    const layout = layoutOf(
      [
        seatFixture({ barberId: PETAR }),
        seatFixture({ serviceId: ServiceId.of('svc-gone') }),
      ],
      [ivan],
    );
    expect(layout).toEqual({
      sameAgainParty: false,
      sameAgainOneBarber: true,
      sameAgainPeople: [
        {
          rebookFor: RebookFor.Booker,
          personGroups: [{ groupBarberId: null, groupSeatIndexes: [0] }],
        },
      ],
    });
  });

  it('a seat of another account is not the reader’s own', () => {
    const layout = S.layoutOf(
      [seatFixture()],
      S.reachOf([seatFixture()], [ivan], [cut]),
      UserId.of('u-someone-else'),
      guest,
    );
    expect(layout.sameAgainPeople[0]).toMatchObject({
      rebookFor: RebookFor.Guest,
      rebookGuestLabel: 'Гост 1',
    });
  });
});

describe('SameAgainSystem.rebookSeats', () => {
  const ivan = barberFixture();
  const cut = serviceFixture();

  it('keeps a kept seat as it is, opens an away barber, leaves a gone seat out', () => {
    const kept = seatFixture();
    const away = seatFixture({ barberId: PETAR });
    const gone = seatFixture({ serviceId: BEARD });
    const seats = S.rebookSeats([kept, away, gone], [ivan], [cut]);
    expect(seats).toHaveLength(2);
    expect(seats[0]).toBe(kept);
    expect(seats[1]).toEqual({ ...away, barberId: null });
  });

  it('nothing left: no seats', () => {
    expect(S.rebookSeats([seatFixture()], [ivan], [])).toEqual([]);
  });
});

describe('SameAgainSystem purity', () => {
  it('is pure: same input → same output, inputs untouched', () => {
    const visits = deepFreeze([
      visit('a', 30, completed),
      visit('b', 2, confirmed),
    ]);
    const seats: readonly Seat[] = deepFreeze([
      seatFixture(),
      seatFixture({ barberId: PETAR }),
    ]);
    const barbers = deepFreeze([barberFixture()]);
    const services = deepFreeze([serviceFixture()]);
    expect(S.sourceOf(visits, everywhere)).toEqual(
      S.sourceOf(visits, everywhere),
    );
    expect(S.reachOf(seats, barbers, services)).toEqual(
      S.reachOf(seats, barbers, services),
    );
    const reach = S.reachOf(seats, barbers, services);
    const label = (n: number) => `Гост ${n}`;
    expect(S.layoutOf(seats, reach, FIXTURE_IDS.client, label)).toEqual(
      S.layoutOf(seats, reach, FIXTURE_IDS.client, label),
    );
    expect(visits.map((v) => S.whenOf(v, FIXTURE_NOW))).toEqual(
      visits.map((v) => S.whenOf(v, FIXTURE_NOW)),
    );
    expect(S.rebookSeats(seats, barbers, services)).toEqual(
      S.rebookSeats(seats, barbers, services),
    );
  });
});
