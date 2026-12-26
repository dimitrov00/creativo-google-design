import { DiscountMethod } from '@creativo/domains/loyalty/components';
import { LocalizedText } from '@creativo/domains/catalog/components';
import type {
  Coupon,
  CouponGrant,
  LoyaltyAccount,
  LoyaltyCatalogParts,
} from '@creativo/domains/loyalty/entities';
import type { Locale } from '@creativo/domains/foundation/primitives';
import { formatCents } from '@creativo/ui/foundations/formatting';
import { clientRhythmVm } from '../client-account/client-rhythm.presenter';
import type { ClientRhythmWords } from '../client-account/client-rhythm.vm';
import type { ClientCouponVm, ClientLoyaltyVm } from './client-loyalty.vm';

function formatCouponValue(grant: CouponGrant, locale: string): string | null {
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
 * Pure presenter wording a client's loyalty account, tier, active rhythm
 * streak, and usable coupon grants for `/account/loyalty` (Law 10).
 */
export function clientLoyaltyVm(input: {
  readonly account: LoyaltyAccount;
  readonly catalog: LoyaltyCatalogParts | null;
  /** `null` when the grants could not be read. */
  readonly grants: readonly CouponGrant[] | null;
  readonly coupons: readonly Coupon[];
  readonly lang: Locale;
  readonly rhythmWords: ClientRhythmWords;
}): ClientLoyaltyVm {
  const { account, catalog, grants, coupons, lang, rhythmWords } = input;
  const tier =
    catalog?.tiers.find((candidate) => candidate.id === account.tierId) ?? null;
  const tierName = tier !== null ? LocalizedText.pick(tier.name, lang) : null;
  const firstStreak = account.streaks[0] ?? null;
  const rhythm =
    firstStreak !== null
      ? clientRhythmVm(firstStreak, lang, rhythmWords)
      : null;

  const couponById = new Map(coupons.map((coupon) => [coupon.id, coupon]));
  const couponVms: readonly ClientCouponVm[] | null =
    grants === null
      ? null
      : grants.map((grant) => {
          const blueprint = couponById.get(grant.couponId) ?? null;
          return {
            id: grant.id,
            title: blueprint?.name ?? grant.couponId,
            value: formatCouponValue(grant, lang),
            code: blueprint?.code ?? null,
            detail: null,
          };
        });

  return {
    balance: account.balance,
    tierName,
    rhythm,
    coupons: couponVms,
  };
}
