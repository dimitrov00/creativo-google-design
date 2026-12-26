import type { ClientRhythmVm } from '../client-account/client-rhythm.vm';

/** Display model for one active client coupon ticket (Law 10.3). */
export interface ClientCouponVm {
  readonly id: string;
  readonly title: string;
  readonly value: string | null;
  readonly code: string | null;
  readonly detail: string | null;
}

/** Display model for the Client Loyalty sub-page (Law 10.3). */
export interface ClientLoyaltyVm {
  readonly balance: number;
  readonly tierName: string | null;
  readonly rhythm: ClientRhythmVm | null;
  /** The active coupons — `null` when they could not be read, so the page never says «none». */
  readonly coupons: readonly ClientCouponVm[] | null;
}
