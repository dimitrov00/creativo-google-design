import type { InvitationCall } from '@creativo/domains/team/components';
import { ReferralProgress } from '@creativo/domains/loyalty/components';
import {
  AccountLifecycle,
  Registration,
} from '@creativo/domains/identity/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  CustomerId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { EngagementError } from '@creativo/domains/loyalty/errors';
import type { InvitationCallError } from '@creativo/domains/governance/errors';
import { RepositoryErrorCode } from '@creativo/domains/contracts/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type { Invitation } from '@creativo/domains/team/entities';
import { Profile, type User } from '@creativo/domains/identity/entities';
import type { Referral } from '@creativo/domains/loyalty/entities';
import type {
  ClockPorts,
  CommitPorts,
  FlagsPorts,
  HashPorts,
  TelemetryPorts,
} from '@creativo/domains/contracts/ports';
import {
  ReferralOfferSystem,
  ReferralSystem,
} from '@creativo/domains/loyalty/systems';
import { clientHistory } from '@creativo/domains/customers/pipelines';

/**
 * `redeemInvitation` — a friend accepts an invitation they were sent
 * (flip-3 plan F3-2; `referral-rewards-design.md` §5). The callable is the
 * ONLY writer of an invitation's count and of a referral (the rules refuse
 * every client write). The friend is the VERIFIED caller, never the payload:
 * no caller → `ENGAGEMENT_INVITATION_UNAUTHENTICATED`, before any read, and
 * `ENGAGEMENT_INVITATION_SWITCHED_OFF` while the shop offers no referrals.
 *
 * ONE transaction reads the invitation, the caller's account, their referral
 * (`referrals/{their client record}`) and their appointments, then the
 * inviter's client record. No invitation, or one whose inviter was erased →
 * `ENGAGEMENT_INVITATION_NOT_FOUND`; an unfinished registration →
 * `…_REGISTRATION_REQUIRED`. The SAME invitation accepted again, while its
 * friend is still on the way, answers what it did the first time and writes
 * nothing: a lost answer is asked for again. Any other referral already there
 * → `…_ALREADY_REDEEMED`; then `ReferralSystem.accept` (the inviter themself,
 * or somebody who has already been to the shop, is refused) and ONE plan:
 * the referral, the inviter's own copy of it, and the count. A lost create
 * race is the same answer as the read: already redeemed.
 */

export type RedeemInvitationPorts = CommitPorts &
  ClockPorts &
  HashPorts &
  FlagsPorts &
  TelemetryPorts;

/** The call (`InvitationCall`) & the verified caller — never the payload's. */
export type RedeemInvitationCommand = InvitationCall & {
  /** The verified session's uid; `null` without one. */
  readonly refereeUserId: UserId | null;
};

/** What the transaction read. */
type Snapshot = {
  readonly invitation: Invitation | null;
  readonly user: User | null;
  readonly referral: Referral | null;
  readonly history: readonly Appointment[];
  readonly inviterRecord: Customer | null;
  readonly friendRecord: Customer | null;
};

/** Where the inviter's own copy of a referral lives. */
export function invitedFriendPath(
  referral: Pick<Referral, 'inviterUserId' | 'invitedFriendId'>,
): readonly string[] {
  return [
    Collections.Users,
    referral.inviterUserId,
    Subcollections.InvitedFriends,
    referral.invitedFriendId,
  ];
}

export const redeemInvitation =
  (ports: RedeemInvitationPorts) =>
  async (
    cmd: RedeemInvitationCommand,
  ): Promise<Result<InvitationCall.Redeemed, InvitationCallError>> => {
    const friend = cmd.refereeUserId;
    if (friend === null) {
      return Result.err(EngagementError.invitationUnauthenticated());
    }
    if (!ReferralOfferSystem.isOffered(ports.flagOn)) {
      return Result.err(EngagementError.invitationSwitchedOff());
    }
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    const customerId = CustomerId.forUser(friend, ports.hash);
    const invitationAt = [Collections.Invitations, cmd.invitationId];
    const referralAt = [Collections.Referrals, customerId];
    const committed = await ports.commit(
      async (tx): Promise<Snapshot> => {
        const [[invitation, user, referral, friendRecord], history] =
          await Promise.all([
            tx.getAll<Invitation | User | Referral | Customer>([
              invitationAt,
              [Collections.Users, friend],
              referralAt,
              [Collections.Customers, customerId],
            ]),
            tx.query<Appointment>(clientHistory(customerId)),
          ]);
        const held = (invitation ?? null) as Invitation | null;
        return {
          invitation: held,
          user: (user ?? null) as User | null,
          referral: (referral ?? null) as Referral | null,
          history,
          friendRecord: (friendRecord ?? null) as Customer | null,
          inviterRecord:
            held === null
              ? null
              : await tx.get<Customer>([
                  Collections.Customers,
                  CustomerId.forUser(held.inviterUserId, ports.hash),
                ]),
        };
      },
      (
        snapshot,
      ): Result<
        InvitationCall.Redeemed & { readonly writes: readonly WriteOp[] },
        EngagementError
      > => {
        if (
          snapshot.invitation === null ||
          ReferralSystem.isErased(snapshot.inviterRecord)
        ) {
          return Result.err(
            EngagementError.invitationNotFound(cmd.invitationId),
          );
        }
        if (
          snapshot.user === null ||
          !Registration.isRegistered(snapshot.user) ||
          AccountLifecycle.isBlockedAt(snapshot.user, nowUtcMs) ||
          ReferralSystem.isErased(snapshot.friendRecord)
        ) {
          return Result.err(EngagementError.invitationRegistrationRequired());
        }
        const { referral: held } = snapshot;
        if (held !== null) {
          return held.invitationId === cmd.invitationId &&
            !ReferralProgress.isCompleted(held)
            ? Result.ok({
                invitationId: held.invitationId,
                inviterName: snapshot.invitation.inviterName,
                friendRewardPoints: held.friendRewardPoints,
                referralStep: held.referralStep,
                writes: [],
              })
            : Result.err(
                EngagementError.invitationAlreadyRedeemed(cmd.invitationId),
              );
        }
        const accepted = ReferralSystem.accept(
          snapshot.invitation,
          {
            userId: friend,
            customerId,
            firstName: Profile.givenName(snapshot.user),
            history: snapshot.history,
          },
          nowUtcMs,
        );
        if (!accepted.ok) return accepted;
        const { invitation, referral, invitedFriend } = accepted.value;
        const { id: _referralId, ...referralBody } = referral;
        const { id: _friendId, ...friendBody } = invitedFriend;
        return Result.ok({
          invitationId: cmd.invitationId,
          inviterName: invitation.inviterName,
          friendRewardPoints: referral.friendRewardPoints,
          referralStep: accepted.value.referralStep,
          writes: [
            WriteOp.create(referralAt, referralBody),
            WriteOp.create(invitedFriendPath(referral), friendBody),
            WriteOp.update(invitationAt, {
              redemptionCount: invitation.redemptionCount,
            }),
          ],
        });
      },
    );
    if (!committed.ok) {
      const error =
        committed.error.errorCode === RepositoryErrorCode.AlreadyExists
          ? EngagementError.invitationAlreadyRedeemed(cmd.invitationId)
          : committed.error;
      ports.log('info', LogEvent.InvitationRedeemRefused, {
        invitationId: cmd.invitationId,
        errorCode: error.errorCode,
      });
      return Result.err(error);
    }
    const { invitationId, inviterName, friendRewardPoints, referralStep } =
      committed.value;
    return Result.ok({
      invitationId,
      inviterName,
      friendRewardPoints,
      referralStep,
    });
  };
