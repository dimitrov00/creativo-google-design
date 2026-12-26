import type {
  ReferralProgress,
  ReferralReward,
} from '@creativo/domains/loyalty/components';
import type {
  CustomerId,
  InvitationId,
  InvitedFriendId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * Whose referral it is. `id` is the FRIEND's client record, so a person is
 * referred once whichever invitation they open: a second `Create` fails.
 * Keyed by the record and not by the account because a visit names the
 * record, which is what the referral follows.
 */
export type ReferralMeta = {
  readonly id: CustomerId;
  readonly invitationId: InvitationId;
  readonly inviterUserId: UserId;
  /** The inviter's own copy: `users/{inviterUserId}/invitedFriends/{invitedFriendId}`. */
  readonly invitedFriendId: InvitedFriendId;
  readonly friendJoinedAtUtcMs: UtcEpochMs;
  /** When the first visit was seen done: not `null` exactly when `COMPLETED`. */
  readonly referralCompletedAtUtcMs: UtcEpochMs | null;
};

/**
 * `referrals/{friendCustomerId}` — one invited person, from accepting the
 * invitation to their first visit, with the promise that was made. Server
 * only: no client reads it, because its id and its stamps name a person and
 * the day they came. The inviter reads an `InvitedFriend` instead.
 */
export type Referral = ReferralMeta & ReferralReward & ReferralProgress;
