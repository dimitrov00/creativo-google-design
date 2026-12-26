import { FlagName } from '@creativo/domains/contracts/components';

/**
 * WHETHER THE SHOP OFFERS REFERRALS — a file of its own, so a page can ask
 * before it loads anything of theirs (the client's Home does).
 */
export const ReferralOfferSystem = {
  /**
   * The invitations are on, and so are the points that reward one. Without
   * the points an invitation would promise something nobody could pay.
   */
  isOffered(flagOn: (key: FlagName) => boolean): boolean {
    return (
      flagOn(FlagName.ReferralsInvitations) && flagOn(FlagName.LoyaltyPoints)
    );
  },
} as const;
