import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
} from '@creativo/domains/contracts/testing';
import {
  CouponGrantId,
  CouponId,
  JournalEntryId,
} from '@creativo/domains/foundation/primitives';
import {
  GrantCapacityTerms,
  GrantExpiryTerms,
  GrantLifecycle,
  DiscountMethod,
} from '@creativo/domains/loyalty/components';
import type {
  CouponGrant,
  PurchasedCouponGrant,
} from '@creativo/domains/loyalty/entities';
import { loyaltyAccountFixtures } from '@creativo/domains/loyalty/testing';
import { couponOriginKey, pointsSummary } from './loyalty-guide.presenter';

describe('Loyalty guide wording', () => {
  const account = loyaltyAccountFixtures.georgi.account;

  it('formats the account’s own totals and stated expiry for both languages', () => {
    const adjusted = {
      ...account,
      lifetimeEarned: 12_450,
      lifetimeAdjusted: -320,
      lifetimeSpent: 130,
      balance: 12_000,
      pointsExpireOn: FIXTURE_TODAY,
      pointsExpiryNoticeFrom: FIXTURE_TODAY,
    };
    expect(pointsSummary(adjusted, 'en')).toEqual({
      earned: '12,450',
      adjusted: '-320',
      spent: '130',
      balance: '12,000',
      expiry: expect.stringContaining('2026'),
    });
    expect(
      pointsSummary(
        { ...account, lifetimeEarned: 12_450, pointsExpireOn: null },
        'bg',
      ),
    ).toMatchObject({ earned: '12\u00a0450', expiry: null });
  });

  it('identifies exchanges from the receipt, never the coupon name or code', () => {
    const fromShop: CouponGrant = {
      id: CouponGrantId.of('gift'),
      couponId: CouponId.of('gift'),
      customerId: account.customerId,
      holderUserId: null,
      grantedAtUtcMs: FIXTURE_NOW_UTC_MS,
      discountMethod: DiscountMethod.PercentOff,
      discountPercent: 10,
      ...GrantLifecycle.active(
        GrantCapacityTerms.singleUse(),
        GrantExpiryTerms.none(),
      ),
    };
    const exchange: PurchasedCouponGrant = {
      ...fromShop,
      rewardReceiptId: JournalEntryId.forEntry(account.customerId, 42),
    };
    expect(couponOriginKey(fromShop)).toBe('account.loyalty.guide.fromShop');
    expect(couponOriginKey(exchange)).toBe('account.loyalty.guide.fromPoints');
  });
});
