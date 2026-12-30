import { describe, expect, it } from 'vitest';
import {
  deepFreeze,
  fixtureHash,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  CouponId,
  RedemptionId,
  RewardId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  Combinability,
  CouponExpiryRule,
  CouponStatus,
  CouponValue,
  Points,
  RedemptionOp,
  RewardGrantRule,
  VoucherCode,
} from '@creativo/domains/loyalty/components';
import type {
  Coupon,
  RewardCatalogItem,
} from '@creativo/domains/loyalty/entities';
import { PointsError } from '@creativo/domains/loyalty/errors';
import { PointsAwardSystem } from './points-award.system';
import {
  type RewardReads,
  RewardSettlementSystem as S,
} from './reward-settlement.system';

const now = FIXTURE_NOW_UTC_MS;
const moment = deepFreeze({ nowUtcMs: now, localDate: FIXTURE_TODAY });
const caller = registeredUserFixture();
const customer = customerFixture({ userId: caller.id });
const account = {
  ...PointsAwardSystem.open(customer.id, [], now),
  balance: 100,
  lifetimeEarned: 100,
};
const coupon: Coupon = {
  id: CouponId.of('coupon-cut'),
  name: 'Cut',
  code: null,
  usageLimit: 1,
  couponStatus: CouponStatus.Enabled,
  couponOccasion: null,
  combinability: Combinability.Stackable,
  ...unwrapOk(CouponValue.percentOff(20)),
  ...unwrapOk(CouponExpiryRule.days(2)),
};
const reward: RewardCatalogItem = {
  id: RewardId.of('reward-cut'),
  name: { bg: 'Брада', en: 'Cut' },
  enabled: true,
  order: 0,
  cost: Points.of(100),
  redeemedCount: 0,
  totalLimit: 3,
  perClientLimitCount: null,
  perClientLimitWindowDays: null,
  availableFrom: null,
  availableUntil: null,
  ...RewardGrantRule.coupon(coupon.id),
};
const cmd = deepFreeze({
  redemptionOp: RedemptionOp.Redeemed,
  customerId: customer.id,
  callerUserId: caller.id,
  redemptionId: RedemptionId.of('intent-one'),
  rewardId: reward.id,
  cost: reward.cost,
  couponId: coupon.id,
  beforeSeq: account.seq,
} as const);
const grantId = S.grantId(cmd, fixtureHash);
const snapshot = deepFreeze({
  customer,
  caller,
  account,
  coupon,
  reward,
  grant: null,
  debit: null,
  receipt: null,
  history: [],
});

describe('RewardSettlementSystem', () => {
  const run = (patch: Partial<RewardReads> = {}) =>
    S.decide(cmd, grantId, { ...snapshot, ...patch }, moment);

  it('quotes funded offers only and rejects a coupon changed between preview and purchase', () => {
    const quote = S.offers(account, [reward], [coupon], moment);
    expect(quote).toEqual(S.offers(account, [reward], [coupon], moment));
    expect(quote).toHaveLength(1);
    expect(S.offers(account, [reward], [], moment)).toEqual([]);
    expect(
      S.offers(account, [{ ...reward, enabled: false }], [coupon], moment),
    ).toEqual([]);
    expect(
      S.offers(
        account,
        [{ ...reward, cost: Points.of(101) }],
        [coupon],
        moment,
      ),
    ).toEqual([]);
    const displayed = quote[0]!.terms;
    expect(S.decide(cmd, grantId, snapshot, moment, displayed).ok).toBe(true);
    expect(
      S.decide(
        cmd,
        grantId,
        {
          ...snapshot,
          coupon: { ...coupon, ...unwrapOk(CouponExpiryRule.days(1)) },
        },
        moment,
        displayed,
      ).ok,
    ).toBe(false);
  });

  it('shows only the closest attainable goal without creating purchase terms', () => {
    const next = { ...reward, cost: Points.of(125) };
    const limited = {
      ...reward,
      cost: Points.of(110),
      perClientLimitCount: 1,
      perClientLimitWindowDays: 30,
    };
    const catalog = deepFreeze([
      { ...reward, cost: Points.of(150) },
      next,
      limited,
      { ...reward, cost: Points.of(102), enabled: false },
      { ...reward, cost: Points.of(103), redeemedCount: 3 },
      reward,
    ]);
    const result = S.preview(account, catalog, [coupon], moment);
    expect(result).toEqual(S.preview(account, catalog, [coupon], moment));
    expect(result.goal).toEqual({ reward: next, short: 25, progress: 0.8 });
    expect(result.offers.map((offer) => offer.reward.cost)).toEqual([100]);
    expect(S.preview(account, catalog, [coupon], moment, []).goal?.short).toBe(
      10,
    );
    expect(
      S.preview(account, [limited], [coupon], moment, [
        { rewardId: limited.id, on: FIXTURE_TODAY },
      ]).goal,
    ).toBeNull();
    expect(S.preview(account, [next], [], moment).goal).toBeNull();
    expect(
      S.preview({ ...account, balance: 101 }, [next], [coupon], moment).goal,
    ).toBeNull();
    expect(
      S.preview(
        { ...account, lifetimeAdjusted: -110, balance: -10 },
        [next],
        [coupon],
        moment,
      ).goal,
    ).toMatchObject({ short: 135, progress: 0 });
    expect(account.balance).toBe(100);
  });

  it('never sells a public promo code or a free service without a seat boundary', () => {
    for (const unsafe of [
      { ...coupon, code: VoucherCode.of('FREE20') },
      { ...coupon, ...CouponValue.freeService() },
    ]) {
      expect(S.offers(account, [reward], [unsafe], moment)).toEqual([]);
      expect(run({ coupon: unsafe }).ok).toBe(false);
    }
  });

  it('suppresses an unverified, exhausted or malformed personal limit before asking for consent', () => {
    const limited = {
      ...reward,
      perClientLimitCount: 1,
      perClientLimitWindowDays: 30,
    };
    expect(S.offers(account, [limited], [coupon], moment)).toEqual([]);
    expect(S.offers(account, [limited], [coupon], moment, [])).toHaveLength(1);
    expect(
      S.offers(account, [limited], [coupon], moment, [
        { rewardId: reward.id, on: FIXTURE_TODAY },
      ]),
    ).toEqual([]);
    expect(
      S.offers(
        account,
        [{ ...limited, perClientLimitWindowDays: null }],
        [coupon],
        moment,
        [],
      ),
    ).toEqual([]);
  });

  it('plans the original debit, receipt, balance, stock and grant from frozen data deterministically', () => {
    const plan = unwrapOk(run());
    expect(unwrapOk(run())).toEqual(plan);
    expect(plan.balance).toBe(0);
    expect(plan.writes).toHaveLength(5);
    expect(plan.writes[4]).toMatchObject({
      body: {
        holderUserId: caller.id,
        customerId: customer.id,
        grantExpiresAtUtcMs: UtcEpochMs.plusDays(now, 2),
      },
    });
    expect(account.balance).toBe(100);
    expect(reward.redeemedCount).toBe(0);
  });

  it('denies someone else’s record, pending erasure, exhausted stock, changed price and unpriced grant types', () => {
    for (const patch of [
      { customer: { ...customer, userId: null } },
      { customer: { ...customer, ...ErasureLifecycle.begin(now) } },
      { reward: { ...reward, redeemedCount: 3 } },
      { reward: { ...reward, cost: Points.of(101) } },
      { coupon: { ...coupon, usageLimit: 3 } },
      { coupon: { ...coupon, couponStatus: CouponStatus.Disabled } },
      {
        coupon: {
          ...coupon,
          ...CouponExpiryRule.fixedDate(UtcEpochMs.plusMs(now, -1)),
        },
      },
      { account: { ...account, seq: 4 } },
      { account: { ...account, lifetimeEarned: 0 } },
    ])
      expect(run(patch).ok).toBe(false);
  });

  it('cannot spend a signed debt from an earlier correction', () => {
    expect(
      run({ account: { ...account, lifetimeAdjusted: -110, balance: -10 } }),
    ).toEqual({ ok: false, error: PointsError.insufficient(100, -10) });
  });
});
