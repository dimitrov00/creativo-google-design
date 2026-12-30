import type { Email } from '@creativo/domains/foundation/components';
import {
  type BarberId,
  type OperationId,
  Result,
  type StaffInviteId,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  AccountLifecycle,
  Registration,
  Role,
  Roles,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import {
  BarberLinkRequest,
  BarberStatus,
  StaffInviteDelivery,
  StaffInviteDispatch,
  StaffInviteLifecycle,
  StaffInviteStatus,
  StaffLink,
  type TeamMember,
  TeamMemberStatus,
} from '@creativo/domains/team/components';
import type {
  Barber,
  BarberLink,
  StaffInvite,
} from '@creativo/domains/team/entities';
import { TeamError, TeamErrorCode } from '@creativo/domains/team/errors';
import {
  type RoleAssignment,
  RoleAssignmentSystem,
} from './role-assignment.system';

type Chair = {
  readonly barber: Barber | null;
  readonly lock: BarberLink | null;
};

/** Re-read both participants on every transaction retry. */
type Actor = {
  readonly account: User | null;
  readonly userId: UserId;
  readonly nowUtcMs: UtcEpochMs;
};

type Offer = {
  readonly id: StaffInviteId;
  readonly inviteeEmail: Email;
  readonly inviteeFirstName: string;
  readonly grantedRoles: readonly Role[];
  readonly barberId: BarberId | null;
  readonly writeOperationId: OperationId;
};

type Issued = {
  readonly invite: StaffInvite;
  readonly send: boolean;
};

type Accepted = {
  readonly invite: StaffInvite;
  /** A retry can refresh the session, never restore revoked roles. */
  readonly assignment: RoleAssignment | null;
  readonly roles: readonly Role[];
};

function isOwner(actor: Actor): actor is Actor & { readonly account: User } {
  const account = actor.account;
  return (
    account !== null &&
    account.id === actor.userId &&
    Registration.isRegistered(account) &&
    !AccountLifecycle.isBlockedAt(account, actor.nowUtcMs) &&
    Roles.assignsRoles(account.roles)
  );
}

function validRoles(
  roles: readonly Role[],
  barberId: BarberId | null,
): boolean {
  const allowed: readonly Role[] = Roles.INVITABLE;
  return (
    roles.length > 0 &&
    roles.length <= allowed.length &&
    roles.every((role) => allowed.includes(role)) &&
    new Set(roles).size === roles.length &&
    roles.includes(Role.Barber) === (barberId !== null)
  );
}

function pending(invite: StaffInvite, nowUtcMs: UtcEpochMs): boolean {
  return (
    invite.staffInviteStatus === StaffInviteStatus.Pending &&
    UtcEpochMs.compare(nowUtcMs, invite.expiresAtUtcMs) < 0
  );
}

function canLink(barberId: BarberId | null, chair: Chair): boolean {
  return (
    barberId === null ||
    (chair.barber?.id === barberId &&
      chair.barber.barberStatus !== BarberStatus.Departed &&
      chair.lock === null)
  );
}

function recipient(
  actor: Actor,
  email: Email | null,
): actor is Actor & { readonly account: User } {
  return (
    email !== null &&
    actor.account !== null &&
    actor.account.id === actor.userId &&
    actor.account.email === email &&
    Registration.isRegistered(actor.account) &&
    !AccountLifecycle.isBlockedAt(actor.account, actor.nowUtcMs) &&
    !actor.account.roles.includes(Role.Sysadmin)
  );
}

/** Staff onboarding D7. A neutral /join URL is never proof of identity.
 * The offer shown after sign-in names a single revision. A resend, revoke
 * or change to a participant defeats a stale confirmation.
 */
export const StaffInviteSystem = {
  isOwner,
  pending,
  /** A change during the external token mint can invalidate the session. */
  canIssueSession(
    actor: Actor,
    email: Email,
    mintedRoles: readonly Role[],
  ): boolean {
    if (!recipient(actor, email)) return false;
    const current = actor.account.roles;
    return (
      current.length === mintedRoles.length &&
      mintedRoles.every((role) => current.includes(role))
    );
  },

  availableRecords(
    members: readonly TeamMember[],
  ): readonly TeamMember.OfBarber[] {
    return members.filter(
      (member): member is TeamMember.OfBarber =>
        member.teamMemberStatus !== TeamMemberStatus.RoleOnly &&
        member.teamMemberStatus !== TeamMemberStatus.Departed &&
        member.memberUserId === null,
    );
  },

  issue(
    actor: Actor,
    previous: StaffInvite | null,
    offer: Offer,
    chair: Chair,
    resendOf: OperationId | null,
  ): Result<Issued, TeamError> {
    if (!isOwner(actor)) return Result.err(TeamError.inviteUnavailable());
    if (!validRoles(offer.grantedRoles, offer.barberId)) {
      return Result.err(TeamError.invalidInput('grantedRoles'));
    }
    if (
      previous !== null &&
      (previous.id !== offer.id || previous.inviteeEmail !== offer.inviteeEmail)
    ) {
      return Result.err(TeamError.inviteUnavailable());
    }
    if (previous?.writeOperationId === offer.writeOperationId) {
      if (
        previous.inviterUserId !== actor.userId ||
        !pending(previous, actor.nowUtcMs)
      ) {
        return Result.err(TeamError.inviteUnavailable());
      }
      return Result.ok({ invite: previous, send: false });
    }
    if (resendOf !== null) {
      if (
        previous === null ||
        previous.staffInviteStatus !== StaffInviteStatus.Pending ||
        previous.writeOperationId !== resendOf ||
        previous.barberId !== offer.barberId ||
        previous.grantedRoles.length !== offer.grantedRoles.length ||
        !previous.grantedRoles.every((role) =>
          offer.grantedRoles.includes(role),
        )
      ) {
        return Result.err(TeamError.inviteUnavailable());
      }
    } else if (previous !== null && pending(previous, actor.nowUtcMs)) {
      return Result.err(TeamError.invitePending());
    }
    if (!canLink(offer.barberId, chair)) {
      return Result.err(TeamError.inviteLinked());
    }
    return Result.ok({
      send: true,
      invite: {
        id: offer.id,
        inviteeEmail: offer.inviteeEmail,
        inviteeFirstName: offer.inviteeFirstName,
        grantedRoles: offer.grantedRoles,
        barberId: offer.barberId,
        writeOperationId: offer.writeOperationId,
        inviterUserId: actor.userId,
        inviterFirstName: actor.account.firstName ?? '',
        createdAtUtcMs: actor.nowUtcMs,
        expiresAtUtcMs: UtcEpochMs.plusDays(actor.nowUtcMs, 7),
        ...StaffInviteLifecycle.pending(),
        ...StaffInviteDispatch.notSent(),
      },
    });
  },

  /** A slow delivery response cannot overwrite a resend or withdrawal. */
  delivered(
    invite: StaffInvite | null,
    revision: OperationId,
    sent: boolean,
    nowUtcMs: UtcEpochMs,
  ): StaffInvite | null {
    if (
      invite === null ||
      invite.writeOperationId !== revision ||
      !pending(invite, nowUtcMs) ||
      invite.staffInviteDelivery !== StaffInviteDelivery.NotSent
    )
      return null;
    return sent
      ? { ...invite, ...StaffInviteDispatch.sent(nowUtcMs) }
      : {
          ...invite,
          ...StaffInviteDispatch.failed(
            nowUtcMs,
            TeamErrorCode.InviteSendFailed,
          ),
        };
  },

  revoke(
    actor: Actor,
    invite: StaffInvite | null,
    revision: OperationId,
  ): Result<StaffInvite, TeamError> {
    if (
      !isOwner(actor) ||
      invite === null ||
      invite.staffInviteStatus !== StaffInviteStatus.Pending ||
      invite.writeOperationId !== revision
    ) {
      return Result.err(TeamError.inviteUnavailable());
    }
    return Result.ok({
      ...invite,
      ...StaffInviteLifecycle.revoked(actor.nowUtcMs),
    });
  },

  /** Only a verified email on the active account may discover a matching offer. */
  visible(
    actor: Actor,
    verifiedEmail: Email | null,
    invite: StaffInvite | null,
  ): boolean {
    return (
      recipient(actor, verifiedEmail) &&
      invite !== null &&
      invite.inviteeEmail === verifiedEmail &&
      pending(invite, actor.nowUtcMs) &&
      invite.staffInviteDelivery === StaffInviteDelivery.Sent &&
      validRoles(invite.grantedRoles, invite.barberId)
    );
  },

  accept(
    actor: Actor,
    verifiedEmail: Email | null,
    revision: OperationId,
    invite: StaffInvite | null,
    inviter: User | null,
    chair: Chair,
  ): Result<Accepted, TeamError> {
    if (
      !recipient(actor, verifiedEmail) ||
      invite === null ||
      invite.inviteeEmail !== verifiedEmail ||
      invite.writeOperationId !== revision ||
      actor.userId === invite.inviterUserId
    ) {
      return Result.err(TeamError.inviteUnavailable());
    }
    if (
      invite.staffInviteStatus === StaffInviteStatus.Accepted &&
      invite.acceptedByUserId === actor.userId
    ) {
      return Result.ok({
        invite,
        assignment: null,
        roles: actor.account.roles,
      });
    }
    if (
      !StaffInviteSystem.visible(actor, verifiedEmail, invite) ||
      !isOwner({
        account: inviter,
        userId: invite.inviterUserId,
        nowUtcMs: actor.nowUtcMs,
      })
    ) {
      return Result.err(TeamError.inviteUnavailable());
    }
    const linked = StaffLink.of(actor.account).linkedBarberId;
    if (
      !canLink(invite.barberId, chair) ||
      (linked !== null && invite.barberId !== null)
    ) {
      return Result.err(TeamError.inviteLinked());
    }
    const decision = RoleAssignmentSystem.decide({
      callerUserId: invite.inviterUserId,
      caller: inviter,
      target: actor.account,
      targetUserId: actor.userId,
      requestedRoles: Roles.known([
        ...actor.account.roles,
        ...invite.grantedRoles,
      ]),
      linkRequest:
        invite.barberId === null
          ? BarberLinkRequest.KEEP
          : BarberLinkRequest.set(invite.barberId),
      linkFacts: {
        requestedBarberExists: chair.barber !== null,
        requestedLock: chair.lock,
        currentLock: null,
      },
      nowUtcMs: actor.nowUtcMs,
    });
    if (!decision.ok) return Result.err(TeamError.inviteUnavailable());
    return Result.ok({
      invite: {
        ...invite,
        ...StaffInviteLifecycle.accepted(actor.userId, actor.nowUtcMs),
      },
      assignment: decision.value,
      roles: decision.value.rolesTo,
    });
  },
} as const;
