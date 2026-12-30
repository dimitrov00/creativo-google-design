import { describe, expect, it } from 'vitest';
import { couponRewardFixture } from '@creativo/domains/loyalty/testing';
import {
  BookingLifecycle,
  DiscountProvenance,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { FlagName, WriteOp } from '@creativo/domains/contracts/components';
import {
  Collections,
  VISIT_POINTS_DOC,
} from '@creativo/domains/contracts/entities';
import {
  RepositoryError,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import type { CommitPlan } from '@creativo/domains/contracts/ports';
import {
  bodyOf,
  contendedCommit,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  memoryFlagsPorts,
  memoryStore,
  memoryTxPorts,
  unwrapErr,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  CouponId,
  JournalEntryId,
  RedemptionId,
  Result,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  blockedUserFixture,
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  Combinability,
  CouponExpiryRule,
  CouponStatus,
  CouponValue,
  JournalEffect,
  JournalSource,
  JournalSystemJob,
  Points,
  RedemptionOp,
  RewardWalletCall,
} from '@creativo/domains/loyalty/components';
import type {
  Coupon,
  CouponGrant,
  JournalEntry,
} from '@creativo/domains/loyalty/entities';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import {
  PointsAwardSystem,
  RewardSettlementSystem,
  type RewardRequest,
} from '@creativo/domains/loyalty/systems';
import { CouponGrantSystem } from '@creativo/domains/loyalty/redemption';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import { loadRewardWallet } from './load-reward-wallet.pipeline';
import { settleReward } from './settle-reward.pipeline';
import { sweepRewardExpiry } from './sweep-reward-expiry.pipeline';
import { reconcileVisitPoints } from './reconcile-visit-points.pipeline';

const owner = registeredUserFixture({
  id: UserId.of('owner'),
  roles: [Role.Admin],
});
const caller = registeredUserFixture({
  id: FIXTURE_IDS.client,
  roles: [Role.Client],
});
const customer = customerFixture({
  id: FIXTURE_IDS.customer,
  userId: caller.id,
});
const issuedAtUtcMs = FIXTURE_NOW_UTC_MS;
const expires = UtcEpochMs.plusDays(issuedAtUtcMs, 1);
const coupon: Coupon = {
  id: CouponId.of('coupon-cut'),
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
const order = {
  customerId: customer.id,
  redemptionId: RedemptionId.of('order-1'),
  rewardId: reward.id,
  cost: reward.cost,
  couponId: coupon.id,
  beforeSeq: 0,
};
const buy: RewardRequest = {
  ...order,
  redemptionOp: RedemptionOp.Redeemed,
  callerUserId: caller.id,
};
const reverse: RewardRequest = {
  ...order,
  redemptionOp: RedemptionOp.Reversed,
  callerUserId: owner.id,
  callerRoles: [Role.Admin],
};
const expire: RewardRequest = { ...order, redemptionOp: RedemptionOp.Expired };
const modes = [
  FlagName.LoyaltyPoints,
  FlagName.LoyaltySelfView,
  FlagName.DiscountsGrants,
];
const accountPath = [Collections.LoyaltyAccounts, customer.id];
const rewardPath = [Collections.RewardsCatalog, reward.id];

function setup() {
  let now = issuedAtUtcMs;
  // This account can cover two purchases. A stale offer still buys at most one.
  const account = {
    ...PointsAwardSystem.open(customer.id, [], now),
    balance: 200,
    lifetimeEarned: 200,
  };
  const store = memoryStore([
    { path: [Collections.Users, caller.id], body: bodyOf(caller) },
    { path: [Collections.Users, owner.id], body: bodyOf(owner) },
    { path: [Collections.Customers, customer.id], body: bodyOf(customer) },
    { path: accountPath, body: bodyOf(account) },
    { path: rewardPath, body: bodyOf(reward) },
    { path: [Collections.Coupons, coupon.id], body: bodyOf(coupon) },
  ]);
  const tx = memoryTxPorts(store, { nowUtcMs: () => now });
  const contention = contendedCommit(tx.commit);
  const ports = {
    ...tx,
    ...memoryFlagsPorts(modes),
    ...memoryLocationLoadPorts(
      memoryProgramsWorld({ locations: [locationFixture()] }),
    ),
    ...memoryDefaultLocationPorts(),
    commit: contention.commit,
  };
  return {
    store,
    tx,
    contention,
    ports,
    execute: settleReward(ports),
    at: (t: UtcEpochMs) => {
      now = t;
    },
    account: () => store.get(accountPath.join('/')),
    reward: () => store.get(rewardPath.join('/')),
    row: (seq: number) =>
      store.get(
        [
          Collections.ClientJournal,
          JournalEntryId.forEntry(customer.id, seq),
        ].join('/'),
      ),
  };
}

describe('loadRewardWallet — the authenticated account owner only', () => {
  const cmd = { callerUserId: caller.id, customerId: customer.id };
  const rateKey = [Collections.LoyaltyPolicies, VISIT_POINTS_DOC].join('/');
  const policy = {
    effectiveFrom: FIXTURE_TODAY,
    version: 3,
    points: Points.of(11),
  };

  it('publishes the current rate at shop midnight without exposing any other policy fields', async () => {
    const { ports, store, at } = setup();
    const load = loadRewardWallet(ports);
    store.set(rateKey, { ...policy, publishedBy: owner.id });
    expect(unwrapOk(await load(cmd)).pointsPerVisit).toBeNull();
    store.set(
      [Collections.Locations, ports.defaultLocationId].join('/'),
      bodyOf(locationFixture()),
    );
    at(utcMs('2026-09-27T20:59:59.999Z'));
    expect(unwrapOk(await load(cmd)).pointsPerVisit).toBeNull();
    at(utcMs('2026-09-27T21:00:00.000Z'));
    const wallet = unwrapOk(await load(cmd));
    expect(wallet).toEqual({
      seq: 0,
      pointsPerVisit: 11,
      activity: [],
      purchases: [],
    });
    expect(unwrapOk(RewardWalletCall.decode(wallet))).toEqual(wallet);
    for (const pointsPerVisit of [
      0,
      -1,
      0.5,
      '11',
      Number.MAX_SAFE_INTEGER + 1,
      undefined,
    ]) {
      expect(RewardWalletCall.decode({ ...wallet, pointsPerVisit }).ok).toBe(
        false,
      );
    }
    store.set(rateKey, { ...policy, effectiveFrom: '2026-02-31' });
    expect(unwrapOk(await load(cmd)).pointsPerVisit).toBeNull();
  });

  it('keeps the existing self-view and grant gates, including when exchanges are paused', async () => {
    const { ports, store } = setup();
    store.set(rateKey, policy);
    store.set(
      [Collections.Locations, ports.defaultLocationId].join('/'),
      bodyOf(locationFixture()),
    );
    for (const missing of modes) {
      const disabled = {
        ...ports,
        ...memoryFlagsPorts(modes.filter((flag) => flag !== missing)),
      };
      expect((await loadRewardWallet(disabled)(cmd)).ok).toBe(false);
    }
    const paused = {
      ...ports,
      ...memoryFlagsPorts([...modes, FlagName.ClientPause]),
    };
    expect((await settleReward(paused)(buy)).ok).toBe(false);
    expect(unwrapOk(await loadRewardWallet(paused)(cmd)).pointsPerVisit).toBe(
      11,
    );
    store.set(
      [Collections.Users, caller.id].join('/'),
      bodyOf(blockedUserFixture({ id: caller.id })),
    );
    expect((await loadRewardWallet(ports)(cmd)).ok).toBe(false);
  });

  it('returns only safe entries and counts outstanding purchases until an authorized reversal', async () => {
    const { ports, execute } = setup();
    const load = loadRewardWallet(ports);
    expect(unwrapOk(await load(cmd))).toEqual({
      seq: 0,
      pointsPerVisit: null,
      activity: [],
      purchases: [],
    });
    unwrapOk(await execute(buy));
    const purchased = unwrapOk(await load(cmd));
    expect(unwrapOk(RewardWalletCall.decode(purchased))).toEqual(purchased);
    expect(purchased.purchases).toEqual([
      { rewardId: order.rewardId, on: FIXTURE_TODAY },
    ]);
    expect(purchased.activity).toEqual([
      {
        rewardId: order.rewardId,
        localDate: FIXTURE_TODAY,
        cost: order.cost,
        redemptionOp: RedemptionOp.Redeemed,
        balanceAfter: 200 - order.cost,
      },
    ]);
    expect((await load({ ...cmd, callerUserId: owner.id })).ok).toBe(false);
    unwrapOk(await execute(reverse));
    const reversed = unwrapOk(await load(cmd));
    expect(reversed.purchases).toEqual([]);
    expect(reversed.activity[0]).toEqual({
      rewardId: order.rewardId,
      localDate: FIXTURE_TODAY,
      cost: order.cost,
      redemptionOp: RedemptionOp.Reversed,
      balanceAfter: 200,
    });
    expect(
      RewardWalletCall.decode({
        ...reversed,
        activity: [{ ...reversed.activity[0], cost: -1 }],
      }).ok,
    ).toBe(false);
  });

  it('keeps an expired purchase counted and explains the unchanged balance', async () => {
    const { ports, execute, at } = setup();
    unwrapOk(await execute(buy));
    at(UtcEpochMs.plusMs(expires, 1));
    unwrapOk(await execute(expire));
    const wallet = unwrapOk(await loadRewardWallet(ports)(cmd));
    expect(wallet.activity[0]).toMatchObject({
      redemptionOp: RedemptionOp.Expired,
      balanceAfter: 200 - order.cost,
    });
    expect(wallet.purchases).toHaveLength(1);
    expect(
      (await loadRewardWallet({ ...ports, ...memoryFlagsPorts([]) })(cmd)).ok,
    ).toBe(false);
  });
});

describe('sweepRewardExpiry — outstanding purchases only', () => {
  const past = UtcEpochMs.plusMs(expires, 1);
  const empty = { examined: 0, expired: 0, deferred: 0 };

  it('does no reads while disabled and respects the inclusive expiry boundary', async () => {
    const { ports, tx, execute, at } = setup();
    for (const flags of [
      [],
      [FlagName.DiscountsGrants],
      [FlagName.LoyaltyPoints],
    ]) {
      expect(
        unwrapOk(
          await sweepRewardExpiry({ ...ports, ...memoryFlagsPorts(flags) })(),
        ),
      ).toEqual(empty);
    }
    expect(tx.transactions).toHaveLength(0);
    unwrapOk(await execute(buy));
    at(expires);
    expect(unwrapOk(await sweepRewardExpiry(ports)())).toEqual(empty);
  });

  it('settles a purchased grant once across workers with the immutable order, even after catalogue removal', async () => {
    const { ports, execute, at, store, row, account } = setup();
    const { grantId } = unwrapOk(await execute(buy));
    const original = row(2);
    store.delete(rewardPath.join('/'));
    store.delete(`${Collections.Coupons}/${coupon.id}`);
    at(past);
    const sweep = sweepRewardExpiry(ports);
    const runs = await Promise.all([sweep(), sweep()]);
    expect(runs.map((run) => unwrapOk(run).expired).sort()).toEqual([0, 1]);
    expect(unwrapOk(await sweep())).toEqual(empty);
    expect(store.get(`${Collections.CouponGrants}/${grantId}`)).toMatchObject({
      grantStatus: GrantStatus.Expired,
      expiryScheduledAtUtcMs: expires,
    });
    expect(row(2)).toEqual(original);
    expect(row(3)).toMatchObject({
      redemptionOp: RedemptionOp.Expired,
      sourceSystemJob: JournalSystemJob.RewardExpiry,
      redemptionCost: order.cost,
      labelParams: [
        { name: 'op', value: 'expired' },
        { name: 'reward', value: order.rewardId },
      ],
    });
    expect(row(4)).toBeUndefined();
    expect(account()).toMatchObject({
      seq: 3,
      balance: 100,
      lifetimeSpent: 100,
    });
  });

  it('skips spent, revoked and unrelated grants and cannot reverse a stale receipt', async () => {
    const { ports, store, execute, at, account } = setup();
    const { grantId } = unwrapOk(await execute(buy));
    const key = `${Collections.CouponGrants}/${grantId}`;
    const original = store.get(key);
    store.set(key, {
      ...original,
      rewardReceiptId: JournalEntryId.forEntry(customer.id, 1),
    });
    expect((await execute(reverse)).ok).toBe(false);
    store.set(key, { ...original, grantStatus: GrantStatus.Used });
    store.set(key + '-revoked', {
      ...original,
      grantStatus: GrantStatus.Revoked,
    });
    store.set(key + '-other', {
      grantStatus: GrantStatus.Active,
      grantExpiresAtUtcMs: expires,
    });
    at(past);
    expect(unwrapOk(await sweepRewardExpiry(ports)())).toEqual(empty);
    expect(account()).toMatchObject({ seq: 2, balance: 100 });
  });

  it('bounds a page, defers bad receipts without changing validity and reaches the next order', async () => {
    const { ports, store, execute, at, account } = setup();
    const { grantId } = unwrapOk(await execute(buy));
    const key = `${Collections.CouponGrants}/${grantId}`;
    const count = RewardSettlementSystem.EXPIRY_BATCH;
    for (let i = 0; i < count; i++) {
      store.set(key + '-invalid-' + i, {
        ...store.get(key),
        rewardCheckAtUtcMs: UtcEpochMs.plusMs(expires, -1),
        rewardReceiptId: JournalEntryId.forEntry(customer.id, 100 + i),
      });
    }
    at(past);
    const sweep = sweepRewardExpiry(ports);
    expect(unwrapOk(await sweep())).toEqual({
      examined: count,
      expired: 0,
      deferred: count,
    });
    expect(store.get(key + '-invalid-0')).toMatchObject({
      grantExpiresAtUtcMs: expires,
      rewardCheckAtUtcMs: UtcEpochMs.plusDays(past, 1),
    });
    expect(account()).toMatchObject({ seq: 2 });
    expect(unwrapOk(await sweep())).toEqual({
      examined: 1,
      expired: 1,
      deferred: 0,
    });
    expect(unwrapOk(await sweep())).toEqual(empty);
  });

  it('surfaces a failed transaction so the scheduler can retry the same untouched order', async () => {
    const { ports, execute, at, account } = setup();
    unwrapOk(await execute(buy));
    at(past);
    let calls = 0;
    const failure = RepositoryError.writeFailed(
      Collections.ClientJournal,
      'unavailable',
    );
    const commit: CommitPlan = (read, decide) =>
      ++calls === 2
        ? Promise.resolve(Result.err(failure))
        : ports.commit(read, decide);
    const sweep = sweepRewardExpiry({ ...ports, commit });
    expect(unwrapErr(await sweep())).toEqual(failure);
    expect(account()).toMatchObject({ seq: 2 });
    expect(unwrapOk(await sweep()).expired).toBe(1);
    expect(unwrapOk(await sweep())).toEqual(empty);
  });
});

describe('settleReward — private coupon purchases', () => {
  it('reconciles an already-spent visit credit through a signed debt and an approved grant return', async () => {
    const { store, ports, execute, account, row } = setup();
    store.delete(accountPath.join('/'));
    const visit = (worked: boolean) =>
      appointmentFixture({
        lifecycle: worked
          ? BookingLifecycle.complete(issuedAtUtcMs)
          : BookingLifecycle.noShow(issuedAtUtcMs),
        seats: [
          seatFixture({
            outcome: worked
              ? SeatOutcome.worked(issuedAtUtcMs)
              : SeatOutcome.noShow(issuedAtUtcMs),
          }),
        ],
      });
    const key = [Collections.Appointments, FIXTURE_IDS.appointment].join('/');
    store.set(
      [Collections.Locations, FIXTURE_IDS.location].join('/'),
      bodyOf(locationFixture()),
    );
    store.set(key, bodyOf(visit(true)));
    const reconcile = reconcileVisitPoints(ports, {
      effectiveFrom: FIXTURE_TODAY,
      version: 1,
      points: Points.of(100),
    });
    expect(unwrapOk(await reconcile(FIXTURE_IDS.appointment)).written).toBe(1);
    expect(unwrapOk(await execute({ ...buy, beforeSeq: 1 })).balance).toBe(0);
    store.set(key, bodyOf(visit(false)));
    expect(unwrapOk(await reconcile(FIXTURE_IDS.appointment)).written).toBe(1);
    expect(unwrapOk(await reconcile(FIXTURE_IDS.appointment)).written).toBe(0);
    expect(account()).toMatchObject({
      balance: -100,
      lifetimeAdjusted: -100,
      lifetimeSpent: 100,
      seq: 4,
    });
    expect(row(4)).toMatchObject({
      reverses: JournalEntryId.forEntry(customer.id, 1),
    });
    expect(unwrapOk(await execute({ ...reverse, beforeSeq: 1 })).balance).toBe(
      0,
    );
    expect(unwrapOk(await execute({ ...reverse, beforeSeq: 1 })).replay).toBe(
      true,
    );
    expect(account()).toMatchObject({
      balance: 0,
      lifetimeAdjusted: -100,
      lifetimeEarned: 100,
      lifetimeSpent: 0,
      seq: 6,
    });
    expect(row(5)).toMatchObject({
      reverses: JournalEntryId.forEntry(customer.id, 2),
    });
  });

  it('keeps the transaction dark until client grants and rewards are ready', async () => {
    const { ports, tx } = setup();
    for (const flags of [
      [],
      ...modes.map((off) => modes.filter((flag) => flag !== off)),
      [...modes, FlagName.ClientPause],
    ]) {
      expect(
        (await settleReward({ ...ports, ...memoryFlagsPorts(flags) })(buy)).ok,
      ).toBe(false);
    }
    expect(tx.transactions).toHaveLength(0);
  });

  it('charges once across devices, rejects stale stock and folds an exact retry into the original grant', async () => {
    const { execute, contention, store, account, reward, row } = setup();
    const competing = { ...buy, redemptionId: RedemptionId.of('order-2') };
    const results = await Promise.all([execute(buy), execute(competing)]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const purchase = results[0]?.ok ? buy : competing;
    const grant = unwrapOk(await execute(purchase));
    expect(grant).toMatchObject({
      replay: true,
      balance: 100,
      grantStatus: GrantStatus.Active,
    });
    expect(contention.decisions[0]).toEqual(contention.decisions[1]);
    expect(account()).toMatchObject({
      balance: 100,
      lifetimeSpent: 100,
      version: 1,
      seq: 2,
    });
    expect(reward()).toMatchObject({ redeemedCount: 1 });
    expect(row(1)).toMatchObject({
      pointsDelta: -100,
      balanceAfter: 100,
      journalEffect: JournalEffect.Points,
    });
    expect(row(2)).toMatchObject({
      redemptionOp: RedemptionOp.Redeemed,
      grantCouponGrantId: grant.grantId,
      balanceAfter: 100,
    });
    expect(
      store.get([Collections.CouponGrants, grant.grantId].join('/')),
    ).toMatchObject({ holderUserId: caller.id });
    const second = {
      ...purchase,
      redemptionId: RedemptionId.of('order-3'),
      beforeSeq: 2,
    };
    expect((await execute(second)).ok).toBe(false); // refreshed, still under the per-client limit
    expect(row(3)).toBeUndefined();
  });

  it('offers only the selected account’s unresolved purchases to an administrator', async () => {
    const { execute, tx } = setup();
    const grant = unwrapOk(await execute(buy));
    const entries = async (count: number) =>
      unwrapOk(
        await tx.commit(
          (read) =>
            read.getAll<JournalEntry>(
              Array.from({ length: count }, (_, i) => [
                Collections.ClientJournal,
                JournalEntryId.forEntry(customer.id, i + 1),
              ]),
            ),
          (rows) =>
            Result.ok({
              entries: rows.filter((entry): entry is JournalEntry => !!entry),
              writes: [],
            }),
        ),
      ).entries;
    const before = await entries(2);
    const candidates = RewardSettlementSystem.correctionCandidates;
    const expected = [
      {
        customerId: customer.id,
        receiptId: JournalEntryId.forEntry(customer.id, 2),
        seq: 2,
        grantId: grant.grantId,
        cost: 100,
      },
    ];
    expect(candidates([Role.Admin], customer.id, before)).toEqual(expected);
    expect(candidates([Role.Receptionist], customer.id, before)).toEqual([]);
    unwrapOk(await execute(reverse));
    expect(candidates([Role.Admin], customer.id, await entries(4))).toEqual([]);
    expect(candidates([Role.Admin], customer.id, before)).toEqual(expected);
  });

  it('revokes an unused grant under a current shop admin and refunds the recorded price only once', async () => {
    const { execute, account, reward: readReward, store, row } = setup();
    const sale = unwrapOk(await execute(buy));
    for (const refused of [
      { ...reverse, callerRoles: [Role.Sysadmin] },
      { ...reverse, callerUserId: caller.id },
      { ...reverse, cost: Points.of(101) },
      { ...reverse, beforeSeq: 2 },
    ])
      expect((await execute(refused)).ok).toBe(false);
    store.set(
      rewardPath.join('/'),
      bodyOf({ ...reward, cost: Points.of(140), redeemedCount: 1 }),
    );
    expect(unwrapOk(await execute(reverse))).toMatchObject({
      balance: 200,
      grantStatus: GrantStatus.Revoked,
      replay: false,
    });
    expect(unwrapOk(await execute(reverse)).replay).toBe(true);
    expect(unwrapOk(await execute(buy)).grantStatus).toBe(GrantStatus.Revoked);
    expect(account()).toMatchObject({
      balance: 200,
      lifetimeSpent: 0,
      seq: 4,
      version: 2,
    });
    expect(readReward()).toMatchObject({ redeemedCount: 0 });
    expect(row(3)).toMatchObject({
      pointsDelta: 100,
      reverses: JournalEntryId.forEntry(customer.id, 1),
      journalSource: JournalSource.Correction,
      actorAdminUserId: owner.id,
    });
    expect(row(4)).toMatchObject({
      redemptionOp: RedemptionOp.Reversed,
      reverses: JournalEntryId.forEntry(customer.id, 2),
    });
    expect(
      store.get([Collections.CouponGrants, sale.grantId].join('/')),
    ).not.toHaveProperty('grantExpiry');
    expect(
      (
        await execute({
          ...buy,
          redemptionId: RedemptionId.of('order-new'),
          cost: Points.of(140),
          beforeSeq: 4,
        })
      ).ok,
    ).toBe(true);
  });

  it('expires only after the inclusive instant and keeps the original spend and stock', async () => {
    const { execute, account, reward, at, row } = setup();
    unwrapOk(await execute(buy));
    at(expires);
    expect((await execute(expire)).ok).toBe(false);
    at(UtcEpochMs.plusMs(expires, 1));
    expect((await execute(reverse)).ok).toBe(false);
    expect(unwrapOk(await execute(expire)).grantStatus).toBe(
      GrantStatus.Expired,
    );
    expect(unwrapOk(await execute(expire)).replay).toBe(true);
    expect((await execute(reverse)).ok).toBe(false);
    expect(row(3)).toMatchObject({
      redemptionOp: RedemptionOp.Expired,
      journalSource: JournalSource.System,
      balanceAfter: 100,
    });
    expect(account()).toMatchObject({
      seq: 3,
      lifetimeSpent: 100,
      balance: 100,
    });
    expect(reward()).toMatchObject({ redeemedCount: 1 });
  });

  it.each(['remove', 'cancel'])(
    'returns a use on %s and allows a correction only after release',
    async (action) => {
      const { execute, tx, store, account } = setup();
      const { grantId } = unwrapOk(await execute(buy));
      const path = [Collections.CouponGrants, grantId];
      const line = DiscountProvenance.grant(grantId);
      const appointmentId = AppointmentId.of('visit');
      async function apply(burn: boolean) {
        return tx.commit(
          (reader) => reader.get<CouponGrant>(path),
          (grant) => {
            if (!grant) throw new Error('test grant missing');
            const writes = burn
              ? unwrapOk(
                  CouponGrantSystem.settleBill(
                    [],
                    [line],
                    [grant],
                    appointmentId,
                    issuedAtUtcMs,
                  ),
                )
              : action === 'cancel'
                ? CouponGrantSystem.releasePlan([line], [grant], appointmentId)
                    .writes
                : unwrapOk(
                    CouponGrantSystem.settleBill(
                      [line],
                      [],
                      [grant],
                      appointmentId,
                      issuedAtUtcMs,
                    ),
                  );
            return Result.ok({ writes, count: writes.length });
          },
        );
      }
      expect(await apply(true)).toMatchObject({
        ok: true,
        value: { count: 1 },
      });
      expect((await execute(reverse)).ok).toBe(false);
      expect(await apply(false)).toMatchObject({
        ok: true,
        value: { count: 1 },
      });
      expect(await apply(false)).toMatchObject({
        ok: true,
        value: { count: 0 },
      });
      expect(store.get(path.join('/'))).toMatchObject({
        grantStatus: GrantStatus.Active,
      });
      expect(account()).toMatchObject({ balance: 100, seq: 2 });
      expect(unwrapOk(await execute(reverse)).balance).toBe(200);
    },
  );

  it('re-reads a matching receipt after a concurrent create wins', async () => {
    const { ports, execute, account } = setup();
    let attempts = 0;
    const commit: CommitPlan = async (read, decide) => {
      if (++attempts === 1) {
        expect(unwrapOk(await execute(buy)).replay).toBe(false);
        return Result.err(
          RepositoryError.alreadyExists(Collections.ClientJournal),
        );
      }
      return ports.commit(read, decide);
    };
    expect(unwrapOk(await settleReward({ ...ports, commit })(buy)).replay).toBe(
      true,
    );
    expect(attempts).toBe(2);
    expect(account()).toMatchObject({ balance: 100, seq: 2 });
  });

  it('rolls back debit, counter and grant on a final create conflict and retries from unchanged data', async () => {
    const { ports, store, execute } = setup();
    const before = [...store];
    const failLast: CommitPlan = (read, decide) =>
      ports.commit(read, (snapshot) => {
        const result = decide(snapshot);
        if (!result.ok) return result;
        return Result.ok({
          ...result.value,
          writes: [
            ...result.value.writes,
            WriteOp.create([Collections.Users, caller.id], {}),
          ],
        });
      });
    expect(
      unwrapErr(await settleReward({ ...ports, commit: failLast })(buy))
        .errorCode,
    ).toBe(RepositoryErrorCode.AlreadyExists);
    expect([...store]).toEqual(before);
    expect(unwrapOk(await execute(buy)).balance).toBe(100);
  });
});
