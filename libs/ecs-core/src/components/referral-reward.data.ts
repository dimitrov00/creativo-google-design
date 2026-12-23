import { Points } from './points.data';

/**
 * What an invitation promises, in points: to the person who sent it and to
 * the friend who comes. A flat slice, stamped at the root of the invitation
 * on the day it is made and copied to the referral it starts
 * (`referral-rewards-design.md` §4): what somebody has already told a friend
 * never changes under them.
 */
export type ReferralReward = {
  readonly inviterRewardPoints: Points;
  readonly friendRewardPoints: Points;
};

export const ReferralReward = {
  /**
   * The reward in force for a new invitation. One figure for every shop
   * until the owner's setting lands (`referral-rewards-design.md` §3).
   */
  IN_FORCE: {
    inviterRewardPoints: Points.of(30),
    friendRewardPoints: Points.of(20),
  } satisfies ReferralReward as ReferralReward,

  /** The most friends one inviter is rewarded for within {@link LIMIT_DAYS}. */
  LIMIT_FRIENDS: 5,
  /** The days the limit counts back over, from the moment a friend has come. */
  LIMIT_DAYS: 30,

  /** The promise alone, off a wider struct. */
  of<R extends ReferralReward>(from: R): ReferralReward {
    return {
      inviterRewardPoints: from.inviterRewardPoints,
      friendRewardPoints: from.friendRewardPoints,
    };
  },

  /** What tells one promise from another — part of an invitation's id. */
  key(reward: ReferralReward): string {
    return `${reward.inviterRewardPoints}-${reward.friendRewardPoints}`;
  },
} as const;
