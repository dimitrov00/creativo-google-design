import {
  type CouponId,
  RewardId,
} from '@creativo/domains/foundation/primitives';
import { Points, RewardGrantRule } from '@creativo/domains/loyalty/components';
import type { RewardCatalogItem } from '@creativo/domains/loyalty/entities';

/** The same limited catalogue item funds the memory and emulator exercises. */
export function couponRewardFixture(couponId: CouponId): RewardCatalogItem {
  return {
    id: RewardId.of('reward-cut'),
    name: { bg: 'Подстригване', en: 'Cut' },
    enabled: true,
    order: 0,
    cost: Points.of(100),
    redeemedCount: 0,
    totalLimit: 5,
    perClientLimitCount: 1,
    perClientLimitWindowDays: 30,
    availableFrom: null,
    availableUntil: null,
    ...RewardGrantRule.coupon(couponId),
  };
}
