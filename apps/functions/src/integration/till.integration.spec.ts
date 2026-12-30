import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { readTillMonth } from '@creativo/domains/analytics/pipelines';
import { TillMonthCall } from '@creativo/domains/analytics/components';
import {
  ChairEarningsSystem,
  CommissionBasis,
  TipPolicy,
} from '@creativo/domains/analytics/systems';
import {
  BookingLifecycle,
  DepositCall,
  DepositProvider,
  SeatOutcome,
  ShiftReason,
  TillAction,
  type TillCall,
} from '@creativo/domains/booking/components';
import type { DepositRecord } from '@creativo/domains/booking/entities';
import { StaffEditError } from '@creativo/domains/booking/errors';
import { reviewTill } from '@creativo/domains/booking/pipelines';
import { DepositSystem, TillSystem } from '@creativo/domains/booking/systems';
import {
  appointmentFixture,
  cents,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  Collections,
  STAFF_PERMISSIONS_DOC,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import { RepositoryErrorCode } from '@creativo/domains/contracts/errors';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_IDS,
  recordingTelemetry,
  utcMs,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  LocalDate,
  OperationId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  AccountLifecycle,
  BlockReason,
  Role,
} from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { StaffPermissions } from '@creativo/domains/team/components';
import { AccessScope } from '@creativo/domains/team/primitives';
import { decodeReviewTill } from '../wire/booking.wire';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

const PROJECT = 'demo-functions-till';
const HOST = process.env['FIRESTORE_EMULATOR_HOST'];
if (!HOST || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) {
  throw new Error('Till tests require a loopback Firestore emulator.');
}

const NOW = FIXTURE_NOW_UTC_MS;
const DESK = UserId.of('desk-one');
const OTHER = UserId.of('desk-two');
const VISIT = appointmentFixture({
  lifecycle: BookingLifecycle.complete(NOW),
  seats: [
    seatFixture({ outcome: SeatOutcome.worked(NOW), tipCents: cents(125) }),
  ],
});
const op = (n: number) =>
  unwrapOk(ClientOperationId.parse('till-operation-000' + n));
const CASH: TillCall.Change = {
  ...TillSystem.price(VISIT)!,
  tillAction: TillAction.Cash,
  operationId: op(1),
  previousId: null,
};
const CARD: TillCall.Change = {
  ...CASH,
  tillAction: TillAction.Card,
  operationId: op(2),
};
const CHECK: TillCall.Check = {
  tillAction: TillAction.Check,
  appointmentIds: [VISIT.id],
  operationId: op(3),
};

describe('external till marks (local emulator only)', () => {
  let app: App;
  let db: Firestore;

  beforeAll(() => {
    app = initializeApp({ projectId: PROJECT }, PROJECT);
    db = getFirestore(app);
  });
  afterAll(async () => deleteApp(app));

  const head = () => db.doc(`${Collections.TillRecords}/${VISIT.id}`);
  const events = () => head().collection(Subcollections.TillChanges);
  const drawer = () =>
    db.doc(
      `${Collections.TillShifts}/${CASH.locationId}/${Subcollections.TillDrawers}/${CASH.currency}`,
    );
  const user = (id: UserId) => db.doc(`${Collections.Users}/${id}`);

  beforeEach(async () => {
    const cleared = await fetch(
      `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    expect(cleared.ok).toBe(true);
    await Promise.all([
      db.doc(`${Collections.Appointments}/${VISIT.id}`).set(bodyOf(VISIT)),
      ...[DESK, OTHER].map((id) =>
        user(id).set(
          bodyOf(registeredUserFixture({ id, roles: [Role.Receptionist] })),
        ),
      ),
    ]);
  });

  function run(input: TillCall, callerUserId = DESK) {
    return reviewTill({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      nowUtcMs: () => NOW,
    })({ input, callerUserId, callerRoles: [Role.Receptionist] });
  }

  it('checks personal reversal grants on each correction and replay, preserving the paid bill on denial', async () => {
    const settings = db
      .collection(Collections.Settings)
      .doc(STAFF_PERMISSIONS_DOC);
    const member = settings.collection(Collections.MemberScopes).doc(DESK);
    await settings.set({
      ...StaffPermissions.UNSET,
      receptionistRefundsScope: AccessScope.None,
    });
    const paid = unwrapOk(await run(CASH));
    const original = (await drawer().get()).data();
    const refund = {
      ...CASH,
      previousId: CASH.operationId,
      operationId: op(8),
      tillAction: TillAction.Refunded,
    };
    const support = {
      uid: DESK,
      token: { roles: [Role.Admin], imp: 'read-only' },
    };
    expect(
      unwrapErr(decodeReviewTill({ auth: support, data: refund })),
    ).toEqual(StaffEditError.forbidden());
    for (const tillAction of [
      TillAction.Refunded,
      TillAction.WrongVisit,
      TillAction.WrongTender,
    ] as const) {
      expect(unwrapErr(await run({ ...refund, tillAction }))).toEqual(
        StaffEditError.forbidden(),
      );
    }
    expect(unwrapOk(await run(CHECK)).entries).toEqual(paid.entries);
    expect((await events().get()).size).toBe(1);
    expect((await drawer().get()).data()).toEqual(original);
    await member.set({
      ...StaffPermissions.UNSET,
      receptionistRefundsScope: AccessScope.All,
    });
    unwrapOk(await run(refund));
    expect((await drawer().get()).data()).toMatchObject({
      cashCents: 0,
      changes: 2,
    });
    await member.delete();
    expect(unwrapErr(await run(refund))).toEqual(StaffEditError.forbidden());
    expect((await events().get()).size).toBe(2);
  });

  it('only collects the €8 remainder of a €10 service after a €2 deposit, then reverses that tender alone', async () => {
    const visit = appointmentFixture({
      lifecycle: BookingLifecycle.complete(NOW),
      seats: [
        {
          ...seatFixture({ outcome: SeatOutcome.worked(NOW) }),
          priceCents: cents(1000),
        },
      ],
    });
    const client = FIXTURE_IDS.customer;
    const paid: DepositRecord = {
      id: visit.id,
      locationId: visit.locationId,
      serviceId: FIXTURE_IDS.service,
      holderCustomerId: client,
      revision: 2,
      principalCents: cents(1000),
      amountCents: cents(200),
      currency: CASH.currency,
      paidCents: cents(200),
      paidAtUtcMs: UtcEpochMs.plusMs(visit.utcEpochMs, -3_600_000),
      updatedAtUtcMs: NOW,
      expiresAtUtcMs: UtcEpochMs.plusMs(visit.utcEpochMs, -1_800_000),
      refundedCents: cents(0),
      refundTargetCents: cents(0),
      depositState: DepositCall.state.Paid,
      depositProvider: DepositProvider.Simulator,
      sessionId: OperationId.of('private-session-id'),
      attemptId: op(20),
      requestId: op(21),
      requestedBy: FIXTURE_IDS.client,
      requestedAction: DepositCall.action.Pay,
      pendingAction: null,
      requestedRefundCents: null,
    };
    const record = db.doc(Collections.Deposits + '/' + visit.id);
    expect(DepositSystem.quote(visit)).toMatchObject({
      amountCents: 200,
      principalCents: 1000,
      holderCustomerId: client,
      serviceId: FIXTURE_IDS.service,
    });
    const appointment = db.doc(Collections.Appointments + '/' + visit.id);
    const shop = locationFixture();
    await db.doc(Collections.Locations + '/' + shop.id).set(bodyOf(shop));
    await appointment.set(bodyOf(visit));
    const initial = unwrapOk(await run(CHECK));
    expect(initial.credits).toEqual([TillSystem.credit(visit, cents(0))]);
    const full = { ...CASH, ...TillSystem.price(visit)! };
    await record.create(
      bodyOf({
        ...paid,
        depositState: DepositCall.state.Pending,
        paidAtUtcMs: null,
        paidCents: cents(0),
      }),
    );
    expect(unwrapOk(await run(CHECK)).credits).toEqual([
      TillSystem.credit(visit, null),
    ]);
    expect((await run(full)).ok).toBe(false);
    await record.set(bodyOf(paid));
    const checked = unwrapOk(await run(CHECK));
    expect(checked.credits).toEqual([TillSystem.credit(visit, cents(200))]);
    const quote = TillSystem.lines([visit], checked.entries, checked.credits)[0]
      ?.price;
    if (!quote) throw new Error('Expected the funded deposit to be applied');
    expect(quote).toMatchObject({
      depositCents: 200,
      balanceDueCents: 800,
      tipsCents: 0,
    });
    const sale = { ...CASH, ...quote };
    expect((await run(full)).ok).toBe(false);
    expect((await run({ ...sale, depositCents: cents(0) })).ok).toBe(false);
    expect((await drawer().get()).exists).toBe(false);
    const receipt = unwrapOk(await run(sale));
    expect(unwrapOk(await run(sale))).toEqual(receipt);
    expect((await drawer().get()).data()).toMatchObject({
      cashCents: 800,
      cardCents: 0,
      changes: 1,
    });
    await db
      .doc(Collections.Users + '/' + OTHER)
      .set(bodyOf(registeredUserFixture({ id: OTHER, roles: [Role.Admin] })));
    const read = readTillMonth({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      nowUtcMs: () => utcMs('2026-10-01T10:00:00+03:00'),
    });
    const month = () =>
      read({
        monthStart: LocalDate.startOfMonth(visit.localDate),
        locationId: visit.locationId,
        callerUserId: OTHER,
      });
    const report = unwrapOk(await month());
    expect(report.days[0]).toMatchObject({
      netCents: 1000,
      depositCents: 200,
      expectedCents: 800,
      cashCents: 800,
      depositReviews: 0,
    });
    await record.update({ depositState: DepositCall.state.Disputed });
    expect(unwrapOk(await month()).days[0]).toMatchObject({
      excluded: 1,
      depositReviews: 1,
      changed: 1,
      expectedCents: 0,
      cashCents: 800,
    });
    const undo = {
      ...sale,
      previousId: sale.operationId,
      operationId: op(22),
      tillAction: TillAction.WrongTender,
    };
    const corrected = unwrapOk(await run(undo));
    expect(corrected.credits).toEqual([TillSystem.credit(visit, null)]);
    expect(corrected.entries[0]).toMatchObject({
      balanceDueCents: 800,
      depositCents: 200,
    });
    expect((await drawer().get()).data()).toMatchObject({
      cashCents: 0,
      cardCents: 0,
      changes: 2,
    });
    expect(
      (await run({ ...sale, operationId: op(23), previousId: op(22) })).ok,
    ).toBe(false);
    const history = unwrapOk(
      await run({
        tillAction: TillAction.History,
        appointmentId: visit.id,
        operationId: op(24),
      }),
    );
    expect(history.entries.map(TillSystem.movement)).toEqual([-800, 800]);
    const disclosed = JSON.stringify([
      checked,
      receipt,
      corrected,
      history,
      report,
    ]);
    for (const secret of [
      paid.sessionId,
      paid.attemptId,
      paid.requestId,
      client,
    ]) {
      expect(disclosed).not.toContain(secret);
    }
    expect((await appointment.get()).data()).toEqual(bodyOf(visit));
    expect((await record.get()).data()).toEqual({
      ...bodyOf(paid),
      depositState: DepositCall.state.Disputed,
    });
  });

  it('reconciles by service month and reflects a later reversal without exposing the bill', async () => {
    const shop = locationFixture();
    await db.doc(Collections.Locations + '/' + shop.id).set(bodyOf(shop));
    const read = readTillMonth({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      nowUtcMs: () => utcMs('2026-10-01T10:00:00+03:00'),
    });
    const scope = {
      locationId: shop.id,
      monthStart: LocalDate.startOfMonth(VISIT.localDate),
    };
    const command = { ...scope, callerUserId: OTHER };
    expect((await read(command)).ok).toBe(false);
    await user(OTHER).set(
      bodyOf(registeredUserFixture({ id: OTHER, roles: [Role.Admin] })),
    );
    const unpaid = unwrapOk(await read(command));
    expect(unpaid.days[0]).toMatchObject({ missing: 1 });
    expect(unpaid.chairs[0]?.chairSettlement).toBe(
      TillMonthCall.settlement.Missing,
    );
    unwrapOk(await run(CASH));
    const report = unwrapOk(await read(command));
    expect(report.days).toHaveLength(1);
    expect(report.days[0]).toMatchObject({
      localDate: VISIT.localDate,
      worked: 1,
      missing: 0,
      expectedCents: TillSystem.amount(CASH),
      cashCents: TillSystem.amount(CASH),
    });
    expect(JSON.stringify(report)).not.toContain(VISIT.id);
    const chair = VISIT.seats[0];
    if (!chair) throw new Error('Expected the worked chair');
    const draft = (snapshot: TillMonthCall.Report) =>
      ChairEarningsSystem.statement(
        snapshot,
        chair.barberId,
        [{ effective: scope.monthStart, percentage: '100' }],
        CommissionBasis.Net,
        TipPolicy.Include,
        TillMonthCall.compare(
          snapshot.days[0]!,
          TillSystem.amount(CASH),
          cents(0),
        ),
      );
    expect(draft(report)).toMatchObject({
      draftCents: TillSystem.amount(CASH),
      canExport: true,
    });
    unwrapOk(
      await run({
        ...CASH,
        tillAction: TillAction.Refunded,
        operationId: op(8),
        previousId: CASH.operationId,
      }),
    );
    const reversed = unwrapOk(await read(command));
    expect(reversed.days[0]).toMatchObject({ cashCents: 0, reversed: 1 });
    expect(draft(reversed)).toMatchObject({
      draftCents: 0,
      canExport: false,
      lines: [{ chairSettlement: TillMonthCall.settlement.Reversed }],
    });
  });

  it('settles one competing tender, replays its receipt and undoes it once', async () => {
    const [cash, card] = await Promise.all([run(CASH), run(CARD, OTHER)]);
    expect([cash, card].filter((result) => result.ok)).toHaveLength(1);
    const sale = cash.ok ? CASH : CARD;
    const operator = cash.ok ? DESK : OTHER;
    const receipt = { ...sale, recordedBy: operator, utcEpochMs: NOW };
    const credits = [TillSystem.credit(VISIT, cents(0))];
    expect(unwrapOk(cash.ok ? cash : card)).toEqual({
      entries: [receipt],
      credits,
      shift: null,
      closed: null,
    });
    expect(unwrapOk(await run(sale, operator))).toEqual({
      entries: [receipt],
      credits,
      shift: null,
      closed: null,
    });
    expect(unwrapOk(await run(CHECK))).toEqual({
      entries: [receipt],
      credits,
      shift: null,
      closed: null,
    });
    expect((await head().get()).data()).toEqual(receipt);
    expect((await events().get()).size).toBe(1);

    const undo: TillCall.Change = {
      ...sale,
      tillAction: TillAction.WrongTender,
      previousId: sale.operationId,
      operationId: op(4),
    };
    const corrected = { ...undo, recordedBy: DESK, utcEpochMs: NOW };
    expect(unwrapOk(await run(undo))).toEqual({
      entries: [corrected],
      credits,
      shift: null,
      closed: null,
    });
    expect(unwrapOk(await run(undo))).toEqual({
      entries: [corrected],
      credits,
      shift: null,
      closed: null,
    });
    expect((await run({ ...undo, operationId: op(5) })).ok).toBe(false);
    expect((await run(sale, operator)).ok).toBe(false);
    expect((await head().get()).data()).toEqual(corrected);
    expect((await events().get()).size).toBe(2);
    expect((await events().doc(sale.operationId).get()).data()).toEqual({
      ...receipt,
      drawerRevision: 1,
    });
    expect((await events().doc(undo.operationId).get()).data()).toEqual({
      ...corrected,
      drawerRevision: 2,
    });
    const history: TillCall.History = {
      tillAction: TillAction.History,
      appointmentId: VISIT.id,
      operationId: op(8),
    };
    expect(unwrapOk(await run(history)).entries).toMatchObject([
      corrected,
      receipt,
    ]);
    await events().doc(sale.operationId).delete();
    expect((await run(history)).ok).toBe(false);
    expect((await drawer().get()).data()).toMatchObject({
      cashCents: 0,
      cardCents: 0,
      tipsCents: 0,
      changes: 2,
    });
  }, 60_000);

  it('refuses another desk’s same-price edits before writing any mark', async () => {
    const visit = db.doc(`${Collections.Appointments}/${VISIT.id}`);
    await visit.update({ revision: VISIT.revision + 1 });
    expect((await run(CASH)).ok).toBe(false);
    await visit.update({
      revision: VISIT.revision,
      writeOperationId: 'other-transition',
    });
    expect((await run(CARD)).ok).toBe(false);
    expect((await head().get()).exists).toBe(false);
    expect((await drawer().get()).exists).toBe(false);
    expect((await events().get()).size).toBe(0);
  });

  it('rolls back the head if the immutable operation already exists', async () => {
    unwrapOk(await run(CASH));
    const undo: TillCall.Change = {
      ...CASH,
      previousId: CASH.operationId,
      operationId: op(6),
      tillAction: TillAction.WrongTender,
    };
    unwrapOk(await run(undo));
    const before = (await head().get()).data();
    const original = events().doc(CASH.operationId);
    const first = (await original.get()).data();

    // The correction is the current head. Reusing the older cash event ID
    // passes the head comparison but must fail Firestore's create precondition.
    const collision = {
      ...CARD,
      previousId: undo.operationId,
      operationId: CASH.operationId,
    };
    expect(unwrapErr(await run(collision)).errorCode).toBe(
      RepositoryErrorCode.AlreadyExists,
    );
    expect((await head().get()).data()).toEqual(before);
    expect((await original.get()).data()).toEqual(first);
    expect((await events().get()).size).toBe(2);

    expect((await drawer().get()).data()).toMatchObject({
      revision: 2,
      cashCents: 0,
      cardCents: 0,
    });
    const next = { ...CARD, previousId: undo.operationId };
    unwrapOk(await run(next));
    expect((await head().get()).data()).toMatchObject(next);
    expect((await events().get()).size).toBe(3);
  });

  it('refuses private fields in the drawer, immutable closing and receipt metadata', async () => {
    const inspect: TillCall.Inspect = {
      tillAction: TillAction.Inspect,
      locationId: CASH.locationId,
      currency: CASH.currency,
      operationId: op(30),
    };
    const history: TillCall.History = {
      tillAction: TillAction.History,
      appointmentId: VISIT.id,
      operationId: op(31),
    };
    unwrapOk(await run(CASH));
    const live = unwrapOk(await run(inspect)).shift!;
    const close: TillCall.Close = {
      ...inspect,
      tillAction: TillAction.Close,
      operationId: op(32),
      revision: live.revision,
      countedCashCents: live.cashCents,
      countedCardCents: live.cardCents,
      shiftReason: ShiftReason.Matched,
    };
    await drawer().update({ sessionId: 'private' });
    expect((await run(inspect)).ok).toBe(false);
    expect((await run(close)).ok).toBe(false);
    await drawer().set(live);
    const closed = unwrapOk(await run(close));
    expect(unwrapOk(await run(inspect))).toEqual(closed);
    const archived = drawer()
      .collection(Subcollections.TillClosings)
      .doc(close.operationId);
    await archived.update({ sessionId: 'private' });
    expect((await run(inspect)).ok).toBe(false);
    expect((await run(close)).ok).toBe(false);
    expect(unwrapOk(await run(history)).entries).toHaveLength(1);
    await events()
      .doc(CASH.operationId)
      .update({ drawerRevision: { sessionId: 'private' } });
    expect((await run(history)).ok).toBe(false);
  });

  it('closes a live shift once and carries a later refund into the next shift', async () => {
    const inspect: TillCall.Inspect = {
      tillAction: TillAction.Inspect,
      operationId: op(8),
      currency: CASH.currency,
      locationId: CASH.locationId,
    };
    expect(unwrapOk(await run(inspect))).toEqual({
      entries: [],
      credits: [],
      closed: null,
      shift: null,
    });
    unwrapOk(await run(CASH));
    const total = TillSystem.amount(CASH);
    const open = unwrapOk(await run(inspect)).shift!;
    expect(open).toMatchObject({
      changes: 1,
      revision: 1,
      cashCents: total,
      tipsCents: 125,
    });
    const command: TillCall.Close = {
      ...inspect,
      tillAction: TillAction.Close,
      operationId: op(9),
      revision: open.revision,
      countedCashCents: cents(total - 25),
      countedCardCents: cents(0),
      shiftReason: ShiftReason.Review,
    };
    expect(
      (await run({ ...command, shiftReason: ShiftReason.Matched })).ok,
    ).toBe(false);
    const other = { ...command, operationId: op(10) };
    const [a, b] = await Promise.all([run(command), run(other, OTHER)]);
    expect([a, b].filter((result) => result.ok)).toHaveLength(1);
    const receipt = unwrapOk(a.ok ? a : b);
    const winner = a.ok ? command : other;
    const operator = a.ok ? DESK : OTHER;
    expect(receipt.closed).toMatchObject({
      ...open,
      closedBy: operator,
      operationId: winner.operationId,
      cashDifferenceCents: -25,
      cardDifferenceCents: 0,
      shiftReason: ShiftReason.Review,
    });
    expect(receipt.shift).toMatchObject({
      changes: 0,
      revision: 2,
      cashCents: 0,
      tipsCents: 0,
    });
    expect(unwrapOk(await run(winner, operator))).toEqual(receipt);
    expect(unwrapOk(await run(inspect))).toEqual(receipt);
    expect((await run(winner, operator === DESK ? OTHER : DESK)).ok).toBe(
      false,
    );
    expect(
      (await run({ ...winner, countedCardCents: cents(1) }, operator)).ok,
    ).toBe(false);
    unwrapOk(
      await run({
        ...CASH,
        tillAction: TillAction.Refunded,
        operationId: op(11),
        previousId: CASH.operationId,
      }),
    );
    const revised = unwrapOk(await run(inspect));
    expect(revised.closed).toEqual(receipt.closed);
    expect(revised.shift).toMatchObject({
      changes: 1,
      revision: 3,
      cashCents: -total,
      tipsCents: -125,
    });
    expect((await run({ ...command, operationId: op(12) })).ok).toBe(false);
    expect(unwrapOk(await run(winner, operator))).toEqual(revised);
    expect(
      (await drawer().collection(Subcollections.TillClosings).get()).size,
    ).toBe(1);
    await user(DESK).update(AccountLifecycle.block(BlockReason.Manual, null));
    expect((await run(inspect)).ok).toBe(false);
    expect((await run(command)).ok).toBe(false);
  }, 60_000);

  it('blocks reads, retries and corrections after a desk account is blocked', async () => {
    const sale = unwrapOk(await run(CASH));
    await user(DESK).update(AccountLifecycle.block(BlockReason.Manual, null));
    const correction: TillCall.Change = {
      ...CASH,
      tillAction: TillAction.Refunded,
      previousId: CASH.operationId,
      operationId: op(7),
    };
    for (const input of [CHECK, CASH, correction]) {
      expect(unwrapErr(await run(input))).toEqual(StaffEditError.forbidden());
    }
    expect(unwrapOk(await run(CHECK, OTHER))).toEqual(sale);
    expect((await events().get()).size).toBe(1);
  });
});
