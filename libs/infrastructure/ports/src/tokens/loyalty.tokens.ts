import { InjectionToken } from '@angular/core';
import type {
  CouponVoucherPorts,
  InvitedFriendsReadPorts,
  LoyaltyAccountReadPorts,
  LoyaltyCatalogReadPorts,
  ClientJournalPorts,
  StreakDefinitionPorts,
  StreakPublishGatewayPorts,
} from '@creativo/domains/loyalty/ports';

/** Coupons, grants and gift vouchers (`CouponVoucherPorts`). */
export const COUPON_VOUCHER_PORTS = new InjectionToken<CouponVoucherPorts>(
  'COUPON_VOUCHER_PORTS',
);

/** The friends the signed-in account invited (`InvitedFriendsReadPorts`). */
export const INVITED_FRIENDS_PORTS =
  new InjectionToken<InvitedFriendsReadPorts>('INVITED_FRIENDS_PORTS');

/** A client record's loyalty account, badge and season progress (`LoyaltyAccountReadPorts`). */
export const LOYALTY_ACCOUNT_READ_PORTS =
  new InjectionToken<LoyaltyAccountReadPorts>('LOYALTY_ACCOUNT_READ_PORTS');

/** The published loyalty catalogue, the rhythm's heads included (`LoyaltyCatalogReadPorts`). */
export const LOYALTY_CATALOG_READ_PORTS =
  new InjectionToken<LoyaltyCatalogReadPorts>('LOYALTY_CATALOG_READ_PORTS');

/** A client record's journal pages — the activity feed and the ledger (`ClientJournalPorts`). */
export const CLIENT_JOURNAL_PORTS = new InjectionToken<ClientJournalPorts>(
  'CLIENT_JOURNAL_PORTS',
);

/** The rhythm's live head and its published versions (`StreakDefinitionPorts`). */
export const STREAK_DEFINITION_PORTS =
  new InjectionToken<StreakDefinitionPorts>('STREAK_DEFINITION_PORTS');

/** The rhythm's publish and withdrawal, through the callable (`StreakPublishGatewayPorts`). */
export const STREAK_PUBLISH_PORTS =
  new InjectionToken<StreakPublishGatewayPorts>('STREAK_PUBLISH_PORTS');
