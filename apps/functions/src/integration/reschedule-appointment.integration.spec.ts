import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { Actor } from '@creativo/domains/identity/components';
import {
  BlockKind,
  MinuteBlock,
} from '@creativo/domains/foundation/components';
import {
  Seat,
  SeatOccupant,
  SubjectRelationship,
  RequestedSubjectRole,
} from '@creativo/domains/booking/components';
import {
  BarberId,
  ClientOperationId,
  CustomerId,
  OperationId,
  SeatId,
  ServiceId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import {
  CarriedSeatRefusal,
  MoveErrorCode,
} from '@creativo/domains/booking/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  type RescheduleAppointmentCommand,
  rescheduleAppointment,
} from '@creativo/domains/booking/pipelines';
import {
  appointmentFixture,
  at,
  barberBusyDayFixture,
  barberFixture,
  barberScheduleFixture,
  locationFixture,
  seatFixture,
  serviceFixture,
  termsFixture,
  until,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_IDS,
  FIXTURE_TIME_ZONE,
  localDate,
  pinnedNowUtcMs,
  recordingTelemetry,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreSettingsPorts } from '../adapters/firestore-settings.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

/**
 * A client's move against the REAL Firestore emulator — the successor of
 * `use-cases/reschedule-booking.integration.spec.ts` (flip 1 §5.2): the
 * transaction, the root-field `Update` of the placement and the busy merge
 * are exactly what an in-memory plan cannot vouch for.
 *
 * Emulator-only by construction (same guard as the seed): refuses to run
 * without a local `FIRESTORE_EMULATOR_HOST`, and uses its own demo project so
 * the wipe between tests never touches the dev stack's data.
 */
const PROJECT_ID = 'demo-functions-reschedule';

const EMULATOR_HOST = (process.env['FIRESTORE_EMULATOR_HOST'] ??=
  '127.0.0.1:8080');
if (!EMULATOR_HOST.includes('127.0.0.1')) {
  throw new Error('Refusing to run outside the local emulators.');
}

const PETAR = BarberId.of('b-petar');
/**
 * The father's ONE record (D29), as the server derives it — over the same
 * `sha256Hex` the move hashes with, so the seeded seat and the record the
 * move re-derives for the caller's `SELF` seat are one record.
 * (`FIXTURE_IDS.customer` is the same derivation over `fixtureHash` —
 * another record for the same account here.)
 */
const FATHER_CUSTOMER = CustomerId.forUser(FIXTURE_IDS.client, sha256Hex);
const SON = UserId.of('u-son');
const SON_CUSTOMER = CustomerId.forUser(SON, sha256Hex);
const SON_SEAT = SeatId.of('seat-son');
const BEARD = ServiceId.of('svc-beard');
/** Thursday and Friday of the week the pinned Monday 09:00 opens. */
const THURSDAY = localDate('2026-10-01');
const FRIDAY = localDate('2026-10-02');
const PATH = `${Collections.Appointments}/${FIXTURE_IDS.appointment}`;
const ATTEMPT = ((): ClientOperationId => {
  const id = ClientOperationId.parse('attempt-0123456789abcdef');
  if (!id.ok) throw new Error('a broken fixture');
  return id.value;
})();

const BEARD_TERMS = termsFixture(2000, 30);

/** The father's cut with Ivan and — seated by the shop, priced by hand — his son's beard with Petar, both at 10:00. */
function fatherAndSon(): Appointment {
  const father = seatFixture({
    occupant: SeatOccupant.account(
      FIXTURE_IDS.client,
      FATHER_CUSTOMER,
      SubjectRelationship.Self,
    ),
  });
  const son = seatFixture({
    seatId: SON_SEAT,
    serviceId: BEARD,
    barberId: PETAR,
    terms: Seat.termsOf(termsFixture(1500, 30), BEARD_TERMS),
    occupant: SeatOccupant.account(
      SON,
      SON_CUSTOMER,
      SubjectRelationship.Companion,
    ),
  });
  return appointmentFixture({
    localDate: THURSDAY,
    utcEpochMs: utcMs('2026-10-01T10:00:00.000+03:00'),
    seats: [father, son],
    subjectUserIds: [FIXTURE_IDS.client, SON],
    ownerCustomerId: FATHER_CUSTOMER,
    subjectCustomerIds: [FATHER_CUSTOMER, SON_CUSTOMER],
    barberIds: [FIXTURE_IDS.barber, PETAR],
    busyKeys: [
      BusyKey.of(FIXTURE_IDS.barber, THURSDAY),
      BusyKey.of(PETAR, THURSDAY),
    ],
    revision: 1,
  });
}

/** Every move is named (WS-4.1): the attempt id, and the act's name in its text. */
const MOVE: RescheduleAppointmentCommand = {
  contact: null,
  appointmentId: FIXTURE_IDS.appointment,
  callerUserId: FIXTURE_IDS.client,
  locationId: FIXTURE_IDS.location,
  // The shop's wall clock — the pipeline places it on the location's zone (4A-4).
  localDate: FRIDAY,
  seats: [
    {
      lineId: 'line-1',
      serviceId: FIXTURE_IDS.service,
      variantId: null,
      barberId: FIXTURE_IDS.barber,
      barberPreference: null,
      startMinutes: 14 * 60,
      subject: { requestedSubjectRole: RequestedSubjectRole.Self },
    },
  ],
  attemptId: ATTEMPT,
  operationId: OperationId.of(ATTEMPT),
  actor: Actor.user(FIXTURE_IDS.client),
};

describe('rescheduleAppointment (emulator)', () => {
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
      [`${Collections.Barbers}/${PETAR}`, bodyOf(barberFixture({ id: PETAR }))],
      [
        `${Collections.Services}/${FIXTURE_IDS.service}`,
        bodyOf(serviceFixture()),
      ],
      [
        `${Collections.Services}/${BEARD}`,
        bodyOf(
          serviceFixture({
            id: BEARD,
            ...BEARD_TERMS,
            offerings: [{ barberId: PETAR, overrides: [], ...BEARD_TERMS }],
          }),
        ),
      ],
      [
        `${Collections.BarberSchedules}/${FIXTURE_IDS.barber}`,
        bodyOf(barberScheduleFixture()),
      ],
      [
        `${Collections.BarberSchedules}/${PETAR}`,
        bodyOf(barberScheduleFixture({ id: PETAR })),
      ],
      [PATH, bodyOf(fatherAndSon())],
    ];
    for (const [path, body] of writes) await db.doc(path).set(body);
  });

  function run(cmd: RescheduleAppointmentCommand) {
    const telemetry = recordingTelemetry();
    let minted = 0;
    return rescheduleAppointment({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      nowUtcMs: pinnedNowUtcMs(),
      nextId: () => `id-${++minted}`,
      hash: sha256Hex,
      ...firestoreSettingsPorts(db),
      ...telemetry,
    })(cmd);
  }

  const stored = async (): Promise<Record<string, unknown>> =>
    (await db.doc(PATH).get()).data() ?? {};

  it('persists reviewed details and an explicit note removal on the original visit', async () => {
    const contact = {
      name: 'Petar',
      phone: '+359888123456',
      email: null,
      note: 'Trim the top',
    };
    expect((await run({ ...MOVE, contact })).ok).toBe(true);
    expect(await stored()).toMatchObject({
      localDate: FRIDAY,
      contactNote: contact.note,
      contactPhone: contact.phone,
      revision: 2,
    });
    const attemptId = unwrapOk(
      ClientOperationId.parse('move-clear-0123456789'),
    );
    expect(
      (
        await run({
          ...MOVE,
          attemptId,
          operationId: OperationId.of(attemptId),
          contact: { ...contact, note: null },
        })
      ).ok,
    ).toBe(true);
    expect(await stored()).toMatchObject({
      localDate: FRIDAY,
      contactNote: null,
      contactPhone: contact.phone,
      revision: 3,
    });
  });

  it('moves the father and CARRIES his son — same seat, same terms, new time, both chairs claimed', async () => {
    const answer = await run(MOVE);
    expect(answer).toEqual({
      ok: true,
      value: {
        appointmentId: FIXTURE_IDS.appointment,
        revision: 2,
        replayed: false,
      },
    });

    const visit = await stored();
    const seats = visit['seats'] as readonly Record<string, unknown>[];
    expect(seats).toHaveLength(2);
    expect(visit['subjectCustomerIds']).toHaveLength(2);
    // ONE record per person after the move: the father's re-derived SELF
    // seat names the record his seeded seat named — never a second one.
    const father = seats.find(
      (seat) => seat['subjectUserId'] === FIXTURE_IDS.client,
    );
    expect(father).toMatchObject({
      subjectUserId: FIXTURE_IDS.client,
      subjectCustomerId: FATHER_CUSTOMER,
    });
    const son = seats.find((seat) => seat['seatId'] === SON_SEAT);
    expect(son).toMatchObject({
      seatSubject: 'ACCOUNT',
      subjectUserId: SON,
      subjectCustomerId: SON_CUSTOMER,
      subjectRelationship: 'COMPANION',
      priceCents: 1500,
      startMinutes: at(14),
    });
    expect(visit).toMatchObject({
      localDate: FRIDAY,
      startMinutes: at(14),
      utcEpochMs: utcMs('2026-10-02T14:00:00.000+03:00'),
      subjectUserIds: [FIXTURE_IDS.client, SON],
      ownerCustomerId: FATHER_CUSTOMER,
      // Two people, two records — whatever order the move lists them in.
      subjectCustomerIds: expect.arrayContaining([
        FATHER_CUSTOMER,
        SON_CUSTOMER,
      ]),
      busyKeys: [
        BusyKey.of(FIXTURE_IDS.barber, FRIDAY),
        BusyKey.of(PETAR, FRIDAY),
      ],
      revision: 2,
      // The root-field Update kept what the move does not own.
      placement: 'SELF',
      bookedAtUtcMs: fatherAndSon().bookedAtUtcMs,
      bookingStatus: 'CONFIRMED',
    });

    const petar = (
      await db
        .doc(`${Collections.BarberBusy}/${BusyKey.of(PETAR, FRIDAY)}`)
        .get()
    ).data();
    expect(petar).toMatchObject({
      barberId: PETAR,
      localDate: FRIDAY,
      utcEpochMs: ZonedTimeSystem.startOfLocalDay(FRIDAY, FIXTURE_TIME_ZONE),
      blocks: [expect.objectContaining({ startMinutes: at(14) })],
    });
    // The busy day carries its TTL stamp, written by the adapter alone.
    expect(petar?.['purgeAt']).toBeDefined();
  });

  it('answers a retried move without writing again', async () => {
    await run(MOVE);
    const replay = await run(MOVE);

    expect(replay).toEqual({
      ok: true,
      value: {
        appointmentId: FIXTURE_IDS.appointment,
        revision: 2,
        replayed: true,
      },
    });
    expect((await stored())['revision']).toBe(2);
  });

  it('stamps a NAMED move in the visit’s ledger, and answers its retry from it after the visit moved on', async () => {
    const named = { ...MOVE, attemptId: ATTEMPT };
    const first = await run(named);
    expect(first.ok).toBe(true);

    expect((await stored())['appliedOperations']).toEqual([
      expect.objectContaining({
        operationId: OperationId.of(`move:${ATTEMPT}`),
        revision: 2,
      }),
    ]);

    // The shop touches the visit before the lost response's retry arrives.
    await db.doc(PATH).update({ revision: 3, contactNote: 'дойде по-рано' });
    const replay = await run(named);

    // The move's own revision, from the ledger — not the visit's 3.
    expect(replay).toEqual({
      ok: true,
      value: {
        appointmentId: FIXTURE_IDS.appointment,
        revision: 2,
        replayed: true,
      },
    });
    expect(await stored()).toMatchObject({
      revision: 3,
      contactNote: 'дойде по-рано',
    });
  });

  it('refuses the whole move when the son’s barber is taken, and leaves the visit as it was', async () => {
    const taken = BusyKey.of(PETAR, FRIDAY);
    await db.doc(`${Collections.BarberBusy}/${taken}`).set(
      bodyOf(
        barberBusyDayFixture({
          barberId: PETAR,
          localDate: FRIDAY,
          utcEpochMs: ZonedTimeSystem.startOfLocalDay(
            FRIDAY,
            FIXTURE_TIME_ZONE,
          ),
          blocks: [MinuteBlock.of(at(14), until(15), BlockKind.Busy)],
        }),
      ),
    );

    const answer = await run(MOVE);

    expect(!answer.ok && answer.error).toMatchObject({
      errorCode: MoveErrorCode.CarriedSeatUnplaceable,
      seatIds: [SON_SEAT],
    });
    expect(await stored()).toMatchObject({
      revision: 1,
      localDate: THURSDAY,
      startMinutes: at(10),
    });
  });

  it('refuses a visit left holding only the son — the shop moves it — and writes nothing', async () => {
    // Staff removed the father's own seat when he could not come.
    const onlySon = fatherAndSon();
    await db.doc(PATH).update({
      seats: onlySon.seats.filter((seat) => seat.seatId === SON_SEAT),
      subjectUserIds: [SON],
      subjectCustomerIds: [SON_CUSTOMER],
      barberIds: [PETAR],
      busyKeys: [BusyKey.of(PETAR, THURSDAY)],
    });

    const answer = await run(MOVE);

    expect(!answer.ok && answer.error).toMatchObject({
      errorCode: MoveErrorCode.CarriedSeatUnplaceable,
      refusal: CarriedSeatRefusal.ShopOnly,
    });
    const visit = await stored();
    expect(visit['revision']).toBe(1);
    expect(visit['seats']).toHaveLength(1);
  });
});
