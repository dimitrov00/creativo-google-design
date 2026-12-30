import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { locationFixture } from '@creativo/domains/booking/testing';
import { FlagName } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  memoryFlagsPorts,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  CouponId,
  JournalEntryId,
  RedemptionId,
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
  JournalSystemJob,
  RedemptionOp,
} from '@creativo/domains/loyalty/components';
import type { Coupon } from '@creativo/domains/loyalty/entities';
import {
  settleReward,
  sweepRewardExpiry,
} from '@creativo/domains/loyalty/pipelines';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import {
  PointsAwardSystem,
  RewardSettlementSystem,
  type RewardRequest,
} from '@creativo/domains/loyalty/systems';
import { couponRewardFixture } from '@creativo/domains/loyalty/testing';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreCatalogPorts } from '../adapters/firestore-catalog.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

const PROJECT = 'demo-functions-reward-expiry';
const HOST = process.env['FIRESTORE_EMULATOR_HOST'];
if (!HOST || !/^(?:127\.0\.0\.1|localhost):[0-9]+$/.test(HOST)) {
  throw new Error('Reward expiry tests require a loopback Firestore emulator.');
}

describe('reward expiry with the transaction adapter', () => {
  let app: App;
  let db: Firestore;

  beforeAll(async () => {
    app = initializeApp({ projectId: PROJECT }, PROJECT);
    db = getFirestore(app);
    const cleared = await fetch(
      `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    expect(cleared.ok).toBe(true);
  });
  afterAll(async () => deleteApp(app));

  it('settles one purchase and one expiry across repeated delivery without changing points again', async () => {
    let now = FIXTURE_NOW_UTC_MS;
    const expires = UtcEpochMs.plusDays(now, 1);
    const user = registeredUserFixture({
      id: FIXTURE_IDS.client,
      roles: [Role.Client],
    });
    const customer = customerFixture({
      id: FIXTURE_IDS.customer,
      userId: user.id,
    });
    const location = locationFixture();
    const coupon: Coupon = {
      id: CouponId.of('expiry-coupon'),
      name: 'Cut',
      code: null,
      usageLimit: 1,
      couponStatus: CouponStatus.Enabled,
      couponOccasion: null,
      combinability: Combinability.Stackable,
      ...unwrapOk(CouponValue.percentOff(20)),
      ...CouponExpiryRule.fixedDate(expires),
    };
    const reward = couponRewardFixture(coupon.id);
    const account = {
      ...PointsAwardSystem.open(customer.id, [], now),
      balance: reward.cost,
      lifetimeEarned: reward.cost,
    };
    const accountRef = db.doc(`${Collections.LoyaltyAccounts}/${customer.id}`);
    const rewardRef = db.doc(`${Collections.RewardsCatalog}/${reward.id}`);
    await Promise.all([
      db.doc(`${Collections.Locations}/${location.id}`).set(bodyOf(location)),
      db.doc(`${Collections.Users}/${user.id}`).set(bodyOf(user)),
      db.doc(`${Collections.Customers}/${customer.id}`).set(bodyOf(customer)),
      db.doc(`${Collections.Coupons}/${coupon.id}`).set(bodyOf(coupon)),
      accountRef.set(bodyOf(account)),
      rewardRef.set(bodyOf(reward)),
    ]);
    const ports = {
      ...firestoreCatalogPorts(db),
      ...memoryFlagsPorts([
        FlagName.DiscountsGrants,
        FlagName.LoyaltyPoints,
        FlagName.LoyaltySelfView,
      ]),
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        recordingTelemetry().log,
      ),
      defaultLocationId: location.id,
      hash: sha256Hex,
      nowUtcMs: () => now,
    };
    const purchase: RewardRequest = {
      redemptionOp: RedemptionOp.Redeemed,
      redemptionId: RedemptionId.of('expiry-purchase-0001'),
      callerUserId: user.id,
      customerId: customer.id,
      rewardId: reward.id,
      cost: reward.cost,
      couponId: coupon.id,
      beforeSeq: 0,
    };
    const buy = settleReward(
      ports,
      RewardSettlementSystem.terms(reward, coupon),
    );
    const { grantId } = unwrapOk(await buy(purchase));
    expect(unwrapOk(await buy(purchase)).replay).toBe(true);
    const grantRef = db.doc(`${Collections.CouponGrants}/${grantId}`);
    const row = (seq: number) =>
      db.doc(
        `${Collections.ClientJournal}/${JournalEntryId.forEntry(customer.id, seq)}`,
      );
    expect((await grantRef.get()).data()).toMatchObject({
      rewardReceiptId: row(2).id,
      rewardCheckAtUtcMs: expires,
      grantStatus: GrantStatus.Active,
    });
    const receipt = (await row(2).get()).data();
    const sweep = sweepRewardExpiry(ports);
    now = expires;
    expect(unwrapOk(await sweep()).examined).toBe(0);
    await rewardRef.delete();
    now = UtcEpochMs.plusMs(expires, 1);
    const delivered = await Promise.all([sweep(), sweep()]);
    expect(delivered.map((result) => unwrapOk(result).expired).sort()).toEqual([
      0, 1,
    ]);
    expect(unwrapOk(await sweep()).examined).toBe(0);
    expect((await grantRef.get()).data()).toMatchObject({
      grantStatus: GrantStatus.Expired,
      expiryScheduledAtUtcMs: expires,
    });
    expect((await row(2).get()).data()).toEqual(receipt);
    expect((await row(3).get()).data()).toMatchObject({
      redemptionOp: RedemptionOp.Expired,
      sourceSystemJob: JournalSystemJob.RewardExpiry,
      balanceAfter: 0,
    });
    expect((await row(4).get()).exists).toBe(false);
    expect((await accountRef.get()).data()).toMatchObject({
      seq: 3,
      balance: 0,
      lifetimeSpent: reward.cost,
    });
  });
});
