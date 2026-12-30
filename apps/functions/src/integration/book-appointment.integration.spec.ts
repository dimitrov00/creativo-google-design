import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { Actor, Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import {
  DayExceptionsEdit,
  type DayExceptionsRequest,
} from '@creativo/domains/scheduling/components';
import { setDayExceptions } from '@creativo/domains/scheduling/pipelines';
import { firestoreCatalogPorts } from '../adapters/firestore-catalog.adapter';
import {
  BarberPreference,
  CancellationReason,
  RequestedSubjectRole,
} from '@creativo/domains/booking/components';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  AppointmentId,
  BarberId,
  ClientOperationId,
  ResourceDayId,
  CustomerId,
  OperationId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  type BookAppointmentCommand,
  bookAppointment,
  cancelAppointment,
  rescheduleAppointment,
} from '@creativo/domains/booking/pipelines';
import {
  barberFixture,
  FIXTURE_TERMS,
  barberScheduleFixture,
  locationFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_IDS,
  endMinute,
  minute,
  localDate,
  pinnedNowUtcMs,
  recordingTelemetry,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { sha256Hex, walkInKeyPorts } from '../adapters/crypto.adapter';
import { firestoreAccountPorts } from '../adapters/firestore-accounts.adapter';
import { firestoreSettingsPorts } from '../adapters/firestore-settings.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

/**
 * A client's booking against the REAL Firestore emulator (flip 1 §5.3):
 * the attempt id IS the appointment id, so a retried commit finds its own
 * document and answers it; and the client record a first booking creates
 * (D29, F1-5) is created ONCE however many first bookings race for it — the
 * loser's transaction re-reads a record that is there, or its `Create`
 * meets ALREADY_EXISTS and the pipeline re-runs it once.
 *
 * Emulator-only by construction, on a demo project of its own.
 */
const PROJECT_ID = 'demo-functions-book';

const EMULATOR_HOST = (process.env['FIRESTORE_EMULATOR_HOST'] ??=
  '127.0.0.1:8080');
if (!EMULATOR_HOST.includes('127.0.0.1')) {
  throw new Error('Refusing to run outside the local emulators.');
}

/** Thursday of the week the pinned Monday 09:00 opens. */
const THURSDAY = localDate('2026-10-01');
const CUSTOMER = CustomerId.forUser(FIXTURE_IDS.client, sha256Hex);
const ATTEMPT = AppointmentId.of('attempt-0123456789abcdef');

/** A booking on the shop's wall clock — the pipeline places it on the location's zone (4A-4). */
function booking(
  attemptId: AppointmentId,
  startMinutes: number,
): BookAppointmentCommand {
  return {
    locationId: FIXTURE_IDS.location,
    localDate: THURSDAY,
    seats: [
      {
        lineId: 'line-1',
        serviceId: FIXTURE_IDS.service,
        variantId: null,
        barberId: FIXTURE_IDS.barber,
        barberPreference: BarberPreference.Specific,
        startMinutes,
        subject: { requestedSubjectRole: RequestedSubjectRole.Self },
      },
    ],
    attemptId,
    // The act's name — the attempt id's own text, as the edge parses it (WS-4.1).
    operationId: OperationId.of(attemptId),
    waitlistRequestId: null,
    offerExpiresAtUtcMs: null,
    repeatSeriesId: null,
    repeatEveryWeeks: null,
    repeatSlots: null,
    bookedFromAppointmentId: null,
    contact: null,
    ownerUserId: FIXTURE_IDS.client,
    staffPlacement: false,
    actor: Actor.user(FIXTURE_IDS.client),
  };
}

describe('bookAppointment (emulator)', () => {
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
    const writes: readonly (readonly [string, Record<string, unknown>])[] = [
      [
        `${Collections.Locations}/${FIXTURE_IDS.location}`,
        bodyOf(locationFixture()),
      ],
      [`${Collections.Barbers}/${FIXTURE_IDS.barber}`, bodyOf(barberFixture())],
      [
        `${Collections.Services}/${FIXTURE_IDS.service}`,
        bodyOf(serviceFixture()),
      ],
      [
        `${Collections.BarberSchedules}/${FIXTURE_IDS.barber}`,
        bodyOf(barberScheduleFixture()),
      ],
      // The account a first booking copies its contact from.
      [
        `${Collections.Users}/${FIXTURE_IDS.client}`,
        {
          firstName: 'Maria',
          lastName: 'Ivanova',
          phone: '+359888123456',
          email: null,
        },
      ],
    ];
    for (const [path, body] of writes) await db.doc(path).set(body);
  });

  function run(cmd: BookAppointmentCommand) {
    const telemetry = recordingTelemetry();
    let minted = 0;
    return bookAppointment({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      nowUtcMs: pinnedNowUtcMs(),
      nextId: () => `id-${++minted}`,
      hash: sha256Hex,
      // The walk-in key, as the emulator's `.secret.local` holds one (OR-26).
      ...walkInKeyPorts(() => 'walkin-integration-key'),
      ...firestoreSettingsPorts(db),
      ...firestoreAccountPorts(db),
      ...telemetry,
    })(cmd);
  }

  const ids = async (collection: string): Promise<readonly string[]> =>
    (await db.collection(collection).get()).docs.map((doc) => doc.id).sort();

  it('serializes the last shared room across different barbers, releases on a move and cancel, and refuses a conflicting move', async () => {
    const second = BarberId.of('second-barber');
    const customer = UserId.of('second-user');
    const service = serviceFixture();
    await Promise.all([
      db.doc(`${Collections.Locations}/${FIXTURE_IDS.location}`).update({
        sharedResources: [
          { label: 'Treatment room', units: 1, serviceIds: [service.id] },
        ],
        resourceRevision: 1,
      }),
      db
        .doc(`${Collections.Barbers}/${second}`)
        .set(bodyOf(barberFixture({ id: second }))),
      db
        .doc(`${Collections.BarberSchedules}/${second}`)
        .set(bodyOf(barberScheduleFixture({ id: second }))),
      db.doc(`${Collections.Services}/${service.id}`).update({
        offerings: [
          ...service.offerings,
          { barberId: second, overrides: [], ...FIXTURE_TERMS },
        ],
      }),
      db.doc(`${Collections.Users}/${customer}`).set({
        firstName: 'Another',
        lastName: 'Client',
        phone: '+359888123457',
        email: null,
      }),
    ]);
    const first = booking(ATTEMPT, 600);
    const other = booking(AppointmentId.of('attempt-234567890abcdef1'), 600);
    const commands = [
      first,
      {
        ...other,
        ownerUserId: customer,
        actor: Actor.user(customer),
        seats: other.seats.map((seat) => ({ ...seat, barberId: second })),
      },
    ];
    const results = await Promise.all(commands.map(run));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({
      ok: false,
      error: { errorCode: 'BOOKING_SLOT_UNAVAILABLE' },
    });
    const winner = commands[results.findIndex((result) => result.ok)]!;
    const loser = commands[results.findIndex((result) => !result.ok)]!;
    expect(await ids(Collections.Appointments)).toEqual([winner.attemptId]);
    const friday = localDate('2026-10-02');
    const room = (date: typeof friday) =>
      db
        .collection(Collections.ResourceDays)
        .doc(ResourceDayId.forDay(FIXTURE_IDS.location, date))
        .get();
    const snapshot = (await room(THURSDAY)).data();
    expect(snapshot?.['blocks']).toEqual([
      { resourceIndex: 0, startMinutes: 600, endMinutes: 630 },
    ]);
    expect(snapshot?.['purgeAt']).toBeDefined();
    expect(Object.keys(snapshot ?? {}).sort()).toEqual([
      'blocks',
      'localDate',
      'locationId',
      'purgeAt',
      'resourceRevision',
      'utcEpochMs',
    ]);
    const telemetry = recordingTelemetry();
    const ports = {
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      nowUtcMs: pinnedNowUtcMs(),
      hash: sha256Hex,
      nextId: () => 'moved-id',
      ...firestoreSettingsPorts(db),
      ...telemetry,
    };
    const move = async (command: BookAppointmentCommand, name: string) => {
      const attemptId = unwrapOk(ClientOperationId.parse(name));
      return rescheduleAppointment(ports)({
        contact: null,
        appointmentId: command.attemptId,
        callerUserId: command.ownerUserId,
        locationId: FIXTURE_IDS.location,
        localDate: friday,
        seats: command.seats,
        attemptId,
        operationId: OperationId.of(attemptId),
        actor: command.actor,
      });
    };
    expect(await move(winner, 'move-0123456789abcdef')).toMatchObject({
      ok: true,
    });
    expect((await room(THURSDAY)).exists).toBe(false);
    expect((await room(friday)).exists).toBe(true);
    expect(await run(loser)).toMatchObject({ ok: true });
    expect(await move(loser, 'move-1123456789abcdef')).toMatchObject({
      ok: false,
      error: { errorCode: 'BOOKING_SLOT_UNAVAILABLE' },
    });
    expect((await room(THURSDAY)).exists).toBe(true);
    expect(
      await cancelAppointment(ports)({
        appointmentId: winner.attemptId,
        callerUserId: winner.ownerUserId!,
        operationId: OperationId.of('cancel-1123456789abcdef'),
        actor: winner.actor,
        reason: CancellationReason.Unspecified,
      }),
    ).toMatchObject({ ok: true });
    expect((await room(friday)).exists).toBe(false);
    expect(await move(loser, 'move-2123456789abcdef')).toMatchObject({
      ok: true,
    });
  }, 60_000);

  it('books once, and answers a retried attempt with the original id, writing nothing more', async () => {
    const first = await run(booking(ATTEMPT, 600));
    expect(first).toEqual({
      ok: true,
      value: { appointmentId: ATTEMPT, replayed: false },
    });

    const ref = db.doc(`${Collections.Appointments}/${ATTEMPT}`);
    const written = await ref.get();
    expect(written.data()).toMatchObject({
      bookingStatus: 'CONFIRMED',
      localDate: THURSDAY,
      utcEpochMs: utcMs('2026-10-01T10:00:00.000+03:00'),
      ownerUserId: FIXTURE_IDS.client,
      ownerCustomerId: CUSTOMER,
      subjectCustomerIds: [CUSTOMER],
      busyKeys: [BusyKey.of(FIXTURE_IDS.barber, THURSDAY)],
    });
    expect(
      (
        await db
          .doc(
            `${Collections.BarberBusy}/${BusyKey.of(FIXTURE_IDS.barber, THURSDAY)}`,
          )
          .get()
      ).data()?.['purgeAt'],
    ).toBeDefined();
    // The act's row, committed in the same plan and naming its operation (WS-1, WS-4.4).
    const rows = (await db.collection(Collections.AuditLog).get()).docs;
    expect(rows.map((row) => row.get('auditOperationId'))).toEqual([
      OperationId.of(ATTEMPT),
    ]);

    const replay = await run(booking(ATTEMPT, 600));

    expect(replay).toEqual({
      ok: true,
      value: { appointmentId: ATTEMPT, replayed: true },
    });
    expect((await ref.get()).updateTime?.isEqual(written.updateTime!)).toBe(
      true,
    );
    expect(await ids(Collections.Appointments)).toEqual([ATTEMPT]);
    // A replay plans no row: still the first commit's one.
    expect(await ids(Collections.AuditLog)).toEqual([rows[0]?.id]);
  });

  it('creates the client record of a first booking — the account’s contact copied — and never twice when two first bookings race', async () => {
    const second = AppointmentId.of('attempt-fedcba9876543210');
    const [one, two] = await Promise.all([
      run(booking(ATTEMPT, 600)),
      run(booking(second, 840)),
    ]);
    expect(one.ok && two.ok).toBe(true);

    expect(await ids(Collections.Customers)).toEqual([CUSTOMER]);
    const record = (
      await db.doc(`${Collections.Customers}/${CUSTOMER}`).get()
    ).data();
    expect(record).toMatchObject({
      userId: FIXTURE_IDS.client,
      displayName: 'Maria Ivanova',
      phone: '+359888123456',
      customerOrigin: 'FIRST_BOOKING',
      erasureStatus: ErasureStatus.None,
    });
    expect(UtcEpochMs.of(Number(record?.['createdAtUtcMs'])).ok).toBe(true);
    for (const id of [ATTEMPT, second]) {
      expect(
        (await db.doc(`${Collections.Appointments}/${id}`).get()).data()?.[
          'ownerCustomerId'
        ],
      ).toBe(CUSTOMER);
    }
  });
  it('reserves one real chair, reopens it after removal and refuses a calendar over an existing booking', async () => {
    const callerUserId = UserId.of('calendar-desk');
    await db.doc(Collections.Users + '/' + callerUserId).set(
      bodyOf(
        registeredUserFixture({
          id: callerUserId,
          roles: [Role.Receptionist],
        }),
      ),
    );
    const change = setDayExceptions({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      nowUtcMs: pinnedNowUtcMs(),
      hash: sha256Hex,
      loadLocation: firestoreCatalogPorts(db).loadLocation,
    });
    const rows = [
      {
        localDate: THURSDAY,
        startMinutes: minute(600),
        endMinutes: endMinute(660),
      },
    ];
    const calendar: DayExceptionsRequest.Calendar = {
      dayExceptionsEdit: DayExceptionsEdit.Calendar,
      barberId: FIXTURE_IDS.barber,
      locationId: FIXTURE_IDS.location,
      calendarRanges: rows,
      previousRanges: [],
    };
    expect(
      await change({
        ...calendar,
        callerUserId,
        operationId: OperationId.of('calendar-save-001'),
      }),
    ).toMatchObject({ ok: true });
    expect(await run(booking(ATTEMPT, 600))).toMatchObject({ ok: false });
    expect(await ids(Collections.Appointments)).toEqual([]);
    expect(
      await change({
        ...calendar,
        callerUserId,
        operationId: OperationId.of('calendar-undo-002'),
        previousRanges: rows,
        calendarRanges: [],
      }),
    ).toMatchObject({ ok: true });
    expect(await run(booking(ATTEMPT, 600))).toMatchObject({ ok: true });
    expect(
      await change({
        ...calendar,
        callerUserId,
        operationId: OperationId.of('calendar-check-003'),
        previousRanges: null,
      }),
    ).toMatchObject({ ok: true, value: { conflictDays: [THURSDAY] } });
    expect(
      await change({
        ...calendar,
        callerUserId,
        operationId: OperationId.of('calendar-race-004'),
      }),
    ).toMatchObject({ ok: false });
    expect(await ids(Collections.ScheduleExceptions)).toEqual([]);
    expect(await ids(Collections.Appointments)).toEqual([ATTEMPT]);
  });
});
