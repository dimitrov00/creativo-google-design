import { CompanionStyle } from '@creativo/domains/loyalty/components';
import type { UiCompanionLook } from '@creativo/ui/loyalty';

export const companionLooks = {
  [CompanionStyle.Sleeping]: 'sleeping',
  [CompanionStyle.Awake]: 'awake',
  [CompanionStyle.Styled]: 'styled',
  [CompanionStyle.Dapper]: 'dapper',
  [CompanionStyle.Golden]: 'golden',
} as const satisfies Record<CompanionStyle, UiCompanionLook>;

/** Display model for one active client coupon ticket (Law 10.3). */
export interface ClientCouponVm {
  readonly id: string;
  readonly title: string | null;
  readonly value: string | null;
  readonly code: string | null;
  readonly originKey: string;
  readonly expiry: string | null;
  readonly hasExpiry: boolean;
}

/** Display model for the Client Loyalty sub-page (Law 10.3). */
export interface ClientLoyaltyVm {
  readonly balance: string;
  readonly unitKey: 'account.loyalty.unit' | 'account.loyalty.unitOne';
  readonly earned: string;
  readonly tier: {
    readonly name: string;
    readonly next: string | null;
    readonly target: number | null;
    readonly remaining: number | null;
    readonly visits: number;
    readonly days: number;
    readonly version: number;
    readonly overridden: boolean;
    readonly pendingDate: string | null;
  } | null;
  /** The active coupons — `null` when they could not be read, so the page never says «none». */
  readonly coupons: readonly ClientCouponVm[] | null;
}
