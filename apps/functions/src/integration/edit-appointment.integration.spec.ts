import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { Actor, Role } from '@creativo/domains/identity/components';
import { CustomerOrigin } from '@creativo/domains/customers/components';
import {
  CancellationReason,
  MarkArrivalAction,
  Placement,
  SeatLabel,
  SeatOccupant,
  EditCommand,
  RequestedSubjectRole,
  type BookingCall,
} from '@creativo/domains/booking/components';
import {
  VoucherCode,
  VoucherLifecycle,
} from '@creativo/domains/loyalty/components';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import {
  AppointmentId,
  BarberId,
  ClientOperationId,
  Currency,
  GiftVoucherId,
  OperationId,
  Result,
  SeatId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import {
  BookingErrorCode,
  StaffEditErrorCode,
} from '@creativo/domains/booking/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { GiftVoucher } from '@creativo/domains/loyalty/entities';
import { AccessScope } from '@creativo/domains/team/primitives';
import {
  Collections,
  STAFF_PERMISSIONS_DOC,
} from '@creativo/domains/contracts/entities';

import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  type EditAppointmentCommand,
  editAppointment,
  markArrival,
  recordSeatTip,
  rescheduleAppointment,
  transitionAppointment,
} from '@creativo/domains/booking/pipelines';
import {
  appointmentFixture,
  at,
  barberFixture,
  barberScheduleFixture,
  cents,
  duration,
  locationFixture,
  seatFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  endMinute,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  localDate,
  pinnedNowUtcMs,
  recordingTelemetry,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { sha256Hex, walkInKeyPorts } from '../adapters/crypto.adapter';
import { toHttpsError } from '../edge';
import { staffEditedOf } from '../wire/booking.wire';
import { refusalOf } from '../wire/wire-read';
import { firestoreAccountPorts } from '../adapters/firestore-accounts.adapter';
import { firestoreCouponPorts } from '../adapters/firestore-coupons.adapter';
import { firestoreSettingsPorts } from '../adapters/firestore-settings.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

/**
 * One NAMED staff intent against the REAL Firestore emulator — the
 * successor of `use-cases/staff-edit-appointment.integration.spec.ts`
 * (flip 1 §5.2): the ledger is decided inside the edit's transaction and
 * written by the same root-field `Update` that applies the edit, and it has
 * to survive the OTHER writer of the placement — a client's move — for a
 * late re-send to be recognised. Plus the race no fake can stage: two saves
 * drawing one gift voucher BY CODE at once.
 *
 * Emulator-only by construction (the same guard as the seed and the move's
 * suite), with its own demo project so the wipe between tests never touches
 * the dev stack's data.
 */
const PROJECT_ID = 'demo-functions-staff-operations';

const EMULATOR_HOST = (process.env['FIRESTORE_EMULATOR_HOST'] ??=
  '127.0.0.1:8080');
if (!EMULATOR_HOST.includes('127.0.0.1')) {
  throw new Error('Refusing to run outside the local emulators.');
}

/** Thursday of the week the pinned Monday 09:00 opens. */
const THURSDAY = localDate('2026-10-01');
const OPERATION = OperationId.of('operation-0123456789abcdef');
/** The client's move's name — every move is named (WS-4.1). */
const MOVE_ATTEMPT = ((): ClientOperationId => {
  const id = ClientOperationId.parse('move-attempt-0123456789');
  if (!id.ok) throw new Error('a broken fixture');
  return id.value;
})();
let named = 0;
/** A fresh name for a save that is no re-send — every staff save is named (WS-4.1). */
function nextOperation(): OperationId {
  named += 1;
  return OperationId.of(`edit-operation-${String(named).padStart(6, '0')}`);
}
const PETAR = BarberId.of('b-petar');
const PATH = `${Collections.Appointments}/${FIXTURE_IDS.appointment}`;
const RECEPTION = Actor.staff(UserId.of('u-desk'), [Role.Receptionist]);

const thursdayAt = (hour: number, minute = 0) =>
  utcMs(
    `2026-10-01T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000+03:00`,
  );

/** The client's cut with Ivan on Thursday at 10:00. */
function visit(
  extra: Parameters<typeof appointmentFixture>[0] = {},
): Appointment {
  return appointmentFixture({
    localDate: THURSDAY,
    utcEpochMs: thursdayAt(10),
    busyKeys: [BusyKey.of(FIXTURE_IDS.barber, THURSDAY)],
    ...extra,
  });
}

describe('editAppointment — one named intent, one change (emulator)', () => {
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
        `${Collections.Users}/${RECEPTION.actorUserId}`,
        bodyOf(
          registeredUserFixture({
            id: RECEPTION.actorUserId,
            roles: RECEPTION.actorRoles,
          }),
        ),
      ],
      [
        `${Collections.Locations}/${FIXTURE_IDS.location}`,
        bodyOf(locationFixture()),
      ],
      [`${Collections.Barbers}/${FIXTURE_IDS.barber}`, bodyOf(barberFixture())],
      [`${Collections.Barbers}/${PETAR}`, bodyOf(barberFixture({ id: PETAR }))],
      [
        `${Collections.Services}/${FIXTURE_IDS.service}`,
        bodyOf(
          serviceFixture({
            offerings: [
              {
                ...serviceFixture().offerings[0]!,
                barberId: FIXTURE_IDS.barber,
              },
              { ...serviceFixture().offerings[0]!, barberId: PETAR },
            ],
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
      [
        `${Collections.Customers}/${FIXTURE_IDS.customer}`,
        {
          userId: FIXTURE_IDS.client,
          displayName: 'Ana Petrova',
          phone: null,
          email: null,
          searchName: 'ana petrova',
          searchPrefixes: [],
          createdAtUtcMs: FIXTURE_NOW_UTC_MS,
          customerOrigin: CustomerOrigin.Seed,
          ...ErasureLifecycle.none(),
        },
      ],
      [PATH, bodyOf(visit())],
    ];
    for (const [path, body] of writes) await db.doc(path).set(body);
  });

  function ports() {
    const telemetry = recordingTelemetry();
    let minted = 0;
    return {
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
      ...firestoreCouponPorts(db),
      ...firestoreAccountPorts(db),
      ...telemetry,
    };
  }

  function staffEdit(
    startHour: number,
    extra: Partial<EditAppointmentCommand> = {},
  ) {
    return editAppointment(ports())({
      appointmentId: FIXTURE_IDS.appointment,
      actorRoles: [Role.Receptionist],
      commands: [
        {
          editCommand: EditCommand.Move,
          localDate: THURSDAY,
          startMinutes: at(startHour),
          seatIds: null,
        },
      ],
      repeatSeriesId: null,
      acknowledgedOverlap: false,
      expectedVersion: null,
      operationId: nextOperation(),
      actor: RECEPTION,
      ...extra,
    });
  }

  async function stored(path = PATH): Promise<Record<string, unknown>> {
    return (await db.doc(path).get()).data() ?? {};
  }

  it('stamps the intent beside the edit, and answers its re-send without writing again', async () => {
    const first = await staffEdit(11, {
      operationId: OPERATION,
      expectedVersion: 1,
    });
    expect(first).toEqual({
      ok: true,
      value: {
        appointmentId: FIXTURE_IDS.appointment,
        revision: 2,
        replayed: false,
      },
    });
    const afterFirst = await stored();
    expect(afterFirst['revision']).toBe(2);
    expect(afterFirst['appliedOperations']).toEqual([
      { operationId: OPERATION, revision: 2, digest: expect.any(String) },
    ]);

    // The response was lost; the sheet sends the same save again, still
    // claiming the revision it was drawn from.
    const resent = await staffEdit(11, {
      operationId: OPERATION,
      expectedVersion: 1,
    });

    expect(resent).toEqual({
      ok: true,
      value: {
        appointmentId: FIXTURE_IDS.appointment,
        revision: 2,
        replayed: true,
      },
    });
    expect(await stored()).toEqual(afterFirst);
  });

  it("keeps the ledger through a client's move, so a late re-send is still recognised", async () => {
    await staffEdit(11, { operationId: OPERATION });
    const moved = await rescheduleAppointment(ports())({
      contact: null,
      appointmentId: FIXTURE_IDS.appointment,
      callerUserId: FIXTURE_IDS.client,
      locationId: FIXTURE_IDS.location,
      localDate: THURSDAY,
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
      attemptId: MOVE_ATTEMPT,
      operationId: OperationId.of(MOVE_ATTEMPT),
      actor: Actor.user(FIXTURE_IDS.client),
    });
    expect(moved.ok).toBe(true);
    const afterMove = await stored();
    expect(afterMove['revision']).toBe(3);
    // The client's move is named too (WS-4.1): the ledger holds both acts.
    expect(afterMove['appliedOperations']).toEqual([
      expect.objectContaining({ operationId: OPERATION, revision: 2 }),
      expect.objectContaining({
        operationId: OperationId.of(`move:${MOVE_ATTEMPT}`),
        revision: 3,
      }),
    ]);

    const resent = await staffEdit(11, { operationId: OPERATION });

    // Answered, not re-applied over the client's 14:00.
    expect(resent).toEqual({
      ok: true,
      value: {
        appointmentId: FIXTURE_IDS.appointment,
        revision: 2,
        replayed: true,
      },
    });
    expect(await stored()).toEqual(afterMove);
  });

  it('applies two differently named saves once each — no save is unnamed (WS-4.1)', async () => {
    const first = nextOperation();
    const second = nextOperation();
    await staffEdit(11, { operationId: first });
    await staffEdit(11, { operationId: second });

    const after = await stored();
    expect(after['revision']).toBe(3);
    expect(after['appliedOperations']).toEqual([
      expect.objectContaining({ operationId: first, revision: 2 }),
      expect.objectContaining({ operationId: second, revision: 3 }),
    ]);
  });

  it('settles two saves drawing one voucher BY CODE at once against the balance the loser re-reads — the draws never sum past it', async () => {
    const SECOND = AppointmentId.of('appt-2');
    const voucher: GiftVoucher = {
      id: GiftVoucherId.of('v-gift30'),
      code: VoucherCode.of('GIFT30'),
      initialValueCents: cents(3000),
      balanceCents: cents(3000),
      currency: Currency.EUR,
      issuedAtUtcMs: utcMs('2026-09-01T10:00:00.000+03:00'),
      expiresAtUtcMs: null,
      expiresLocalDate: null,
      issuedToCustomerId: null,
      holderUserId: null,
      ...VoucherLifecycle.active(),
    };
    await db
      .doc(`${Collections.GiftVouchers}/${voucher.id}`)
      .set(bodyOf(voucher));
    await db.doc(`${Collections.Appointments}/${SECOND}`).set(
      bodyOf(
        visit({
          id: SECOND,
          seats: [
            seatFixture({ seatId: SeatId.of('seat-2'), startMinutes: at(12) }),
          ],
          startMinutes: at(12),
          endMinutes: endMinute(12 * 60 + 30),
          utcEpochMs: thursdayAt(12),
        }),
      ),
    );
    const redeem = (appointmentId: AppointmentId) =>
      editAppointment(ports())({
        appointmentId,
        actorRoles: [Role.Receptionist],
        commands: [
          { editCommand: EditCommand.Vouchers, codes: [voucher.code] },
        ],
        repeatSeriesId: null,
        acknowledgedOverlap: false,
        expectedVersion: null,
        operationId: nextOperation(),
        actor: RECEPTION,
      });

    const [first, second] = await Promise.all([
      redeem(FIXTURE_IDS.appointment),
      redeem(SECOND),
    ]);
    expect(first.ok && second.ok).toBe(true);

    const drawn = await Promise.all(
      [PATH, `${Collections.Appointments}/${SECOND}`].map(async (path) => {
        const lines = (await stored(path))['voucherRedemptions'] as readonly {
          readonly amountCents: number;
        }[];
        return lines.reduce((sum, line) => sum + line.amountCents, 0);
      }),
    );
    // 28,00 € to whichever committed first, the 2,00 € left to the other.
    expect([...drawn].sort((a, b) => a - b)).toEqual([200, 2800]);
    expect(
      (await stored(`${Collections.GiftVouchers}/${voucher.id}`))[
        'balanceCents'
      ],
    ).toBe(0);
  });

  /*
   * ONE PERSON, ONE CHAIR, AS THE CALLABLE ANSWERS (round 4, 2026-09-25; by
   * seat identity since round 5). A visit that already seats one walk-in
   * label in two chairs at once (booked before the sheet numbered its
   * strangers) still takes any save that makes it no worse — the pair left
   * where it stood, dragged whole, or one of its seats moved — and a batch
   * that puts a person in two chairs ANEW is refused on the wire as
   * `BOOKING_INVALID_INPUT` naming the field (the person key stays on the
   * server, 4A-4). The commands are the
   * decoded ones (the payloads' decoding is `booking.wire.spec.ts`'s); the
   * answer and the refusal leave through the callable's own settle and
   * `toHttpsError`, as `main.ts` wires them.
   */
  describe('a double seating the visit already held (callable)', () => {
    const PAIR = AppointmentId.of('appt-pair');
    const PAIR_PATH = `${Collections.Appointments}/${PAIR}`;
    const WALK_IN = 'Случаен клиент';

    function guestSeat(seatId: string, barberId: BarberId) {
      const label = SeatLabel.parse(WALK_IN);
      if (!label.ok) throw new Error('a broken walk-in label');
      return seatFixture({
        seatId: SeatId.of(seatId),
        barberId,
        occupant: SeatOccupant.anonymous(label.value),
      });
    }

    beforeEach(async () => {
      await db.doc(PAIR_PATH).set(
        bodyOf(
          visit({
            id: PAIR,
            ownerUserId: null,
            ownerCustomerId: null,
            subjectUserIds: [],
            subjectCustomerIds: [],
            placement: Placement.Staff,
            barberIds: [FIXTURE_IDS.barber, PETAR],
            busyKeys: [
              BusyKey.of(FIXTURE_IDS.barber, THURSDAY),
              BusyKey.of(PETAR, THURSDAY),
            ],
            seats: [
              guestSeat('seat-a', FIXTURE_IDS.barber),
              guestSeat('seat-b', PETAR),
            ],
          }),
        ),
      );
    });

    /** One save from the desk, answered as the callable answers it (a refusal thrown). */
    async function call(
      commands: BookingCall.EditCommand | readonly BookingCall.EditCommand[],
      expectedVersion: number | null = null,
    ): Promise<unknown> {
      const settled = Result.mapError(
        Result.map(
          await editAppointment(ports())({
            appointmentId: PAIR,
            actorRoles: [Role.Receptionist],
            commands: Array.isArray(commands) ? commands : [commands],
            repeatSeriesId: null,
            acknowledgedOverlap: false,
            expectedVersion,
            operationId: nextOperation(),
            actor: RECEPTION,
          }),
          staffEditedOf,
        ),
        refusalOf,
      );
      if (!settled.ok) throw toHttpsError(settled.error);
      return settled.value;
    }

    const repriceSeatA: BookingCall.EditCommand = {
      editCommand: EditCommand.Reprice,
      seatId: SeatId.of('seat-a'),
      priceCents: cents(3000),
    };
    const removeSeatB: BookingCall.EditCommand = {
      editCommand: EditCommand.RemoveSeat,
      seatId: SeatId.of('seat-b'),
    };
    const moveTo = (
      hour: number,
      minute = 0,
      seatIds: readonly string[] | null = null,
    ): BookingCall.EditCommand => ({
      editCommand: EditCommand.Move,
      localDate: THURSDAY,
      startMinutes: at(hour, minute),
      seatIds: seatIds === null ? null : seatIds.map((id) => SeatId.of(id)),
    });
    const addGuest = (
      seatId: string,
      barberId: BarberId,
      label: string,
      hour: number,
    ): BookingCall.EditCommand => {
      const guest = SeatLabel.parse(label);
      if (!guest.ok) throw new Error('a broken guest label');
      return {
        editCommand: EditCommand.AddSeat,
        seatId: SeatId.of(seatId),
        serviceId: FIXTURE_IDS.service,
        variantId: null,
        barberId,
        localDate: THURSDAY,
        startMinutes: at(hour),
        durationMinutes: duration(30),
        addedSubject: {
          requestedSubjectRole: RequestedSubjectRole.Guest,
          label: guest.value,
          contact: null,
        },
      };
    };

    const pair = () => stored(PAIR_PATH);
    const seatsOf = async () =>
      (await pair())['seats'] as readonly Record<string, unknown>[];

    async function signInAsPetar() {
      const id = UserId.of('u-petar');
      const actor = Actor.staff(id, [Role.Barber]);
      await db.doc(`${Collections.Users}/${id}`).set(
        bodyOf(
          registeredUserFixture({
            id,
            roles: actor.actorRoles,
            linkedBarberId: PETAR,
          }),
        ),
      );
      return actor;
    }

    it('checks individual tips and cancellations against the stored seat while arrival stays visit-wide', async () => {
      const actor = await signInAsPetar();
      const mine = SeatId.of('seat-b');
      const other = SeatId.of('seat-a');
      const cancel = (seatId: SeatId | null) =>
        transitionAppointment(ports())({
          appointmentId: PAIR,
          actor,
          to: BookingStatus.Cancelled,
          reason: CancellationReason.Unspecified,
          seatId,
          operationId: nextOperation(),
          repeatSeriesId: null,
          expectedVersion: null,
        });
      const tip = (seatId: SeatId) =>
        recordSeatTip(ports())({
          appointmentId: PAIR,
          actor,
          seatId,
          operationId: nextOperation(),
          tipCents: cents(150),
        });
      const before = await pair();
      for (const seatId of [other, null]) {
        expect(await cancel(seatId)).toEqual({
          ok: false,
          error: { errorCode: BookingErrorCode.TransitionForbidden },
        });
      }
      expect(await tip(other)).toEqual({
        ok: false,
        error: { errorCode: BookingErrorCode.TipForbidden },
      });
      expect(
        await markArrival(ports())({
          appointmentId: PAIR,
          actor,
          markArrivalAction: MarkArrivalAction.Arrive,
          operationId: nextOperation(),
        }),
      ).toEqual({
        ok: false,
        error: { errorCode: BookingErrorCode.ArrivedForbidden },
      });
      expect(await pair()).toEqual(before);
      const untouched = (await seatsOf())[0];
      expect((await tip(mine)).ok).toBe(true);
      expect((await cancel(mine)).ok).toBe(true);
      const after = await seatsOf();
      expect(after[0]).toEqual(untouched);
      expect(after[1]).toMatchObject({
        tipCents: 150,
        attendanceState: AttendanceState.Cancelled,
      });
      expect((await pair())['bookingStatus']).toBe(BookingStatus.Confirmed);
    });

    it('preserves a colleague’s historical terms and shared gift balance during a scoped move', async () => {
      const actor = await signInAsPetar();
      const voucher: GiftVoucher = {
        id: GiftVoucherId.of('v-shared'),
        code: VoucherCode.of('SHARED'),
        initialValueCents: cents(5000),
        balanceCents: cents(1000),
        currency: Currency.EUR,
        issuedAtUtcMs: utcMs('2026-09-01T10:00:00.000+03:00'),
        expiresAtUtcMs: null,
        expiresLocalDate: null,
        issuedToCustomerId: null,
        holderUserId: null,
        ...VoucherLifecycle.active(),
      };
      const path = `${Collections.GiftVouchers}/${voucher.id}`;
      await db.doc(path).set(bodyOf(voucher));
      const [old, mine] = await seatsOf();
      const peer = {
        ...old,
        catalogPriceCents: 3200,
        catalogDurationMinutes: 45,
      };
      const draw = {
        voucherId: voucher.id,
        code: voucher.code,
        amountCents: cents(4000),
        currency: Currency.EUR,
        balanceAfterCents: cents(0),
        appliedAtUtcMs: FIXTURE_NOW_UTC_MS,
        reversedAtUtcMs: null,
      };
      await db
        .doc(PAIR_PATH)
        .update({ seats: [peer, mine], voucherRedemptions: [draw] });
      const save = (commands: readonly BookingCall.EditCommand[]) =>
        staffEdit(11, {
          appointmentId: PAIR,
          actor,
          actorRoles: actor.actorRoles,
          commands,
        });
      expect(await save([removeSeatB])).toEqual({
        ok: false,
        error: { errorCode: StaffEditErrorCode.Forbidden },
      });
      expect((await save([moveTo(11, 0, ['seat-b'])])).ok).toBe(true);
      expect((await seatsOf())[0]).toEqual(peer);
      expect((await pair())['voucherRedemptions']).toEqual([draw]);
      expect(await stored(path)).toEqual(bodyOf(voucher));
    });

    it('limits a barber to their own seat and rechecks both powers on a mixed save', async () => {
      const actor = await signInAsPetar();
      const override = db.doc(
        `${Collections.Settings}/${STAFF_PERMISSIONS_DOC}/${Collections.MemberScopes}/${actor.actorUserId}`,
      );
      const save = (
        commands: readonly BookingCall.EditCommand[],
        expectedVersion = 1,
      ) =>
        staffEdit(11, {
          appointmentId: PAIR,
          actor,
          actorRoles: actor.actorRoles,
          commands,
          expectedVersion,
        });
      const refused = {
        ok: false,
        error: { errorCode: StaffEditErrorCode.Forbidden },
      };
      const before = await seatsOf();
      const own = moveTo(11, 0, ['seat-b']);
      for (const commands of [
        [moveTo(11)],
        [moveTo(11, 0, ['seat-a'])],
        [own, moveTo(12, 0, ['seat-a'])],
        [{ editCommand: EditCommand.RemoveSeat, seatId: SeatId.of('seat-a') }],
        [
          {
            editCommand: EditCommand.Restaff,
            seatId: SeatId.of('seat-a'),
            barberId: PETAR,
          },
        ],
        [
          {
            editCommand: EditCommand.Restaff,
            seatId: SeatId.of('seat-b'),
            barberId: FIXTURE_IDS.barber,
          },
        ],
        [addGuest('seat-c', PETAR, 'Мария', 12)],
        [{ editCommand: EditCommand.Vouchers, codes: [] }],
      ] as const) {
        expect(await save(commands)).toEqual(refused);
      }
      await override.set({ barberAppointmentCancelScope: AccessScope.None });
      expect(await save([own, removeSeatB])).toEqual(refused);
      expect(await save([removeSeatB])).toEqual(refused);
      expect(await seatsOf()).toEqual(before);
      expect((await save([own])).ok).toBe(true);
      const moved = await seatsOf();
      expect(moved[0]).toEqual(before[0]);
      expect(moved[1]).toMatchObject({ barberId: PETAR, startMinutes: at(11) });
      await override.set({ barberAppointmentEditScope: AccessScope.None });
      expect(await save([own, removeSeatB], 2)).toEqual(refused);
      expect((await save([removeSeatB], 2)).ok).toBe(true);
      expect(await seatsOf()).toEqual([before[0]]);
      expect((await pair())['barberIds']).toEqual([FIXTURE_IDS.barber]);
    });

    it('saves a batch that leaves the pair where it stood', async () => {
      await expect(call(repriceSeatA)).resolves.toEqual({
        appointmentId: PAIR,
        revision: 2,
      });

      const seats = await seatsOf();
      expect(
        seats.map((seat) => [
          seat['barberId'],
          seat['startMinutes'],
          seat['guestLabel'],
        ]),
      ).toEqual([
        [FIXTURE_IDS.barber, at(10), WALK_IN],
        [PETAR, at(10), WALK_IN],
      ]);
      expect(seats[0]?.['priceCents']).toBe(3000);
    });

    it('refuses a batch that seats one person twice, naming the field', async () => {
      await expect(
        call([
          addGuest('seat-c', FIXTURE_IDS.barber, 'Мария', 11),
          addGuest('seat-d', PETAR, 'Мария', 11),
        ]),
      ).rejects.toMatchObject({
        code: 'invalid-argument',
        details: {
          errorCode: BookingErrorCode.InvalidInput,
          field: 'person_overlap',
        },
      });
      expect((await pair())['revision']).toBe(1);
    });

    // Round 5: the round-4 grandfather matched positions, so dragging the
    // whole visit — which leaves it no worse — was refused with the
    // client's "pick another time", and no time would do.
    it('saves a whole-visit drag of the pair, then a move of one seat that still overlaps', async () => {
      await expect(call(moveTo(11), 1)).resolves.toEqual({
        appointmentId: PAIR,
        revision: 2,
      });
      await expect(call(moveTo(11, 15, ['seat-b']), 2)).resolves.toEqual({
        appointmentId: PAIR,
        revision: 3,
      });

      expect(
        (await seatsOf()).map((seat) => [seat['seatId'], seat['startMinutes']]),
      ).toEqual([
        ['seat-a', at(11)],
        ['seat-b', at(11, 15)],
      ]);
    });

    // Round 6: «Отмени» restores exactly what the save changed. A save that
    // removed one seat of the pair remembers the pair, under the revision
    // it stamped; the undo made on that stamp puts the seat back under its
    // old id. Anything written in between, and the seat is new again.
    const readdSeatB = addGuest('seat-b', PETAR, WALK_IN, 10);

    it('lets the undo of a removal put the seat of the pair back', async () => {
      await expect(call(removeSeatB, 1)).resolves.toEqual({
        appointmentId: PAIR,
        revision: 2,
      });
      expect(await pair()).toMatchObject({
        stoodSeatPairsRevision: 2,
        stoodSeatPairs: [{ seatId: 'seat-a', otherSeatId: 'seat-b' }],
      });

      await expect(call(readdSeatB, 2)).resolves.toEqual({
        appointmentId: PAIR,
        revision: 3,
      });

      const after = await pair();
      expect(
        (after['seats'] as readonly Record<string, unknown>[]).map((seat) => [
          seat['seatId'],
          seat['barberId'],
        ]),
      ).toEqual([
        ['seat-a', FIXTURE_IDS.barber],
        ['seat-b', PETAR],
      ]);
      expect(after).toMatchObject({
        stoodSeatPairsRevision: null,
        stoodSeatPairs: [],
      });
    });

    it('judges the seat new once another save landed after the removal', async () => {
      await call(removeSeatB, 1);
      await call(repriceSeatA, 2);

      await expect(call(readdSeatB, 3)).rejects.toMatchObject({
        code: 'invalid-argument',
        details: {
          errorCode: BookingErrorCode.InvalidInput,
          field: 'person_overlap',
        },
      });
      expect((await pair())['revision']).toBe(3);
    });

    // Round 5: the sheet claims the revision its draft was drawn from; a
    // colleague's save since is refused, typed, and nothing is written.
    it('refuses a save from a stale screen as failed-precondition, writing nothing', async () => {
      await call(moveTo(11), 1);
      await expect(call(moveTo(12), 1)).rejects.toMatchObject({
        code: 'failed-precondition',
        details: {
          errorCode: StaffEditErrorCode.Stale,
          expected: 1,
          actual: 2,
        },
      });
      expect((await pair())['revision']).toBe(2);
    });
  });
});
