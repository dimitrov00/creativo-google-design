import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import {
  type Firestore,
  Query,
  Timestamp,
  getFirestore,
} from 'firebase-admin/firestore';
import {
  ANALYTICS_DEFINITION_VERSION,
  AnalyticsComparison,
  AnalyticsSpan,
  DayFigures,
} from '@creativo/domains/analytics/components';
import {
  type AppliedDiscount,
  BookingLifecycle,
  CancellationReason,
  CancellationReasonSet,
  CancelledBy,
  DiscountSource,
  Seat,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  Combinability,
  DiscountMethod,
} from '@creativo/domains/loyalty/components';
import { ExceptionEffectRule } from '@creativo/domains/scheduling/components';
import { FlagName } from '@creativo/domains/contracts/components';
import { ClientStats } from '@creativo/domains/customers/components';
import { MinuteRange } from '@creativo/domains/foundation/components';
import { Role } from '@creativo/domains/identity/components';
import {
  AppliedDiscountId,
  AppointmentId,
  BarberId,
  Currency,
  CustomerId,
  type LocalDate,
  LocationId,
  ScheduleExceptionId,
  SeatId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import type { Appointment } from '@creativo/domains/booking/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  AnalyticsDaySource,
  type WriteAnalyticsDayCommand,
  staffAnalytics,
  writeAnalyticsDay,
} from '@creativo/domains/analytics/pipelines';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  endMinute,
  fixtureHash,
  localDate,
  memoryFlagsPorts,
  minute,
  pinnedNowUtcMs,
  recordingTelemetry,
  sequentialIds,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  appointmentFixture,
  barberFixture,
  barberScheduleFixture,
  locationFixture,
  scheduleExceptionFixture,
  seatFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { firestorePorts } from '../adapters/firestore-ports';
import { bodyOf } from '../adapters/store-answer';
import {
  decodeAnalyticsDayEvent,
  decodeRebuildBusyEvent,
} from '../wire/triggers.wire';

/**
 * The day writer against the REAL Firestore emulator (staff analytics v2,
 * PR 4a), over the production assembler (`firestorePorts`: the guarded
 * reads, the commit plan that stamps `purgeAt`) and the triggers' decoders:
 * an appointment write, decoded as the appointment trigger decodes it, writes
 * the past day's document and skips a live day; a departure write rewrites
 * its day; a cancelled follow-up rewrites the source visit's day; and the
 * stamp rule holds against the store — an older read never overwrites a
 * newer document. The transaction's `array-contains` and `in` queries and
 * the TTL stamp are exactly what a fake would flatter. The flag
 * `analytics.storedDays` is not read by the write path (PR 4b reads it).
 *
 * Emulator-only by construction, on a demo project of its own.
 */
const PROJECT_ID = 'demo-functions-analytics-days';

const EMULATOR_HOST = (process.env['FIRESTORE_EMULATOR_HOST'] ??=
  '127.0.0.1:8080');
if (!EMULATOR_HOST.includes('127.0.0.1')) {
  throw new Error('Refusing to run outside the local emulators.');
}

/* The clock: Monday 28 September 2026, 09:00 in Sofia. */
const IVAN = FIXTURE_IDS.barber;
const NIKO = BarberId.of('b-niko');
const CENTRE = FIXTURE_IDS.location;
const NOW = FIXTURE_NOW_UTC_MS;
const MINUTE = 60_000;
const SEPT_14 = localDate('2026-09-14');
const SEPT_17 = localDate('2026-09-17');
const TODAY = localDate('2026-09-28');
const SOLO_KEY = BusyKey.of(IVAN, SEPT_14);

let seatSeq = 0;
function seatOf(
  barberId: BarberId,
  priceCents: number,
  outcome: SeatOutcome = SeatOutcome.worked(NOW),
  hour = 10,
): Seat {
  return seatFixture({
    seatId: SeatId.of(`s-${++seatSeq}`),
    barberId,
    startMinutes: minute(hour * 60),
    terms: Seat.termsOf(termsFixture(priceCents, 30, 0, 0), null),
    outcome,
  });
}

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

/** 5,00 € off the bill at the counter. */
const FIVE_OFF = {
  discountId: AppliedDiscountId.of('manual'),
  label: 'Counter',
  appliedAtUtcMs: NOW,
  combinability: Combinability.Stackable,
  discountSource: DiscountSource.Manual,
  discountMethod: DiscountMethod.FixedAmount,
  discountAmountCents: 500,
  discountCurrency: Currency.EUR,
} as unknown as AppliedDiscount;

/** Ivan, Monday the 14th: 20,00 € less 5,00 € off, worked. */
const DISCOUNTED = visitOn('v-discounted', SEPT_14, [seatOf(IVAN, 2000)], {
  discounts: [FIVE_OFF],
});
/** Ivan, today at 10:00 — a live day. */
const LIVE = visitOn('v-live', TODAY, [
  seatOf(IVAN, 2800, SeatOutcome.scheduled()),
]);
/** Booked from the discounted visit the same afternoon, for October. */
const FOLLOW_UP = visitOn(
  'v-follow-up',
  localDate('2026-10-12'),
  [seatOf(IVAN, 2000, SeatOutcome.scheduled())],
  {
    bookedFromAppointmentId: DISCOUNTED.id,
    bookedAtUtcMs: unwrapOk(
      ZonedTimeSystem.toUtc(SEPT_14, minute(15 * 60), FIXTURE_TIME_ZONE),
    ),
  },
);
/** The follow-up, called off by the client. */
const CANCELLED_AT = UtcEpochMs.plusMs(NOW, -3 * 86_400_000);
const CANCELLED_FOLLOW_UP: Appointment = {
  ...FOLLOW_UP,
  seats: [
    {
      ...(FOLLOW_UP.seats[0] as Seat),
      ...SeatOutcome.cancelled(
        CANCELLED_AT,
        CancelledBy.Client,
        CancellationReason.ClientChangedPlans,
        null,
      ),
    },
  ],
  ...BookingLifecycle.cancel(
    CANCELLED_AT,
    CancellationReasonSet.of([CancellationReason.ClientChangedPlans]),
  ),
};
/** Ivan blocked 10:00–12:00 on Thursday the 17th. */
const BLOCK = scheduleExceptionFixture({
  id: ScheduleExceptionId.of(BusyKey.of(IVAN, SEPT_17)),
  barberId: IVAN,
  localDate: SEPT_17,
  utcEpochMs: ZonedTimeSystem.startOfLocalDay(SEPT_17, FIXTURE_TIME_ZONE),
  ...unwrapOk(
    ExceptionEffectRule.blocked([MinuteRange.of(minute(600), endMinute(720))]),
  ),
});

const side = (body: Record<string, unknown> | null) => ({
  exists: body !== null,
  data: () => body ?? undefined,
});

/** An appointment write as the trigger delivers it, decoded as `rebuildBusyOnAppointmentChange` decodes it. */
function appointmentCommand(
  before: Appointment | null,
  after: Appointment | null,
): WriteAnalyticsDayCommand {
  const id = (after ?? before)?.id ?? 'none';
  return {
    analyticsDaySource: AnalyticsDaySource.Appointment,
    ...decodeRebuildBusyEvent({
      id: `evt-${id}`,
      time: '2026-09-28T06:00:00.000000Z',
      params: { appointmentId: id },
      data: {
        before: side(before === null ? null : bodyOf(before)),
        after: side(after === null ? null : bodyOf(after)),
      },
    }),
  };
}

describe('writeAnalyticsDay (emulator)', () => {
  let db: Firestore;

  beforeAll(() => {
    const app =
      getApps().find((a) => a.name === PROJECT_ID) ??
      initializeApp({ projectId: PROJECT_ID }, PROJECT_ID);
    db = getFirestore(app);
  });

  afterAll(async () => {
    await Promise.all(getApps().map((app) => deleteApp(app)));
  });

  beforeEach(async () => {
    await fetch(
      `http://${EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    const put = (collection: string, entity: { readonly id: string }) =>
      db.collection(collection).doc(entity.id).set(bodyOf(entity));
    await Promise.all([
      put(Collections.Locations, locationFixture()),
      put(Collections.Barbers, barberFixture({ id: IVAN })),
      put(Collections.Barbers, barberFixture({ id: NIKO })),
      put(Collections.BarberSchedules, barberScheduleFixture({ id: IVAN })),
      put(Collections.BarberSchedules, barberScheduleFixture({ id: NIKO })),
      put(Collections.Appointments, DISCOUNTED),
      put(Collections.Appointments, LIVE),
      put(Collections.Appointments, FOLLOW_UP),
      put(Collections.ScheduleExceptions, BLOCK),
    ]);
  });

  function portsAt(nowUtcMs: UtcEpochMs) {
    const telemetry = recordingTelemetry();
    return {
      ...firestorePorts(
        db,
        {
          nowUtcMs: pinnedNowUtcMs(nowUtcMs),
          nextId: sequentialIds('id'),
          hash: fixtureHash,
        },
        telemetry,
      ),
      ...telemetry,
      defaultLocationId: CENTRE,
    };
  }

  function writer(nowUtcMs = NOW) {
    return writeAnalyticsDay(portsAt(nowUtcMs));
  }

  async function dayAt(key: BusyKey) {
    return (
      await db.collection(Collections.AnalyticsDays).doc(key).get()
    ).data();
  }

  it('reads only first-visit fields for a new client, keeping the rest of the history out of the report read', async () => {
    const customerId = CustomerId.of('c-report');
    const first = {
      customerId,
      firstVisitLocalDate: SEPT_14,
      firstVisitBarberIds: [IVAN],
      firstVisitLocationId: CENTRE,
    };
    await db
      .collection(Collections.ClientStats)
      .doc(customerId)
      .set({
        ...ClientStats.empty(),
        ...first,
        firstVisitStartMinutes: minute(600),
        lifetimeVisitsCompleted: 3,
        preferredBarberId: IVAN,
      });
    const ports = portsAt(NOW);
    expect(
      unwrapOk(await ports.loadClientsFirstSeenIn(SEPT_14, SEPT_17)),
    ).toEqual([{ id: customerId, ...first }]);
  });

  it('the appointment trigger writes a past day’s document — the fold, the version, the stamp, the TTL — and skips a live day', async () => {
    const answer = await writer()(appointmentCommand(null, DISCOUNTED));
    expect(answer).toMatchObject({
      ok: true,
      value: { writtenKeys: [SOLO_KEY], skippedKeys: [], failures: [] },
    });
    const day = await dayAt(SOLO_KEY);
    expect(day).toMatchObject({
      barberId: IVAN,
      localDate: SEPT_14,
      // 09:00–18:00 rostered; one 30-minute seat worked.
      dayRosteredMinutes: 540,
      dayWorkedMinutes: 30,
      // 20,00 € less 5,00 € off.
      dayTakingsCents: 1500,
      currency: Currency.EUR,
      dayWorkedSeatCount: 1,
      // Rebooked the same afternoon — final on a past day.
      dayRebookedBase: 1,
      dayRebookedCount: 1,
      dayDefinitionVersion: ANALYTICS_DEFINITION_VERSION,
      dayComputedAtUtcMs: NOW,
    });
    expect(day?.['purgeAt']).toEqual(
      Timestamp.fromMillis(utcMs('2027-10-19T00:00:00.000Z')),
    );
    const { purgeAt: _purgeAt, ...body } = day as Record<string, unknown>;
    expect(DayFigures.is(body)).toBe(true);

    const live = await writer()(appointmentCommand(null, LIVE));
    expect(live).toMatchObject({
      ok: true,
      value: { writtenKeys: [], skippedKeys: [BusyKey.of(IVAN, TODAY)] },
    });
    expect(await dayAt(BusyKey.of(IVAN, TODAY))).toBeUndefined();
  });

  it('recomputes both barbers after a late move and no-show, matching live yearly totals for each shop', async () => {
    const east = LocationId.of('loc-east');
    const admin = registeredUserFixture({ roles: [Role.Admin] });
    const other = visitOn(
      'v-east',
      SEPT_14,
      [seatOf(NIKO, 1200, SeatOutcome.worked(NOW), 14)],
      { locationId: east },
    );
    const visits = db.collection(Collections.Appointments);
    await Promise.all([
      db
        .collection(Collections.Locations)
        .doc(east)
        .set(bodyOf(locationFixture({ id: east }))),
      db.collection(Collections.Users).doc(admin.id).set(bodyOf(admin)),
      visits.doc(other.id).set(bodyOf(other)),
    ]);
    const newKey = BusyKey.of(NIKO, SEPT_14);
    for (const visit of [DISCOUNTED, other]) {
      unwrapOk(await writer()(appointmentCommand(null, visit)));
    }
    expect(await dayAt(SOLO_KEY)).toMatchObject({ dayTakingsCents: 1500 });
    expect(await dayAt(newKey)).toMatchObject({ dayTakingsCents: 1200 });

    const later = UtcEpochMs.plusMs(NOW, MINUTE);
    const moved = visitOn(
      DISCOUNTED.id,
      SEPT_14,
      [seatOf(NIKO, 2000, SeatOutcome.noShow(later))],
      { discounts: [FIVE_OFF], ...BookingLifecycle.noShow(later) },
    );
    await visits.doc(moved.id).set(bodyOf(moved));
    const result = unwrapOk(
      await writer(later)(appointmentCommand(DISCOUNTED, moved)),
    );
    expect(result.failures).toEqual([]);
    expect([...result.writtenKeys].sort()).toEqual([SOLO_KEY, newKey].sort());
    expect(await dayAt(SOLO_KEY)).toMatchObject({
      dayComputedAtUtcMs: later,
      dayTakingsCents: 0,
      dayRebookedCount: 0,
      dayWorkedSeatCount: 0,
    });
    expect(await dayAt(newKey)).toMatchObject({
      dayComputedAtUtcMs: later,
      dayTakingsCents: 1200,
      dayNoShowCount: 1,
      dayWorkedSeatCount: 1,
    });

    const report = async (
      scopeLocationIds: readonly LocationId[],
      flags: readonly FlagName[],
    ) =>
      unwrapOk(
        await staffAnalytics({
          ...portsAt(later),
          ...memoryFlagsPorts(flags),
        })({
          callerUserId: admin.id,
          scopeBarberIds: [],
          scopeLocationIds,
          fromLocalDate: localDate('2026-01-01'),
          toLocalDate: null,
          analyticsSpan: AnalyticsSpan.Year,
          analyticsComparison: AnalyticsComparison.Previous,
        }),
      );
    // Count real SDK reads in the fixture, including empty queries. This is
    // a regression check for accidental fan-out, not a billing estimate.
    const measure = async (flags: readonly FlagName[]) => {
      const queries = vi.spyOn(Query.prototype, 'get');
      const lookups = vi.spyOn(db, 'getAll');
      try {
        await report([], flags);
        const results = await Promise.all(
          queries.mock.results.map((call) => call.value),
        );
        return {
          queries: results.length,
          rows: results.reduce((sum, page) => sum + page.size, 0),
          empty: results.filter((page) => !page.size).length,
          lookups: lookups.mock.calls.reduce(
            (sum, refs) => sum + refs.length,
            0,
          ),
        };
      } finally {
        queries.mockRestore();
        lookups.mockRestore();
      }
    };
    for (const [locations, cents, missed] of [
      [[], 1200, 1],
      [[CENTRE], 0, 1],
      [[east], 1200, 0],
    ] as const) {
      const live = await report(locations, []);
      const stored = await report(locations, [FlagName.AnalyticsStoredDays]);
      expect(stored.reportTakingsCents).toBe(cents);
      expect(stored.reportNoShowCount).toBe(missed);
      expect(stored.reportMissingDays).toBe(live.reportMissingDays - 2);
      expect(stored).toEqual({
        ...live,
        reportMissingDays: stored.reportMissingDays,
        reportComputedAtUtcMs: stored.reportComputedAtUtcMs,
      });
    }

    expect({
      live: await measure([]),
      stored: await measure([FlagName.AnalyticsStoredDays]),
    }).toEqual({
      // Both paths read the caller's private permission overrides before returning a report.
      live: { queries: 46, rows: 14, empty: 39, lookups: 6 },
      stored: { queries: 47, rows: 14, empty: 39, lookups: 6 },
    });

    // Missing after TTL and a malformed split must both fall back to live.
    // The emulator never runs managed TTL, so remove one stamped projection.
    const days = db.collection(Collections.AnalyticsDays);
    const persisted = await dayAt(newKey);
    expect(persisted?.['purgeAt']).toEqual(
      Timestamp.fromMillis(utcMs('2027-10-19T00:00:00.000Z')),
    );
    if (!DayFigures.is(persisted) || persisted.dayLocations.length !== 2)
      throw new Error('Expected the reassigned day at both shops');
    await Promise.all([
      days.doc(SOLO_KEY).delete(),
      days.doc(newKey).update({
        dayLocations: persisted.dayLocations.map((share) => ({
          ...share,
          barberId: IVAN,
          dayTakingsCents: 9999,
        })),
      }),
    ]);
    const fallback = await report([east], [FlagName.AnalyticsStoredDays]);
    const eastLive = await report([east], []);
    expect(fallback).toEqual({
      ...eastLive,
      reportComputedAtUtcMs: fallback.reportComputedAtUtcMs,
    });
    expect(fallback.reportTakingsCents).toBe(1200);
    expect(fallback.reportNoShowCount).toBe(0);
  });

  it('the departure trigger rewrites its day — the block’s minutes land on the stored day', async () => {
    const cmd = decodeAnalyticsDayEvent({
      id: 'evt-block',
      time: '2026-09-28T06:00:00.000000Z',
      params: { docId: BLOCK.id },
      data: { before: side(null), after: side(bodyOf(BLOCK)) },
    });
    expect(cmd).toEqual({
      analyticsDaySource: AnalyticsDaySource.Departure,
      keys: [BusyKey.of(IVAN, SEPT_17)],
    });
    const answer = await writer()(cmd as WriteAnalyticsDayCommand);
    expect(answer).toMatchObject({
      ok: true,
      value: { writtenKeys: [BusyKey.of(IVAN, SEPT_17)] },
    });
    expect(await dayAt(BusyKey.of(IVAN, SEPT_17))).toMatchObject({
      dayRosteredMinutes: 540,
      dayBlockedMinutes: 120,
      dayWorkedMinutes: 0,
      dayWorkedSeatCount: 0,
    });
  });

  it('a cancelled follow-up rewrites the source visit’s day without its rebooking', async () => {
    await writer()(appointmentCommand(null, DISCOUNTED));
    expect(await dayAt(SOLO_KEY)).toMatchObject({ dayRebookedCount: 1 });

    await db
      .collection(Collections.Appointments)
      .doc(FOLLOW_UP.id)
      .set(bodyOf(CANCELLED_FOLLOW_UP));
    const later = UtcEpochMs.plusMs(NOW, MINUTE);
    const answer = await writer(later)(
      appointmentCommand(FOLLOW_UP, CANCELLED_FOLLOW_UP),
    );
    expect(answer).toMatchObject({
      ok: true,
      value: {
        writtenKeys: [SOLO_KEY],
        skippedKeys: [BusyKey.of(IVAN, localDate('2026-10-12'))],
      },
    });
    expect(await dayAt(SOLO_KEY)).toMatchObject({
      dayRebookedBase: 1,
      dayRebookedCount: 0,
      dayComputedAtUtcMs: later,
    });
  });

  it('stamp ordering holds against the store: a writer that read earlier never overwrites a newer document', async () => {
    const later = UtcEpochMs.plusMs(NOW, MINUTE);
    await writer(later)(appointmentCommand(null, DISCOUNTED));
    const written = await dayAt(SOLO_KEY);
    expect(written).toMatchObject({ dayComputedAtUtcMs: later });

    const answer = await writer(NOW)(appointmentCommand(null, DISCOUNTED));
    expect(answer).toMatchObject({
      ok: true,
      value: { writtenKeys: [], keptKeys: [SOLO_KEY] },
    });
    expect(await dayAt(SOLO_KEY)).toEqual(written);
  });
});
