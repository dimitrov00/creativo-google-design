import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@creativo/domains/contracts/testing';
import { Points } from './points.data';
import { ReferralReward } from './referral-reward.data';

describe('ReferralReward', () => {
  it('30 points for the one who invites, 20 for the friend; five friends in 30 days', () => {
    expect(ReferralReward.IN_FORCE).toEqual({
      inviterRewardPoints: 30,
      friendRewardPoints: 20,
    });
    expect([ReferralReward.LIMIT_FRIENDS, ReferralReward.LIMIT_DAYS]).toEqual([
      5, 30,
    ]);
  });

  it('takes the promise alone out of a wider document', () => {
    const wider = deepFreeze({ ...ReferralReward.IN_FORCE, id: 'inv-1' });
    expect(ReferralReward.of(wider)).toEqual(ReferralReward.IN_FORCE);
  });

  it('names a promise by its two figures, so a new promise is a new key', () => {
    expect(ReferralReward.key(ReferralReward.IN_FORCE)).toBe('30-20');
    expect(
      ReferralReward.key({
        inviterRewardPoints: Points.of(20),
        friendRewardPoints: Points.of(30),
      }),
    ).toBe('20-30');
  });
});
