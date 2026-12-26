import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  Currency,
  CustomerId,
  DurationMinutes,
  MinuteCount,
  BarberId,
  SeatId,
  ServiceId,
  UserId,
  PriceCents,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { SchedulingError } from '@creativo/domains/scheduling/errors';
import {
  deepFreeze,
  endMinute,
  hourCount,
  minute,
  unwrapOk,
  customerOf,
} from '@creativo/domains/contracts/testing';
import { seatFixture } from '@creativo/domains/booking/testing';
import { BarberPreference } from './barber-pref.data';
import { MinuteRange } from '@creativo/domains/foundation/components';
import { SeatLabel } from './seat-label.data';
import { SeatOutcome } from './seat-outcome.data';
import { ServiceTerms } from '@creativo/domains/catalog/components';
import { Seat } from './seat.data';
import type { SeatCore } from './seat-core.data';
import {
  SeatOccupant,
  SeatSubject,
  SubjectRelationship,
} from './seat-occupant.data';

const T0 = minute(600); // 10:00 on the shop's wall clock
const STAMP = unwrapOk(UtcEpochMs.of(1_791_356_400_000));
const IVAN = BarberId.of('ivan');
const STEFAN = BarberId.of('stefan');
const OWNER = UserId.of('u-owner');
const OTHER = UserId.of('u-other');

function terms(
  price: number,
  currency: Currency,
  duration: number,
  setup: number,
  cleanup: number,
): ServiceTerms {
  return ServiceTerms.of(
    unwrapOk(PriceCents.of(price)),
    currency,
    unwrapOk(DurationMinutes.of(duration)),
    unwrapOk(MinuteCount.of(setup)),
    unwrapOk(MinuteCount.of(cleanup)),
  );
}

const CUT = terms(2800, Currency.EUR, 30, 5, 10);

type SeatOverrides = Partial<SeatCore> & {
  readonly occupant?: SeatOccupant;
  readonly outcome?: SeatOutcome;
  readonly charged?: ServiceTerms;
  readonly catalog?: ServiceTerms | null;
};

function seat(overrides: SeatOverrides = {}): Seat {
  const { occupant, outcome, charged, catalog, ...core } = overrides;
  return Seat.compose(
    {
      seatId: SeatId.of('s1'),
      serviceId: ServiceId.of('svc-cut'),
      variantId: null,
      barberId: IVAN,
      barberPreference: BarberPreference.Specific,
      startMinutes: T0,
      tipCents: null,
      ...core,
    },
    Seat.termsOf(charged ?? CUT, catalog ?? null),
    occupant ?? SeatOccupant.anonymous(SeatLabel.of('Walk-in 10:00')),
    outcome ?? SeatOutcome.scheduled(),
  );
}

describe('SeatOccupant', () => {
  it('anonymous subjects are contactless, accounts are not', () => {
    expect(SeatOccupant.isContactless(seat())).toBe(true);
    expect(SeatOccupant.isContactless(seat())).toBe(true);
    expect(
      SeatOccupant.isContactless(
        seat({
          occupant: SeatOccupant.account(
            OWNER,
            customerOf(OWNER),
            SubjectRelationship.Self,
          ),
        }),
      ),
    ).toBe(false);
    expect(
      SeatOccupant.isContactless(
        SeatOccupant.account(
          OWNER,
          customerOf(OWNER),
          SubjectRelationship.Self,
        ),
      ),
    ).toBe(false);
    expect(
      SeatOccupant.account(
        OWNER,
        customerOf(OWNER),
        SubjectRelationship.Companion,
      ),
    ).toEqual({
      seatSubject: SeatSubject.Account,
      subjectUserId: OWNER,
      subjectCustomerId: customerOf(OWNER),
      subjectRelationship: 'COMPANION',
    });
  });

  it('copies exactly one variant, the client record kept (D29)', () => {
    const account = SeatOccupant.account(
      OWNER,
      customerOf(OWNER),
      SubjectRelationship.Self,
    );
    const whole = seat({ occupant: account });
    expect(SeatOccupant.sliceOf(whole)).toEqual(account);
    const guest = SeatOccupant.anonymous(SeatLabel.of('Гост'));
    expect(SeatOccupant.sliceOf(seat({ occupant: guest }))).toEqual(guest);
  });

  it('is flat at the seat element’s root', () => {
    expect(seat()).toMatchObject({
      seatId: 's1',
      seatSubject: 'ANONYMOUS',
      guestLabel: 'Walk-in 10:00',
      attendanceState: 'SCHEDULED',
      priceCents: 2800,
      currency: 'EUR',
      durationMinutes: 30,
    });
  });
});

describe('Seat — the end is DERIVED from the sold duration', () => {
  it('ends at start plus the snapshotted duration', () => {
    expect(Seat.endMinutes(seat())).toBe(630);
    expect(Seat.range(seat())).toEqual({ startMinutes: 600, endMinutes: 630 });
  });

  it('sells the slot alone — the chair is held for setup and cleanup around it', () => {
    expect(Seat.chairTime(seat())).toEqual({
      startMinutes: 595,
      endMinutes: 640,
    });
  });

  it('clips the chair time to the shop day (T7)', () => {
    const early = seat({ startMinutes: minute(2) });
    expect(Seat.chairTime(early).startMinutes).toBe(0);
    const late = seat({ startMinutes: minute(1405) });
    expect(Seat.chairTime(late).endMinutes).toBe(1440);
  });
});

describe('Seat.collidesWith', () => {
  it('collides when the same barber has overlapping slots', () => {
    const other = seat({ seatId: SeatId.of('s2'), startMinutes: minute(615) });
    expect(Seat.collidesWith(seat(), other)).toBe(true);
    expect(Seat.collidesWith(other, seat())).toBe(true);
  });

  it('does NOT collide when the same barber works back to back', () => {
    const other = seat({ seatId: SeatId.of('s2'), startMinutes: minute(630) });
    expect(Seat.collidesWith(seat(), other)).toBe(false);
  });

  it('does NOT collide when different barbers work at the same time', () => {
    const other = seat({ seatId: SeatId.of('s2'), barberId: STEFAN });
    expect(Seat.collidesWith(seat(), other)).toBe(false);
  });
});

describe('Seat.termsOf — override provenance', () => {
  it('records the catalogue figures only when staff changed something', () => {
    const discounted = terms(2000, Currency.EUR, 30, 5, 10);
    expect(Seat.termsOf(discounted, CUT)).toEqual({
      ...discounted,
      catalogPriceCents: 2800,
      catalogDurationMinutes: 30,
    });
    expect(Seat.overridden(seat({ charged: discounted, catalog: CUT }))).toBe(
      true,
    );
  });

  it('normalises catalogue terms EQUAL to the charged ones to no override', () => {
    const normalised = Seat.termsOf(CUT, terms(2800, Currency.EUR, 30, 5, 10));
    expect(normalised.catalogPriceCents).toBeNull();
    expect(normalised.catalogDurationMinutes).toBeNull();
    expect(Seat.overridden(seat({ catalog: CUT }))).toBe(false);
  });
});

describe('Seat transitions carry every field', () => {
  const tipped = seat({
    charged: terms(2000, Currency.EUR, 30, 5, 10),
    catalog: CUT,
    tipCents: unwrapOk(PriceCents.of(500)),
  });

  it('withOutcome changes the outcome and nothing else', () => {
    const resolved = Seat.withOutcome(tipped, SeatOutcome.worked(STAMP));
    expect(resolved).toEqual({
      ...tipped,
      attendanceState: 'WORKED',
      workedAtUtcMs: STAMP,
    });
    expect(tipped.attendanceState).toBe('SCHEDULED');
  });

  it('withOutcome drops the old outcome’s variant fields', () => {
    const cancelled = Seat.withOutcome(
      tipped,
      SeatOutcome.cancelled(STAMP, 'CLIENT', 'CLIENT_UNWELL', hourCount(24)),
    );
    const reopened = Seat.withOutcome(cancelled, SeatOutcome.scheduled());
    expect(reopened).toEqual(tipped);
    expect(Object.keys(reopened)).toEqual(Object.keys(tipped));
  });

  it('withTip changes the tip and nothing else; null clears it to "not recorded"', () => {
    expect(Seat.withTip(tipped, null)).toEqual({ ...tipped, tipCents: null });
    expect(Seat.withTip(tipped, PriceCents.ZERO).tipCents).toBe(0);
  });

  it('a tip survives any run of outcome corrections', () => {
    let current = tipped;
    for (const outcome of [
      SeatOutcome.noShow(STAMP),
      SeatOutcome.scheduled(),
      SeatOutcome.worked(STAMP),
    ]) {
      current = Seat.withOutcome(current, outcome);
    }
    expect(current.tipCents).toBe(tipped.tipCents);
    expect(current.priceCents).toBe(tipped.priceCents);
    expect(current.catalogPriceCents).toBe(tipped.catalogPriceCents);
  });
});

describe('Seat.isMovableByBooker — the ONE rule for whose seat a client move rebuilds', () => {
  const own = seat({
    occupant: SeatOccupant.account(
      OWNER,
      customerOf(OWNER),
      SubjectRelationship.Self,
    ),
  });

  it('is the booker’s for their own self seat', () => {
    expect(Seat.isMovableByBooker(own, OWNER)).toBe(true);
  });

  it('is the booker’s for an anonymous guest', () => {
    expect(Seat.isMovableByBooker(seat(), OWNER)).toBe(true);
    expect(Seat.isMovableByBooker(seat(), null)).toBe(true);
  });

  it('is the booker’s for a walk-in the shop keeps a record for — a guest by label to the cart (OR-26)', () => {
    const walkIn = seat({
      occupant: SeatOccupant.walkIn(
        CustomerId.of('cus_walkin'),
        SeatLabel.of('Мария'),
      ),
    });
    expect(Seat.isMovableByBooker(walkIn, OWNER)).toBe(true);
    expect(Seat.isMovableByBooker(walkIn, null)).toBe(true);
    expect(Seat.isOwnAccount(walkIn)).toBe(false);
    expect(SeatOccupant.isContactless(walkIn)).toBe(false);
  });

  it('is the SHOP’s for a companion or a client the shop seated', () => {
    for (const relationship of [
      SubjectRelationship.Companion,
      SubjectRelationship.Client,
    ]) {
      const shops = seat({
        occupant: SeatOccupant.account(OWNER, customerOf(OWNER), relationship),
      });
      expect(Seat.isMovableByBooker(shops, OWNER)).toBe(false);
    }
  });

  it('is the shop’s for a self seat bound to ANOTHER account', () => {
    expect(Seat.isMovableByBooker(own, OTHER)).toBe(false);
  });

  it('gives no account seat to nobody', () => {
    expect(Seat.isMovableByBooker(own, null)).toBe(false);
  });

  it('is exactly "a guest, or self AND the owner’s own account" (property)', () => {
    const occupants = fc.oneof(
      fc.constant<SeatOccupant>(SeatOccupant.anonymous(SeatLabel.of('Guest'))),
      fc.constant<SeatOccupant>(
        SeatOccupant.walkIn(CustomerId.of('cus_walkin'), SeatLabel.of('Guest')),
      ),
      fc
        .tuple(
          fc.constantFrom(OWNER, OTHER),
          fc.constantFrom(...Object.values(SubjectRelationship)),
        )
        .map(([userId, relationship]): SeatOccupant =>
          SeatOccupant.account(userId, customerOf(userId), relationship),
        ),
    );
    fc.assert(
      fc.property(
        occupants,
        fc.constantFrom(OWNER, OTHER, null),
        (occupant, owner) => {
          const expected =
            occupant.seatSubject !== SeatSubject.Account ||
            (occupant.subjectRelationship === SubjectRelationship.Self &&
              owner !== null &&
              occupant.subjectUserId === owner);
          return Seat.isMovableByBooker(seat({ occupant }), owner) === expected;
        },
      ),
    );
  });
});

describe('Seat.isOwnAccount — an account seated as the booker’s SELF', () => {
  // The staff dashboard's `selfSeat` (`seatSubject === ACCOUNT ∧
  // subjectRelationship === SELF`), on the seat.
  const accountSeat = (userId: UserId, relationship: SubjectRelationship) =>
    seat({
      occupant: SeatOccupant.account(userId, customerOf(userId), relationship),
    });

  it('is true for a SELF account seat — whoever the account is', () => {
    expect(
      Seat.isOwnAccount(accountSeat(OWNER, SubjectRelationship.Self)),
    ).toBe(true);
    expect(
      Seat.isOwnAccount(accountSeat(OTHER, SubjectRelationship.Self)),
    ).toBe(true);
  });

  it('is false for a companion, a client the shop seated and a guest', () => {
    expect(
      Seat.isOwnAccount(accountSeat(OWNER, SubjectRelationship.Companion)),
    ).toBe(false);
    expect(
      Seat.isOwnAccount(accountSeat(OWNER, SubjectRelationship.Client)),
    ).toBe(false);
    expect(Seat.isOwnAccount(seat())).toBe(false);
  });

  it('reads the occupant alone — a bare occupant passes as the seat does', () => {
    const occupant = SeatOccupant.account(
      OWNER,
      customerOf(OWNER),
      SubjectRelationship.Self,
    );
    expect(Seat.isOwnAccount(occupant)).toBe(
      Seat.isOwnAccount(seat({ occupant })),
    );
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const frozen = deepFreeze(accountSeat(OWNER, SubjectRelationship.Self));
    const once = Seat.isOwnAccount(frozen);
    expect(Seat.isOwnAccount(frozen)).toBe(once);
    expect(frozen).toEqual(accountSeat(OWNER, SubjectRelationship.Self));
  });
});

describe('Seat.isCompanion / wearsBookingContact — who wears the booking’s contact', () => {
  const account = (relationship: SubjectRelationship) =>
    seat({
      occupant: SeatOccupant.account(OWNER, customerOf(OWNER), relationship),
    });

  it('SELF wears it', () => {
    const self = account(SubjectRelationship.Self);
    expect(Seat.isCompanion(self)).toBe(false);
    expect(Seat.wearsBookingContact(self)).toBe(true);
  });

  it('COMPANION never does: a son does not wear his father’s name or number', () => {
    const companion = account(SubjectRelationship.Companion);
    expect(Seat.isCompanion(companion)).toBe(true);
    expect(Seat.wearsBookingContact(companion)).toBe(false);
  });

  it('a staff CLIENT seat does', () => {
    const client = account(SubjectRelationship.Client);
    expect(Seat.isCompanion(client)).toBe(false);
    expect(Seat.wearsBookingContact(client)).toBe(true);
  });

  it('a guest, anonymous or walk-in, holds neither', () => {
    const anonymous = seat();
    const walkIn = seat({
      occupant: SeatOccupant.walkIn(customerOf(OTHER), SeatLabel.of('Иван')),
    });
    for (const guest of [anonymous, walkIn]) {
      expect(Seat.isCompanion(guest)).toBe(false);
      expect(Seat.wearsBookingContact(guest)).toBe(false);
    }
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const frozen = deepFreeze(account(SubjectRelationship.Companion));
    expect(Seat.isCompanion(frozen)).toBe(Seat.isCompanion(frozen));
    expect(Seat.wearsBookingContact(frozen)).toBe(
      Seat.wearsBookingContact(frozen),
    );
  });
});

describe('Seat.ofChair / chairSpan — a chair’s seats and its span', () => {
  const ENVELOPE = { startMinutes: minute(540), endMinutes: endMinute(600) };
  const at = (start: number, barberId = IVAN) =>
    seat({ startMinutes: minute(start), barberId });

  it('picks one chair’s seats, in stored order', () => {
    const seats = [at(600), at(630, STEFAN), at(660)];
    expect(Seat.ofChair(seats, IVAN)).toEqual([seats[0], seats[2]]);
    expect(Seat.ofChair(seats, BarberId.of('nobody'))).toEqual([]);
  });

  it('spans one seat', () => {
    expect(Seat.chairSpan([at(600)], ENVELOPE)).toEqual(
      MinuteRange.of(minute(600), endMinute(630)),
    );
  });

  it('spans sequential seats, first start to last end', () => {
    expect(Seat.chairSpan([at(600), at(630)], ENVELOPE)).toEqual(
      MinuteRange.of(minute(600), endMinute(660)),
    );
  });

  it('reads first and last in stored order: it is not a hull', () => {
    expect(Seat.chairSpan([at(630), at(600)], ENVELOPE)).toEqual(
      MinuteRange.of(minute(630), endMinute(630)),
    );
  });

  it('falls to the envelope when the chair holds no seat', () => {
    expect(Seat.chairSpan([], ENVELOPE)).toEqual(
      MinuteRange.of(ENVELOPE.startMinutes, ENVELOPE.endMinutes),
    );
  });

  it('holds a seat ending at the closing midnight', () => {
    expect(Seat.chairSpan([at(1410)], ENVELOPE).endMinutes).toBe(1440);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const seats = deepFreeze([at(600), at(630, STEFAN)]);
    expect(Seat.ofChair(seats, IVAN)).toEqual(Seat.ofChair(seats, IVAN));
    expect(Seat.chairSpan(seats, ENVELOPE)).toEqual(
      Seat.chairSpan(seats, ENVELOPE),
    );
  });
});

describe('Seat.violations — the aggregate invariants, every one at once', () => {
  const self = (userId: UserId) =>
    SeatOccupant.account(userId, customerOf(userId), SubjectRelationship.Self);

  it('refuses no seats at all, alone', () => {
    expect(Seat.violations([])).toEqual([
      SchedulingError.appointmentEmptySeats(),
    ]);
  });

  it('accepts sequential self seats and self seats of two accounts', () => {
    const first = seat({ occupant: self(OWNER) });
    const second = seat({
      seatId: SeatId.of('s2'),
      barberId: STEFAN,
      occupant: self(OWNER),
      startMinutes: minute(630),
    });
    const other = seat({
      seatId: SeatId.of('s3'),
      barberId: STEFAN,
      occupant: self(OTHER),
    });
    expect(Seat.violations([first, second])).toEqual([]);
    expect(Seat.violations([first, other])).toEqual([]);
  });

  it('refuses one person in two chairs once, and names a double-booked barber once', () => {
    const a = seat({ occupant: self(OWNER) });
    const b = seat({
      seatId: SeatId.of('s2'),
      occupant: self(OWNER),
      startMinutes: minute(610),
    });
    const c = seat({ seatId: SeatId.of('s3'), startMinutes: minute(620) });
    expect(Seat.violations([a, b, c])).toEqual([
      SchedulingError.appointmentMultipleSelfSeats(),
      SchedulingError.appointmentBarberDoubleBooked(IVAN),
    ]);
  });

  it('refuses seats priced in two currencies, the first mismatch only', () => {
    const usd = terms(2800, Currency.USD, 30, 0, 0);
    const gbp = terms(2800, Currency.GBP, 30, 0, 0);
    expect(
      Seat.violations([
        seat(),
        seat({ seatId: SeatId.of('s2'), barberId: STEFAN, charged: usd }),
        seat({
          seatId: SeatId.of('s3'),
          barberId: BarberId.of('niko'),
          charged: gbp,
        }),
      ]),
    ).toEqual([
      SchedulingError.appointmentMixedCurrency(Currency.EUR, Currency.USD),
    ]);
  });
});

describe('Seat.fieldFault — the read-time check of a stored seat (edge hardening D-1)', () => {
  it('answers null for a seat as Seat.compose builds it, guest and account alike', () => {
    expect(Seat.fieldFault(seatFixture())).toBeNull();
    expect(
      Seat.fieldFault(
        seatFixture({
          occupant: SeatOccupant.anonymous(SeatLabel.of('Гост')),
          variantId: null,
          tipCents: unwrapOk(PriceCents.of(500)),
        }),
      ),
    ).toBeNull();
  });

  it('names each of the seat’s own fields broken in turn', () => {
    const seat = seatFixture();
    const broken = [
      ['seatId', ''],
      ['serviceId', 'a/b'],
      ['variantId', 7],
      ['barberId', null],
      ['startMinutes', 1440],
      ['tipCents', -100],
    ] as const;
    for (const [field, value] of broken) {
      expect(Seat.fieldFault({ ...seat, [field]: value })).toBe(field);
    }
  });

  it('reads its slices through their companions — never a second copy', () => {
    const seat = seatFixture();
    const badTerms = { ...seat, currency: 'eur' };
    expect(Seat.fieldFault(badTerms)).toBe(ServiceTerms.fieldFault(badTerms));
    const badOccupant = { ...seat, subjectCustomerId: '  ' };
    expect(Seat.fieldFault(badOccupant)).toBe(
      SeatOccupant.fieldFault(badOccupant),
    );
    expect(Seat.fieldFault(badOccupant)).toBe('subjectCustomerId');
    const badOutcome = { ...seat, attendanceState: 'WORKED' };
    expect(Seat.fieldFault(badOutcome)).toBe(
      SeatOutcome.fieldFault(badOutcome),
    );
    expect(Seat.fieldFault(badOutcome)).toBe('workedAtUtcMs');
  });

  it('names durationMinutes for a seat whose service runs past midnight (F-6) — and not one ending at it', () => {
    expect(Seat.fieldFault({ ...seatFixture(), startMinutes: 1430 })).toBe(
      'durationMinutes',
    );
    const lastSlot = seatFixture({ startMinutes: minute(1410) });
    expect(Seat.fieldFault(lastSlot)).toBeNull();
  });

  it('answers the first fault in field order', () => {
    expect(
      Seat.fieldFault({ ...seatFixture(), seatId: 1, priceCents: -1 }),
    ).toBe('seatId');
  });

  it('is pure: same input → same output, the input untouched', () => {
    const raw = deepFreeze({ ...seatFixture(), tipCents: -1 });
    expect(Seat.fieldFault(raw)).toBe(Seat.fieldFault(raw));
    expect(raw.tipCents).toBe(-1);
  });
});
