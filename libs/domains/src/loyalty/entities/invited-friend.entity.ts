import type {
  ReferralProgress,
  ReferralReward,
} from '@creativo/domains/loyalty/components';
import type {
  InvitedFriendId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/** Who the friend is to the inviter: a first name, and nothing that identifies them. */
export type InvitedFriendMeta = {
  readonly id: InvitedFriendId;
  /** `null` when the friend's profile holds none. */
  readonly friendFirstName: string | null;
  readonly friendJoinedAtUtcMs: UtcEpochMs;
};

/**
 * `users/{inviterUserId}/invitedFriends/{id}` — what the inviter may know of
 * a referral, a projection for a privacy boundary (Law 5): the first name,
 * the step and the promise. Never the friend's account or record, and never
 * when they came. Written in the same commit as the `Referral` it copies;
 * read by the inviter alone; purged by TTL (`RetentionGroup.InvitedFriends`).
 */
export type InvitedFriend = InvitedFriendMeta &
  ReferralReward &
  ReferralProgress;
