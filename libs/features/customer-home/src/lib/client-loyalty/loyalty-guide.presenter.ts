import type {
  CouponGrant,
  LoyaltyAccount,
} from '@creativo/domains/loyalty/entities';
import {
  formatCount,
  formatWallClock,
} from '@creativo/ui/foundations/formatting';

/** Only a linked exchange receipt proves that points paid for the coupon. */
export function couponOriginKey(grant: CouponGrant): string {
  return 'rewardReceiptId' in grant
    ? 'account.loyalty.guide.fromPoints'
    : 'account.loyalty.guide.fromShop';
}

/** The account already holds the signed ledger totals. Never recompute them from recent exchanges. */
export function pointsSummary(account: LoyaltyAccount, lang: string) {
  return {
    earned: formatCount(account.lifetimeEarned, lang),
    adjusted: formatCount(account.lifetimeAdjusted, lang),
    spent: formatCount(account.lifetimeSpent, lang),
    balance: formatCount(account.balance, lang),
    expiry: account.pointsExpireOn
      ? formatWallClock(account.pointsExpireOn, null, lang, {
          dateStyle: 'medium',
        })
      : null,
  };
}
