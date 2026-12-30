import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import {
  CancellationReason,
  EditCommand,
  PrepaidAction as A,
  PrepaidProduct as P,
  type PrepaidCall,
  SeatOccupant,
  SubjectRelationship,
  TillAction,
} from '@creativo/domains/booking/components';
import {
  cancelAppointment,
  editAppointment,
  managePrepaid,
} from '@creativo/domains/booking/pipelines';
import { PrepaidSystem } from '@creativo/domains/booking/systems';
import {
  appointmentFixture,
  at,
  barberFixture,
  barberScheduleFixture,
  cents,
  locationFixture,
  seatFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { Collections as C } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  endMinute,
  localDate,
  recordingTelemetry,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  ClientOperationId,
  Currency,
  CustomerId,
  OperationId,
  PrepaidReceiptId,
  SeatId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Actor, Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import type { VoucherCode } from '@creativo/domains/loyalty/components';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import {
  randomUuid,
  sha256Hex,
  walkInKeyPorts,
} from '../adapters/crypto.adapter';
import { firestoreAccountPorts } from '../adapters/firestore-accounts.adapter';
import { firestoreCouponPorts } from '../adapters/firestore-coupons.adapter';
import { firestoreSettingsPorts } from '../adapters/firestore-settings.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

const host = process.env['FIRESTORE_EMULATOR_HOST'];
if (!host || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(host))
  throw new Error('Prepaid tests require loopback Firestore.');
const projectId = 'demo-functions-prepaid';
const first = UserId.of('admin-first'),
  second = UserId.of('admin-second');
const customerId = CustomerId.forUser(ids.client, sha256Hex);
const op = (id: number) =>
  unwrapOk(ClientOperationId.parse('g06-operation-0000' + id));
const sale: PrepaidCall.Sell = {
  prepaidAction: A.Sell,
  prepaidProduct: P.Package,
  prepaidLocationId: ids.location,
  prepaidServiceId: ids.service,
  prepaidUnits: 2,
  receipt: unwrapOk(PrepaidReceiptId.parse('EXT-001')),
  initialValueCents: cents(5600),
  currency: Currency.EUR,
  prepaidTender: TillAction.Card,
  operationId: op(1),
  customerId,
  recordedExternally: true,
  expiresLocalDate: null,
};
const day = localDate('2026-10-01');
const appointment = appointmentFixture({
  localDate: day,
  utcEpochMs: utcMs('2026-10-01T10:00:00.000+03:00'),
  busyKeys: [BusyKey.of(ids.barber, day)],
  ownerCustomerId: customerId,
  subjectCustomerIds: [customerId],
  seats: [
    seatFixture({
      occupant: SeatOccupant.account(
        ids.client,
        customerId,
        SubjectRelationship.Self,
      ),
    }),
  ],
});
function terminal(db: Firestore, actor: UserId) {
  const log = recordingTelemetry();
  const ports = {
    commit: firestoreCommitPlan(db, StoredDocumentSystem.guardOf, log.log),
    hash: sha256Hex,
    nextId: randomUuid,
    nowUtcMs: () => now,
    ...walkInKeyPorts(() => 'prepaid-local-only'),
    ...firestoreAccountPorts(db),
    ...firestoreCouponPorts(db),
    ...firestoreSettingsPorts(db),
    ...log,
  };
  const request = managePrepaid(ports);
  return {
    run: (input: PrepaidCall, callerRoles: readonly Role[] = [Role.Admin]) =>
      request({ input, callerUserId: actor, callerRoles }),
    wallet: () =>
      request({
        input: {
          prepaidAction: A.Wallet,
          customerId: null,
          afterId: null,
          afterStamp: null,
          operationId: op(9),
        },
        callerUserId: ids.client,
        callerRoles: [Role.Client],
      }),
    spend: (code: VoucherCode, appointmentId = appointment.id) =>
      editAppointment(ports)({
        appointmentId,
        actorRoles: [Role.Admin],
        actor: Actor.admin(actor),
        expectedVersion: 1,
        repeatSeriesId: null,
        acknowledgedOverlap: false,
        operationId: OperationId.of('prepaid-spend-' + appointmentId),
        commands: [{ editCommand: EditCommand.Vouchers, codes: [code] }],
      }),
    cancel: () =>
      cancelAppointment(ports)({
        appointmentId: appointment.id,
        callerUserId: ids.client,
        actor: Actor.user(ids.client),
        operationId: OperationId.of('prepaid-cancel-0001'),
        reason: CancellationReason.ClientChangedPlans,
      }),
  };
}
const refund = (item: PrepaidCall.Item): PrepaidCall.Refund => ({
  prepaidAction: A.Refund,
  operationId: op(3),
  customerId,
  recordedExternally: true,
  receipt: sale.receipt,
  refundReceipt: unwrapOk(PrepaidReceiptId.parse('REV-001')),
  voucherId: item.id,
});

describe('two independent counter sessions, one private prepaid balance', () => {
  let apps: App[];
  let db: Firestore;
  let a: ReturnType<typeof terminal>;
  let b: ReturnType<typeof terminal>;
  beforeAll(() => {
    apps = [first, second].map((name) =>
      initializeApp({ projectId }, projectId + '-' + name),
    );
    db = getFirestore(apps[0]!);
    a = terminal(db, first);
    b = terminal(getFirestore(apps[1]!), second);
  });
  afterAll(async () => {
    await Promise.all(apps.map((app) => deleteApp(app)));
  });
  beforeEach(async () => {
    const wiped = await fetch(
      'http://' +
        host +
        '/emulator/v1/projects/' +
        projectId +
        '/databases/(default)/documents',
      { method: 'DELETE' },
    );
    expect(wiped.ok).toBe(true);
    const batch = db.batch();
    for (const [collection, row] of [
      [C.Users, registeredUserFixture({ id: first, roles: [Role.Admin] })],
      [C.Users, registeredUserFixture({ id: second, roles: [Role.Admin] })],
      [C.Users, registeredUserFixture({ id: ids.client })],
      [C.Customers, customerFixture({ id: customerId, userId: ids.client })],
      [C.Locations, locationFixture()],
      [C.Services, serviceFixture()],
      [C.Barbers, barberFixture()],
      [C.BarberSchedules, barberScheduleFixture()],
      [C.Appointments, appointment],
    ] as const)
      batch.create(db.collection(collection).doc(row.id), bodyOf(row));
    await batch.commit();
  });
  const drawer = async () =>
    (await db.doc(PrepaidSystem.drawer(ids.location).join('/')).get()).data();
  it('never refunds prepaid credit with reception, barber, support or stale Admin rights', async () => {
    unwrapOk(await a.run(sale));
    const row = unwrapOk(await a.wallet()).items[0]!;
    const before = await drawer();
    const account = db.collection(C.Users).doc(second);
    for (const role of [Role.Receptionist, Role.Barber, Role.Sysadmin]) {
      await account.update({ roles: [role] });
      expect((await b.run(refund(row), [role])).ok).toBe(false);
      expect((await b.run(refund(row))).ok).toBe(false);
    }
    expect(await drawer()).toEqual(before);
    expect(unwrapOk(await a.wallet()).items[0]).toEqual(row);
    expect((await a.run(refund(row))).ok).toBe(true);
    expect(await drawer()).toMatchObject({ revision: 2, cardCents: 0 });
  });

  it('admits one writer for one receipt and one writer for one reversal', async () => {
    const sold = await Promise.all([
      a.run(sale),
      b.run({ ...sale, operationId: op(2) }),
    ]);
    expect(sold.filter((x) => x.ok)).toHaveLength(1);
    const row = unwrapOk(await a.wallet()).items[0]!;
    expect(row.remainingVisits).toBe(2);
    expect((await db.collection(C.GiftVouchers).get()).empty).toBe(true);
    expect((await db.collection(C.PrepaidVouchers).get()).size).toBe(1);
    expect(await drawer()).toMatchObject({ revision: 1, cardCents: 5600 });
    const reversed = await Promise.all([
      a.run(refund(row)),
      b.run({ ...refund(row), operationId: op(4) }),
    ]);
    expect(reversed.filter((x) => x.ok)).toHaveLength(1);
    expect(await drawer()).toMatchObject({
      revision: 2,
      cardCents: 0,
      cardReceiptsCents: [5600, -5600],
    });
    const evidence = await db.collection(C.PrepaidMovements).get();
    expect(evidence.size).toBe(2);
    for (const move of evidence.docs) {
      const record = JSON.stringify(move.data());
      for (const secret of [
        ids.client,
        customerId,
        sale.receipt,
        refund(row).refundReceipt,
        row.code!,
      ])
        expect(record).not.toContain(secret);
    }
  }, 60000);
  it('two visits racing for one gift cannot spend more than was issued', async () => {
    const later = {
      ...appointment,
      id: AppointmentId.of('prepaid-second'),
      utcEpochMs: utcMs('2026-10-01T12:00:00.000+03:00'),
      startMinutes: at(12),
      endMinutes: endMinute(750),
      seats: [
        seatFixture({
          seatId: SeatId.of('second-seat'),
          startMinutes: at(12),
          occupant: SeatOccupant.account(
            ids.client,
            customerId,
            SubjectRelationship.Self,
          ),
        }),
      ],
    };
    await db.collection(C.Appointments).doc(later.id).set(bodyOf(later));
    unwrapOk(
      await a.run({
        ...sale,
        prepaidProduct: P.Gift,
        prepaidUnits: null,
        prepaidServiceId: null,
        initialValueCents: cents(3000),
      }),
    );
    const row = unwrapOk(await a.wallet()).items[0]!;
    const spent = await Promise.all([
      a.spend(row.code!),
      b.spend(row.code!, later.id),
    ]);
    for (const result of spent) unwrapOk(result);
    const debits = await Promise.all(
      [appointment.id, later.id].map(async (id) => {
        const doc = await db.collection(C.Appointments).doc(id).get();
        const lines = doc.get('voucherRedemptions') as readonly {
          amountCents: number;
        }[];
        return lines[0]?.amountCents;
      }),
    );
    expect(debits).toEqual(expect.arrayContaining([2800, 200]));
    expect(unwrapOk(await a.wallet()).items[0]).toMatchObject({
      balanceCents: 0,
      code: null,
    });
    expect(await drawer()).toMatchObject({ revision: 1, cardCents: 3000 });
  }, 60000);
  it('a redemption or full refund wins, never both', async () => {
    unwrapOk(await a.run(sale));
    const row = unwrapOk(await b.wallet()).items[0]!;
    const [gift, undo] = await Promise.all([
      a.spend(row.code!),
      b.run(refund(row)),
    ]);
    expect([gift.ok, undo.ok].filter(Boolean)).toHaveLength(1);
    expect(unwrapOk(await b.wallet()).items[0]?.balanceCents).toBe(
      gift.ok ? 2800 : 0,
    );
    expect(await drawer()).toMatchObject({ cardCents: gift.ok ? 5600 : 0 });
  }, 60000);
  it('keeps only an inert reference on a visit, rejects a refund after spend and restores once on cancellation', async () => {
    unwrapOk(await a.run(sale));
    const row = unwrapOk(await b.wallet()).items[0]!;
    unwrapOk(await a.spend(row.code!));
    unwrapOk(await a.spend(row.code!));
    const saved = (
      await db.collection(C.Appointments).doc(appointment.id).get()
    ).data();
    expect(JSON.stringify(saved)).not.toContain(row.code);
    expect(saved).toMatchObject({
      voucherRedemptions: [
        expect.objectContaining({
          amountCents: 2800,
          code: expect.stringMatching(/^HELD-/),
        }),
      ],
    });
    expect(unwrapOk(await b.wallet()).items[0]?.remainingVisits).toBe(1);
    expect((await b.run(refund(row))).ok).toBe(false);
    unwrapOk(await a.cancel());
    expect(unwrapOk(await a.wallet()).items[0]?.remainingVisits).toBe(2);
    await a.cancel();
    expect(unwrapOk(await a.wallet()).items[0]?.balanceCents).toBe(5600);
    expect(await drawer()).toMatchObject({ revision: 1, cardCents: 5600 });
  }, 60000);
});
