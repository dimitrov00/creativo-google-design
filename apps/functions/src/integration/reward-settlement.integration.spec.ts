import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { couponRewardFixture } from '@creativo/domains/loyalty/testing';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import {
  BookingLifecycle,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import { FlagName } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  memoryFlagsPorts,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  CouponId,
  JournalEntryId,
  RedemptionId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  Combinability,
  CouponExpiryRule,
  CouponStatus,
  CouponValue,
  JournalSource,
  Points,
  RedemptionOp,
} from '@creativo/domains/loyalty/components';
import type { Coupon } from '@creativo/domains/loyalty/entities';
import {
  reverseReward,
  reconcileVisitPoints,
  settleReward,
} from '@creativo/domains/loyalty/pipelines';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import type { RewardRequest } from '@creativo/domains/loyalty/systems';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreCatalogPorts } from '../adapters/firestore-catalog.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

const PROJECT = 'demo-functions-reward-settle';
const HOST = process.env['FIRESTORE_EMULATOR_HOST'];
if (!HOST || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) {
  throw new Error('Reward settlement requires a loopback Firestore emulator.');
}

const NOW = FIXTURE_NOW_UTC_MS;
const EXPIRES = UtcEpochMs.plusDays(NOW, 1);
const owner = registeredUserFixture({
  id: UserId.of('owner'),
  roles: [Role.Admin],
});
const client = registeredUserFixture({
  id: FIXTURE_IDS.client,
  roles: [Role.Client],
});
const customer = customerFixture({
  id: FIXTURE_IDS.customer,
  userId: client.id,
});
const coupon: Coupon = {
  id: CouponId.of('coupon-cut'),
  name: 'Cut',
  code: null,
  usageLimit: 1,
  couponStatus: CouponStatus.Enabled,
  couponOccasion: null,
  combinability: Combinability.Stackable,
  ...unwrapOk(CouponValue.percentOff(20)),
  ...CouponExpiryRule.fixedDate(EXPIRES),
};
const reward = couponRewardFixture(coupon.id);
const order = {
  customerId: customer.id,
  redemptionId: RedemptionId.of('device-a'),
  rewardId: reward.id,
  cost: reward.cost,
  couponId: coupon.id,
  beforeSeq: 1,
};
const buy: RewardRequest = {
  ...order,
  redemptionOp: RedemptionOp.Redeemed,
  callerUserId: client.id,
};
const refund: RewardRequest = {
  ...order,
  redemptionOp: RedemptionOp.Reversed,
  callerUserId: owner.id,
  callerRoles: [Role.Admin],
};
const expire: RewardRequest = { ...order, redemptionOp: RedemptionOp.Expired };

describe('reward settlement (local emulator only)', () => {
  let app: App;
  let db: Firestore;
  let now: UtcEpochMs;
  let correct: ReturnType<typeof reverseReward>;
  let execute: ReturnType<typeof settleReward>;
  beforeAll(() => {
    app = initializeApp({ projectId: PROJECT }, PROJECT);
    db = getFirestore(app);
  });
  afterAll(async () => deleteApp(app));

  const account = () =>
    db.collection(Collections.LoyaltyAccounts).doc(customer.id);
  const stock = () => db.collection(Collections.RewardsCatalog).doc(reward.id);
  const grants = () => db.collection(Collections.CouponGrants);
  const journal = () => db.collection(Collections.ClientJournal);
  const entry = (seq: number) => JournalEntryId.forEntry(customer.id, seq);
  const row = async (seq: number) =>
    (await journal().doc(entry(seq)).get()).data();

  beforeEach(async () => {
    const cleared = await fetch(
      `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    expect(cleared.ok).toBe(true);
    now = NOW;
    const location = locationFixture();
    const visit = appointmentFixture({
      lifecycle: BookingLifecycle.complete(NOW),
      seats: [seatFixture({ outcome: SeatOutcome.worked(NOW) })],
    });
    const batch = db.batch();
    for (const [collection, entity] of [
      [Collections.Locations, location],
      [Collections.Appointments, visit],
      [Collections.Customers, customer],
      [Collections.Users, client],
      [Collections.Users, owner],
      [Collections.Coupons, coupon],
      [Collections.RewardsCatalog, reward],
    ] as const) {
      batch.create(db.collection(collection).doc(entity.id), bodyOf(entity));
    }
    await batch.commit();
    const ports = {
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      hash: sha256Hex,
      nowUtcMs: () => now,
      defaultLocationId: location.id,
      loadLocation: firestoreCatalogPorts(db).loadLocation,
      ...memoryFlagsPorts([
        FlagName.LoyaltyPoints,
        FlagName.LoyaltySelfView,
        FlagName.DiscountsGrants,
      ]),
    };
    // A real journal entry funds two purchases. The rate and flags live only here.
    const earn = reconcileVisitPoints(ports, {
      version: 1,
      effectiveFrom: FIXTURE_TODAY,
      points: Points.of(200),
    });
    expect(unwrapOk(await earn(visit.id))).toEqual({ written: 1 });
    correct = reverseReward(ports);
    execute = settleReward(ports);
  });

  it('gives two simultaneous deliveries of one order the same receipt', async () => {
    const answers = await Promise.all([execute(buy), execute(buy)]);
    const receipts = answers.map((answer) => unwrapOk(answer));
    expect(receipts.filter((receipt) => receipt.replay)).toHaveLength(1);
    expect(receipts[0]?.grantId).toBe(receipts[1]?.grantId);
    expect((await grants().get()).size).toBe(1);
    expect((await journal().get()).size).toBe(3);
    expect((await account().get()).data()).toMatchObject({
      balance: 100,
      seq: 3,
    });
  }, 60_000);

  it('settles one competing order, replays its receipt and enforces the client limit', async () => {
    const other = { ...buy, redemptionId: RedemptionId.of('device-b') };
    const [a, b] = await Promise.all([execute(buy), execute(other)]);
    expect([a, b].filter((result) => result.ok)).toHaveLength(1);
    const winner = a.ok ? buy : other;
    const sale = unwrapOk(a.ok ? a : b);
    expect(sale).toMatchObject({ balance: 100, replay: false });
    expect(unwrapOk(await execute(winner))).toEqual({ ...sale, replay: true });
    const fresh = {
      ...buy,
      redemptionId: RedemptionId.of('fresh'),
      beforeSeq: 3,
    };
    expect((await execute(fresh)).ok).toBe(false);
    expect((await account().get()).data()).toMatchObject({
      balance: 100,
      lifetimeSpent: 100,
      seq: 3,
      version: 2,
    });
    expect((await stock().get()).data()).toMatchObject({ redeemedCount: 1 });
    expect((await grants().get()).size).toBe(1);
    expect((await grants().doc(sale.grantId).get()).data()).toMatchObject({
      grantStatus: GrantStatus.Active,
      holderUserId: client.id,
    });
    expect(await row(2)).toMatchObject({
      pointsDelta: -100,
      balanceAfter: 100,
    });
    expect(await row(3)).toMatchObject({
      redemptionOp: RedemptionOp.Redeemed,
      redemptionId: winner.redemptionId,
      grantCouponGrantId: sale.grantId,
    });
    expect((await journal().get()).size).toBe(3);
  }, 60_000);

  it('checks the stored admin and restores the original price and stock just once', async () => {
    const sale = unwrapOk(await execute(buy));
    const debit = await row(2);
    const receipt = await row(3);
    expect((await execute({ ...refund, callerUserId: client.id })).ok).toBe(
      false,
    );
    expect((await execute({ ...refund, callerRoles: [] })).ok).toBe(false);
    await stock().update({ cost: Points.of(140) });
    expect((await execute({ ...refund, cost: Points.of(140) })).ok).toBe(false);
    const selected = {
      callerUserId: owner.id,
      callerRoles: [Role.Admin],
      customerId: customer.id,
      operationId: unwrapOk(ClientOperationId.parse('reverse-0123456789ab')),
      grantId: sale.grantId,
      receiptId: entry(3),
    };
    expect((await correct({ ...selected, receiptId: entry(2) })).ok).toBe(
      false,
    );
    expect(
      (await correct({ ...selected, callerRoles: [Role.Client] })).ok,
    ).toBe(false);
    expect((await correct({ ...selected, callerUserId: client.id })).ok).toBe(
      false,
    );
    expect(unwrapOk(await correct(selected))).toMatchObject({
      balance: 200,
      grantStatus: GrantStatus.Revoked,
      replay: false,
    });
    expect(unwrapOk(await correct(selected)).replay).toBe(true);
    expect((await account().get()).data()).toMatchObject({
      balance: 200,
      lifetimeSpent: 0,
      seq: 5,
      version: 3,
    });
    expect((await stock().get()).data()).toMatchObject({ redeemedCount: 0 });
    const grant = (await grants().doc(sale.grantId).get()).data();
    expect(grant).toMatchObject({
      grantStatus: GrantStatus.Revoked,
      revokedByUserId: null,
    });
    expect(grant).not.toHaveProperty('grantExpiry');
    expect(await row(2)).toEqual(debit);
    expect(await row(3)).toEqual(receipt);
    expect(await row(4)).toMatchObject({
      pointsDelta: 100,
      reverses: entry(2),
      journalSource: JournalSource.Correction,
      actorAdminUserId: owner.id,
    });
    expect(await row(5)).toMatchObject({
      redemptionOp: RedemptionOp.Reversed,
      reverses: entry(3),
    });
    expect((await journal().get()).size).toBe(5);
  }, 60_000);

  it('expires only after the inclusive deadline and keeps the original spend and stock', async () => {
    const sale = unwrapOk(await execute(buy));
    now = EXPIRES;
    expect((await execute(expire)).ok).toBe(false);
    now = UtcEpochMs.plusMs(EXPIRES, 1);
    expect((await execute(refund)).ok).toBe(false);
    expect(unwrapOk(await execute(expire)).replay).toBe(false);
    expect(unwrapOk(await execute(expire)).replay).toBe(true);
    expect((await execute(refund)).ok).toBe(false);
    expect((await grants().doc(sale.grantId).get()).data()).toMatchObject({
      grantStatus: GrantStatus.Expired,
      expiryScheduledAtUtcMs: EXPIRES,
      expiredAtUtcMs: now,
    });
    expect(await row(4)).toMatchObject({
      redemptionOp: RedemptionOp.Expired,
      journalSource: JournalSource.System,
      balanceAfter: 100,
    });
    expect((await journal().get()).size).toBe(4);
    expect((await account().get()).data()).toMatchObject({
      balance: 100,
      lifetimeSpent: 100,
      seq: 4,
    });
    expect((await stock().get()).data()).toMatchObject({ redeemedCount: 1 });
  }, 60_000);
});
