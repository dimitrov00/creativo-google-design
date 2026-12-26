import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type AppliedDiscount,
  BarberPreference,
  BookingPolicy,
  DiscountSource,
  Placement,
  SeatLabel,
  CancellationReason,
  CancelledBy,
  SeatOccupant,
  type SeatOutcome,
  Seat,
  SeatSubject,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import {
  ClientStatsPolicy,
  type ClientMoneyStats,
  ClientStats,
  type ClientStatsMeta,
  PauseSuggestion,
  PreciseInstant,
  type VisitFact,
  HistoryNote,
} from '@creativo/domains/customers/components';
import {
  Combinability,
  CouponValue,
} from '@creativo/domains/loyalty/components';
import { PolicyPassStamp } from '@creativo/domains/governance/components';
import { E164, type ShopNow } from '@creativo/domains/foundation/components';
import { WriteAction, WriteOp } from '@creativo/domains/contracts/components';
import { TenureState } from '@creativo/domains/team/components';
import {
  AppliedDiscountId,
  CouponGrantId,
  Currency,
  CustomerId,
  AppointmentId,
  BarberId,
  SeatId,
  ServiceId,
  UserId,
  EndMinute,
  DurationMinutes,
  MinuteCount,
  PriceCents,
  UtcEpochMs,
  LocationId,
} from '@creativo/domains/foundation/primitives';
import { AttendanceState } from '@creativo/domains/booking/primitives';
import { RepositoryErrorCode } from '@creativo/domains/contracts/errors';
import { SchedulingErrorCode } from '@creativo/domains/scheduling/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  FIXTURE_NOW,
  FIXTURE_TIME_ZONE,
  FIXTURE_TODAY,
  deepFreeze,
  hourCount,
  localDate,
  minute,
  unwrapOk,
  utcMs,
  customerOf,
} from '@creativo/domains/contracts/testing';
import {
  appointmentFixture,
  seatFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import {
  CanonicalJsonSystem,
  ZonedTimeSystem,
} from '@creativo/domains/foundation/systems';
import {
  type BilledAppointment,
  ClientStatsSystem,
  type ClientStatsWriteInput,
  type PauseBasisFact,
  type StoredClientStats,
} from './client-stats.system';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';

/*
 * The cases of the legacy scheduling `client-stats.spec.ts` (deleted in Phase
 * 4b; ledger `docs/architecture/flips/phase-4b-delete.md` §11.1; the BGN → EUR
 * case included) and of
 * apps/functions/src/lib/clients/client-stats-projection.spec.ts (the
 * canonical-JSON change detection, the subjects, the clock, the revision guard,
 * the placements), copied while the legacy specs still ran against their shims
 * — and re-targeted to the flat shapes (Laws 6 and 7): an appointment is the
 * stats slice of the entity (`localDate` + minutes on the shop's clock,
 * `utcEpochMs` the start instant) with its bill in cents; a seat is the flat
 * `Seat` (subject, terms and outcome at its root, SCREAMING tags); the answer
 * is the flat `ClientStats` (`lifetime*`, `last365*`, `lastVisit*`,
 * `pauseSuggested*`); the spend is `lifetimeSpendCents` + `currency`; "now" is
 * a `ShopNow`.
 *
 * A case still NAMES a visit by its instant (`daysAgo(n)`, the legacy
 * vocabulary) and the spec converts it at its own boundary — exactly what
 * the ingestion boundary does — with `ZonedTimeSystem` in the fixture
 * shop's zone. The rolling windows are `LocalDate` arithmetic (flatten-spec
 * T8); every case sits well clear of a DST night, so each expectation keeps
 * its meaning. The policy-pass cases of the projection spec live in
 * `policy-recompute-job.system.spec.ts`, beside the guard they exercise.
 */

const DAY = 86_400_000;
const HOUR = 3_600_000;
const MINUTE = 60_000;
/** The clock every case reads — a Thursday noon in Sofia. */
const NOW_UTC_MS = utcMs('2026-09-24T09:00:00.000Z');
/** The shipping free-cancellation window — what a cancel stamps by default. */
const DEFAULT_WINDOW_HOURS = BookingPolicy.DEFAULT.cancellationWindowHours;

/** An instant literal in epoch ms. */
const instant = (ms: number): UtcEpochMs => unwrapOk(UtcEpochMs.of(ms));
/** "Now" as the fixture shop sees the instant `ms`. */
const nowAt = (ms: number): ShopNow =>
  ZonedTimeSystem.shopNow(instant(ms), FIXTURE_TIME_ZONE);
const NOW: ShopNow = nowAt(NOW_UTC_MS);
/** The shop wall clock of an instant — the boundary's conversion. */
const wallOf = (ms: number) =>
  ZonedTimeSystem.toLocal(instant(ms), FIXTURE_TIME_ZONE);
/** A visit fact for the visit `id` starting at the instant `ms`. */
const factAt = (id: string, ms: number): VisitFact => {
  const wall = wallOf(ms);
  return {
    appointmentId: AppointmentId.of(id),
    localDate: wall.localDate,
    startMinutes: wall.minute,
    startUtcMs: instant(ms),
  };
};

const PEOPLE = {
  ana: UserId.of('ana'),
  bob: UserId.of('bob'),
} as const;
/** Their client records (D29) — whose visits the statistics count. */
const RECORDS = {
  ana: customerOf(PEOPLE.ana),
  bob: customerOf(PEOPLE.bob),
} as const;
type Who = keyof typeof PEOPLE | 'guest';

type OutcomeSpec =
  | { readonly kind: 'scheduled' }
  | { readonly kind: 'worked' }
  | { readonly kind: 'no_show' }
  | {
      readonly kind: 'cancelled';
      readonly by: CancelledBy;
      readonly reason: Exclude<CancellationReason, 'OTHER'>;
      /** Hours before the visit's start it was called off. */
      readonly leadHours: number;
      /**
       * The window stamped when it was called off; `null` for a row older
       * than the stamp. Absent means what the live paths stamp under the
       * shipping policy.
       */
      readonly windowHours?: number | null;
    };

interface SeatSpec {
  readonly who: Who;
  readonly outcome: OutcomeSpec;
  readonly service?: string;
  readonly barber?: string;
  readonly pref?: BarberPreference | null;
  readonly price?: number;
  readonly tip?: number | null;
}

interface VisitSpec {
  readonly id: string;
  /** The visit's start instant, epoch ms. */
  readonly startMs: number;
  readonly seats: readonly SeatSpec[];
  /** Who put it in the book — `SELF` unless a case says otherwise; `null` is a legacy import. */
  readonly placement?: Placement | null;
  /** False for a legacy row with no booking instant. */
  readonly booked?: boolean;
  readonly currency?: Currency;
  /** A percent-off discount on the whole bill. */
  readonly percentOff?: number;
}

const SEAT_MINUTES = 30;
/** Seats run back to back, so no party ever double-books a barber or a person. */
const SEAT_STRIDE_MINUTES = 45;

function outcomeOf(spec: OutcomeSpec, visitStartMs: number): SeatOutcome {
  switch (spec.kind) {
    case 'scheduled':
      return { attendanceState: AttendanceState.Scheduled };
    case 'worked':
      return {
        attendanceState: AttendanceState.Worked,
        workedAtUtcMs: instant(visitStartMs + SEAT_MINUTES * MINUTE),
      };
    case 'no_show':
      return {
        attendanceState: AttendanceState.NoShow,
        noShowAtUtcMs: instant(visitStartMs + 15 * MINUTE),
      };
    case 'cancelled':
      return {
        attendanceState: AttendanceState.Cancelled,
        cancelledAtUtcMs: instant(visitStartMs - spec.leadHours * HOUR),
        cancelledBy: spec.by,
        cancellationReason: spec.reason,
        cancellationWindowHours:
          spec.windowHours === undefined
            ? DEFAULT_WINDOW_HOURS
            : spec.windowHours === null
              ? null
              : hourCount(spec.windowHours),
      };
  }
}

function seatOf(spec: SeatSpec, index: number, visit: VisitSpec): Seat {
  const currency = visit.currency ?? Currency.EUR;
  const start = wallOf(visit.startMs);
  const occupant =
    spec.who === 'guest'
      ? {
          seatSubject: SeatSubject.Anonymous,
          guestLabel: SeatLabel.of('Гост'),
        }
      : {
          seatSubject: SeatSubject.Account,
          subjectUserId: PEOPLE[spec.who],
          subjectCustomerId: RECORDS[spec.who],
          subjectRelationship:
            spec.who === 'ana'
              ? SubjectRelationship.Self
              : SubjectRelationship.Companion,
        };
  return {
    seatId: SeatId.of(`${visit.id}-seat-${index}`),
    serviceId: ServiceId.of(spec.service ?? 'cut'),
    variantId: null,
    barberId: BarberId.of(spec.barber ?? `barber-${index}`),
    barberPreference: spec.pref ?? null,
    // One shop day per appointment (T7): the party's seats on its day.
    startMinutes: minute(start.minute + index * SEAT_STRIDE_MINUTES),
    tipCents: spec.tip == null ? null : unwrapOk(PriceCents.of(spec.tip)),
    priceCents: unwrapOk(PriceCents.of(spec.price ?? 2000)),
    currency,
    durationMinutes: unwrapOk(DurationMinutes.of(SEAT_MINUTES)),
    setupMinutes: MinuteCount.ZERO,
    cleanupMinutes: MinuteCount.ZERO,
    catalogPriceCents: null,
    catalogDurationMinutes: null,
    ...occupant,
    ...outcomeOf(spec.outcome, visit.startMs),
  } as Seat;
}

/** The visit as the stats read it, with its bill (the discount taken off the subtotal). */
function build(visit: VisitSpec): BilledAppointment<Seat> {
  const seats = visit.seats.map((spec, index) => seatOf(spec, index, visit));
  const start = wallOf(visit.startMs);
  let subtotal = 0;
  let end: number = start.minute;
  for (const seat of seats) {
    subtotal += seat.priceCents;
    end = Math.max(end, seat.startMinutes + seat.durationMinutes);
  }
  const off =
    visit.percentOff === undefined
      ? 0
      : Math.round((subtotal * visit.percentOff) / 100);
  return {
    id: AppointmentId.of(visit.id),
    locationId: LocationId.of('loc-centre'),
    localDate: start.localDate,
    startMinutes: start.minute,
    endMinutes: unwrapOk(EndMinute.of(end)),
    utcEpochMs: instant(visit.startMs),
    bookedAtUtcMs:
      visit.booked === false ? null : instant(visit.startMs - 7 * DAY),
    placement: visit.placement === undefined ? Placement.Self : visit.placement,
    seats,
    bill: {
      subtotalCents: unwrapOk(PriceCents.of(subtotal)),
      totalCents: unwrapOk(PriceCents.of(subtotal - off)),
      currency: visit.currency ?? Currency.EUR,
    },
  };
}

function stats(
  visits: readonly VisitSpec[],
  who: Who = 'ana',
  now: ShopNow = NOW,
  policy = ClientStatsPolicy.DEFAULT,
): ClientStats {
  if (who === 'guest') throw new Error('guests have no stats');
  const person = who === 'ana' ? RECORDS.ana : RECORDS.bob;
  return ClientStatsSystem.stats(person, visits.map(build), policy, now);
}

/** The shipping stats policy over a booking policy with this free-cancellation window. */
function policyWithWindow(cancellationWindowHours: number): ClientStatsPolicy {
  return ClientStatsPolicy.forBooking({
    ...BookingPolicy.DEFAULT,
    cancellationWindowHours: hourCount(cancellationWindowHours),
  });
}

/** Ana's stats as the owner's window of `hours` would compute them. */
const anaUnder = (hours: number, visits: readonly VisitSpec[]) =>
  stats(visits, 'ana', NOW, policyWithWindow(hours));

const daysAgo = (days: number): number => NOW_UTC_MS - days * DAY;
const WORKED: OutcomeSpec = { kind: 'worked' };
const NO_SHOW: OutcomeSpec = { kind: 'no_show' };
const solo = (
  id: string,
  startMs: number,
  outcome: OutcomeSpec,
  extra: Partial<SeatSpec> = {},
): VisitSpec => ({ id, startMs, seats: [{ who: 'ana', outcome, ...extra }] });

describe('stats — per visit, per subject', () => {
  it('counts a visit once however many of the person’s services it held', () => {
    const result = stats([
      {
        id: 'a1',
        startMs: daysAgo(10),
        seats: [
          { who: 'ana', outcome: WORKED, service: 'cut' },
          { who: 'ana', outcome: WORKED, service: 'beard' },
        ],
      },
    ]);
    expect(result.lifetimeVisitsCompleted).toBe(1);
    expect(result.last365VisitsCompleted).toHaveLength(1);
  });

  it('reads only the person’s own seats on a party', () => {
    const party: VisitSpec = {
      id: 'a1',
      startMs: daysAgo(3),
      seats: [
        { who: 'ana', outcome: WORKED },
        { who: 'bob', outcome: NO_SHOW },
        { who: 'guest', outcome: NO_SHOW },
      ],
    };
    const lifetimeOf = (result: ClientStats) => ({
      visitsCompleted: result.lifetimeVisitsCompleted,
      noShows: result.lifetimeNoShows,
      lateCancels: result.lifetimeLateCancels,
      clientCancels: result.lifetimeClientCancels,
    });
    expect(lifetimeOf(stats([party], 'ana'))).toEqual({
      visitsCompleted: 1,
      noShows: 0,
      lateCancels: 0,
      clientCancels: 0,
    });
    expect(lifetimeOf(stats([party], 'bob'))).toEqual({
      visitsCompleted: 0,
      noShows: 1,
      lateCancels: 0,
      clientCancels: 0,
    });
  });

  it('files a visit whose seats all no-showed as one no-show', () => {
    const result = stats([
      {
        id: 'a1',
        startMs: daysAgo(3),
        seats: [
          { who: 'ana', outcome: NO_SHOW },
          { who: 'ana', outcome: NO_SHOW },
        ],
      },
    ]);
    expect(result.lifetimeNoShows).toBe(1);
    expect(result.lifetimeVisitsCompleted).toBe(0);
  });

  it('keeps a visit with any worked seat a visit, even with a service still to come', () => {
    const result = stats([
      {
        id: 'a1',
        startMs: NOW_UTC_MS - HOUR,
        seats: [
          { who: 'ana', outcome: WORKED },
          { who: 'ana', outcome: { kind: 'scheduled' } },
        ],
      },
    ]);
    expect(result.lifetimeVisitsCompleted).toBe(1);
    expect(result.nextVisitAppointmentId).toBeNull();
  });

  it('knows nothing about somebody with no seat anywhere', () => {
    const result = stats([solo('a1', daysAgo(3), WORKED)], 'bob');
    expect(result.lifetimeVisitsCompleted).toBe(0);
    expect(result.lastVisitAppointmentId).toBeNull();
    expect(result.lastVisitLegs).toEqual([]);
    expect(result.firstVisitLocalDate).toBeNull();
    expect(result.firstVisitStartMinutes).toBeNull();
  });
});

describe('stats — cancellations', () => {
  const cancel = (
    by: CancelledBy,
    reason: Exclude<CancellationReason, 'OTHER'>,
    leadHours: number,
  ): OutcomeSpec => ({ kind: 'cancelled', by, reason, leadHours });

  it('counts a client cancel inside the window as late, and outside it as a cancel only', () => {
    const result = stats([
      solo('late', daysAgo(20), cancel('CLIENT', 'UNSPECIFIED', 2)),
      solo('early', daysAgo(10), cancel('CLIENT', 'UNSPECIFIED', 48)),
    ]);
    expect(result.lifetimeClientCancels).toBe(2);
    expect(result.lifetimeLateCancels).toBe(1);
    expect(result.last365LateCancels.map((f) => f.appointmentId)).toEqual([
      'late',
    ]);
  });

  it('counts a client reason the desk filed as the client’s', () => {
    const result = stats([
      solo('a1', daysAgo(5), cancel('STAFF', 'CLIENT_UNWELL', 1)),
    ]);
    expect(result.lifetimeLateCancels).toBe(1);
  });

  it('never counts a shop-caused cancellation, however late', () => {
    const result = stats([
      solo('a1', daysAgo(5), cancel('STAFF', 'STAFF_BARBER_ABSENCE', 1)),
      solo('a2', daysAgo(6), cancel('STAFF', 'STAFF_SHOP_CLOSURE', 1)),
      solo('a3', daysAgo(7), cancel('STAFF', 'UNSPECIFIED', 1)),
    ]);
    expect(result.lifetimeClientCancels).toBe(0);
    expect(result.lifetimeLateCancels).toBe(0);
  });

  it('holds a converted no-show against nobody until a correction says whose it was', () => {
    const result = stats([
      solo('a1', daysAgo(5), cancel('STAFF', 'NO_SHOW_CONVERTED', 0)),
    ]);
    expect(result.lifetimeClientCancels).toBe(0);
  });

  it('never calls a legacy row late — its cancellation instant is derived', () => {
    const legacy: VisitSpec = {
      ...solo('a1', daysAgo(5), cancel('CLIENT', 'UNSPECIFIED', 0)),
      booked: false,
    };
    const result = stats([legacy]);
    expect(result.lifetimeClientCancels).toBe(1);
    expect(result.lifetimeLateCancels).toBe(0);
  });

  it('decides a fully cancelled visit by the seat called off last', () => {
    const result = stats([
      {
        id: 'a1',
        startMs: daysAgo(5),
        seats: [
          { who: 'ana', outcome: cancel('CLIENT', 'CLIENT_CHANGED_PLANS', 72) },
          { who: 'ana', outcome: cancel('STAFF', 'STAFF_BARBER_ABSENCE', 3) },
        ],
      },
    ]);
    expect(result.lifetimeClientCancels).toBe(0);
  });
});

/*
 * ── THE RULE IN FORCE (2026-09-25) ───────────────────────────────────────
 * A cancellation is judged by the window the policy had WHEN THE CLIENT
 * CANCELLED, stamped on the seat. Moving the window later must neither turn
 * an on-time cancel late nor let a real late one go.
 */
describe('stats — a cancellation keeps the window it was made under', () => {
  const clientCancel = (
    id: string,
    leadHours: number,
    windowHours: number | null,
  ): VisitSpec =>
    solo(id, daysAgo(10), {
      kind: 'cancelled',
      by: 'CLIENT',
      reason: 'CLIENT_CHANGED_PLANS',
      leadHours,
      windowHours,
    });

  it('never turns an on-time cancel late when the owner lengthens the window', () => {
    // 30 h ahead under a 24 h window: on time, and still on time at 48 h.
    const history = [clientCancel('a1', 30, 24)];
    expect(anaUnder(24, history).lifetimeLateCancels).toBe(0);
    expect(anaUnder(48, history).lifetimeLateCancels).toBe(0);
    expect(anaUnder(48, history).lifetimeClientCancels).toBe(1);
  });

  it('never lets a real late cancel go when the owner shortens the window', () => {
    // 3 h ahead under a 24 h window: late, and still late at 2 h.
    const history = [clientCancel('a1', 3, 24)];
    expect(anaUnder(24, history).lifetimeLateCancels).toBe(1);
    expect(anaUnder(2, history).lifetimeLateCancels).toBe(1);
    expect(
      anaUnder(2, history).last365LateCancels.map((f) => f.appointmentId),
    ).toEqual(['a1']);
  });

  it('judges two identical lead times by their own windows', () => {
    // The same 10 h lead, cancelled under two different rules.
    const history = [
      clientCancel('under-6', 10, 6),
      clientCancel('under-12', 10, 12),
    ];
    for (const today of [0, 6, 12, 24, 72]) {
      expect(
        anaUnder(today, history).last365LateCancels.map((f) => f.appointmentId),
      ).toEqual(['under-12']);
    }
  });

  it('falls back to the current window for a cancellation recorded before the stamp', () => {
    const legacy = [clientCancel('a1', 30, null)];
    expect(anaUnder(24, legacy).lifetimeLateCancels).toBe(0);
    expect(anaUnder(48, legacy).lifetimeLateCancels).toBe(1);
  });
});

describe('clientCaused', () => {
  const clientCaused = ClientStatsSystem.clientCaused;

  // The two `OTHER` rows of the legacy spec carried a note; the reason is
  // code-only now (§9 D23), so they are the same `OTHER` by either side.
  it.each<[CancellationReason, CancelledBy, boolean]>([
    ['CLIENT_CHANGED_PLANS', 'STAFF', true],
    ['CLIENT_UNWELL', 'CLIENT', true],
    ['STAFF_BARBER_ABSENCE', 'CLIENT', false],
    ['STAFF_SHOP_CLOSURE', 'STAFF', false],
    ['UNSPECIFIED', 'CLIENT', true],
    ['UNSPECIFIED', 'STAFF', false],
    ['OTHER', 'CLIENT', true],
    ['OTHER', 'STAFF', false],
    ['NO_SHOW_CONVERTED', 'STAFF', false],
  ])('%s by %s → %s', (cancellationReason, cancelledBy, expected) => {
    expect(clientCaused({ cancelledBy, cancellationReason })).toBe(expected);
  });

  it('takes a converted no-show’s side from the correction', () => {
    const converted = {
      cancelledBy: CancelledBy.Staff,
      cancellationReason: CancellationReason.NoShowConverted,
    };
    expect(clientCaused(converted, 'CLIENT')).toBe(true);
    expect(clientCaused(converted, 'SHOP')).toBe(false);
  });
});

describe('stats — bounded instants and windows', () => {
  const history = [
    solo('old', daysAgo(400), WORKED),
    solo('year', daysAgo(200), WORKED),
    solo('recent', daysAgo(30), WORKED),
    solo('ns-old', daysAgo(120), NO_SHOW),
    solo('ns', daysAgo(10), NO_SHOW),
  ];

  it('keeps lifetime counts whole and instants for the last 365 days only', () => {
    const result = stats(history);
    expect(result.lifetimeVisitsCompleted).toBe(3);
    expect(result.last365VisitsCompleted.map((f) => f.appointmentId)).toEqual([
      'year',
      'recent',
    ]);
    // A fact is the visit's start on the shop's clock.
    expect(result.last365VisitsCompleted[1]).toEqual(
      factAt('recent', daysAgo(30)),
    );
  });

  it('computes the windows at read, so time alone moves a count', () => {
    const result = stats(history);
    expect(ClientStatsSystem.statWindows(result, NOW)).toEqual({
      visitsCompleted: { lifetime: 3, last12m: 2, last90d: 1 },
      noShows: { lifetime: 2, last12m: 2, last90d: 1 },
      lateCancels: { lifetime: 0, last12m: 0, last90d: 0 },
    });
    // Half a year on, with nothing written: both windows have moved.
    expect(
      ClientStatsSystem.statWindows(result, nowAt(NOW_UTC_MS + 180 * DAY))
        .visitsCompleted,
    ).toEqual({ lifetime: 3, last12m: 1, last90d: 0 });
  });
});

describe('stats — the visits a reader names', () => {
  it('names the first, the last and the next visit', () => {
    const result = stats([
      solo('first', daysAgo(90), WORKED, { barber: 'petar' }),
      {
        id: 'last',
        startMs: daysAgo(10),
        seats: [
          { who: 'ana', outcome: WORKED, service: 'cut', barber: 'ivan' },
          { who: 'ana', outcome: WORKED, service: 'beard', barber: 'ivan' },
          { who: 'bob', outcome: WORKED, service: 'kids', barber: 'petar' },
        ],
      },
      solo('stale', daysAgo(2), { kind: 'scheduled' }),
      solo('later', NOW_UTC_MS + 20 * DAY, { kind: 'scheduled' }),
      solo(
        'next',
        NOW_UTC_MS + 5 * DAY,
        { kind: 'scheduled' },
        {
          service: 'cut',
        },
      ),
    ]);
    const first = wallOf(daysAgo(90));
    expect(result.firstVisitLocalDate).toBe(first.localDate);
    expect(result.firstVisitStartMinutes).toBe(first.minute);
    // Whom and where the client first came to — staff analytics' new clients.
    expect(result.firstVisitBarberIds).toEqual(['petar']);
    expect(result.firstVisitLocationId).not.toBeNull();
    expect(result.lastVisitAppointmentId).toBe('last');
    expect(result.lastVisitLocalDate).toBe(wallOf(daysAgo(10)).localDate);
    expect(result.lastVisitServiceIds).toEqual(['cut', 'beard']);
    expect(result.lastVisitBarberIds).toEqual(['ivan']);
    expect(result.lastVisitLegs).toHaveLength(2);
    expect(result.lastVisitLegs[1]?.durationMinutes).toBe(SEAT_MINUTES);
    // The unsettled visit two days ago is not "next"; the nearest future one is.
    expect(result.nextVisitAppointmentId).toBe('next');
    expect(result.nextVisitServiceIds).toEqual(['cut']);
  });
});

describe('stats — cadence (R34)', () => {
  it('states no rhythm below three visits', () => {
    expect(
      stats([solo('a', daysAgo(60), WORKED), solo('b', daysAgo(30), WORKED)])
        .avgCadenceDays,
    ).toBeNull();
  });

  it('is the mean gap between worked visits', () => {
    const result = stats([
      solo('a', daysAgo(90), WORKED),
      solo('b', daysAgo(60), WORKED),
      solo('c', daysAgo(20), WORKED),
    ]);
    expect(result.avgCadenceDays).toBe(35);
  });

  it('leaves out a gap the shop stretched', () => {
    const result = stats([
      solo('a', daysAgo(120), WORKED),
      solo('b', daysAgo(90), WORKED),
      solo('shop', daysAgo(60), {
        kind: 'cancelled',
        by: 'STAFF',
        reason: 'STAFF_BARBER_ABSENCE',
        leadHours: 20,
      }),
      solo('c', daysAgo(30), WORKED),
    ]);
    // 120→90 counts (30 days); 90→30 held the shop's cancellation.
    expect(result.avgCadenceDays).toBe(30);
  });

  // OR-46 (DEP-F32): the gaps are SHOP CALENDAR DAYS — `LocalDate`
  // arithmetic (flatten-spec T8), never instants. This case was "REAL
  // elapsed days" (10 + 10.0786 → 10.0); on the calendar it is 10 + 10.
  it('measures the gaps in shop calendar days — the time of day leaks into no figure', () => {
    const result = stats([
      solo('a', utcMs('2026-03-10T10:00:00+02:00'), WORKED),
      solo('b', utcMs('2026-03-20T10:00:00+02:00'), WORKED),
      solo('c', utcMs('2026-03-30T12:53:00+03:00'), WORKED),
    ]);
    expect(result.avgCadenceDays).toBe(10);
  });

  it('gives an evening-to-morning pair a whole-day mean — never the hours between', () => {
    // 20:00 → 09:00 a week later is 6 days 13 hours of real time (the old
    // reading: (6.54 + 7) / 2 → 6.8); on the shop's calendar it is 7 + 7.
    const result = stats([
      solo('a', utcMs('2026-05-04T20:00:00+03:00'), WORKED),
      solo('b', utcMs('2026-05-11T09:00:00+03:00'), WORKED),
      solo('c', utcMs('2026-05-18T09:00:00+03:00'), WORKED),
    ]);
    expect(result.avgCadenceDays).toBe(7);
  });

  it('is unchanged across the DST weekend — the same weekly rhythm as any other month', () => {
    // Sunday 2026-03-29 03:00 jumps to 04:00 in Sofia: the week over it
    // holds one hour less of real time — never a day less.
    const acrossDst = stats([
      solo('a', utcMs('2026-03-22T10:00:00+02:00'), WORKED),
      solo('b', utcMs('2026-03-29T10:00:00+03:00'), WORKED),
      solo('c', utcMs('2026-04-05T10:00:00+03:00'), WORKED),
    ]);
    const plain = stats([
      solo('a', utcMs('2026-05-03T10:00:00+03:00'), WORKED),
      solo('b', utcMs('2026-05-10T10:00:00+03:00'), WORKED),
      solo('c', utcMs('2026-05-17T10:00:00+03:00'), WORKED),
    ]);
    expect(acrossDst.avgCadenceDays).toBe(7);
    expect(acrossDst.avgCadenceDays).toBe(plain.avgCadenceDays);
  });

  it('skips a same-day pair — no gap, the streak habit’s rule', () => {
    // Morning and afternoon of one day are one gap short, not a 0-day gap:
    // the mean is the one real gap, 14 (the old reading: (0.2 + 13.8) / 2).
    const result = stats([
      solo('a', utcMs('2026-05-04T10:00:00+03:00'), WORKED),
      solo('b', utcMs('2026-05-04T15:00:00+03:00'), WORKED),
      solo('c', utcMs('2026-05-18T10:00:00+03:00'), WORKED),
    ]);
    expect(result.avgCadenceDays).toBe(14);
    // Three worked visits on one day hold no gap at all — no rhythm.
    expect(
      stats([
        solo('a', utcMs('2026-05-04T09:00:00+03:00'), WORKED),
        solo('b', utcMs('2026-05-04T12:00:00+03:00'), WORKED),
        solo('c', utcMs('2026-05-04T16:00:00+03:00'), WORKED),
      ]).avgCadenceDays,
    ).toBeNull();
  });
});

describe('stats — preferred barber and usual services', () => {
  it('names a barber asked for by name on two of the last three visits', () => {
    const result = stats([
      solo('a', daysAgo(90), WORKED, { barber: 'petar', pref: 'SPECIFIC' }),
      solo('b', daysAgo(60), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
      solo('c', daysAgo(30), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
      solo('d', daysAgo(5), WORKED, { barber: 'petar', pref: 'ANY' }),
    ]);
    expect(result.preferredBarberId).toBe('ivan');
  });

  it('reads nothing into who happened to be free, or into an unknown preference', () => {
    const result = stats([
      solo('a', daysAgo(60), WORKED, { barber: 'ivan', pref: 'ANY' }),
      solo('b', daysAgo(30), WORKED, { barber: 'ivan', pref: null }),
      solo('c', daysAgo(5), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
    ]);
    expect(result.preferredBarberId).toBeNull();
  });

  // §11.2 #6: the placement gate. A legacy import carries no placement and
  // is no evidence, whatever its seats say — but it still takes its place
  // among the last three.
  it('ignores a visit whose placement is unknown, a legacy import', () => {
    const result = stats([
      solo('a', daysAgo(90), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
      {
        ...solo('b', daysAgo(60), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
        placement: null,
      },
      {
        ...solo('c', daysAgo(30), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
        placement: null,
      },
      solo('d', daysAgo(5), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
    ]);
    // Last three: b, c (legacy) and d — one piece of evidence, not two.
    expect(result.preferredBarberId).toBeNull();
  });

  it('counts a staff placement only where the form recorded the request', () => {
    const phoned = (id: string, days: number, pref: 'SPECIFIC' | null) => ({
      ...solo(id, daysAgo(days), WORKED, { barber: 'niko', pref }),
      placement: Placement.Staff,
    });
    // The desk put her in whichever chair was free: no preference recorded.
    expect(
      stats([
        phoned('a', 60, null),
        phoned('b', 30, null),
        phoned('c', 5, null),
      ]).preferredBarberId,
    ).toBeNull();
    // The desk wrote down that she asked for Niko.
    expect(
      stats([phoned('a', 60, 'SPECIFIC'), phoned('b', 30, 'SPECIFIC')])
        .preferredBarberId,
    ).toBe('niko');
  });

  // The pre-P0 commit stored an omitted preference as `SPECIFIC`. The
  // backfill may learn from the audit trail that the desk placed these, but
  // it records that as an inference, which never reaches `placement` — so
  // the chairs that happened to be free cannot become «asks for Ivan».
  it('takes no pre-P0 phone booking as a request, whoever placed it', () => {
    const prePhone = (id: string, days: number): VisitSpec => ({
      ...solo(id, daysAgo(days), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
      placement: null,
    });
    const history = [prePhone('a', 90), prePhone('b', 60), prePhone('c', 30)];
    expect(stats(history).preferredBarberId).toBeNull();

    // Two visits the P0 commit recorded her asking for Petar: the signal
    // heals from new visits alone.
    const asked = (id: string, days: number): VisitSpec =>
      solo(id, daysAgo(days), WORKED, { barber: 'petar', pref: 'SPECIFIC' });
    expect(
      stats([...history, asked('d', 20), asked('e', 10)]).preferredBarberId,
    ).toBe('petar');
  });

  it('reads no placements at all as no evidence', () => {
    const history = [
      solo('a', daysAgo(60), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
      solo('b', daysAgo(30), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
    ];
    expect(
      ClientStatsSystem.stats(
        RECORDS.ana,
        history.map((visit) => build({ ...visit, placement: null })),
        ClientStatsPolicy.DEFAULT,
        NOW,
      ).preferredBarberId,
    ).toBeNull();
  });

  const on = (id: string, days: number, services: string[]): VisitSpec => ({
    id,
    startMs: daysAgo(days),
    seats: services.map((service) => ({
      who: 'ana' as const,
      outcome: WORKED,
      service,
    })),
  });

  it('calls a service usual when it is on three of the last five visits', () => {
    const result = stats([
      on('v0', 300, ['beard']),
      on('v0b', 280, ['beard']),
      on('v1', 150, ['cut', 'beard']),
      on('v2', 120, ['cut']),
      on('v3', 90, ['wash']),
      on('v4', 60, ['cut', 'wash']),
      on('v5', 30, ['beard']),
    ]);
    // Last five: v1..v5 — cut ×3, beard ×2, wash ×2. The older beards are out.
    expect(result.usualServiceIds).toEqual(['cut']);
  });

  it('orders usual services by visit count, then recency, then service id', () => {
    const result = stats([
      on('v1', 150, ['wash', 'beard', 'trim']),
      on('v2', 120, ['wash', 'beard', 'cut']),
      on('v3', 90, ['wash', 'beard']),
      on('v4', 60, ['wash', 'trim', 'cut']),
      on('v5', 30, ['trim', 'cut']),
    ]);
    // Wash wins with four visits. Only cut and trim share the latest visit.
    expect(result.usualServiceIds).toEqual(['wash', 'cut', 'trim', 'beard']);
  });
});

describe('pause suggestion (R25) — a suggestion, never a pause', () => {
  const three = [
    solo('n1', daysAgo(50), NO_SHOW),
    solo('n2', daysAgo(20), NO_SHOW),
    solo('n3', daysAgo(2), NO_SHOW),
  ];
  /** The stored no-show facts with the start instants the dismissal is compared with. */
  const basisOf = (
    facts: readonly VisitFact[],
    visits: readonly VisitSpec[],
  ): PauseBasisFact[] =>
    facts.map((fact) => ({
      ...fact,
      startUtcMs: instant(
        visits.find((visit) => visit.id === fact.appointmentId)?.startMs ??
          Number.NaN,
      ),
    }));

  it('raises at three no-shows inside sixty days, on the newest one', () => {
    const result = stats(three);
    expect({
      pauseSuggestedNoShows: result.pauseSuggestedNoShows,
      pauseSuggestedWindowDays: result.pauseSuggestedWindowDays,
      pauseSuggestionBasis: result.pauseSuggestionBasis,
      pauseSuggestedAtUtcMs: result.pauseSuggestedAtUtcMs,
    }).toEqual({
      pauseSuggestedNoShows: 3,
      pauseSuggestedWindowDays: 60,
      pauseSuggestionBasis: ['n1', 'n2', 'n3'],
      pauseSuggestedAtUtcMs: daysAgo(2),
    });
    expect(PauseSuggestion.isRaised(result)).toBe(true);
  });

  it('stays quiet at two, or when the third is outside the window', () => {
    const quiet = {
      pauseSuggestedNoShows: null,
      pauseSuggestedWindowDays: null,
      pauseSuggestionBasis: [],
      pauseSuggestedAtUtcMs: null,
    };
    expect(stats(three.slice(1))).toMatchObject(quiet);
    expect(
      stats([solo('n0', daysAgo(70), NO_SHOW), ...three.slice(1)]),
    ).toMatchObject(quiet);
  });

  it('is re-checked at read: the basis ages out, and «Не сега» holds until a newer no-show', () => {
    const result = stats(three);
    const basis = basisOf(result.last365NoShows, three);
    const at = ClientStatsSystem.pauseSuggestionAt;
    expect(at(basis, nowAt(NOW_UTC_MS + 15 * DAY))).toEqual(
      PauseSuggestion.NONE,
    );
    expect(
      at(basis, NOW, ClientStatsPolicy.DEFAULT, instant(daysAgo(1))),
    ).toEqual(PauseSuggestion.NONE);
    expect(
      at(basis, NOW, ClientStatsPolicy.DEFAULT, instant(daysAgo(10)))
        .pauseSuggestedNoShows,
    ).toBe(3);
  });
});

describe('money', () => {
  it('sums worked seats, never tips, no-shows or cancellations', () => {
    const result = ClientStatsSystem.money(RECORDS.ana, [
      build({
        id: 'a1',
        startMs: daysAgo(10),
        seats: [
          { who: 'ana', outcome: WORKED, price: 2500, tip: 500 },
          { who: 'bob', outcome: WORKED, price: 1800 },
        ],
      }),
      build(solo('a2', daysAgo(5), NO_SHOW, { price: 9900 })),
      build(
        solo(
          'a3',
          daysAgo(4),
          {
            kind: 'cancelled',
            by: 'CLIENT',
            reason: 'UNSPECIFIED',
            leadHours: 1,
          },
          { price: 9900 },
        ),
      ),
    ]);
    expect(result).toEqual({
      lifetimeSpendCents: 2500,
      currency: 'EUR',
    });
  });

  it('takes the person’s pro-rata share of a discount', () => {
    const result = ClientStatsSystem.money(RECORDS.ana, [
      build({
        id: 'a1',
        startMs: daysAgo(10),
        seats: [
          { who: 'ana', outcome: WORKED, price: 3000 },
          { who: 'bob', outcome: WORKED, price: 1000 },
        ],
        percentOff: 10,
      }),
    ]);
    expect(result.lifetimeSpendCents).toBe(2700);
  });

  it('converts a legacy leva price at the fixed rate', () => {
    const result = ClientStatsSystem.money(RECORDS.ana, [
      build({
        ...solo('a1', daysAgo(900), WORKED, { price: 3912 }),
        currency: Currency.BGN,
      }),
    ]);
    expect(result).toMatchObject({
      lifetimeSpendCents: 2000,
      currency: 'EUR',
    });
  });

  it('leaves out a price in a currency with no fixed rate, and a free visit', () => {
    const result = ClientStatsSystem.money(RECORDS.ana, [
      build({
        ...solo('a1', daysAgo(30), WORKED, { price: 5000 }),
        currency: Currency.USD,
      }),
      build(solo('a2', daysAgo(20), WORKED, { price: 0 })),
      build(solo('a3', daysAgo(10), WORKED, { price: 1200 })),
    ]);
    expect(result.lifetimeSpendCents).toBe(1200);
  });
});

describe('ClientStatsPolicy', () => {
  it('refuses thresholds that are not positive, or a window past the stored instants', () => {
    const result = ClientStatsPolicy.create({
      booking: BookingPolicy.DEFAULT,
      suggestPauseNoShows: 0,
      suggestPauseWindowDays: 400,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(
        result.error.map((error) => ('field' in error ? error.field : null)),
      ).toEqual(['suggestPauseNoShows', 'suggestPauseWindowDays']);
      expect(result.error[0]?.errorCode).toBe(
        SchedulingErrorCode.ClientStatsPolicyInvalid,
      );
      expect(result.error[0]?.errorCode).toBe(
        'SCHEDULING_CLIENT_STATS_POLICY_INVALID',
      );
    }
  });

  it('draws the late line exactly where the free cancellation ends', () => {
    const policy = ClientStatsPolicy.DEFAULT;
    const start = NOW_UTC_MS + 3 * DAY;
    const deadline = start - policy.booking.cancellationWindowHours * HOUR;
    expect(
      ClientStatsPolicy.isLateCancellation(
        policy,
        instant(start),
        instant(deadline),
        null,
      ),
    ).toBe(false);
    expect(
      ClientStatsPolicy.isLateCancellation(
        policy,
        instant(start),
        instant(deadline + 1),
        null,
      ),
    ).toBe(true);
  });

  it('draws a stamped line where THAT window ended, whatever the policy says now', () => {
    const start = NOW_UTC_MS + 3 * DAY;
    const deadline = start - 6 * HOUR;
    for (const today of [0, 6, 24, 168]) {
      const policy = policyWithWindow(today);
      expect(
        ClientStatsPolicy.isLateCancellation(
          policy,
          instant(start),
          instant(deadline),
          hourCount(6),
        ),
      ).toBe(false);
      expect(
        ClientStatsPolicy.isLateCancellation(
          policy,
          instant(start),
          instant(deadline + 1),
          hourCount(6),
        ),
      ).toBe(true);
    }
  });
});

// ── Properties ───────────────────────────────────────────────────────────

const REASONS = [
  'CLIENT_CHANGED_PLANS',
  'CLIENT_UNWELL',
  'STAFF_BARBER_ABSENCE',
  'STAFF_SHOP_CLOSURE',
  'NO_SHOW_CONVERTED',
  'UNSPECIFIED',
] as const;

const outcomeArb: fc.Arbitrary<OutcomeSpec> = fc.oneof(
  fc.constant<OutcomeSpec>({ kind: 'scheduled' }),
  fc.constant<OutcomeSpec>({ kind: 'worked' }),
  fc.constant<OutcomeSpec>({ kind: 'no_show' }),
  fc.record({
    kind: fc.constant('cancelled' as const),
    by: fc.constantFrom(CancelledBy.Client, CancelledBy.Staff),
    reason: fc.constantFrom(...REASONS),
    leadHours: fc.integer({ min: 0, max: 96 }),
    // Stamped under some window, or older than the stamp.
    windowHours: fc.option(fc.integer({ min: 0, max: 96 }), { nil: null }),
  }),
);

/** Every cancellation in `history` stamped: an unstamped one takes `hours`. */
function stampedWith(
  history: readonly VisitSpec[],
  hours: number,
): VisitSpec[] {
  return history.map((visit) => ({
    ...visit,
    seats: visit.seats.map((seat) =>
      seat.outcome.kind === 'cancelled' && seat.outcome.windowHours === null
        ? { ...seat, outcome: { ...seat.outcome, windowHours: hours } }
        : seat,
    ),
  }));
}

const windowArb = fc.integer({ min: 0, max: 96 });

const prefArb = fc.constantFrom<BarberPreference | null>(
  BarberPreference.Any,
  BarberPreference.Specific,
  null,
);

const seatArb: fc.Arbitrary<SeatSpec> = fc.record({
  who: fc.constantFrom<Who>('ana', 'bob', 'guest'),
  outcome: outcomeArb,
  service: fc.constantFrom('cut', 'beard', 'wash'),
  barber: fc.constantFrom('ivan', 'petar'),
  pref: prefArb,
  price: fc.integer({ min: 0, max: 6000 }),
});

const historyArb: fc.Arbitrary<VisitSpec[]> = fc
  .array(
    fc.record({
      dayOffset: fc.integer({ min: -500, max: 40 }),
      minute: fc.integer({ min: 0, max: 600 }),
      seats: fc.array(seatArb, { minLength: 1, maxLength: 3 }),
    }),
    { maxLength: 12 },
  )
  .map((rows) =>
    rows.map((row, index) => ({
      id: `appt-${index}`,
      startMs: NOW_UTC_MS + row.dayOffset * DAY + row.minute * MINUTE,
      seats: row.seats,
    })),
  );

/** A history where each visit's commit stamped it, or did not (`null`). */
const stampedHistoryArb: fc.Arbitrary<VisitSpec[]> = historyArb.chain(
  (history) =>
    fc
      .array(
        fc.constantFrom<Placement | null>(
          Placement.Self,
          Placement.Staff,
          null,
        ),
        {
          minLength: history.length,
          maxLength: history.length,
        },
      )
      .map((placements) =>
        history.map((visit, index) => ({
          ...visit,
          placement: placements.at(index) ?? null,
        })),
      ),
);

const ana = (history: readonly VisitSpec[]): ClientStats =>
  stats(history, 'ana');

/** The lifetime counts of an answer. */
const lifetimeOf = (result: ClientStats) => [
  result.lifetimeVisitsCompleted,
  result.lifetimeNoShows,
  result.lifetimeLateCancels,
  result.lifetimeClientCancels,
];

/** The bounded facts of an answer. */
const last365Of = (result: ClientStats) => [
  result.last365VisitsCompleted,
  result.last365NoShows,
  result.last365LateCancels,
];

describe('stats — properties', () => {
  it('is idempotent: the same history gives the same stats', () => {
    fc.assert(
      fc.property(historyArb, (history) => {
        expect(ana(history)).toEqual(ana(history));
      }),
    );
  });

  it('is order-independent', () => {
    fc.assert(
      fc.property(
        historyArb.chain((history) =>
          fc.tuple(
            fc.constant(history),
            fc.shuffledSubarray(history, {
              minLength: history.length,
              maxLength: history.length,
            }),
          ),
        ),
        ([history, shuffled]) => {
          expect(ana(shuffled)).toEqual(ana(history));
          expect(
            ClientStatsSystem.money(RECORDS.ana, shuffled.map(build)),
          ).toEqual(ClientStatsSystem.money(RECORDS.ana, history.map(build)));
        },
      ),
    );
  });

  it('counts a party appointment once per person, however many seats they hold', () => {
    fc.assert(
      fc.property(historyArb, (history) => {
        const workedFor = history.filter((visit) =>
          visit.seats.some(
            (seat) => seat.who === 'ana' && seat.outcome.kind === 'worked',
          ),
        ).length;
        expect(ana(history).lifetimeVisitsCompleted).toBe(workedFor);
        // Listing the same appointment twice cannot double it either.
        expect(lifetimeOf(ana([...history, ...history]))).toEqual(
          lifetimeOf(ana(history)),
        );
      }),
    );
  });

  it('a stamped cancellation keeps its verdict under ANY policy window', () => {
    fc.assert(
      fc.property(
        historyArb,
        windowArb,
        windowArb,
        windowArb,
        (history, stampHours, before, after) => {
          const stamped = stampedWith(history, stampHours);
          // The whole projection, not only the counts: nothing it holds may
          // move when the owner edits the window.
          expect(anaUnder(after, stamped)).toEqual(anaUnder(before, stamped));
        },
      ),
    );
  });

  it('judges an unstamped cancellation exactly as if the current window were stamped on it', () => {
    fc.assert(
      fc.property(historyArb, windowArb, (history, today) => {
        expect(anaUnder(today, history)).toEqual(
          anaUnder(today, stampedWith(history, today)),
        );
      }),
    );
  });

  it('never counts a shop-caused cancellation', () => {
    const shopCancelArb = fc.record({
      dayOffset: fc.integer({ min: -400, max: 30 }),
      reason: fc.constantFrom(
        CancellationReason.StaffBarberAbsence,
        CancellationReason.StaffShopClosure,
      ),
      by: fc.constantFrom(CancelledBy.Client, CancelledBy.Staff),
      leadHours: fc.integer({ min: 0, max: 96 }),
    });
    fc.assert(
      fc.property(
        historyArb,
        fc.array(shopCancelArb, { maxLength: 4 }),
        (history, shopCancels) => {
          const extra = shopCancels.map((cancel, index): VisitSpec =>
            solo(`shop-${index}`, NOW_UTC_MS + cancel.dayOffset * DAY, {
              kind: 'cancelled',
              by: cancel.by,
              reason: cancel.reason,
              leadHours: cancel.leadHours,
            }),
          );
          const before = ana(history);
          const after = ana([...history, ...extra]);
          expect(lifetimeOf(after)).toEqual(lifetimeOf(before));
          expect(last365Of(after)).toEqual(last365Of(before));
        },
      ),
    );
  });

  // The placement gate as an invariant: a visit its commit did not stamp
  // (legacy, or pre-P0 with only an inferred placement) is no evidence, so
  // whatever its seats' preferences say, nothing moves.
  it('never reads a preference off a visit its commit did not stamp', () => {
    fc.assert(
      fc.property(
        stampedHistoryArb,
        fc.array(prefArb, { minLength: 1 }),
        (history, prefs) => {
          let cursor = 0;
          const rewritten = history.map((visit) =>
            visit.placement !== null
              ? visit
              : {
                  ...visit,
                  seats: visit.seats.map((seat) => ({
                    ...seat,
                    pref: prefs.at(cursor++ % prefs.length) ?? null,
                  })),
                },
          );
          expect(ana(rewritten)).toEqual(ana(history));
        },
      ),
    );
  });

  it('names a barber only on two stamped requests among the last three visits', () => {
    fc.assert(
      fc.property(stampedHistoryArb, (history) => {
        const preferred = ana(history).preferredBarberId;
        if (preferred === null) return;
        const lastThree = history
          .filter((visit) =>
            visit.seats.some(
              (seat) => seat.who === 'ana' && seat.outcome.kind === 'worked',
            ),
          )
          .sort((a, b) => a.startMs - b.startMs || (a.id < b.id ? -1 : 1))
          .slice(-3);
        const requests = lastThree.filter(
          (visit) =>
            visit.placement !== null &&
            visit.seats.some(
              (seat) =>
                seat.who === 'ana' &&
                seat.outcome.kind === 'worked' &&
                seat.pref === 'SPECIFIC' &&
                seat.barber === preferred,
            ),
        );
        expect(requests.length).toBeGreaterThanOrEqual(2);
      }),
    );
  });

  it('never moves one person’s stats when only another person’s seats change', () => {
    fc.assert(
      fc.property(historyArb, fc.array(seatArb), (history, replacements) => {
        let cursor = 0;
        const changed = history.map((visit) => ({
          ...visit,
          seats: visit.seats.map((seat) => {
            if (seat.who !== 'bob') return seat;
            const next =
              replacements[cursor++ % Math.max(replacements.length, 1)];
            return next === undefined ? seat : { ...next, who: 'bob' as const };
          }),
        }));
        expect(ana(changed)).toEqual(ana(history));
      }),
    );
  });
});

describe('subjectVisitOf — one appointment, one person’s story', () => {
  const party = (seats: readonly SeatSpec[]): BilledAppointment<Seat> =>
    build({ id: 'appt-party', startMs: daysAgo(3), seats });

  it('is the person’s own seats, the visit’s span and their outcome', () => {
    const appointment = party([
      { who: 'ana', outcome: WORKED, service: 'fade' },
      { who: 'bob', outcome: NO_SHOW },
      { who: 'ana', outcome: WORKED, service: 'beard' },
    ]);
    const visit = ClientStatsSystem.subjectVisitOf(RECORDS.ana, appointment);
    expect(visit?.appointment).toBe(appointment);
    expect(visit?.seats.map((seat) => seat.serviceId)).toEqual([
      'fade',
      'beard',
    ]);
    expect(visit?.localDate).toBe(appointment.localDate);
    expect(visit?.startMinutes).toBe(appointment.startMinutes);
    expect(visit?.endMinutes).toBe(appointment.endMinutes);
    expect(visit?.startUtcMs).toBe(appointment.utcEpochMs);
    expect(visit?.outcome).toEqual({ subjectVisitOutcome: 'WORKED' });
  });

  // A companion's no-show says nothing about the booker, and the reverse.
  it('reads each person from their seats alone', () => {
    const appointment = party([
      { who: 'ana', outcome: WORKED },
      { who: 'bob', outcome: NO_SHOW },
    ]);
    expect(
      ClientStatsSystem.subjectVisitOf(RECORDS.bob, appointment)?.outcome,
    ).toEqual({ subjectVisitOutcome: 'NO_SHOW' });
  });

  it('keeps a visit open while any of the person’s seats is', () => {
    const appointment = party([
      { who: 'ana', outcome: { kind: 'scheduled' } },
      { who: 'ana', outcome: NO_SHOW },
    ]);
    expect(
      ClientStatsSystem.subjectVisitOf(RECORDS.ana, appointment)?.outcome
        .subjectVisitOutcome,
    ).toBe('OPEN');
  });

  it('decides a cancelled visit by the seat called off last', () => {
    const appointment = party([
      {
        who: 'ana',
        outcome: {
          kind: 'cancelled',
          by: 'CLIENT',
          reason: 'CLIENT_CHANGED_PLANS',
          leadHours: 48,
        },
      },
      {
        who: 'ana',
        outcome: {
          kind: 'cancelled',
          by: 'STAFF',
          reason: 'STAFF_SHOP_CLOSURE',
          leadHours: 2,
        },
      },
    ]);
    const outcome = ClientStatsSystem.subjectVisitOf(
      RECORDS.ana,
      appointment,
    )?.outcome;
    expect(outcome?.subjectVisitOutcome).toBe('CANCELLED');
    if (outcome?.subjectVisitOutcome === 'CANCELLED') {
      expect(outcome.decisive.cancelledBy).toBe('STAFF');
      // The decisive cancellation IS the seat that carries it.
      expect(outcome.decisive).toBe(appointment.seats[1]);
      expect(ClientStatsSystem.clientCaused(outcome.decisive)).toBe(false);
    }
  });

  it('reads a walk-in’s seats as its record’s visit — the record is the person, an account or not (OR-26)', () => {
    const walkIn = CustomerId.of('cus_0123456789abcdef0123');
    const appointment = party([
      { who: 'ana', outcome: WORKED },
      { who: 'guest', outcome: NO_SHOW },
    ]);
    const [own, stranger] = appointment.seats as readonly Seat[];
    const withWalkIn: BilledAppointment<Seat> = {
      ...appointment,
      seats: [
        own as Seat,
        {
          ...(stranger as Seat),
          ...SeatOccupant.walkIn(walkIn, SeatLabel.of('Мария')),
        } as Seat,
      ],
    };
    expect(
      ClientStatsSystem.subjectVisitOf(walkIn, withWalkIn)?.outcome,
    ).toEqual({ subjectVisitOutcome: 'NO_SHOW' });
    expect(
      ClientStatsSystem.subjectVisitOf(RECORDS.ana, withWalkIn)?.outcome,
    ).toEqual({ subjectVisitOutcome: 'WORKED' });
    // An anonymous guest is still nobody's.
    expect(ClientStatsSystem.subjectVisitOf(walkIn, appointment)).toBeNull();
  });

  it('is null for a person with no seat on the appointment', () => {
    const appointment = party([
      { who: 'bob', outcome: WORKED },
      { who: 'guest', outcome: WORKED },
    ]);
    expect(
      ClientStatsSystem.subjectVisitOf(RECORDS.ana, appointment),
    ).toBeNull();
  });

  // The statistics count through the same reading: a row can never tell
  // one story and the counts above it another.
  it('agrees with the statistics it feeds', () => {
    const visits: VisitSpec[] = [
      solo('a1', daysAgo(40), WORKED),
      solo('a2', daysAgo(20), NO_SHOW),
      {
        id: 'a3',
        startMs: daysAgo(5),
        seats: [
          { who: 'bob', outcome: NO_SHOW },
          { who: 'ana', outcome: WORKED },
        ],
      },
    ];
    const outcomes = visits
      .map(build)
      .map(
        (appointment) =>
          ClientStatsSystem.subjectVisitOf(RECORDS.ana, appointment)?.outcome
            .subjectVisitOutcome,
      );
    const counted = stats(visits);
    expect(outcomes.filter((outcome) => outcome === 'WORKED')).toHaveLength(
      counted.lifetimeVisitsCompleted,
    );
    expect(outcomes.filter((outcome) => outcome === 'NO_SHOW')).toHaveLength(
      counted.lifetimeNoShows,
    );
  });
});

/* ── The projection: client-stats-projection.spec.ts ─────────────────── */

describe('statsInputChanged — the early exit (§13 R28)', () => {
  const seat = seatFixture({ barberPreference: BarberPreference.Specific });
  const visit = (
    overrides: Parameters<typeof appointmentFixture>[0] = {},
  ): Appointment =>
    appointmentFixture({ placement: null, seats: [seat], ...overrides });
  const base = visit();
  const changed = ClientStatsSystem.statsInputChanged;

  it('ignores what no stat reads: a tip, an arrival, a contact, a revision', () => {
    expect(
      changed(
        base,
        visit({
          seats: [{ ...seat, tipCents: unwrapOk(PriceCents.of(500)) }],
          arrivedAtUtcMs: instant(base.utcEpochMs - 2 * MINUTE),
          contactName: 'Ана',
          contactPhone: E164.of('+359888000000'),
          revision: 4,
          subjectUserIds: [UserId.of('ana')],
          subjectCustomerIds: [customerOf(UserId.of('ana'))],
        }),
      ),
    ).toBe(false);
  });

  // The preferred barber counts only visits their commit stamped (§11.2 #6).
  it('wakes on a placement stamped or changed', () => {
    const placed = visit({ placement: Placement.Self });
    expect(changed(base, placed)).toBe(true);
    expect(changed(placed, visit({ placement: Placement.Staff }))).toBe(true);
    expect(changed(placed, visit({ placement: Placement.Self }))).toBe(false);
  });

  // The backfill's inference is no stat's input, so stamping it on a
  // pre-P0 row moves nobody's stats and wakes no recompute.
  it('sleeps through an inferred placement', () => {
    expect(changed(base, visit({ inferredPlacement: Placement.Staff }))).toBe(
      false,
    );
  });

  it('wakes on an outcome, a subject, a time or a price', () => {
    const changes: Seat[] = [
      {
        ...seat,
        attendanceState: AttendanceState.NoShow,
        noShowAtUtcMs: instant(1),
      } as Seat,
      { ...seat, subjectUserId: UserId.of('bob') } as Seat,
      // D29: whose client record the seat is — the projection's key.
      { ...seat, subjectCustomerId: customerOf(UserId.of('bob')) } as Seat,
      { ...seat, startMinutes: minute(seat.startMinutes + 30) },
      { ...seat, priceCents: unwrapOk(PriceCents.of(1800)) },
    ];
    for (const next of changes) {
      expect(changed(base, visit({ seats: [next] }))).toBe(true);
    }
    // The same minute on another day is another time.
    const nextDay = ZonedTimeSystem.toLocal(
      instant(base.utcEpochMs + DAY),
      FIXTURE_TIME_ZONE,
    ).localDate;
    expect(changed(base, visit({ localDate: nextDay }))).toBe(true);
  });

  it('wakes on a create and a delete', () => {
    expect(changed(null, base)).toBe(true);
    expect(changed(base, null)).toBe(true);
  });

  it('does not mistake a reordered map for a change', () => {
    const reversed = <T extends object>(value: T): T =>
      Object.fromEntries(Object.entries(value).reverse()) as T;
    const reordered: Appointment = {
      ...reversed(base),
      seats: base.seats.map((entry) => reversed(entry)),
    };
    expect(changed(base, reordered)).toBe(false);
    expect(CanonicalJsonSystem.of({ b: 1, a: { d: 2, c: 3 } })).toBe(
      CanonicalJsonSystem.of({ a: { c: 3, d: 2 }, b: 1 }),
    );
  });
});

describe('affectedSubjects', () => {
  it('is everyone on the visit before and after, once, sorted', () => {
    // The seats' subjects (guests left out) are read by the caller (R33).
    expect(
      ClientStatsSystem.affectedSubjects(['ana', 'zora'], ['ana', 'bob']),
    ).toEqual(['ana', 'bob', 'zora']);
    expect(ClientStatsSystem.affectedSubjects([], [])).toEqual([]);
  });
});

describe('dispatchSubjects — whom an appointment write sends to the projection (edge hardening D-3)', () => {
  const ana = CustomerId.of('cus_ana');
  const bob = CustomerId.of('cus_bob');
  const side = StoredDocumentSystem.appointmentSide;
  const visit = appointmentFixture({ subjectCustomerIds: [bob] });
  /** The same visit, its first seat's start no minute — refused, its mirrors intact. */
  const broken = (entity: Appointment) => ({
    ...entity,
    seats: [{ ...entity.seats[0], startMinutes: 'ten' }],
  });

  it('moves nobody for a write that changed nothing a stat reads — both sides admitted', () => {
    const arrived = {
      ...visit,
      arrivedAtUtcMs: utcMs('2026-09-28T10:01:00+03:00'),
    };
    expect(
      ClientStatsSystem.dispatchSubjects(side(visit), side(arrived)),
    ).toEqual({ ok: true, value: [] });
  });

  it('moves everybody before AND after a write that moved stats, a create and a delete included', () => {
    const after = {
      ...visit,
      subjectCustomerIds: [ana],
      localDate: localDate('2026-09-29'),
    };
    expect(
      ClientStatsSystem.dispatchSubjects(side(visit), side(after)),
    ).toEqual({ ok: true, value: [ana, bob] });
    expect(ClientStatsSystem.dispatchSubjects(side(null), side(visit))).toEqual(
      { ok: true, value: [bob] },
    );
    expect(ClientStatsSystem.dispatchSubjects(side(visit), side(null))).toEqual(
      { ok: true, value: [bob] },
    );
  });

  it('skips the change test beside a REFUSED side — it cannot be compared — and re-projects everybody named', () => {
    expect(
      ClientStatsSystem.dispatchSubjects(side(broken(visit)), side(visit)),
    ).toEqual({ ok: true, value: [bob] });
    expect(
      ClientStatsSystem.dispatchSubjects(
        side(broken(visit)),
        side({ ...visit, subjectCustomerIds: [ana] }),
      ),
    ).toEqual({ ok: true, value: [ana, bob] });
  });

  it('reads a legacy admitted side with no subject mirror as nobody — never a TypeError', () => {
    const legacy = {
      ...visit,
      subjectCustomerIds: null,
      localDate: localDate('2026-09-29'),
    };
    expect(
      ClientStatsSystem.dispatchSubjects(side(visit), side(legacy)),
    ).toEqual({ ok: true, value: [bob] });
  });

  it('answers the first refusal only when nobody is named', () => {
    const nobody = { ...visit, subjectCustomerIds: 'nope' };
    const answer = ClientStatsSystem.dispatchSubjects(side(nobody), side(null));
    expect(answer).toEqual({
      ok: false,
      error: {
        errorCode: RepositoryErrorCode.Malformed,
        path: `appointments/${visit.id}`,
        reason: 'subjectCustomerIds',
      },
    });
  });

  it('is pure: same sides → same answer, the sides untouched', () => {
    const before = deepFreeze(broken(visit));
    const after = deepFreeze({ ...visit, subjectCustomerIds: [ana] });
    expect(
      ClientStatsSystem.dispatchSubjects(side(before), side(after)),
    ).toEqual(ClientStatsSystem.dispatchSubjects(side(before), side(after)));
    expect(after.subjectCustomerIds).toEqual([ana]);
  });
});

describe('projectionClock', () => {
  it('never runs behind the stored answer', () => {
    expect(
      ClientStatsSystem.projectionClock(
        utcMs('2026-09-25T09:00:00.000Z'),
        utcMs('2026-09-25T10:00:00.000Z'),
      ),
    ).toBe(utcMs('2026-09-25T10:00:00.000Z'));
    expect(ClientStatsSystem.projectionClock(instant(5), null)).toBe(5);
    // A corrupt stored time (a zero-mapper read of broken bytes) is no bound.
    expect(
      ClientStatsSystem.projectionClock(instant(5), Number.NaN as UtcEpochMs),
    ).toBe(5);
  });
});

describe('planWrite (planClientStatsWrite) — the revision guard', () => {
  const NOW_W = utcMs('2026-09-25T10:00:00.000Z');
  const ANA = customerOf(UserId.of('ana'));
  const PATHS = {
    stats: ['clientStats', ANA],
    money: ['clientStats', ANA, 'restricted', 'money'],
  } as const;
  const content: ClientStats = {
    ...ClientStats.empty(),
    lifetimeVisitsCompleted: 1,
  };
  const money: ClientMoneyStats = {
    lifetimeSpendCents: unwrapOk(PriceCents.of(2500)),
    currency: Currency.EUR,
  };
  const meta = (version: number): ClientStatsMeta => ({
    version,
    updatedAtUtcMs: instant(NOW_W - 1000),
  });
  const stored = (
    version: number,
    moneyVersion = version,
  ): StoredClientStats => ({
    statsPresent: true,
    moneyPresent: true,
    stats: { ...content, ...meta(version) },
    money: { ...money, ...meta(moneyVersion) },
    statsVersion: version,
    moneyVersion,
  });
  const NOTHING: StoredClientStats = {
    statsPresent: false,
    moneyPresent: false,
    stats: null,
    money: null,
    statsVersion: null,
    moneyVersion: null,
  };
  const input = (
    overrides: Partial<ClientStatsWriteInput> = {},
  ): ClientStatsWriteInput => ({
    customerId: ANA,
    stored: NOTHING,
    stats: content,
    money,
    hasHistory: true,
    nowUtcMs: NOW_W,
    stamp: null,
    restamp: false,
    ...overrides,
  });
  const plan = (overrides: Partial<ClientStatsWriteInput> = {}) =>
    ClientStatsSystem.planWrite(input(overrides), PATHS);
  const bodyOf = (op: WriteOp | undefined) =>
    op !== undefined && op.writeAction === WriteAction.Set ? op.body : null;

  it('writes nothing for a person with no history and nothing stored', () => {
    expect(plan({ hasHistory: false })).toEqual({
      statsWriteDecision: 'UNCHANGED',
      writes: [],
    });
  });

  it('writes both documents at version 1 the first time', () => {
    const first = plan();
    expect(first.statsWriteDecision).toBe('WRITE');
    if (first.statsWriteDecision !== 'WRITE') return;
    expect(first.version).toBe(1);
    const [stats, spend] = first.writes;
    expect(stats?.path).toEqual(PATHS.stats);
    expect(spend?.path).toEqual(PATHS.money);
    expect(bodyOf(stats)?.['version']).toBe(1);
    expect(bodyOf(spend)?.['version']).toBe(1);
    expect(bodyOf(stats)?.['updatedAtUtcMs']).toBe(NOW_W);
    // Whose pair it is, in both bodies — the client record (D29).
    expect(bodyOf(stats)?.['customerId']).toBe(ANA);
    expect(bodyOf(spend)?.['customerId']).toBe(ANA);
    expect(bodyOf(stats)).not.toHaveProperty('lifetimeSpendCents');
    // Every 1-to-1 field at the document root (Law 6).
    expect(bodyOf(stats)?.['lifetimeVisitsCompleted']).toBe(1);
    expect(bodyOf(stats)?.['policyPassGeneration']).toBeNull();
  });

  it('leaves an unchanged answer alone — a redelivery bumps nothing', () => {
    expect(plan({ stored: stored(4) })).toEqual({
      statsWriteDecision: 'UNCHANGED',
      writes: [],
    });
  });

  it('bumps both documents when only the spend moved', () => {
    const next = plan({
      stored: stored(4),
      money: { ...money, lifetimeSpendCents: unwrapOk(PriceCents.of(3000)) },
    });
    expect(next.statsWriteDecision === 'WRITE' && next.version).toBe(5);
  });

  it('rewrites a pair whose versions disagree', () => {
    const next = plan({ stored: stored(4, 3) });
    expect(next.statsWriteDecision === 'WRITE' && next.version).toBe(5);
  });

  it('empties the stats of somebody who left every visit, rather than keeping stale numbers', () => {
    const next = plan({
      stored: stored(4),
      stats: { ...content, lifetimeVisitsCompleted: 0 },
      money: { ...money, lifetimeSpendCents: PriceCents.ZERO },
      hasHistory: false,
    });
    expect(next.statsWriteDecision === 'WRITE' && next.version).toBe(5);
  });

  it('never goes backwards past a stored version it could not parse', () => {
    const broken: StoredClientStats = {
      ...NOTHING,
      statsPresent: true,
      statsVersion: 9,
    };
    const next = plan({ stored: broken });
    expect(next.statsWriteDecision === 'WRITE' && next.version).toBe(10);
  });

  it('carries the pass stamp on a write, and moves it alone on an unchanged answer', () => {
    const changedAt = PreciseInstant.of(1_790_000_000, 0);
    if (changedAt === null) throw new Error('a broken fixture instant');
    const pass = { generation: 'evt-a', changedAt };
    const written = plan({ stamp: pass, restamp: true });
    expect(bodyOf(written.writes[0])).toMatchObject({
      policyPassGeneration: 'evt-a',
      policyPassChangedAtSeconds: 1_790_000_000,
      policyPassChangedAtNanos: 0,
    });
    const moved = plan({ stored: stored(4), stamp: pass, restamp: true });
    expect(moved).toEqual({
      statsWriteDecision: 'UNCHANGED',
      writes: [WriteOp.update(PATHS.stats, PolicyPassStamp.of(pass))],
    });
    // The stamp's root fields alone — never a nested `policyPass` (Law 5).
    expect(moved.writes[0]).toMatchObject({
      writeAction: WriteAction.Update,
      fields: {
        policyPassGeneration: 'evt-a',
        policyPassChangedAtSeconds: 1_790_000_000,
        policyPassChangedAtNanos: 0,
      },
    });
  });

  it('judges two answers by their content alone — the bookkeeping and the stamp aside (sampleDiff)', () => {
    const fresh = { stats: content, money };
    const storedPair = {
      stats: {
        ...content,
        ...meta(7),
        id: ANA,
        ...PolicyPassStamp.NONE,
      },
      money: { ...money, ...meta(7) },
    };
    expect(ClientStatsSystem.sameAnswer(storedPair, fresh)).toBe(true);
    expect(
      ClientStatsSystem.sameAnswer(storedPair, {
        ...fresh,
        stats: { ...content, avgCadenceDays: 28 },
      }),
    ).toBe(false);
    expect(
      ClientStatsSystem.sameAnswer(storedPair, {
        ...fresh,
        money: { ...money, lifetimeSpendCents: unwrapOk(PriceCents.of(1)) },
      }),
    ).toBe(false);
  });

  it('converges: what it writes, read back, is unchanged', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 10_000 }),
        fc.option(fc.integer({ min: 0, max: 50 }), { nil: null }),
        (visits, spend, storedVersion) => {
          const fresh = {
            stats: { ...content, lifetimeVisitsCompleted: visits },
            money: {
              ...money,
              lifetimeSpendCents: unwrapOk(PriceCents.of(spend)),
            },
          };
          const before =
            storedVersion === null ? NOTHING : stored(storedVersion);
          const first = plan({ ...fresh, stored: before });
          if (first.statsWriteDecision !== 'WRITE') return;
          const after: StoredClientStats = {
            statsPresent: true,
            moneyPresent: true,
            stats: bodyOf(first.writes[0]) as ClientStats & ClientStatsMeta,
            money: bodyOf(first.writes[1]) as ClientMoneyStats &
              ClientStatsMeta,
            statsVersion: first.version,
            moneyVersion: first.version,
          };
          expect(plan({ ...fresh, stored: after }).statsWriteDecision).toBe(
            'UNCHANGED',
          );
        },
      ),
    );
  });
});

describe('purity', () => {
  it('is pure: same input → same output, inputs untouched', () => {
    const history = deepFreeze([
      build(
        solo('a1', daysAgo(40), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
      ),
      build(
        solo('a2', daysAgo(20), WORKED, { barber: 'ivan', pref: 'SPECIFIC' }),
      ),
      build(solo('a3', daysAgo(10), NO_SHOW)),
      build({
        id: 'a4',
        startMs: daysAgo(5),
        seats: [
          { who: 'ana', outcome: WORKED, price: 3000 },
          { who: 'bob', outcome: WORKED, price: 1000 },
        ],
        percentOff: 10,
      }),
    ]);
    const policy = deepFreeze(policyWithWindow(12));
    const now = deepFreeze(NOW);
    const compute = () => ({
      stats: ClientStatsSystem.stats(RECORDS.ana, history, policy, now),
      money: ClientStatsSystem.money(RECORDS.ana, history),
    });
    const once = compute();
    const twice = compute();
    expect(twice).toEqual(once);
    expect(once.stats.preferredBarberId).toBe('ivan');
    expect(ClientStatsSystem.statWindows(deepFreeze(once.stats), now)).toEqual(
      ClientStatsSystem.statWindows(once.stats, now),
    );
    const entity = deepFreeze(appointmentFixture());
    expect(ClientStatsSystem.statsInputOf(entity)).toEqual(
      ClientStatsSystem.statsInputOf(entity),
    );
  });
});

/*
 * Law 10.2 — the decisions the client card's presenters made, ported as
 * values and tags (`history.presenter.ts` `cadenceWeeks`/`historyFacts`,
 * `visits-page.presenter.ts` `headOf`, `glance.presenter.ts`
 * `heroLine`/`overviewCapsulesVm`, `records.presenter.ts` `endOfDay`). The
 * words stay with the presenters' specs; each case below re-states one of
 * theirs on the same numbers. The fixture day is the cards' 2026-09-28 (09:00 in Sofia).
 */

/** A stored record: nothing on it but what a case names. */
const recordWith = (fields: Partial<ClientStats>): ClientStats => ({
  ...ClientStats.empty(),
  ...fields,
});

/** A visit fact on the shop's wall clock. */
const factOn = (id: string, day: string, minuteOfDay: number): VisitFact => ({
  appointmentId: AppointmentId.of(id),
  localDate: localDate(day),
  startMinutes: minute(minuteOfDay),
  startUtcMs: unwrapOk(
    ZonedTimeSystem.toUtc(
      localDate(day),
      minute(minuteOfDay),
      FIXTURE_TIME_ZONE,
    ),
  ),
});

describe('ClientStatsSystem.cadenceWeeks — the ONE home of max(1, round(days / 7))', () => {
  it('rounds to whole weeks, one at the least (glance «words the cadence in whole weeks»)', () => {
    expect(ClientStatsSystem.cadenceWeeks(1)).toBe(1);
    expect(ClientStatsSystem.cadenceWeeks(3)).toBe(1);
    expect(ClientStatsSystem.cadenceWeeks(4)).toBe(1);
    expect(ClientStatsSystem.cadenceWeeks(7)).toBe(1);
    expect(ClientStatsSystem.cadenceWeeks(10)).toBe(1);
    expect(ClientStatsSystem.cadenceWeeks(11)).toBe(2);
    expect(ClientStatsSystem.cadenceWeeks(39.2)).toBe(6);
  });

  it('never says nought weeks, even for nought days', () => {
    expect(ClientStatsSystem.cadenceWeeks(0)).toBe(1);
  });
});

describe('ClientStatsSystem.historyNote — FIRST_VISIT › CLEAN › NONE', () => {
  const clean = recordWith({ lifetimeVisitsCompleted: 24 });

  it('dictionary values are the SCREAMING tags', () => {
    expect(HistoryNote).toEqual({
      FirstVisit: 'FIRST_VISIT',
      Clean: 'CLEAN',
      None: 'NONE',
    });
  });

  it('calls a record with neither a no-show nor a client cancellation clean', () => {
    expect(ClientStatsSystem.historyNote(clean)).toBe(HistoryNote.Clean);
  });

  it('counts the client’s cancellations only: a shop’s late cancel keeps it clean', () => {
    expect(
      ClientStatsSystem.historyNote(
        recordWith({ ...clean, lifetimeLateCancels: 1 }),
      ),
    ).toBe(HistoryNote.Clean);
    expect(
      ClientStatsSystem.historyNote({ ...clean, lifetimeClientCancels: 1 }),
    ).toBe(HistoryNote.None);
  });

  it('says nothing over a no-show', () => {
    expect(
      ClientStatsSystem.historyNote({ ...clean, lifetimeNoShows: 1 }),
    ).toBe(HistoryNote.None);
  });

  it('is a first visit before any worked one — no stats count as none, a no-show or not', () => {
    expect(ClientStatsSystem.historyNote(null)).toBe(HistoryNote.FirstVisit);
    expect(
      ClientStatsSystem.historyNote(
        recordWith({ lifetimeVisitsCompleted: 0, lifetimeNoShows: 1 }),
      ),
    ).toBe(HistoryNote.FirstVisit);
  });

  it('keeps its own first-visit reading: a counted history with no first day is no first visit (R-8)', () => {
    expect(
      ClientStatsSystem.historyNote(
        recordWith({ ...clean, firstVisitLocalDate: null }),
      ),
    ).toBe(HistoryNote.Clean);
  });
});

describe('ClientStatsSystem.tenureOf — FIRST_VISIT › SINCE › SINCE_CADENCE', () => {
  const since = localDate('2025-03-06');
  const georgi = recordWith({
    lifetimeVisitsCompleted: 24,
    firstVisitLocalDate: since,
    avgCadenceDays: 28,
  });

  it('dictionary values are the SCREAMING tags', () => {
    expect(TenureState).toEqual({
      FirstVisit: 'FIRST_VISIT',
      Since: 'SINCE',
      SinceCadence: 'SINCE_CADENCE',
    });
  });

  it('says the first day and the interval in whole weeks', () => {
    expect(ClientStatsSystem.tenureOf(georgi)).toEqual({
      tenureState: TenureState.SinceCadence,
      since,
      cadenceWeeks: 4,
    });
    expect(
      ClientStatsSystem.tenureOf({ ...georgi, avgCadenceDays: 39.2 })
        .cadenceWeeks,
    ).toBe(6);
    expect(
      ClientStatsSystem.tenureOf({ ...georgi, avgCadenceDays: 3 }).cadenceWeeks,
    ).toBe(1);
  });

  it('says the first day alone before a cadence is known (R34)', () => {
    expect(
      ClientStatsSystem.tenureOf({ ...georgi, avgCadenceDays: null }),
    ).toEqual({ tenureState: TenureState.Since, since, cadenceWeeks: null });
  });

  it('is a first visit with no stats, no worked visit, or no first day on record', () => {
    const first = {
      tenureState: TenureState.FirstVisit,
      since: null,
      cadenceWeeks: null,
    };
    expect(ClientStatsSystem.tenureOf(null)).toEqual(first);
    expect(
      ClientStatsSystem.tenureOf({ ...georgi, lifetimeVisitsCompleted: 0 }),
    ).toEqual(first);
    expect(
      ClientStatsSystem.tenureOf({ ...georgi, firstVisitLocalDate: null }),
    ).toEqual(first);
  });
});

describe('ClientStatsSystem.statWindowsOnDay — a whole shop day', () => {
  const today = FIXTURE_TODAY; // 2026-09-28

  it('reads the windows at 23:59: a visit later today is inside, unlike at 09:00', () => {
    const stats = recordWith({
      lifetimeVisitsCompleted: 1,
      last365VisitsCompleted: [factOn('tonight', '2026-09-28', 20 * 60)],
    });
    expect(
      ClientStatsSystem.statWindowsOnDay(stats, today).visitsCompleted,
    ).toEqual({ lifetime: 1, last12m: 1, last90d: 1 });
    expect(
      ClientStatsSystem.statWindows(stats, FIXTURE_NOW).visitsCompleted,
    ).toEqual({ lifetime: 1, last12m: 0, last90d: 0 });
  });

  it('opens the twelve months after the same day a year back (records «the twelve months at the shop’s today»)', () => {
    const stats = recordWith({
      lifetimeVisitsCompleted: 3,
      last365VisitsCompleted: [
        factOn('edge-out', '2025-09-28', 1439),
        factOn('edge-in', '2025-09-29', 0),
        factOn('today', '2026-09-28', 540),
      ],
    });
    expect(
      ClientStatsSystem.statWindowsOnDay(stats, today).visitsCompleted.last12m,
    ).toBe(2);
    // Three months on, the same document: the autumn of 2025 has left.
    expect(
      ClientStatsSystem.statWindowsOnDay(stats, localDate('2026-12-28'))
        .visitsCompleted.last12m,
    ).toBe(1);
    // A year on, nothing of it is inside.
    expect(
      ClientStatsSystem.statWindowsOnDay(stats, localDate('2027-09-29'))
        .visitsCompleted.last12m,
    ).toBe(0);
  });

  it('agrees with statWindows read at the day’s 23:59 in the shop’s zone (DEP-3: no gap at 23:xx)', () => {
    const stats = recordWith({
      lifetimeVisitsCompleted: 2,
      lifetimeNoShows: 1,
      last365VisitsCompleted: [
        factOn('a', '2025-12-01', 600),
        factOn('b', '2026-09-28', 1200),
      ],
      last365NoShows: [factOn('n', '2026-07-15', 660)],
    });
    const endOfDay = ZonedTimeSystem.shopNow(
      unwrapOk(ZonedTimeSystem.toUtc(today, minute(1439), FIXTURE_TIME_ZONE)),
      FIXTURE_TIME_ZONE,
    );
    expect(ClientStatsSystem.statWindowsOnDay(stats, today)).toEqual(
      ClientStatsSystem.statWindows(stats, endOfDay),
    );
  });
});

describe('ClientStatsSystem.noShowWarning — from two in the last 90 days', () => {
  const noShowsOn = (...days: string[]) =>
    ClientStatsSystem.statWindows(
      recordWith({
        lifetimeNoShows: days.length,
        last365NoShows: days.map((day, i) => factOn(`ns-${i}`, day, 600)),
      }),
      FIXTURE_NOW,
    );

  it('warns of two no-shows inside the 90 days', () => {
    expect(ClientStatsSystem.NO_SHOW_WARNING_AT).toBe(2);
    expect(
      ClientStatsSystem.noShowWarning(noShowsOn('2026-08-01', '2026-09-10')),
    ).toBe(2);
  });

  it('stays silent under two, for no-shows older than 90 days, and for a record with none', () => {
    expect(ClientStatsSystem.noShowWarning(noShowsOn('2026-09-10'))).toBeNull();
    expect(
      ClientStatsSystem.noShowWarning(noShowsOn('2026-03-01', '2026-09-10')),
    ).toBeNull();
    expect(
      ClientStatsSystem.noShowWarning(
        ClientStatsSystem.statWindows(ClientStats.empty(), FIXTURE_NOW),
      ),
    ).toBeNull();
  });
});

describe('Law 10.2 decisions — purity', () => {
  it('is pure: same input → same output, inputs untouched', () => {
    const stats = deepFreeze(
      recordWith({
        lifetimeVisitsCompleted: 3,
        lifetimeNoShows: 2,
        firstVisitLocalDate: localDate('2025-03-06'),
        avgCadenceDays: 28,
        last365VisitsCompleted: [factOn('a', '2026-09-01', 600)],
        last365NoShows: [
          factOn('n1', '2026-08-01', 600),
          factOn('n2', '2026-09-10', 600),
        ],
      }),
    );
    const today = deepFreeze(FIXTURE_TODAY);
    const run = () => ({
      weeks: ClientStatsSystem.cadenceWeeks(39.2),
      note: ClientStatsSystem.historyNote(stats),
      tenure: ClientStatsSystem.tenureOf(stats),
      windows: ClientStatsSystem.statWindowsOnDay(stats, today),
      warning: ClientStatsSystem.noShowWarning(
        deepFreeze(ClientStatsSystem.statWindows(stats, FIXTURE_NOW)),
      ),
    });
    const once = run();
    expect(run()).toEqual(once);
    expect(once.warning).toBe(2);
    expect(stats.last365NoShows).toHaveLength(2);
  });
});

describe('ClientStatsSystem.billedHistory — the visits that count toward spend (pass C, P-26)', () => {
  const billed = (
    id: string,
    seats: readonly Seat[],
    discounts: readonly AppliedDiscount[] = [],
  ) => appointmentFixture({ id: AppointmentId.of(id), seats, discounts });
  const eurSeat = (seatId: string, priceCents: number): Seat =>
    seatFixture({
      seatId: SeatId.of(seatId),
      terms: Seat.termsOf(
        termsFixture(priceCents, 30),
        termsFixture(priceCents, 30),
      ),
    });
  const levaSeat = (seatId: string): Seat => {
    const leva = termsFixture(5000, 30, 0, 0, Currency.BGN);
    return seatFixture({
      seatId: SeatId.of(seatId),
      terms: Seat.termsOf(leva, leva),
    });
  };
  const twentyOff: AppliedDiscount = {
    discountId: AppliedDiscountId.of('grant:grant-1'),
    discountSource: DiscountSource.Grant,
    label: 'Рожден ден',
    discountGrantId: CouponGrantId.of('grant-1'),
    appliedAtUtcMs: instant(NOW_UTC_MS),
    combinability: Combinability.Stackable,
    ...unwrapOk(CouponValue.percentOff(20)),
  };

  it('bills each visit as BillingSystem does — the seats, less the discounts, in their currency', () => {
    const plain = billed('a1', [eurSeat('s1', 2000), eurSeat('s2', 800)]);
    const discounted = billed(
      'a2',
      [eurSeat('s1', 2000), eurSeat('s2', 800)],
      [twentyOff],
    );
    const [first, second] = ClientStatsSystem.billedHistory([
      plain,
      discounted,
    ]);
    expect(first).toEqual({
      ...plain,
      bill: { subtotalCents: 2800, totalCents: 2800, currency: Currency.EUR },
    });
    expect(second?.bill).toEqual({
      subtotalCents: 2800,
      totalCents: 2240,
      currency: Currency.EUR,
    });
  });

  it('leaves out a visit with no bill — no seats, or mixed currencies — never guessed at, the rest in order', () => {
    const empty = billed('a1', []);
    const mixed = billed('a2', [eurSeat('s1', 2000), levaSeat('s2')]);
    const leva = billed('a3', [levaSeat('s1')]);
    const kept = billed('a4', [eurSeat('s1', 1500)]);
    expect(
      ClientStatsSystem.billedHistory([empty, mixed, leva, kept]).map(
        (visit) => [visit.id, visit.bill],
      ),
    ).toEqual([
      ['a3', { subtotalCents: 5000, totalCents: 5000, currency: Currency.BGN }],
      ['a4', { subtotalCents: 1500, totalCents: 1500, currency: Currency.EUR }],
    ]);
    expect(ClientStatsSystem.billedHistory([])).toEqual([]);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const history = deepFreeze([
      billed('a1', [eurSeat('s1', 2000)], [twentyOff]),
      billed('a2', []),
    ]);
    const once = ClientStatsSystem.billedHistory(history);
    expect(ClientStatsSystem.billedHistory(history)).toEqual(once);
    expect(history[0]).not.toHaveProperty('bill');
  });
});

describe('ClientStatsSystem.previousVisit — what «Ново» is measured from (pass C, K-3)', () => {
  const TODAY_VISIT = AppointmentId.of('today');

  it('is the latest bounded worked visit other than the one on screen', () => {
    const stats = recordWith({
      last365VisitsCompleted: [
        factOn('older', '2026-08-01', 600),
        factOn('today', '2026-09-28', 600),
        factOn('before', '2026-09-14', 660),
      ],
    });
    expect(ClientStatsSystem.previousVisit(stats, TODAY_VISIT)).toBe(
      factOn('before', '2026-09-14', 660).startUtcMs,
    );
    // With no visit on screen, every worked visit counts.
    expect(ClientStatsSystem.previousVisit(stats, null)).toBe(
      factOn('today', '2026-09-28', 600).startUtcMs,
    );
  });

  it('orders by the stored instant, never by the wall clock', () => {
    // Instants that run against the wall clock (a fall-back hour, two shops).
    const wallLater = instant(NOW_UTC_MS - 900 * MINUTE);
    const wallEarlier = instant(NOW_UTC_MS - 600 * MINUTE);
    const stats = recordWith({
      last365VisitsCompleted: [
        { ...factOn('wall-later', '2026-09-14', 900), startUtcMs: wallLater },
        {
          ...factOn('wall-earlier', '2026-09-14', 600),
          startUtcMs: wallEarlier,
        },
      ],
    });
    expect(ClientStatsSystem.previousVisit(stats, null)).toBe(wallEarlier);
  });

  it('falls back to the stored last visit when no bounded visit is left — only another one', () => {
    const lastVisitUtcMs = factOn('long-ago', '2025-01-10', 540).startUtcMs;
    const lastVisit = {
      lastVisitAppointmentId: AppointmentId.of('long-ago'),
      lastVisitLocalDate: localDate('2025-01-10'),
      lastVisitStartMinutes: minute(540),
      lastVisitUtcMs,
    };
    expect(
      ClientStatsSystem.previousVisit(
        recordWith({
          ...lastVisit,
          last365VisitsCompleted: [factOn('today', '2026-09-28', 600)],
        }),
        TODAY_VISIT,
      ),
    ).toBe(lastVisitUtcMs);
    // The stored last visit IS the one on screen: nothing before it.
    expect(
      ClientStatsSystem.previousVisit(
        recordWith({ ...lastVisit, lastVisitAppointmentId: TODAY_VISIT }),
        TODAY_VISIT,
      ),
    ).toBeNull();
    expect(
      ClientStatsSystem.previousVisit(ClientStats.empty(), TODAY_VISIT),
    ).toBeNull();
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const stats = deepFreeze(
      recordWith({
        last365VisitsCompleted: [
          factOn('a', '2026-09-01', 600),
          factOn('b', '2026-09-10', 600),
        ],
      }),
    );
    const once = ClientStatsSystem.previousVisit(stats, AppointmentId.of('b'));
    expect(ClientStatsSystem.previousVisit(stats, AppointmentId.of('b'))).toBe(
      once,
    );
    expect(once).toBe(factOn('a', '2026-09-01', 600).startUtcMs);
    expect(stats.last365VisitsCompleted).toHaveLength(2);
  });
});
