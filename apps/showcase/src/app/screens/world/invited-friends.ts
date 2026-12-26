import {
  ReferralProgress,
  ReferralReward,
  ReferralRewardOutcome,
  ReferralStep,
} from '@creativo/domains/loyalty/components';
import type { InvitedFriend } from '@creativo/domains/loyalty/entities';
import {
  InvitedFriendId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/** The friends a lived-in client has invited, one at each step of the way. */
export function livedInvitedFriends(now: UtcEpochMs): readonly InvitedFriend[] {
  const friend = (
    id: string,
    friendFirstName: string,
    daysAgo: number,
    progress: ReferralProgress,
  ): InvitedFriend => ({
    id: InvitedFriendId.of(id),
    friendFirstName,
    friendJoinedAtUtcMs: UtcEpochMs.plusDays(now, -daysAgo),
    ...ReferralReward.IN_FORCE,
    ...progress,
  });
  return [
    friend('friend-3', 'Мартин', 2, ReferralProgress.open(ReferralStep.Joined)),
    friend('friend-2', 'Виктор', 6, ReferralProgress.open(ReferralStep.Booked)),
    friend(
      'friend-1',
      'Елена',
      24,
      ReferralProgress.completed(ReferralRewardOutcome.Paid),
    ),
  ];
}
