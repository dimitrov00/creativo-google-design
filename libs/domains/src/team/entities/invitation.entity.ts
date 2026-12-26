import type {
  RedemptionCount,
  ReferralReward,
} from '@creativo/domains/loyalty/components';
import type {
  InvitationId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * Who invites, and how many accepted. `inviterUserId` stays a `UserId` for
 * good — referral is an account act (D29). `redemptionCount` moves only in
 * the commit that writes the `Referral` it counts.
 */
export type InvitationMeta = {
  readonly id: InvitationId;
  readonly inviterUserId: UserId;
  /** The first name, trimmed; `null` when the profile holds none. */
  readonly inviterName: string | null;
  readonly redemptionCount: RedemptionCount;
  readonly createdAtUtcMs: UtcEpochMs;
};

/**
 * `invitations/{id}` — an invitation a user issued; the id IS the shareable
 * code (`InvitationId.forInviter`), so anyone with the link can accept it.
 * No `code` and no `status` are stored. It carries the reward promised on
 * the day it was made. Written by `createInvitation` and
 * `redeemInvitation`; read by no client.
 */
export type Invitation = InvitationMeta & ReferralReward;
