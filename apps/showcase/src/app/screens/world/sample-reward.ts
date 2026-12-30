import { unwrapOk } from '@creativo/domains/contracts/testing';
import { CouponId, RewardId } from '@creativo/domains/foundation/primitives';
import {
  Combinability,
  CouponExpiryRule,
  CouponStatus,
  CouponValue,
  Points,
} from '@creativo/domains/loyalty/components';
import type {
  Coupon,
  LoyaltyCatalogParts,
} from '@creativo/domains/loyalty/entities';
import { couponRewardFixture } from '@creativo/domains/loyalty/testing';

/** What the client's points are on the way to: half off a beard trim. */
export const SAMPLE_REWARD_COUPON: Coupon = {
  id: CouponId.of('coupon-beard'),
  name: 'Оформяне на брада',
  code: null,
  usageLimit: 1,
  couponStatus: CouponStatus.Enabled,
  couponOccasion: null,
  combinability: Combinability.Stackable,
  ...unwrapOk(CouponValue.percentOff(50)),
  ...CouponExpiryRule.never(),
};

/** The catalogue with that reward in it, priced above the client's balance:
 * the showcase performs no exchange, so it offers none. */
export const withSampleReward = (
  catalog: LoyaltyCatalogParts,
): LoyaltyCatalogParts => ({
  ...catalog,
  rewards: [
    ...catalog.rewards,
    {
      ...couponRewardFixture(SAMPLE_REWARD_COUPON.id),
      id: RewardId.of('reward-beard'),
      name: { bg: 'Оформяне на брада', en: 'Beard trim' },
      cost: Points.of(500),
    },
  ],
});
