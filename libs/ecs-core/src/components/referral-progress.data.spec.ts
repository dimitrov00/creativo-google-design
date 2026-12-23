import { describe, expect, it } from 'vitest';
import {
  ReferralProgress,
  ReferralRewardOutcome,
  ReferralStep,
} from './referral-progress.data';

describe('ReferralProgress', () => {
  it('an open step carries no outcome; the last one always does', () => {
    expect(ReferralProgress.open(ReferralStep.Joined)).toEqual({
      referralStep: 'JOINED',
    });
    expect(ReferralProgress.open(ReferralStep.Booked)).toEqual({
      referralStep: 'BOOKED',
    });
    expect(ReferralProgress.completed(ReferralRewardOutcome.OverLimit)).toEqual(
      { referralStep: 'COMPLETED', referralRewardOutcome: 'OVER_LIMIT' },
    );
  });

  it('tells a finished referral from one on its way', () => {
    expect(
      ReferralProgress.isCompleted(
        ReferralProgress.completed(ReferralRewardOutcome.Paid),
      ),
    ).toBe(true);
    expect(
      ReferralProgress.isCompleted(ReferralProgress.open(ReferralStep.Booked)),
    ).toBe(false);
  });
});
