import { TierRulesSystem } from '@creativo/domains/loyalty/systems';
import {
  DiscountMethod,
  GrantExpiry,
  type TierRulesCall,
} from '@creativo/domains/loyalty/components';
import { LocalizedText } from '@creativo/domains/catalog/components';
import type {
  Coupon,
  CouponGrant,
  LoyaltyAccount,
  LoyaltyCatalogParts,
} from '@creativo/domains/loyalty/entities';
import type { Locale, TimeZone } from '@creativo/domains/foundation/primitives';
import {
  formatCents,
  formatCount,
  formatInstant,
  formatWallClock,
} from '@creativo/ui/foundations/formatting';
import { pluralForm } from '@creativo/infrastructure/i18n';
import { couponOriginKey } from './loyalty-guide.presenter';
import type { ClientCouponVm, ClientLoyaltyVm } from './client-loyalty.vm';

export function formatCouponValue(
  grant: CouponGrant | Coupon,
  locale: string,
): string | null {
  switch (grant.discountMethod) {
    case DiscountMethod.PercentOff:
      return `−${grant.discountPercent}%`;
    case DiscountMethod.FixedAmount:
      return `−${formatCents(grant.discountAmountCents, grant.discountCurrency, locale)}`;
    case DiscountMethod.FreeService:
      return null;
  }
}

/**
 * Pure presenter wording a client's loyalty account, tier
 * and usable coupon grants for `/account/loyalty` (Law 10).
 */
export function clientLoyaltyVm(input: {
  readonly account: LoyaltyAccount;
  readonly tiers: TierRulesCall.Answer | null;
  readonly catalog: LoyaltyCatalogParts | null;
  /** `null` when the grants could not be read. */
  readonly grants: readonly CouponGrant[] | null;
  readonly coupons: readonly Coupon[];
  readonly lang: Locale;
  readonly zone: TimeZone | null;
}): ClientLoyaltyVm {
  const { account, catalog, grants, coupons, lang } = input;
  const tier =
    input.tiers && catalog
      ? TierRulesSystem.standing(account, catalog.tiers, input.tiers)
      : null;
  const pending = input.tiers?.rules[1];
  const couponById = new Map(coupons.map((coupon) => [coupon.id, coupon]));
  const couponVms: readonly ClientCouponVm[] | null =
    grants === null
      ? null
      : grants.map((grant) => {
          const blueprint = couponById.get(grant.couponId) ?? null;
          return {
            id: grant.id,
            title: blueprint?.name ?? null,
            value: formatCouponValue(grant, lang),
            code: 'rewardReceiptId' in grant ? null : (blueprint?.code ?? null),
            originKey: couponOriginKey(grant),
            hasExpiry:
              'grantExpiry' in grant &&
              grant.grantExpiry === GrantExpiry.ExpiresAt,
            expiry:
              'grantExpiry' in grant &&
              grant.grantExpiry === GrantExpiry.ExpiresAt &&
              input.zone
                ? formatInstant(grant.grantExpiresAtUtcMs, input.zone, lang, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })
                : null,
          };
        });

  return {
    balance: formatCount(account.balance, lang),
    unitKey:
      pluralForm(account.balance, lang) === 'one'
        ? 'account.loyalty.unitOne'
        : 'account.loyalty.unit',
    earned: formatCount(account.lifetimeEarned, lang),
    tier: tier && {
      name: LocalizedText.pick(tier.current.name, lang),
      next: tier.next ? LocalizedText.pick(tier.next.name, lang) : null,
      remaining: tier.account.tierRemaining,
      target: tier.next?.qualifyAtLeast ?? null,
      visits: tier.account.tierQualifying,
      days: tier.current.qualifyWindowDays,
      version: tier.current.version,
      overridden: tier.overridden,
      pendingDate: pending
        ? formatWallClock(pending.effectiveFromLocalDate, null, lang, {
            dateStyle: 'medium',
          })
        : null,
    },
    coupons: couponVms,
  };
}
