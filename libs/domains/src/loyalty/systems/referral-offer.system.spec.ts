import { describe, expect, it } from 'vitest';
import { FlagName } from '@creativo/domains/contracts/components';
import { ReferralOfferSystem } from './referral-offer.system';

describe('ReferralOfferSystem.isOffered', () => {
  const offered = (...on: FlagName[]) =>
    ReferralOfferSystem.isOffered((key) => on.includes(key));

  it('needs the invitations and the points that reward one', () => {
    expect(offered()).toBe(false);
    expect(offered(FlagName.ReferralsInvitations)).toBe(false);
    expect(offered(FlagName.LoyaltyPoints)).toBe(false);
    expect(offered(FlagName.ReferralsInvitations, FlagName.LoyaltyPoints)).toBe(
      true,
    );
  });
});
