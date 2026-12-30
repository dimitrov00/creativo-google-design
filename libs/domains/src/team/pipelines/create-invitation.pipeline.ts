import type { InvitationCall } from '@creativo/domains/team/components';
import {
  RedemptionCount,
  ReferralReward,
} from '@creativo/domains/loyalty/components';
import {
  AccountLifecycle,
  Registration,
} from '@creativo/domains/identity/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  InvitationId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { EngagementError } from '@creativo/domains/loyalty/errors';
import type { InvitationCallError } from '@creativo/domains/governance/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Invitation } from '@creativo/domains/team/entities';
import { Profile, type User } from '@creativo/domains/identity/entities';
import type {
  ClockPorts,
  CommitPorts,
  FlagsPorts,
  HashPorts,
  TelemetryPorts,
} from '@creativo/domains/contracts/ports';
import { ReferralOfferSystem } from '@creativo/domains/loyalty/systems';

/**
 * `createInvitation` — the caller's invitation to share, made the first time
 * they ask and answered as it is ever after (`referral-rewards-design.md`
 * §4). The inviter is the VERIFIED caller; the call carries nothing.
 *
 * The code is derived from the caller and the reward in force
 * (`InvitationId.forInviter`), so ONE transaction reads `users/{uid}` and
 * `invitations/{id}` and creates the invitation only when it is absent:
 * a second tap, a second device and a retry all get the same link. A new
 * reward makes a new code, and an invitation already sent keeps the promise
 * it was stamped with. Refused before any read while the shop does not offer
 * referrals (`ReferralOfferSystem.isOffered`), and to an account that has not
 * finished registering.
 */
export type CreateInvitationPorts = CommitPorts &
  ClockPorts &
  HashPorts &
  FlagsPorts &
  TelemetryPorts;

export type CreateInvitationCommand = {
  /** The verified session's uid; `null` without one. */
  readonly callerUserId: UserId | null;
};

/** The transaction's read: the caller's account and their invitation. */
type Snapshot = {
  readonly user: User | null;
  readonly invitation: Invitation | null;
};

export const createInvitation =
  (ports: CreateInvitationPorts) =>
  async (
    cmd: CreateInvitationCommand,
  ): Promise<Result<InvitationCall.Created, InvitationCallError>> => {
    const inviter = cmd.callerUserId;
    if (inviter === null) {
      return Result.err(EngagementError.invitationUnauthenticated());
    }
    if (!ReferralOfferSystem.isOffered(ports.flagOn)) {
      return Result.err(EngagementError.invitationSwitchedOff());
    }
    const nowUtcMs = ports.nowUtcMs();
    const reward = ReferralReward.IN_FORCE;
    const invitationId = InvitationId.forInviter(
      inviter,
      ReferralReward.key(reward),
      ports.hash,
    );
    const invitationAt = [Collections.Invitations, invitationId];
    const committed = await ports.commit(
      async (tx): Promise<Snapshot> => {
        const [user, invitation] = await tx.getAll<User | Invitation>([
          [Collections.Users, inviter],
          invitationAt,
        ]);
        return {
          user: (user ?? null) as User | null,
          invitation: (invitation ?? null) as Invitation | null,
        };
      },
      (
        snapshot,
      ): Result<
        InvitationCall.Created & { readonly writes: readonly WriteOp[] },
        EngagementError
      > => {
        if (
          snapshot.user === null ||
          !Registration.isRegistered(snapshot.user) ||
          AccountLifecycle.isBlockedAt(snapshot.user, nowUtcMs)
        ) {
          return Result.err(EngagementError.invitationRegistrationRequired());
        }
        if (snapshot.invitation !== null) {
          return Result.ok({
            invitationId,
            ...ReferralReward.of(snapshot.invitation),
            writes: [],
          });
        }
        const body: Omit<Invitation, 'id'> = {
          inviterUserId: inviter,
          inviterName: Profile.givenName(snapshot.user),
          redemptionCount: RedemptionCount.zero(),
          createdAtUtcMs: nowUtcMs,
          ...reward,
        };
        return Result.ok({
          invitationId,
          ...reward,
          writes: [WriteOp.create(invitationAt, body)],
        });
      },
    );
    if (!committed.ok) {
      ports.log('info', LogEvent.InvitationCreateRefused, {
        errorCode: committed.error.errorCode,
      });
      return committed;
    }
    return Result.ok({
      invitationId: committed.value.invitationId,
      ...ReferralReward.of(committed.value),
    });
  };
