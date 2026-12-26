import {
  type Firestore,
  collection,
  limit,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { InvitedFriend } from '@creativo/domains/loyalty/entities';
import type { InvitedFriendsReadPorts } from '@creativo/domains/loyalty/ports';
import { observeQuery } from '../internal/observe';

/** A surface, not an archive: the latest this many to accept. */
const INVITED_FRIENDS_SIZE = 20;

/**
 * The friends an account invited — `users/{uid}/invitedFriends`, live. The
 * server writes every document of it beside the referral it copies
 * (`redeemInvitation`, `trackReferrals`), so there is nothing to write here.
 */
export const invitedFriendsPorts = (
  db: Firestore,
): InvitedFriendsReadPorts => ({
  observeInvitedFriends: (userId) =>
    observeQuery<InvitedFriend>(
      query(
        collection(
          db,
          Collections.Users,
          userId,
          Subcollections.InvitedFriends,
        ),
        orderBy('friendJoinedAtUtcMs', 'desc'),
        limit(INVITED_FRIENDS_SIZE),
      ),
      `${Collections.Users}/${userId}/${Subcollections.InvitedFriends}`,
    ),
});
