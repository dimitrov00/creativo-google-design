import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import {
  BookingLifecycle,
  BookingPolicy,
  RetailCall,
  SeatOutcome,
  TillAction,
  TillShift,
  ShiftReason,
  type TillCall,
  WalkInCall,
} from '@creativo/domains/booking/components';
import {
  manageRetail,
  manageWalkInQueue,
  reviewTill,
} from '@creativo/domains/booking/pipelines';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { TillSystem } from '@creativo/domains/booking/systems';
import {
  appointmentFixture,
  barberFixture,
  barberScheduleFixture,
  cents,
  locationFixture,
  seatFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  Collections,
  STAFF_PERMISSIONS_DOC,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import { StaffEditError } from '@creativo/domains/booking/errors';
import { StaffPermissions } from '@creativo/domains/team/components';
import { AccessScope } from '@creativo/domains/team/primitives';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS,
  localDate,
  recordingTelemetry,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  Currency,
  LocationId,
  Result,
  RetailCode,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Actor, Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { cryptoPorts, walkInKeyPorts } from '../adapters/crypto.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';
import { decodeManageRetail } from '../wire/booking.wire';

const PROJECT = 'demo-functions-desk-races';
const HOST = process.env['FIRESTORE_EMULATOR_HOST'];
if (!HOST || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) {
  throw new Error('Desk races require a loopback Firestore emulator.');
}

const NOW = utcMs('2026-09-29T10:00:00+03:00');
const DAY = localDate('2026-09-29');
const DESK = UserId.of('desk-one');
const OTHER = UserId.of('desk-two');
const ROLES = [Role.Receptionist] as const;
const LOCATION = FIXTURE_IDS.location;
const op = (n: number) =>
  unwrapOk(ClientOperationId.parse('desk-operation-000' + n));

describe('competing reception desks (local emulator only)', () => {
  let app: App;
  let db: Firestore;
  beforeAll(() => {
    app = initializeApp({ projectId: PROJECT }, PROJECT);
    db = getFirestore(app);
  });
  afterAll(async () => deleteApp(app));

  beforeEach(async () => {
    const cleared = await fetch(
      `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    expect(cleared.ok).toBe(true);
    const batch = db.batch();
    for (const [collection, entity] of [
      [Collections.Locations, locationFixture()],
      [Collections.Barbers, barberFixture()],
      [Collections.Services, serviceFixture()],
      [Collections.BarberSchedules, barberScheduleFixture()],
      [Collections.Users, registeredUserFixture({ id: DESK, roles: ROLES })],
      [Collections.Users, registeredUserFixture({ id: OTHER, roles: ROLES })],
    ] as const) {
      batch.create(db.collection(collection).doc(entity.id), bodyOf(entity));
    }
    await batch.commit();
  });

  function ports(database = db) {
    const telemetry = recordingTelemetry();
    return {
      ...telemetry,
      ...cryptoPorts(),
      ...walkInKeyPorts(() => 'local-fixture-key'),
      commit: firestoreCommitPlan(
        database,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      nowUtcMs: () => NOW,
    };
  }

  it('keeps one float and atomically closes with a single competing cash withdrawal', async () => {
    const scope = { locationId: LOCATION, currency: Currency.EUR };
    const run = (input: TillCall, callerUserId = DESK) =>
      reviewTill(ports())({ input, callerUserId, callerRoles: ROLES });
    const first = {
      ...scope,
      operationId: op(1),
      tillAction: TillAction.Move,
      revision: 0,
      amountCents: cents(2500),
      cashReason: TillShift.movement.Float,
    } as const;
    const start = unwrapOk(await run(first));
    expect(unwrapOk(await run(first))).toEqual(start);
    const take = {
      ...first,
      operationId: op(2),
      revision: 1,
      amountCents: cents(1500),
      cashReason: TillShift.movement.Safe,
    } as const;
    const [a, b] = await Promise.all([
      run(take),
      run({ ...take, operationId: op(3) }, OTHER),
    ]);
    expect([a, b].filter((answer) => answer.ok)).toHaveLength(1);
    const result = unwrapOk(
      await run({
        ...scope,
        operationId: op(4),
        tillAction: TillAction.Close,
        revision: 2,
        countedCashCents: cents(1000),
        countedCardCents: cents(0),
        shiftReason: ShiftReason.Matched,
      }),
    );
    expect(result.closed).toMatchObject({
      cashCents: 0,
      cashDifferenceCents: 0,
      cashMovements: [
        { recordedBy: DESK },
        { recordedBy: a.ok ? DESK : OTHER },
      ],
    });
    expect(result.shift?.cashMovements).toEqual([]);
    expect((await run(take)).ok).toBe(false);
    expect(
      (await run({ ...first, locationId: FIXTURE_IDS.location, revision: 0 }))
        .ok,
    ).toBe(false);
  });

  it('detects an incomplete restore and resumes a closed day exactly once on an isolated copy', async () => {
    const visit = appointmentFixture({
      lifecycle: BookingLifecycle.complete(NOW),
      seats: [seatFixture({ outcome: SeatOutcome.worked(NOW) })],
    });
    const bill = TillSystem.price(visit);
    if (!bill) throw new Error('Expected a worked bill in this fixture.');
    const appointment = db.collection(Collections.Appointments).doc(visit.id);
    await appointment.create(bodyOf(visit));
    const run = (input: TillCall, database = db) =>
      reviewTill(ports(database))({
        input,
        callerUserId: DESK,
        callerRoles: ROLES,
      });
    const scope = { locationId: LOCATION, currency: Currency.EUR };
    const mark: TillCall.Change = {
      ...bill,
      tillAction: TillAction.Cash,
      previousId: null,
      operationId: op(70),
    };
    const close: TillCall.Close = {
      ...scope,
      operationId: op(71),
      tillAction: TillAction.Close,
      revision: 1,
      countedCashCents: TillSystem.amount(bill),
      countedCardCents: cents(0),
      shiftReason: ShiftReason.Matched,
    };
    const history: TillCall.History = {
      tillAction: TillAction.History,
      appointmentId: visit.id,
      operationId: op(72),
    };
    const inspect: TillCall.Inspect = {
      ...scope,
      tillAction: TillAction.Inspect,
      operationId: op(73),
    };
    const payment = unwrapOk(await run(mark));
    const closing = unwrapOk(await run(close));
    const head = db.collection(Collections.TillRecords).doc(visit.id);
    const drawer = db
      .collection(Collections.TillShifts)
      .doc(LOCATION)
      .collection(Subcollections.TillDrawers)
      .doc(Currency.EUR);
    const snapshot = await db.getAll(
      appointment,
      db.collection(Collections.Users).doc(DESK),
      head,
      drawer,
      head.collection(Subcollections.TillChanges).doc(mark.operationId),
      drawer.collection(Subcollections.TillClosings).doc(close.operationId),
    );

    const recovery = 'demo-functions-desk-restore';
    const other = initializeApp({ projectId: recovery }, recovery);
    try {
      const target = getFirestore(other);
      const cleared = await fetch(
        `http://${HOST}/emulator/v1/projects/${recovery}/databases/(default)/documents`,
        { method: 'DELETE' },
      );
      expect(cleared.ok).toBe(true);
      const restore = async (documents: typeof snapshot) => {
        const batch = target.batch();
        for (const doc of documents) {
          const data = doc.data();
          if (!data) throw new Error('Missing fixture at ' + doc.ref.path);
          batch.create(target.doc(doc.ref.path), data);
        }
        await batch.commit();
      };
      // Copying root documents alone loses nested audit entries.
      await restore(snapshot.slice(0, 4));
      expect((await run(history, target)).ok).toBe(false);
      expect((await run(inspect, target)).ok).toBe(false);
      await restore(snapshot.slice(4));
      expect(unwrapOk(await run(mark, target))).toEqual(payment);
      expect(unwrapOk(await run(close, target))).toEqual(closing);
      const original = unwrapOk(await run(history));
      expect(unwrapOk(await run(history, target))).toEqual(original);
      expect(unwrapOk(await run(inspect, target))).toEqual(
        unwrapOk(await run(inspect)),
      );
      const undo: TillCall.Change = {
        ...bill,
        tillAction: TillAction.Refunded,
        operationId: op(74),
        previousId: mark.operationId,
      };
      const reversal = unwrapOk(await run(undo, target));
      expect(unwrapOk(await run(undo, target))).toEqual(reversal);
      expect(unwrapOk(await run(history, target)).entries).toHaveLength(2);
      expect(unwrapOk(await run(inspect, target)).shift?.cashCents).toBe(
        -TillSystem.amount(bill),
      );
      expect(unwrapOk(await run(history))).toEqual(original);
      expect(unwrapOk(await run(inspect)).closed).toEqual(closing.closed);
    } finally {
      await deleteApp(other);
    }
  });

  it('refuses an overflowing destination without removing stock and transfers the last unit once', async () => {
    const other = LocationId.of('other-desk');
    await db
      .collection(Collections.Locations)
      .doc(other)
      .create(bodyOf(locationFixture({ id: other })));
    const run = (input: RetailCall, callerUserId = DESK) =>
      manageRetail(ports())({ input, callerUserId, callerRoles: ROLES });
    const item = {
      locationId: LOCATION,
      currency: Currency.EUR,
      code: RetailCode.of('OIL'),
      units: 1,
    };
    const delivery = {
      ...item,
      operationId: op(10),
      retailAction: RetailCall.action.Receive,
      unitCents: cents(100),
      expectedRevision: 0,
    } as const;
    unwrapOk(await run(delivery));
    unwrapOk(await run({ ...delivery, locationId: other, units: 99999 }));
    const move = {
      ...item,
      operationId: op(11),
      retailAction: RetailCall.action.Transfer,
      destinationId: other,
      expectedRevision: 1,
    } as const;
    expect((await run(move)).ok).toBe(false);
    unwrapOk(
      await run({
        ...item,
        operationId: op(12),
        locationId: other,
        retailAction: RetailCall.action.Count,
        expectedRevision: 1,
        units: 0,
      }),
    );
    const [a, b] = await Promise.all([
      run(move),
      run({ ...move, operationId: op(13) }, OTHER),
    ]);
    expect([a, b].filter((answer) => answer.ok)).toHaveLength(1);
    const sent = unwrapOk(a.ok ? a : b);
    expect(sent.products[0]?.onHand).toBe(0);
    const received = unwrapOk(
      await run({
        locationId: other,
        currency: Currency.EUR,
        operationId: op(14),
        retailAction: RetailCall.action.Inspect,
        saleId: null,
      }),
    );
    expect(received.products[0]?.onHand).toBe(1);
    expect(received.movements[0]?.operationId).toBe(
      sent.movements[0]?.operationId,
    );
  });

  it('lets barbers handle inventory without accessing payments, with live desk and personal permissions', async () => {
    const settings = db
      .collection(Collections.Settings)
      .doc(STAFF_PERMISSIONS_DOC);
    const individual = settings.collection(Collections.MemberScopes);
    await settings.set({
      ...StaffPermissions.UNSET,
      receptionistInventoryScope: AccessScope.None,
      receptionistRefundsScope: AccessScope.None,
    });
    const visit = appointmentFixture({
      lifecycle: BookingLifecycle.complete(NOW),
      seats: [seatFixture({ outcome: SeatOutcome.worked(NOW) })],
    });
    await db
      .collection(Collections.Appointments)
      .doc(visit.id)
      .create(bodyOf(visit));
    await db
      .collection(Collections.Users)
      .doc(OTHER)
      .set(bodyOf(registeredUserFixture({ id: OTHER, roles: [Role.Barber] })));
    const run = (data: RetailCall, id = DESK) =>
      manageRetail(ports())(
        unwrapOk(
          decodeManageRetail({
            data,
            auth: {
              uid: id,
              token: { roles: [id === DESK ? Role.Receptionist : Role.Barber] },
            },
          }),
        ),
      );
    const scope = { locationId: LOCATION, currency: Currency.EUR };
    const item = { ...scope, code: RetailCode.of('BALM'), units: 1 };
    const supply = {
      ...item,
      operationId: op(1),
      retailAction: RetailCall.action.Receive,
      unitCents: cents(1250),
      expectedRevision: 0,
    } as const;
    const denied = Result.err(StaffEditError.forbidden());
    expect(await run(supply)).toEqual(denied);
    unwrapOk(await run(supply, OTHER));
    const sale = {
      ...item,
      retailAction: RetailCall.action.Sell,
      operationId: op(2),
      retailTender: TillAction.Card,
      expectedRevision: 1,
      appointmentId: visit.id,
      visitRevision: visit.revision,
      visitWriteOperationId: visit.writeOperationId,
    } as const;
    expect(await run(sale, OTHER)).toEqual(denied);
    unwrapOk(await run(sale));
    const lookup = {
      ...scope,
      saleId: null,
      operationId: op(3),
      retailAction: RetailCall.action.Inspect,
    } as const;
    const shelf = unwrapOk(await run(lookup, OTHER));
    expect(shelf.products[0]?.onHand).toBe(0);
    expect(shelf.movements.map((m) => m.operationId)).toEqual([
      supply.operationId,
    ]);
    expect(await run({ ...lookup, saleId: sale.operationId }, OTHER)).toEqual(
      denied,
    );
    await individual.doc(OTHER).set({
      ...StaffPermissions.UNSET,
      barberInventoryScope: AccessScope.None,
    });
    expect(await run(lookup, OTHER)).toEqual(denied);
    expect(await run(supply, OTHER)).toEqual(denied);
    const refund = {
      ...item,
      retailAction: RetailCall.action.Return,
      operationId: op(4),
      expectedRevision: 2,
      saleId: sale.operationId,
    } as const;
    const drawer = db
      .collection(Collections.TillShifts)
      .doc(LOCATION)
      .collection(Subcollections.TillDrawers)
      .doc(Currency.EUR);
    expect(await run(refund)).toEqual(denied);
    expect((await drawer.get()).data()).toMatchObject({
      cardCents: 1250,
      changes: 1,
    });
    await individual.doc(DESK).set({
      ...StaffPermissions.UNSET,
      receptionistRefundsScope: AccessScope.All,
    });
    expect(unwrapOk(await run(refund)).products[0]?.onHand).toBe(1);
    expect((await drawer.get()).data()).toMatchObject({
      cardCents: 0,
      changes: 2,
    });
    await individual.doc(DESK).delete();
    expect(await run(refund)).toEqual(denied);
  });

  it('receives an outstanding order once when two desks accept the same package', async () => {
    const run = (input: RetailCall, callerUserId = DESK) =>
      manageRetail(ports())({ input, callerUserId, callerRoles: ROLES });
    const item = {
      locationId: LOCATION,
      currency: Currency.EUR,
      code: RetailCode.of('BALM'),
      units: 3,
    };
    unwrapOk(
      await run({
        ...item,
        operationId: op(1),
        retailAction: RetailCall.action.Receive,
        unitCents: cents(1250),
        expectedRevision: 0,
      }),
    );
    unwrapOk(
      await run({
        ...item,
        operationId: op(2),
        retailAction: RetailCall.action.Order,
        expectedRevision: 1,
      }),
    );
    const first = {
      ...item,
      operationId: op(3),
      retailAction: RetailCall.action.Deliver,
      expectedRevision: 2,
      orderId: op(2),
    } as const;
    const second = { ...first, operationId: op(4) };
    const [a, b] = await Promise.all([run(first), run(second, OTHER)]);
    expect([a, b].filter((answer) => answer.ok)).toHaveLength(1);
    const result = unwrapOk(a.ok ? a : b);
    expect(result.products[0]).toMatchObject({
      onHand: 6,
      onOrder: 0,
      orderId: null,
    });
    expect(
      unwrapOk(await run(a.ok ? first : second, a.ok ? DESK : OTHER)),
    ).toEqual(result);
    expect(
      (
        await db
          .collection(Collections.TillShifts)
          .doc(LOCATION)
          .collection(Subcollections.TillDrawers)
          .doc(Currency.EUR)
          .get()
      ).exists,
    ).toBe(false);
  });

  it('sells the last item once, preserves the service and refunds its original tender once', async () => {
    const visit = appointmentFixture({
      lifecycle: BookingLifecycle.complete(NOW),
      seats: [seatFixture({ outcome: SeatOutcome.worked(NOW) })],
    });
    const bill = TillSystem.price(visit);
    if (!bill) throw new Error('Expected a worked bill in this fixture.');
    const appointment = db.collection(Collections.Appointments).doc(visit.id);
    await appointment.create(bodyOf(visit));
    const service: TillCall.Change = {
      ...bill,
      tillAction: TillAction.Cash,
      previousId: null,
      operationId: op(0),
    };
    unwrapOk(
      await reviewTill(ports())({
        callerUserId: DESK,
        callerRoles: ROLES,
        input: service,
      }),
    );
    const head = db.collection(Collections.TillRecords).doc(visit.id);
    const paid = (await head.get()).data();
    const cash = TillSystem.amount(bill);
    const till = db.collection(Collections.TillShifts).doc(LOCATION);
    const drawer = till
      .collection(Subcollections.TillDrawers)
      .doc(Currency.EUR);
    const shelf = till.collection(Subcollections.RetailStock).doc(Currency.EUR);
    const movements = shelf.collection(Subcollections.RetailMovements);
    const counters = shelf.collection(Subcollections.RetailReturns);
    const run = (input: RetailCall, callerUserId = DESK) =>
      manageRetail(ports())({ input, callerUserId, callerRoles: ROLES });
    const item = {
      locationId: LOCATION,
      currency: Currency.EUR,
      code: RetailCode.of('BALM-01'),
      units: 1,
    } as const;
    unwrapOk(
      await run({
        ...item,
        operationId: op(1),
        retailAction: RetailCall.action.Receive,
        unitCents: cents(1250),
        expectedRevision: 0,
      }),
    );
    const first = {
      ...item,
      retailAction: RetailCall.action.Sell,
      operationId: op(2),
      retailTender: TillAction.Cash,
      expectedRevision: 1,
      appointmentId: visit.id,
      visitRevision: visit.revision,
      visitWriteOperationId: visit.writeOperationId,
    } as const;
    const second = {
      ...first,
      retailTender: TillAction.Card,
      operationId: op(3),
    } as const;
    const [a, b] = await Promise.all([run(first), run(second, OTHER)]);
    expect([a, b].filter((answer) => answer.ok)).toHaveLength(1);
    const sale = a.ok ? first : second;
    const seller = a.ok ? DESK : OTHER;
    const loser = a.ok ? OTHER : DESK;
    const saved = unwrapOk(a.ok ? a : b);
    expect(saved.products[0]?.onHand).toBe(0);
    expect(unwrapOk(await run(sale, seller))).toEqual(saved);
    expect((await run(sale, loser)).ok).toBe(false);
    expect((await run(a.ok ? second : first, loser)).ok).toBe(false);
    expect((await drawer.get()).data()).toMatchObject({
      changes: 2,
      revision: 2,
      cashCents: cash + (a.ok ? 1250 : 0),
      cardCents: a.ok ? 0 : 1250,
    });
    expect((await movements.get()).size).toBe(2);
    expect((await movements.doc(sale.operationId).get()).data()).toHaveProperty(
      'drawerRevision',
      2,
    );
    expect(saved.movements[0]).not.toHaveProperty('drawerRevision');
    expect((await counters.get()).size).toBe(1);

    const refund = {
      ...item,
      retailAction: RetailCall.action.Return,
      operationId: op(4),
      expectedRevision: 2,
      saleId: sale.operationId,
    } as const;
    const otherRefund = { ...refund, operationId: op(5) };
    const [one, two] = await Promise.all([
      run(refund),
      run(otherRefund, OTHER),
    ]);
    expect([one, two].filter((answer) => answer.ok)).toHaveLength(1);
    const returned = unwrapOk(one.ok ? one : two);
    expect(
      unwrapOk(await run(one.ok ? refund : otherRefund, one.ok ? DESK : OTHER)),
    ).toEqual(returned);
    expect(returned.movements[0]).toMatchObject({
      retailTender: sale.retailTender,
      before: 0,
      after: 1,
      saleId: sale.operationId,
    });
    expect(
      (await run({ ...refund, expectedRevision: 3, operationId: op(6) })).ok,
    ).toBe(false);
    expect((await counters.doc(sale.operationId).get()).data()).toEqual({
      unitsReturned: 1,
    });
    expect((await movements.get()).size).toBe(3);
    const creditId = one.ok ? refund.operationId : otherRefund.operationId;
    expect((await movements.doc(creditId).get()).data()).toHaveProperty(
      'drawerRevision',
      3,
    );
    expect((await shelf.get()).data()).toMatchObject({
      stockRevision: 3,
      products: [{ onHand: 1 }],
    });
    expect((await drawer.get()).data()).toMatchObject({
      changes: 3,
      revision: 3,
      cashCents: cash,
      cardCents: 0,
      cashReceiptsCents: a.ok ? [cash, 1250, -1250] : [cash],
      cardReceiptsCents: a.ok ? [] : [1250, -1250],
    });
    expect((await head.get()).data()).toEqual(paid);
    expect((await appointment.get()).data()).toEqual(bodyOf(visit));
  });

  for (const sameTicket of [true, false]) {
    it(
      'seats one walk-in when two desks claim ' +
        (sameTicket ? 'one ticket' : 'one chair'),
      async () => {
        const execute = manageWalkInQueue({
          ...ports(),
          loadPolicy: async () => Result.ok(BookingPolicy.DEFAULT),
          loadAccountContacts: async () => Result.ok(new Map()),
        });
        const run = (input: WalkInCall, callerUserId = DESK) =>
          execute({
            input,
            callerUserId,
            callerRoles: ROLES,
            actor: Actor.staff(callerUserId, ROLES),
          });
        const scope = { locationId: LOCATION, localDate: DAY };
        const { action, state } = WalkInCall;
        for (const ticketNumber of sameTicket ? [1] : [1, 2]) {
          unwrapOk(
            await run({
              ...scope,
              operationId: op(ticketNumber),
              queueAction: action.Add,
            }),
          );
          unwrapOk(
            await run({
              ...scope,
              operationId: op(10 + ticketNumber),
              queueAction: action.Call,
              ticketNumber,
              ticketRevision: 0,
            }),
          );
        }
        const first = {
          ...scope,
          operationId: op(20),
          queueAction: action.Seat,
          ticketNumber: 1,
          ticketRevision: 1,
          barberId: FIXTURE_IDS.barber,
          serviceId: FIXTURE_IDS.service,
          variantId: null,
        } as const;
        const second = {
          ...first,
          operationId: op(21),
          ticketNumber: sameTicket ? 1 : 2,
        };
        const [a, b] = await Promise.all([run(first), run(second, OTHER)]);
        expect([a, b].filter((answer) => answer.ok)).toHaveLength(1);
        const winner = a.ok ? first : second;
        const saved = unwrapOk(a.ok ? a : b);
        expect(unwrapOk(await run(winner, a.ok ? DESK : OTHER))).toEqual(saved);
        expect((await run(a.ok ? second : first, a.ok ? OTHER : DESK)).ok).toBe(
          false,
        );
        const visits = await db.collection(Collections.Appointments).get();
        expect(visits.docs.map((row) => row.id)).toEqual([winner.operationId]);
        expect(visits.docs[0]?.data()).toMatchObject({
          arrivedAtUtcMs: NOW,
          bookingStatus: BookingStatus.Confirmed,
          startMinutes: 600,
          ownerUserId: null,
          ownerCustomerId: null,
          contactPhone: null,
          contactEmail: null,
          seats: [
            {
              guestLabel: '№ ' + winner.ticketNumber,
              barberId: FIXTURE_IDS.barber,
            },
          ],
        });
        const board = unwrapOk(
          await run({
            locationId: LOCATION,
            operationId: op(22),
            queueAction: action.Read,
          }),
        );
        expect(
          board.tickets.filter((row) => row.ticketState === state.Seated),
        ).toEqual([
          expect.objectContaining({ ticketNumber: winner.ticketNumber }),
        ]);
        expect(
          board.tickets.filter((row) => row.ticketState === state.Called),
        ).toHaveLength(sameTicket ? 0 : 1);
        expect((await db.collection(Collections.BarberBusy).get()).size).toBe(
          1,
        );
        expect((await db.collection(Collections.Customers).get()).empty).toBe(
          true,
        );
      },
    );
  }
});
