import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_DEFINITION_VERSION,
  AnalyticsComparison,
  AnalyticsPeriod,
  AnalyticsSpan,
  DayFigures,
  GoalPaceTag,
} from '@creativo/domains/analytics/components';
import {
  BookingPolicy,
  Seat,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import { ClientStatsPolicy } from '@creativo/domains/customers/components';
import { StaffAnalyticsSystem } from '@creativo/domains/analytics/systems';
import { FlagName } from '@creativo/domains/contracts/components';
import { Role } from '@creativo/domains/identity/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import { AccessErrorCode } from '@creativo/domains/identity/errors';
import { AnalyticsErrorCode } from '@creativo/domains/analytics/errors';
import {
  RepositoryError,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  BarberAnalyticsDay,
  StoredAnalyticsGoal,
} from '@creativo/domains/analytics/entities';
import {
  AnalyticsGoalKey,
  AppointmentId,
  BarberAnalyticsDayId,
  BarberId,
  Currency,
  CustomerId,
  LocalDate,
  MinuteCount,
  MonthKey,
  PriceCents,
  Result,
  ScheduleExceptionId,
  SeatId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  localDate,
  memoryClockPorts,
  memoryFlagsPorts,
  minute,
  recordingTelemetry,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  appointmentFixture,
  barberScheduleFixture,
  locationFixture,
  scheduleExceptionFixture,
  seatFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import {
  blockedUserFixture,
  memoryProfileLoadPorts,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  memoryAnalyticsDayPorts,
  memoryAnalyticsGoalPorts,
  memoryAnalyticsReadPorts,
} from '@creativo/domains/analytics/testing';
import { memoryDefaultLocationPorts } from '@creativo/domains/catalog/testing';
import {
  memoryShopDayReadPorts,
  memoryStaffPermissionsPorts,
} from '@creativo/domains/scheduling/testing';
import {
  type StaffAnalyticsCommand,
  type StaffAnalyticsPorts,
  staffAnalytics,
} from './staff-analytics.pipeline';

/* The clock: Monday 28 September 2026, 09:00 in Sofia (FIXTURE_NOW). The
 * period: September 2026 — the 1st to the 30th, running; the previous one
 * August. Two barbers, Ivan and Niko, both rostered Mon–Fri 09:00–18:00 at
 * the one shop. The 1st to the 26th are PAST (two days back), the 27th to
 * the 30th live. */

const IVAN = FIXTURE_IDS.barber;
const NIKO = BarberId.of('b-niko');
const SEPTEMBER = localDate('2026-09-01');
const stamp = FIXTURE_NOW_UTC_MS;
const STORED = [FlagName.AnalyticsStoredDays] as const;
const m = (raw: number): MinuteCount => raw as MinuteCount;
const cents = (raw: number): PriceCents => raw as PriceCents;

const ADMIN = registeredUserFixture({
  id: UserId.of('u-admin'),
  roles: [Role.Admin],
});
const ADMIN_BARBER = registeredUserFixture({
  id: UserId.of('u-owner'),
  roles: [Role.Admin, Role.Barber],
  linkedBarberId: NIKO,
});
const IVAN_USER = registeredUserFixture({
  id: UserId.of('u-ivan'),
  roles: [Role.Barber],
  linkedBarberId: IVAN,
});
const UNLINKED = registeredUserFixture({
  id: UserId.of('u-new-barber'),
  roles: [Role.Barber],
});
const BLOCKED = blockedUserFixture({
  id: UserId.of('u-blocked'),
  roles: [Role.Barber],
  linkedBarberId: IVAN,
});
const RECEPTIONIST = registeredUserFixture({
  id: UserId.of('u-desk'),
  roles: [Role.Receptionist],
});
const SYSADMIN = registeredUserFixture({
  id: UserId.of('u-support'),
  roles: [Role.Sysadmin],
});
const USERS = [
  ADMIN,
  ADMIN_BARBER,
  IVAN_USER,
  UNLINKED,
  BLOCKED,
  RECEPTIONIST,
  SYSADMIN,
];

let seatSeq = 0;
function workedSeat(barberId: BarberId, priceCents: number, hour = 10): Seat {
  return seatFixture({
    seatId: SeatId.of(`s-${++seatSeq}`),
    barberId,
    startMinutes: minute(hour * 60),
    terms: Seat.termsOf(termsFixture(priceCents, 30, 0, 0), null),
    outcome: SeatOutcome.worked(stamp),
  });
}

/** A visit on `day` with its seats, its barber list and busy keys derived from them. */
function visitOn(
  id: string,
  day: LocalDate,
  seats: readonly Seat[],
  extra: Partial<Appointment> = {},
): Appointment {
  const barbers = [...new Set(seats.map((seat) => seat.barberId))];
  const first = seats[0] as Seat;
  return appointmentFixture({
    id: AppointmentId.of(id),
    localDate: day,
    startMinutes: first.startMinutes,
    endMinutes: Seat.endMinutes(first),
    utcEpochMs: unwrapOk(
      ZonedTimeSystem.toUtc(day, first.startMinutes, FIXTURE_TIME_ZONE),
    ),
    seats,
    barberIds: barbers,
    busyKeys: barbers.map((barber) => BusyKey.of(barber, day)),
    ...extra,
  });
}

/** Ivan alone on Monday the 14th, 20,00 €. */
const SOLO = visitOn('v-solo', localDate('2026-09-14'), [
  workedSeat(IVAN, 2000),
]);
/** A party of two on Tuesday the 15th: Ivan 25,00 €, Niko 30,00 € — one visit, two barbers' keys. */
const PARTY = visitOn('v-party', localDate('2026-09-15'), [
  workedSeat(IVAN, 2500, 11),
  workedSeat(NIKO, 3000, 11),
]);
/** Booked from the solo visit the same day — a rebooking. */
const FOLLOW_UP = visitOn(
  'v-follow-up',
  localDate('2026-10-12'),
  [
    seatFixture({
      seatId: SeatId.of('s-follow'),
      barberId: IVAN,
      startMinutes: minute(600),
    }),
  ],
  {
    bookedFromAppointmentId: SOLO.id,
    bookedAtUtcMs: unwrapOk(
      ZonedTimeSystem.toUtc(
        localDate('2026-09-14'),
        minute(11 * 60),
        FIXTURE_TIME_ZONE,
      ),
    ),
  },
);

/** A stored day of `barberId` on `day` — zeros unless overridden, of this definition. */
function storedDay(
  barberId: BarberId,
  day: LocalDate,
  overrides: Partial<DayFigures> = {},
): BarberAnalyticsDay {
  return {
    id: BarberAnalyticsDayId.of(BusyKey.of(barberId, day)),
    ...DayFigures.empty(barberId, day, stamp),
    ...overrides,
  };
}

/** Ivan's Monday the 14th as the writer would have stored it: 9 h rostered, the solo cut worked, rebooked. */
const STORED_SOLO_DAY = storedDay(IVAN, localDate('2026-09-14'), {
  dayRosteredMinutes: m(9 * 60),
  dayWorkedMinutes: m(30),
  dayUnsoldMinutes: m(9 * 60 - 30),
  dayTakingsCents: cents(2000),
  dayWorkedSeatCount: 1,
  dayNoShowBase: 1,
  dayRebookedBase: 1,
  dayRebookedCount: 1,
  dayStaffVisitCount: 1,
});

type WorldState = {
  readonly storedDays?: readonly BarberAnalyticsDay[];
  readonly flagsOn?: readonly FlagName[];
  /** The month goals stored (PR 6). */
  readonly goals?: readonly StoredAnalyticsGoal[];
  /** The stored `settings/staffPermissions` body; none — no document — by default. */
  readonly permissions?: Record<string, unknown>;
};

const NOT_STAFF = { errorCode: AccessErrorCode.NotStaff };
const DENIED = {
  errorCode: AccessErrorCode.Denied,
  staffCapability: 'ANALYTICS',
};
const OWN_ONLY = {
  errorCode: AccessErrorCode.OwnOnly,
  staffCapability: 'ANALYTICS',
};

type World = {
  readonly ports: StaffAnalyticsPorts;
  readonly reads: ReturnType<typeof memoryAnalyticsReadPorts>['log'];
  readonly dayReads: ReturnType<typeof memoryAnalyticsDayPorts>['log'];
  readonly goalReads: ReturnType<typeof memoryAnalyticsGoalPorts>['log'];
  readonly lines: ReturnType<typeof recordingTelemetry>['lines'];
};

function world(
  overrides: Partial<StaffAnalyticsPorts> = {},
  state: WorldState = {},
): World {
  const analytics = memoryAnalyticsReadPorts({
    visits: [SOLO, PARTY, FOLLOW_UP],
    departures: [],
    barberIds: [NIKO, IVAN],
    locations: [locationFixture()],
  });
  const days = memoryAnalyticsDayPorts({ days: state.storedDays ?? [] });
  const goals = memoryAnalyticsGoalPorts(state.goals ?? []);
  const telemetry = recordingTelemetry();
  return {
    ports: {
      ...analytics.ports,
      ...days.ports,
      ...goals.ports,
      ...memoryFlagsPorts(state.flagsOn ?? []),
      ...memoryProfileLoadPorts(USERS),
      ...memoryStaffPermissionsPorts(
        StaffPermissions.read(state.permissions ?? null),
      ),
      ...memoryShopDayReadPorts([
        barberScheduleFixture({ id: IVAN }),
        barberScheduleFixture({ id: NIKO }),
      ]),
      loadPolicy: async () => Result.ok(BookingPolicy.DEFAULT),
      ...memoryDefaultLocationPorts(FIXTURE_IDS.location),
      ...memoryClockPorts(),
      log: telemetry.log,
      ...overrides,
    },
    reads: analytics.log,
    dayReads: days.log,
    goalReads: goals.log,
    lines: telemetry.lines,
  };
}

/** `barberId`'s (or the shop's) stored September goal, 1 800–2 200 €. */
function storedGoal(barberId: BarberId | null): StoredAnalyticsGoal {
  const goalMonth = MonthKey.of('2026-09');
  return {
    id: AnalyticsGoalKey.of(barberId, goalMonth),
    barberId,
    goalMonth,
    goalLowCents: cents(180_000),
    goalHighCents: cents(220_000),
    currency: Currency.EUR,
    goalSetByUserId: UserId.of('u-ivan'),
    goalSetAtUtcMs: stamp,
  };
}

function ask(
  caller: UserId,
  scopeBarberId: BarberId | null,
  fromLocalDate: LocalDate = SEPTEMBER,
  analyticsSpan: AnalyticsSpan = AnalyticsSpan.Month,
  toLocalDate: LocalDate | null = null,
): StaffAnalyticsCommand {
  return {
    callerUserId: caller,
    scopeBarberIds: scopeBarberId === null ? [] : [scopeBarberId],
    scopeLocationIds: [],
    fromLocalDate,
    toLocalDate,
    analyticsSpan,
    analyticsComparison: AnalyticsComparison.Previous,
  };
}

const keysOf = (barberId: BarberId, from: string, to: string) =>
  LocalDate.range(localDate(from), localDate(to)).map((day) =>
    BusyKey.of(barberId, day),
  );

describe('staffAnalytics — the visibility table on the STORED record', () => {
  it('keeps outcome queries admin-only even for delegated whole-shop access and refuses failed reads', async () => {
    const { ports } = world(
      {},
      { permissions: { receptionistAnalyticsScope: 'ALL' } },
    );
    let queries = 0;
    const down = RepositoryError.readFailed('waitlistOutcomes', 'unavailable');
    const report = staffAnalytics({
      ...ports,
      loadWaitlistOutcomes: async () => {
        queries++;
        return Result.err(down);
      },
    });
    for (const command of [
      ask(RECEPTIONIST.id, null),
      ask(IVAN_USER.id, null),
      ask(ADMIN.id, IVAN),
    ]) {
      expect(
        unwrapOk(await report(command)).reportWaitlistFromLocalDate,
      ).toBeNull();
    }
    expect(queries).toBe(0);
    expect(await report(ask(ADMIN.id, null))).toEqual(Result.err(down));
    expect(queries).toBe(1);
  });

  it('refuses a blocked account, whatever it holds', async () => {
    const { ports } = world();
    const refused = unwrapErr(
      await staffAnalytics(ports)(ask(BLOCKED.id, IVAN)),
    );
    expect(refused).toEqual(NOT_STAFF);
  });

  it('answers an admin the shop: every barber record, no seat rows', async () => {
    const { ports } = world();
    const report = unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    expect(report.reportScopeBarberId).toBeNull();
    expect(report.reportBarbers.map((b) => b.barberId)).toEqual([IVAN, NIKO]);
    expect(report.reportSeatRows).toEqual([]);
  });

  it('answers an admin any barber record, with its rows', async () => {
    const { ports } = world();
    const report = unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, NIKO)));
    expect(report.reportScopeBarberId).toBe(NIKO);
    expect(report.reportBarbers).toEqual([]);
    expect(report.reportSeatRows.map((row) => row.appointmentId)).toEqual([
      PARTY.id,
    ]);
  });

  it('refuses an admin an id that names no barber record', async () => {
    const { ports } = world();
    const ghost = BarberId.of('b-ghost');
    const refused = unwrapErr(
      await staffAnalytics(ports)(ask(ADMIN.id, ghost)),
    );
    expect(refused).toEqual({
      errorCode: AnalyticsErrorCode.ScopeUnknown,
      barberId: ghost,
    });
  });

  it('judges an admin who also cuts hair as admin: the shop by default', async () => {
    const { ports } = world();
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(ADMIN_BARBER.id, null)),
    );
    expect(report.reportScopeBarberId).toBeNull();
  });

  it('answers a linked barber their own record, asked by id or by default', async () => {
    const { ports } = world();
    for (const scope of [IVAN, null]) {
      const report = unwrapOk(
        await staffAnalytics(ports)(ask(IVAN_USER.id, scope)),
      );
      expect(report.reportScopeBarberId).toBe(IVAN);
      expect(report.reportBarbers).toEqual([]);
    }
  });

  it('refuses a linked barber another barber record', async () => {
    const { ports } = world();
    const refused = unwrapErr(
      await staffAnalytics(ports)(ask(IVAN_USER.id, NIKO)),
    );
    expect(refused).toEqual(OWN_ONLY);
  });

  it('never answers a barber the shop: the shop request (null) is their own record', async () => {
    const { ports } = world();
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(IVAN_USER.id, null)),
    );
    expect(report.reportScopeBarberId).toBe(IVAN);
    expect(report.reportBarbers).toEqual([]);
    expect(report.reportTakingsCents).toBe(2000 + 2500);
  });

  it('refuses a barber no admin has linked yet', async () => {
    const { ports } = world();
    const refused = unwrapErr(
      await staffAnalytics(ports)(ask(UNLINKED.id, null)),
    );
    expect(refused).toEqual({ errorCode: AnalyticsErrorCode.BarberNotLinked });
  });

  it('refuses the receptionist and the sysadmin, and an account with no record', async () => {
    const { ports } = world();
    for (const caller of [RECEPTIONIST.id, SYSADMIN.id]) {
      const refused = unwrapErr(await staffAnalytics(ports)(ask(caller, null)));
      expect(refused).toEqual(DENIED);
    }
    expect(
      unwrapErr(await staffAnalytics(ports)(ask(UserId.of('u-none'), null))),
    ).toEqual(NOT_STAFF);
  });

  it('reads nothing of the shop for a refused caller: the account and the cells, and no more', async () => {
    const { ports, reads } = world();
    await staffAnalytics(ports)(ask(RECEPTIONIST.id, null));
    await staffAnalytics(ports)(ask(UserId.of('u-none'), null));
    expect(reads.visitQueries).toEqual([]);
    expect(reads.departureQueries).toEqual([]);
    expect(reads.bookedInQueries).toEqual([]);
  });
});

describe('staffAnalytics — the owner’s cells (staff permissions P3, P6)', () => {
  it('a widened level is admitted: the front desk given everyone’s numbers reads the shop and any barber', async () => {
    const { ports } = world(
      {},
      { permissions: { receptionistAnalyticsScope: 'ALL' } },
    );
    const shop = unwrapOk(
      await staffAnalytics(ports)(ask(RECEPTIONIST.id, null)),
    );
    expect(shop.reportScopeBarberId).toBeNull();
    expect(shop.reportBarbers.map((b) => b.barberId)).toEqual([IVAN, NIKO]);
    const one = unwrapOk(
      await staffAnalytics(ports)(ask(RECEPTIONIST.id, NIKO)),
    );
    expect(one.reportScopeBarberId).toBe(NIKO);
  });

  it('a barber let into everyone’s numbers reads a colleague — and, asking for none, the shop', async () => {
    const { ports } = world(
      {},
      { permissions: { barberAnalyticsScope: 'ALL' } },
    );
    const colleague = unwrapOk(
      await staffAnalytics(ports)(ask(IVAN_USER.id, NIKO)),
    );
    expect(colleague.reportScopeBarberId).toBe(NIKO);
    const shop = unwrapOk(await staffAnalytics(ports)(ask(IVAN_USER.id, null)));
    expect(shop.reportScopeBarberId).toBeNull();
  });

  it('a narrowed level is refused: a barber whose own numbers the owner took away', async () => {
    const { ports } = world(
      {},
      { permissions: { barberAnalyticsScope: 'NONE' } },
    );
    expect(
      unwrapErr(await staffAnalytics(ports)(ask(IVAN_USER.id, null))),
    ).toEqual(DENIED);
    // The admin is never narrowed.
    expect((await staffAnalytics(ports)(ask(ADMIN.id, null))).ok).toBe(true);
  });

  it('a hand-written bad cell refuses its level and still admits the admin', async () => {
    const { ports } = world(
      {},
      { permissions: { barberAnalyticsScope: 'EVERYONE' } },
    );
    expect(
      unwrapErr(await staffAnalytics(ports)(ask(IVAN_USER.id, null))),
    ).toEqual(DENIED);
    expect((await staffAnalytics(ports)(ask(ADMIN.id, null))).ok).toBe(true);
  });

  it('answers a failed read of the cells as it failed', async () => {
    const failure = RepositoryError.readFailed(
      'settings/staffPermissions',
      RepositoryErrorCode.ReadFailed,
    );
    const { ports } = world({
      loadStaffPermissions: async () => Result.err(failure),
    });
    expect(unwrapErr(await staffAnalytics(ports)(ask(ADMIN.id, null)))).toEqual(
      failure,
    );
  });
});

describe('staffAnalytics — the period', () => {
  it('accepts any day as a DAY', async () => {
    const { ports } = world();
    const report = unwrapOk(
      await staffAnalytics(ports)(
        ask(ADMIN.id, null, localDate('2026-09-02'), AnalyticsSpan.Day),
      ),
    );
    expect(report.reportFromLocalDate).toBe('2026-09-02');
    expect(report.reportToLocalDate).toBe('2026-09-02');
  });

  it('refuses a first day that is not the 1st of the month or a Monday', async () => {
    const { ports } = world();
    const monthFrom2nd = unwrapErr(
      await staffAnalytics(ports)(ask(ADMIN.id, null, localDate('2026-09-02'))),
    );
    expect(monthFrom2nd).toEqual({
      errorCode: AnalyticsErrorCode.InvalidInput,
      field: 'fromLocalDate',
    });
    const weekFromTuesday = unwrapErr(
      await staffAnalytics(ports)(
        ask(ADMIN.id, null, localDate('2026-09-22'), AnalyticsSpan.Week),
      ),
    );
    expect(weekFromTuesday.errorCode).toBe(AnalyticsErrorCode.InvalidInput);
  });

  it('refuses a period 13 months back or starting in the future', async () => {
    const { ports } = world();
    for (const from of ['2025-08-01', '2026-10-01']) {
      const refused = unwrapErr(
        await staffAnalytics(ports)(ask(ADMIN.id, null, localDate(from))),
      );
      expect(refused).toEqual({
        errorCode: AnalyticsErrorCode.PeriodOutOfRange,
        fromLocalDate: localDate(from),
      });
    }
    // 12 months back and this week are in range.
    unwrapOk(
      await staffAnalytics(ports)(ask(ADMIN.id, null, localDate('2025-09-01'))),
    );
    unwrapOk(
      await staffAnalytics(ports)(
        ask(ADMIN.id, null, localDate('2026-09-28'), AnalyticsSpan.Week),
      ),
    );
  });

  it('accepts a YEAR from 1 January and a CUSTOM range with its last day (v2)', async () => {
    const { ports } = world();
    const year = unwrapOk(
      await staffAnalytics(ports)(
        ask(ADMIN.id, null, localDate('2026-01-01'), AnalyticsSpan.Year),
      ),
    );
    expect(year).toMatchObject({
      reportAnalyticsSpan: AnalyticsSpan.Year,
      reportFromLocalDate: '2026-01-01',
      reportToLocalDate: '2026-12-31',
      // Last year starts before the reach: no comparison.
      reportComparisonFromLocalDate: null,
      reportHeroPreviousCents: null,
    });
    expect(year.reportSeries.map((p) => p.localDate)).toEqual(
      LocalDate.range(localDate('2026-01-01'), localDate('2026-12-01')).filter(
        (day) => day.endsWith('-01'),
      ),
    );
    const custom = unwrapOk(
      await staffAnalytics(ports)(
        ask(
          ADMIN.id,
          null,
          localDate('2026-09-07'),
          AnalyticsSpan.Custom,
          localDate('2026-09-20'),
        ),
      ),
    );
    expect(custom).toMatchObject({
      reportAnalyticsSpan: AnalyticsSpan.Custom,
      reportFromLocalDate: '2026-09-07',
      reportToLocalDate: '2026-09-20',
      reportComparisonFromLocalDate: '2026-08-24',
      reportComparisonToLocalDate: '2026-09-06',
      reportTakingsCents: 2000 + 2500 + 3000,
    });
  });

  it('refuses a `to` off CUSTOM, none on CUSTOM, and a CUSTOM range over the cap (v2)', async () => {
    const { ports } = world();
    const to = unwrapErr(
      await staffAnalytics(ports)(
        ask(
          ADMIN.id,
          null,
          SEPTEMBER,
          AnalyticsSpan.Month,
          localDate('2026-09-30'),
        ),
      ),
    );
    expect(to).toEqual({
      errorCode: AnalyticsErrorCode.InvalidInput,
      field: 'toLocalDate',
    });
    const none = unwrapErr(
      await staffAnalytics(ports)(
        ask(ADMIN.id, null, SEPTEMBER, AnalyticsSpan.Custom, null),
      ),
    );
    expect(none).toEqual({
      errorCode: AnalyticsErrorCode.InvalidInput,
      field: 'toLocalDate',
    });
    const over = unwrapErr(
      await staffAnalytics(ports)(
        ask(
          ADMIN.id,
          null,
          localDate('2025-09-01'),
          AnalyticsSpan.Custom,
          localDate('2026-09-02'),
        ),
      ),
    );
    expect(over).toEqual({
      errorCode: AnalyticsErrorCode.PeriodOutOfRange,
      fromLocalDate: localDate('2025-09-01'),
    });
    // 366 days is the cap, not over it.
    unwrapOk(
      await staffAnalytics(ports)(
        ask(
          ADMIN.id,
          null,
          localDate('2025-09-01'),
          AnalyticsSpan.Custom,
          localDate('2026-09-01'),
        ),
      ),
    );
  });
});

describe('staffAnalytics — the reads', () => {
  it('reads busy keys in queries of at most 30, and counts a party read from two of them once', async () => {
    const { ports, reads } = world();
    const report = unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    // September × 2 barbers = 60 keys: Ivan's 30 then Niko's 30; August's
    // 62 in three; the next 7 days' 14 in one.
    expect(reads.visitQueries.map((keys) => keys.length)).toEqual([
      30, 30, 30, 30, 2, 14,
    ]);
    const [ivanChunk = [], nikoChunk = []] = reads.visitQueries;
    expect(ivanChunk).toContain(BusyKey.of(IVAN, localDate('2026-09-15')));
    expect(nikoChunk).toContain(BusyKey.of(NIKO, localDate('2026-09-15')));
    // The party came back from both chunks; its money counts once.
    expect(report.reportTakingsCents).toBe(2000 + 2500 + 3000);
    const ivan = report.reportBarbers.find((b) => b.barberId === IVAN);
    const niko = report.reportBarbers.find((b) => b.barberId === NIKO);
    expect(ivan?.takingsCents).toBe(4500);
    expect(niko?.takingsCents).toBe(3000);
  });

  it('reads a DAY as the day, its counterpart a week earlier and the next 7 days — no follow-ups', async () => {
    const { ports, reads } = world();
    const tuesday = localDate('2026-09-15');
    const report = unwrapOk(
      await staffAnalytics(ports)(
        ask(ADMIN.id, null, tuesday, AnalyticsSpan.Day),
      ),
    );
    expect(reads.visitQueries).toEqual([
      [BusyKey.of(IVAN, tuesday), BusyKey.of(NIKO, tuesday)],
      [
        BusyKey.of(IVAN, localDate('2026-09-08')),
        BusyKey.of(NIKO, localDate('2026-09-08')),
      ],
      [IVAN, NIKO].flatMap((barber) =>
        LocalDate.range(localDate('2026-09-28'), localDate('2026-10-04')).map(
          (day) => BusyKey.of(barber, day),
        ),
      ),
    ]);
    expect(reads.followUpQueries).toEqual([]);
    expect(reads.bookedInQueries).toEqual([]);
    expect(reads.departureQueries).toEqual([
      [IVAN, '2026-09-15', '2026-09-15'],
      [NIKO, '2026-09-15', '2026-09-15'],
      [IVAN, '2026-09-28', '2026-10-04'],
      [NIKO, '2026-09-28', '2026-10-04'],
    ]);
    expect(report).toMatchObject({
      reportAnalyticsSpan: AnalyticsSpan.Day,
      reportFromLocalDate: tuesday,
      reportToLocalDate: tuesday,
      reportAnalyticsComparison: AnalyticsComparison.Previous,
      reportComparisonFromLocalDate: localDate('2026-09-08'),
      reportComparisonToLocalDate: localDate('2026-09-08'),
      reportTakingsCents: 2500 + 3000,
      reportRebookedCount: 0,
      // Two past barber-days, no document for either.
      reportMissingDays: 2,
    });
    expect(report.reportSeries).toHaveLength(1);
    expect(report.reportTimeSeries).toHaveLength(1);

    // A barber's own day reads no follow-ups either.
    const own = world();
    unwrapOk(
      await staffAnalytics(own.ports)(
        ask(IVAN_USER.id, null, localDate('2026-09-14'), AnalyticsSpan.Day),
      ),
    );
    expect(own.reads.followUpQueries).toEqual([]);
    expect(own.reads.visitQueries.map((keys) => keys.length)).toEqual([
      1, 1, 7,
    ]);
  });

  it('skips the comparison read when the comparison period starts before the reach', async () => {
    // On 28 September 2026 the reach starts 1 September 2025: September
    // 2025 may be asked for, its comparison (August 2025) is not read.
    const { ports, reads, dayReads } = world({}, { flagsOn: STORED });
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(ADMIN.id, null, localDate('2025-09-01'))),
    );
    // September 2025 × 2 barbers = 60 keys in two queries, no August, the next 7 days' 14.
    expect(reads.visitQueries.map((keys) => keys.length)).toEqual([30, 30, 14]);
    // Nor its day documents — one range, the period's.
    expect(dayReads.rangeQueries).toEqual([
      [[IVAN, NIKO], '2025-09-01', '2025-09-30'],
    ]);
    expect(report.reportComparisonFromLocalDate).toBeNull();
    expect(report.reportComparisonToLocalDate).toBeNull();
    expect(report.reportHeroPreviousCents).toBeNull();
    expect(
      report.reportSeries.every((p) => p.comparisonTakingsCents === null),
    ).toBe(true);
  });

  it('reads the first-seen clients from the comparison month when the shop’s radar is drawn against it, else from the period', async () => {
    const ranges: (readonly [LocalDate, LocalDate])[] = [];
    const { ports } = world({
      loadClientsFirstSeenIn: async (from, to) => {
        ranges.push([from, to]);
        return Result.ok([]);
      },
    });
    // The shop's September: August's new clients are the radar's grey outline.
    unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    // A barber's September draws no radar: the period alone.
    unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, IVAN)));
    // September 2025's comparison is out of reach: the period alone.
    unwrapOk(
      await staffAnalytics(ports)(ask(ADMIN.id, null, localDate('2025-09-01'))),
    );
    expect(ranges).toEqual([
      [localDate('2026-08-01'), localDate('2026-09-30')],
      [SEPTEMBER, localDate('2026-09-30')],
      [localDate('2025-09-01'), localDate('2025-09-30')],
    ]);
  });

  it('counts over 50,000 first visits in four bounded reads and refuses a partial year', async () => {
    const failure = RepositoryError.readFailed('clientStats', 'unavailable');
    const reads: number[] = [];
    let fail = false;
    const { ports } = world({
      loadClientsFirstSeenIn: async (from, to) => {
        const dates = LocalDate.range(from, to);
        const count = dates.length * 137;
        reads.push(count);
        if (count > 20_000 || (fail && to === localDate('2026-12-31')))
          return Result.err(failure);
        return Result.ok(
          dates.flatMap((day) =>
            Array.from({ length: 137 }, (_, index) => ({
              customerId: CustomerId.of(`c-${day}-${index}`),
              firstVisitLocalDate: day,
              firstVisitBarberIds: [IVAN],
              firstVisitLocationId: FIXTURE_IDS.location,
            })),
          ),
        );
      },
    });
    const year = ask(
      ADMIN.id,
      null,
      localDate('2026-01-01'),
      AnalyticsSpan.Year,
    );
    expect(
      unwrapOk(await staffAnalytics(ports)(year)).reportNewClientCount,
    ).toBe(50_005);
    expect(reads).toEqual([12_741, 12_741, 12_741, 11_782]);
    fail = true;
    expect(unwrapErr(await staffAnalytics(ports)(year))).toEqual(failure);
  });

  it('reads one barber’s follow-ups by the visits in their rebooking base', async () => {
    const { ports, reads } = world();
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(IVAN_USER.id, null)),
    );
    expect(reads.followUpQueries).toEqual([[SOLO.id, PARTY.id]]);
    expect(reads.bookedInQueries).toEqual([]);
    expect(report.reportRebookedBase).toBe(2);
    expect(report.reportRebookedCount).toBe(1);
  });

  it('reads the shop’s follow-ups by one booking range: the period’s first instant to the end of the day after its last', async () => {
    const { ports, reads } = world();
    const report = unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    expect(reads.followUpQueries).toEqual([]);
    expect(reads.bookedInQueries).toEqual([
      [
        ZonedTimeSystem.startOfLocalDay(SEPTEMBER, FIXTURE_TIME_ZONE),
        ZonedTimeSystem.startOfLocalDay(
          localDate('2026-10-02'),
          FIXTURE_TIME_ZONE,
        ),
      ],
    ]);
    expect(report.reportRebookedCount).toBe(1);
  });

  it('reads each barber’s departures over the period and over the next 7 days', async () => {
    const { ports, reads } = world();
    unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    expect(reads.departureQueries).toEqual([
      [IVAN, '2026-09-01', '2026-09-30'],
      [NIKO, '2026-09-01', '2026-09-30'],
      [IVAN, '2026-09-28', '2026-10-04'],
      [NIKO, '2026-09-28', '2026-10-04'],
    ]);
  });

  it('builds every barber-day from the roster: a CLOSED day rosters nothing and keeps what it would have given', async () => {
    const closed = scheduleExceptionFixture({
      id: ScheduleExceptionId.of(BusyKey.of(IVAN, localDate('2026-09-16'))),
      localDate: localDate('2026-09-16'),
      utcEpochMs: ZonedTimeSystem.startOfLocalDay(
        localDate('2026-09-16'),
        FIXTURE_TIME_ZONE,
      ),
    });
    const analytics = memoryAnalyticsReadPorts({
      visits: [SOLO],
      departures: [closed],
      barberIds: [IVAN],
      locations: [locationFixture()],
    });
    const { ports } = world({ ...analytics.ports });
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(IVAN_USER.id, null)),
    );
    const row = report.reportDayRows.find(
      (day) => day.localDate === localDate('2026-09-16'),
    );
    expect(row?.dayRosteredMinutes).toBe(0);
    expect(row?.dayClosedDayMinutes).toBe(9 * 60);
    const monday = report.reportDayRows.find(
      (day) => day.localDate === localDate('2026-09-14'),
    );
    expect(monday?.dayRosteredMinutes).toBe(9 * 60);
    expect(monday?.dayWorkedMinutes).toBe(30);
    // 22 weekdays in September, one of them closed.
    expect(report.reportRosteredMinutes).toBe(21 * 9 * 60);
    expect(report.reportClosedDayMinutes).toBe(9 * 60);
  });

  it('answers a failed read as its store failure, and logs no report', async () => {
    const failure = RepositoryError.readFailed('locations', 'unavailable');
    const { ports, lines } = world({
      listLocations: async () => Result.err(failure),
    });
    const refused = unwrapErr(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    expect(refused).toEqual(failure);
    expect(lines).toEqual([]);
  });

  it('answers a store failure when no shop is stored to read today from', async () => {
    const { ports } = world({ listLocations: async () => Result.ok([]) });
    const refused = unwrapErr(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    expect(refused.errorCode).toBe(RepositoryErrorCode.ReadFailed);
  });
});

describe('staffAnalytics — the stored days (v2, `analytics.storedDays`)', () => {
  it('with the flag off never reads a day document: every past day is computed live and counted missing', async () => {
    const { ports, reads, dayReads } = world(
      {},
      { storedDays: [STORED_SOLO_DAY] },
    );
    const report = unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    expect(dayReads.rangeQueries).toEqual([]);
    expect(reads.visitQueries.map((keys) => keys.length)).toEqual([
      30, 30, 30, 30, 2, 14,
    ]);
    // The 1st to the 26th are past, two days back: 26 × 2 barbers.
    expect(report.reportMissingDays).toBe(26 * 2);
  });

  it('with the flag on reads the period’s and the comparison’s documents in one range each, and the visits of the other barber-days only', async () => {
    const { ports, reads, dayReads } = world(
      {},
      { storedDays: [STORED_SOLO_DAY], flagsOn: STORED },
    );
    const report = unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    expect(dayReads.rangeQueries).toEqual([
      [[IVAN, NIKO], '2026-09-01', '2026-09-30'],
      [[IVAN, NIKO], '2026-08-01', '2026-08-31'],
    ]);
    // Ivan's 14th is held: 59 period keys (30 + 29), August's 62, the 14 ahead.
    expect(reads.visitQueries.map((keys) => keys.length)).toEqual([
      30, 29, 30, 30, 2, 14,
    ]);
    const periodKeys = reads.visitQueries.slice(0, 2).flat();
    expect(periodKeys).not.toContain(BusyKey.of(IVAN, localDate('2026-09-14')));
    expect(periodKeys).toContain(BusyKey.of(NIKO, localDate('2026-09-14')));
    // The stored day's figures stand in for its visits: the same takings.
    expect(report.reportTakingsCents).toBe(2000 + 2500 + 3000);
    expect(report.reportMissingDays).toBe(26 * 2 - 1);
    const monday = report.reportDayRows.find(
      (row) => row.barberId === IVAN && row.localDate === '2026-09-14',
    );
    expect(monday).toEqual(DayFigures.rowOf(STORED_SOLO_DAY));
  });

  it('a barber’s month reads every day’s visits so the drill-down keeps listing a stored day’s seats (G4); the shop reads the live days alone', async () => {
    const own = world({}, { storedDays: [STORED_SOLO_DAY], flagsOn: STORED });
    const report = unwrapOk(
      await staffAnalytics(own.ports)(ask(IVAN_USER.id, null)),
    );
    // Ivan's 30 days are asked for, the stored 14th included …
    const periodKeys = own.reads.visitQueries[0] ?? [];
    expect(periodKeys).toHaveLength(30);
    expect(periodKeys).toContain(BusyKey.of(IVAN, localDate('2026-09-14')));
    // … so the stored day's seat is a row, while its figures stay the document's.
    expect(
      report.reportSeatRows.some((row) => row.localDate === '2026-09-14'),
    ).toBe(true);
    const monday = report.reportDayRows.find(
      (row) => row.localDate === '2026-09-14',
    );
    expect(monday).toEqual(DayFigures.rowOf(STORED_SOLO_DAY));

    const shop = world({}, { storedDays: [STORED_SOLO_DAY], flagsOn: STORED });
    await staffAnalytics(shop.ports)(ask(ADMIN.id, null));
    expect(shop.reads.visitQueries.slice(0, 2).flat()).not.toContain(
      BusyKey.of(IVAN, localDate('2026-09-14')),
    );
  });

  it('reads follow-ups only for the past days computed live — a stored day’s rebooking is final', async () => {
    const { ports, reads } = world(
      {},
      { storedDays: [STORED_SOLO_DAY], flagsOn: STORED },
    );
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(IVAN_USER.id, null)),
    );
    // The solo cut's day is stored (rebooked 1 of 1); the party's is live.
    expect(reads.followUpQueries).toEqual([[PARTY.id]]);
    expect(report.reportRebookedBase).toBe(2);
    expect(report.reportRebookedCount).toBe(1);
  });

  it('reads no follow-ups at all when every past day in scope is stored', async () => {
    const stored = LocalDate.range(SEPTEMBER, localDate('2026-09-26')).map(
      (day) =>
        day === '2026-09-14'
          ? STORED_SOLO_DAY
          : storedDay(IVAN, day, {
              dayRosteredMinutes:
                LocalDate.weekday(day) <= 5 ? m(9 * 60) : MinuteCount.ZERO,
            }),
    );
    const { ports, reads } = world({}, { storedDays: stored, flagsOn: STORED });
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(IVAN_USER.id, null)),
    );
    expect(reads.followUpQueries).toEqual([]);
    expect(reads.bookedInQueries).toEqual([]);
    // A barber's month reads every day's visits for the seat rows (G4),
    // the 30 keys; then August's 30 and the counterpart, the 7 ahead.
    expect(reads.visitQueries.map((keys) => keys.length)).toEqual([
      30, 30, 1, 7,
    ]);
    expect(report.reportMissingDays).toBe(0);
    // The party on the 15th sits in a zero document now: its money is not read.
    expect(report.reportTakingsCents).toBe(2000);
  });

  it('computes a version-stale document’s day live, and counts it missing', async () => {
    const stale = {
      ...STORED_SOLO_DAY,
      dayDefinitionVersion: ANALYTICS_DEFINITION_VERSION - 1,
      dayTakingsCents: cents(99_999),
    };
    const { ports, reads } = world(
      {},
      { storedDays: [stale], flagsOn: STORED },
    );
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(IVAN_USER.id, null)),
    );
    expect(reads.visitQueries[0]).toContain(
      BusyKey.of(IVAN, localDate('2026-09-14')),
    );
    expect(report.reportTakingsCents).toBe(2000 + 2500);
    expect(report.reportMissingDays).toBe(26);
  });

  it('reads the counterpart day’s visits for the hero even when a document holds it', async () => {
    const counterpart = storedDay(IVAN, localDate('2026-08-28'), {
      dayTakingsCents: cents(7000),
      dayWorkedSeatCount: 1,
    });
    const { ports, reads } = world(
      {},
      { storedDays: [counterpart], flagsOn: STORED },
    );
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(IVAN_USER.id, null)),
    );
    // August's 31 keys minus the 28th, plus the 28th again as the counterpart: 31.
    const august = reads.visitQueries.slice(1, 3).flat();
    expect(august).toHaveLength(31);
    expect(august).toContain(BusyKey.of(IVAN, localDate('2026-08-28')));
    // The counterpart is cut at 09:00 from its (absent) visits: nothing
    // before 09:00 — the document's 70,00 € is not the hero's.
    expect(report.reportHeroPreviousCents).toBe(0);
    // The line, though, charts the document.
    expect(
      report.reportSeries.find((p) => p.localDate === '2026-09-28')
        ?.comparisonTakingsCents,
    ).toBe(7000);
  });

  it('answers the day read’s bound as the refusal — never a truncated report', async () => {
    const refusal = RepositoryError.readFailed(
      'analyticsDays',
      'resource-exhausted',
    );
    const { ports, lines } = world(
      { loadAnalyticsDays: async () => Result.err(refusal) },
      { flagsOn: STORED },
    );
    const refused = unwrapErr(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    expect(refused).toEqual(refusal);
    expect(lines).toEqual([]);
    // And so a live fallback over the visit caps.
    const exhausted = RepositoryError.readFailed(
      'appointments',
      'resource-exhausted',
    );
    const over = world({
      loadVisitsByBusyKeys: async () => Result.err(exhausted),
    });
    expect(
      unwrapErr(await staffAnalytics(over.ports)(ask(ADMIN.id, null))),
    ).toEqual(exhausted);
  });

  it('reconciles an eight-chair year of 16,000 visits with complete and expired summaries', async () => {
    const from = localDate('2026-01-01');
    const days = LocalDate.range(from, localDate('2026-12-31'));
    const clock = ZonedTimeSystem.startOfLocalDay(
      localDate('2027-01-02'),
      FIXTURE_TIME_ZONE,
    );
    const now = ZonedTimeSystem.shopNow(clock, FIXTURE_TIME_ZONE);
    const location = locationFixture();
    const chairs = [
      IVAN,
      ...Array.from({ length: 7 }, (_, i) => BarberId.of('chair-' + i)),
    ];
    const rosters = chairs.map((id) => barberScheduleFixture({ id }));
    const open = new Set(
      days.filter((day) => LocalDate.weekday(day) <= 5).slice(0, 250),
    );
    const visits: Appointment[] = [];
    const stored: BarberAnalyticsDay[] = [];
    const policy = ClientStatsPolicy.forBooking(BookingPolicy.DEFAULT);
    for (const date of days) {
      const bookedAtUtcMs = ZonedTimeSystem.startOfLocalDay(
        date,
        FIXTURE_TIME_ZONE,
      );
      for (const barberId of chairs) {
        const rows: Appointment[] = [];
        if (open.has(date)) {
          for (let hour = 9; hour < 17; hour++) {
            const row = visitOn(
              'annual-' + visits.length,
              date,
              [workedSeat(barberId, 2000, hour)],
              { bookedAtUtcMs },
            );
            visits.push(row);
            rows.push(row);
          }
        }
        stored.push({
          id: BarberAnalyticsDayId.of(BusyKey.of(barberId, date)),
          ...StaffAnalyticsSystem.storedDayOf({
            dayInput: {
              barberIds: [barberId],
              localDates: [date],
              rosters,
              locations: [location],
              visits: rows,
              departures: [],
              nowByLocation: [{ locationId: location.id, ...now }],
              now,
            },
            followUps: [],
            policy,
            computedAtUtcMs: clock,
          }),
        });
      }
    }
    expect(visits).toHaveLength(16_000);
    expect(stored).toHaveLength(2_920);
    const report = async (summaries: readonly BarberAnalyticsDay[] | null) => {
      const reads = memoryAnalyticsReadPorts({
        visits,
        barberIds: chairs,
        locations: [location],
      });
      const { ports, dayReads } = world(
        {
          ...reads.ports,
          ...memoryClockPorts(clock),
          ...memoryShopDayReadPorts(rosters),
        },
        summaries === null ? {} : { storedDays: summaries, flagsOn: STORED },
      );
      const result = unwrapOk(
        await staffAnalytics(ports)(
          ask(ADMIN.id, null, from, AnalyticsSpan.Year),
        ),
      );
      return {
        result,
        counts: [
          reads.log.visitQueries.length,
          reads.log.bookedInQueries.length,
          dayReads.rangeQueries.length,
        ],
      };
    };
    const live = await report(null);
    const saved = await report(stored);
    const partial = await report(
      stored.filter((day) => day.localDate !== '2026-03-30'),
    );
    expect(live.result.reportTakingsCents).toBe(32_000_000);
    expect(live.result.reportWorkedMinutes).toBe(480_000);
    expect(saved.result).toEqual({ ...live.result, reportMissingDays: 0 });
    expect(partial.result).toEqual({ ...live.result, reportMissingDays: 8 });
    // Each path also queries next week's 56 chair-days in two chunks.
    expect([live.counts, saved.counts, partial.counts]).toEqual([
      [100, 12, 0],
      [2, 0, 1],
      [3, 1, 1],
    ]);
  }, 30_000);

  it('bounds a live year and reads just the missing rebooking window after a partial recompute', async () => {
    const jan = localDate('2026-01-01');
    const request = ask(ADMIN.id, null, jan, AnalyticsSpan.Year);
    const cold = world();
    const live = unwrapOk(await staffAnalytics(cold.ports)(request));
    expect(live.reportTakingsCents).toBe(7500);
    expect(live.reportRebookedCount).toBe(1);
    expect(cold.reads.visitQueries).toHaveLength(26);
    expect(cold.dayReads.rangeQueries).toHaveLength(0);
    expect(cold.reads.bookedInQueries).toHaveLength(9);
    const midnight = (date: LocalDate) =>
      ZonedTimeSystem.startOfLocalDay(date, FIXTURE_TIME_ZONE);
    // Disjoint, half-open local dates, including the March DST change.
    const end = localDate('2026-09-28');
    let cursor = jan;
    for (const range of cold.reads.bookedInQueries) {
      const next = LocalDate.addDays(cursor, 32);
      const until = next < end ? next : end;
      expect(range).toEqual([midnight(cursor), midnight(until)]);
      cursor = until;
    }
    expect(cursor).toBe(end);

    // All past barber-days except the solo and both halves of the party.
    const storedDays: BarberAnalyticsDay[] = [];
    for (const date of LocalDate.range(jan, localDate('2026-09-26'))) {
      if (date === PARTY.localDate) continue;
      if (date !== SOLO.localDate) storedDays.push(storedDay(IVAN, date));
      storedDays.push(storedDay(NIKO, date));
    }
    const warm = world({}, { storedDays, flagsOn: STORED });
    const stored = unwrapOk(await staffAnalytics(warm.ports)(request));
    expect(stored.reportTakingsCents).toBe(live.reportTakingsCents);
    expect(stored.reportRebookedCount).toBe(live.reportRebookedCount);
    expect(stored.reportMissingDays).toBe(3);
    expect(warm.reads.visitQueries).toHaveLength(8);
    expect(warm.dayReads.rangeQueries).toHaveLength(1);
    expect(warm.reads.bookedInQueries).toEqual([
      [midnight(SOLO.localDate), midnight(localDate('2026-09-17'))],
    ]);
  });

  it('never returns partial figures when a later booking range fails', async () => {
    let reads = 0;
    const error = RepositoryError.readFailed('appointments', 'unavailable');
    const { ports } = world({
      loadFollowUpsBookedIn: async () =>
        ++reads === 2 ? Result.err(error) : Result.ok([]),
    });
    const request = ask(
      ADMIN.id,
      null,
      localDate('2026-01-01'),
      AnalyticsSpan.Year,
    );
    expect(unwrapErr(await staffAnalytics(ports)(request))).toEqual(error);
  });

  it('reads a YEAR as one range of at most 366 documents per barber, its live days’ visits, and no comparison', async () => {
    const stored: BarberAnalyticsDay[] = [];
    for (const day of LocalDate.range(
      localDate('2026-01-01'),
      localDate('2026-09-26'),
    )) {
      stored.push(storedDay(IVAN, day), storedDay(NIKO, day));
    }
    const { ports, reads, dayReads } = world(
      {},
      { storedDays: stored, flagsOn: STORED },
    );
    const report = unwrapOk(
      await staffAnalytics(ports)(
        ask(ADMIN.id, null, localDate('2026-01-01'), AnalyticsSpan.Year),
      ),
    );
    expect(dayReads.rangeQueries).toEqual([
      [[IVAN, NIKO], '2026-01-01', '2026-12-31'],
    ]);
    expect(reads.visitQueries).toHaveLength(8);
    expect(reads.bookedInQueries).toEqual([]);
    expect(AnalyticsPeriod.length(AnalyticsPeriod.yearOf(SEPTEMBER))).toBe(365);
    // The 27th of September to 31 December, both barbers: 96 × 2 keys; the 14 ahead.
    const liveKeys = keysOf(IVAN, '2026-09-27', '2026-12-31').concat(
      keysOf(NIKO, '2026-09-27', '2026-12-31'),
    );
    expect(reads.visitQueries.slice(0, -1).flat()).toEqual(liveKeys);
    expect(reads.visitQueries[reads.visitQueries.length - 1]).toHaveLength(14);
    expect(report.reportMissingDays).toBe(0);
    expect(report.reportSeries).toHaveLength(12);
    expect(report.reportDayRows.map((row) => row.localDate)).toEqual(
      LocalDate.range(localDate('2026-01-01'), localDate('2026-12-01'))
        .filter((day) => day.endsWith('-01'))
        .flatMap((day) => [day, day]),
    );
  });
});

describe('staffAnalytics — the log line', () => {
  it('logs the caller, scope, period, span, comparison, version, counts and minutes per part — and no money', async () => {
    const { ports, lines } = world();
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(IVAN_USER.id, null)),
    );
    expect(lines).toHaveLength(1);
    const line = lines[0];
    expect(line?.level).toBe('info');
    expect(line?.msg).toBe(LogEvent.AnalyticsReported);
    expect(line?.fields).toEqual({
      uid: IVAN_USER.id,
      scope: IVAN,
      locations: [],
      span: AnalyticsSpan.Month,
      periodFrom: '2026-09-01',
      periodTo: '2026-09-30',
      comparison: AnalyticsComparison.Previous,
      definitionVersion: 3,
      visitCount: 2,
      missingDays: 26,
      durationMs: 0,
      rosteredMinutes: report.reportRosteredMinutes,
      workedMinutes: report.reportWorkedMinutes,
      noShowMinutes: report.reportNoShowMinutes,
      unmarkedMinutes: report.reportUnmarkedMinutes,
      bookedAheadMinutes: report.reportBookedAheadMinutes,
      heldMinutes: report.reportHeldMinutes,
      blockedMinutes: report.reportBlockedMinutes,
      breakMinutes: report.reportBreakMinutes,
      shortGapMinutes: report.reportShortGapMinutes,
      unsoldMinutes: report.reportUnsoldMinutes,
      openMinutes: report.reportOpenMinutes,
      closedDayMinutes: report.reportClosedDayMinutes,
    });
    for (const key of Object.keys(line?.fields ?? {})) {
      expect(key).not.toMatch(/cents|taking|tip|price|money/i);
    }
    expect(report.reportComputedAtUtcMs).toBe(
      UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 0),
    );
  });

  it('logs a refusal as nothing (the edge’s outcome line records it)', async () => {
    const { ports, lines } = world();
    unwrapErr(await staffAnalytics(ports)(ask(IVAN_USER.id, NIKO)));
    expect(lines).toEqual([]);
  });
});

describe('staffAnalytics — the month goal (v2 PR 6)', () => {
  it('reads the scope’s goal by key on a MONTH — one read — and hands its range, the days and the pace to the report', async () => {
    const { ports, goalReads } = world({}, { goals: [storedGoal(IVAN)] });
    const report = unwrapOk(
      await staffAnalytics(ports)(ask(IVAN_USER.id, null)),
    );
    expect(goalReads.keyReads).toEqual(['b-ivan__2026-09']);
    // Ivan is rostered Mon–Fri: 20 September weekdays (the 28th is a Monday) — 22 in all, 20 up to today.
    expect(report).toMatchObject({
      reportGoalLowCents: 180_000,
      reportGoalHighCents: 220_000,
      reportGoalDaysInMonth: 22,
      reportGoalDaysSoFar: 20,
      // 45,00 € against an expected 1 636,36–2 000,00 € — behind.
      reportGoalPaceTag: GoalPaceTag.Behind,
    });
  });

  it('reads the shop’s goal for an admin on the shop scope, and a barber’s on that barber’s', async () => {
    const { ports, goalReads } = world(
      {},
      { goals: [storedGoal(null), storedGoal(NIKO)] },
    );
    const shop = unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, null)));
    const niko = unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, NIKO)));
    const ivan = unwrapOk(await staffAnalytics(ports)(ask(ADMIN.id, IVAN)));
    expect(goalReads.keyReads).toEqual([
      'shop__2026-09',
      'b-niko__2026-09',
      'b-ivan__2026-09',
    ]);
    expect(shop.reportGoalLowCents).toBe(180_000);
    expect(niko.reportGoalLowCents).toBe(180_000);
    // Ivan set none: the fields are empty, the days still counted.
    expect(ivan).toMatchObject({
      reportGoalLowCents: null,
      reportGoalHighCents: null,
      reportGoalPaceTag: GoalPaceTag.None,
      reportGoalDaysInMonth: 22,
    });
  });

  it('reads no goal off MONTH — a WEEK, a DAY, a YEAR, a CUSTOM range — and the report carries none', async () => {
    const { ports, goalReads } = world({}, { goals: [storedGoal(IVAN)] });
    const asks = [
      ask(IVAN_USER.id, null, localDate('2026-09-21'), AnalyticsSpan.Week),
      ask(IVAN_USER.id, null, localDate('2026-09-28'), AnalyticsSpan.Day),
      ask(IVAN_USER.id, null, localDate('2026-01-01'), AnalyticsSpan.Year),
      ask(
        IVAN_USER.id,
        null,
        localDate('2026-09-01'),
        AnalyticsSpan.Custom,
        localDate('2026-09-30'),
      ),
    ];
    for (const cmd of asks) {
      const report = unwrapOk(await staffAnalytics(ports)(cmd));
      expect(report).toMatchObject({
        reportGoalLowCents: null,
        reportGoalHighCents: null,
        reportGoalPaceTag: GoalPaceTag.None,
        reportGoalDaysSoFar: 0,
        reportGoalDaysInMonth: 0,
      });
    }
    expect(goalReads.keyReads).toEqual([]);
  });

  it('answers a failed goal read as the store failure it is', async () => {
    const { ports } = world({
      loadAnalyticsGoal: async () =>
        Result.err(
          RepositoryError.readFailed('analyticsGoals/x', 'unavailable'),
        ),
    });
    const refused = unwrapErr(
      await staffAnalytics(ports)(ask(IVAN_USER.id, null)),
    );
    expect(refused.errorCode).toBe(RepositoryErrorCode.ReadFailed);
  });
});
