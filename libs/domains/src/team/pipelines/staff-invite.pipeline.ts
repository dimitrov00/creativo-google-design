import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  PipelineError,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
} from '@creativo/domains/contracts/ports';
import type { Email } from '@creativo/domains/foundation/components';
import {
  type OperationId,
  type OtpId,
  Result,
  StaffInviteId,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { AuditSystem } from '@creativo/domains/governance/audit';
import { IdentityAuditSystem } from '@creativo/domains/governance/systems';
import type {
  StaffInviteDeliveryPorts,
  StaffInviteKeyPorts,
} from '@creativo/domains/governance/ports';
import {
  Actor,
  AuthStrategyKind,
  RegistrationState,
  type Role,
  Roles,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import type {
  AuthAdminPorts,
  AuthDeploymentPorts,
  TenantPorts,
} from '@creativo/domains/identity/ports';
import { RegistrationSystem } from '@creativo/domains/identity/systems';
import {
  StaffInviteAction,
  StaffInviteAnswer,
  type StaffInviteCall,
  StaffInviteDelivery,
} from '@creativo/domains/team/components';
import type {
  Barber,
  BarberLink,
  StaffInvite,
} from '@creativo/domains/team/entities';
import { TeamError } from '@creativo/domains/team/errors';
import {
  RoleAssignmentSystem,
  StaffInviteSystem,
} from '@creativo/domains/team/systems';

export type StaffInviteCommand = StaffInviteCall & {
  readonly callerUserId: UserId;
  readonly callerSessionRevision: OtpId | null;
  readonly callerRoles: readonly Role[];
  readonly verifiedEmail: Email | null;
  readonly operationId: OperationId;
};

export type StaffInvitePorts = CommitPorts &
  ClockPorts &
  HashPorts &
  StaffInviteKeyPorts &
  StaffInviteDeliveryPorts &
  AuthAdminPorts &
  AuthDeploymentPorts &
  TenantPorts;

type Snapshot = {
  readonly account: User | null;
  readonly previous: StaffInvite | null;
  readonly inviter: User | null;
  readonly barber: Barber | null;
  readonly lock: BarberLink | null;
};

type Decision = {
  readonly invite: StaffInvite | null;
  readonly send: boolean;
  readonly sessionRoles: readonly Role[] | null;
};

const EMPTY: Decision = { invite: null, send: false, sessionRoles: null };
const NONE: StaffInviteCall.None = {
  staffInviteAnswer: StaffInviteAnswer.None,
};

function offerOf(invite: StaffInvite): StaffInviteCall.Offer {
  return {
    staffInviteAnswer: StaffInviteAnswer.Offer,
    revision: invite.writeOperationId,
    inviterFirstName: invite.inviterFirstName,
    inviteeFirstName: invite.inviteeFirstName,
    grantedRoles: invite.grantedRoles,
    barberId: invite.barberId,
    expiresAtUtcMs: invite.expiresAtUtcMs,
    staffInviteDelivery: invite.staffInviteDelivery,
  };
}

/** Replacing the complete body also drops the previous delivery stamps. */
function save(invite: StaffInvite): WriteOp {
  const { id, ...body } = invite;
  return WriteOp.set([Collections.StaffInvites, id], body);
}

/**
 * One server entry for the six D7 acts. Caller, token roles and verified email
 * come only from the verified request. A neutral /join link carries no access.
 * The owner acts on an email, the recipient only on their own proven address.
 */
export const staffInvite =
  (ports: StaffInvitePorts) =>
  async (
    cmd: StaffInviteCommand,
  ): Promise<
    Result<StaffInviteCall.Answer, TeamError | RepositoryError | PipelineError>
  > => {
    if (
      ports.authDeployment.strategy.authStrategyKind !==
      AuthStrategyKind.EmailOtp
    ) {
      return Result.err(TeamError.inviteUnavailable());
    }
    if ('inviteeEmail' in cmd && !Roles.assignsRoles(cmd.callerRoles)) {
      return Result.err(TeamError.inviteUnavailable());
    }
    const email = 'inviteeEmail' in cmd ? cmd.inviteeEmail : cmd.verifiedEmail;
    if (email === null) return Result.err(TeamError.inviteUnavailable());
    const id = StaffInviteId.forEmail(email, ports.staffInviteHash);
    const path = [Collections.StaffInvites, id];
    const nowUtcMs = ports.nowUtcMs();
    const action = cmd.staffInviteAction;
    const committed = await ports.commit<Snapshot, Decision, TeamError>(
      async (tx) => {
        const [account, previous] = await Promise.all([
          tx.get<User>([Collections.Users, cmd.callerUserId]),
          tx.get<StaffInvite>(path),
        ]);
        const chair =
          cmd.staffInviteAction === StaffInviteAction.Create
            ? cmd.barberId
            : (previous?.barberId ?? null);
        const [inviter, barber, lock] = await Promise.all([
          action === StaffInviteAction.Accept && previous
            ? tx.get<User>([Collections.Users, previous.inviterUserId])
            : null,
          chair ? tx.get<Barber>([Collections.Barbers, chair]) : null,
          chair
            ? tx.get<BarberLink>(RoleAssignmentSystem.lockPathOf(chair))
            : null,
        ]);
        return { account, previous, inviter, barber, lock };
      },
      (snapshot) => {
        const { account, previous, inviter } = snapshot;
        if ((account?.sessionRevision ?? null) !== cmd.callerSessionRevision) {
          return Result.err(TeamError.inviteUnavailable());
        }
        const actor = { account, userId: cmd.callerUserId, nowUtcMs };
        if (previous !== null && previous.inviteeEmail !== email) {
          return Result.err(TeamError.inviteUnavailable());
        }
        if (cmd.staffInviteAction === StaffInviteAction.Discover) {
          return Result.ok({
            ...EMPTY,
            invite: StaffInviteSystem.visible(actor, email, previous)
              ? previous
              : null,
            writes: [],
          });
        }
        if (cmd.staffInviteAction === StaffInviteAction.Accept) {
          const result = StaffInviteSystem.accept(
            actor,
            email,
            cmd.revision,
            previous,
            inviter,
            snapshot,
          );
          if (!result.ok) return result;
          const { invite, assignment, roles } = result.value;
          const grantor = Actor.forCaller(
            invite.inviterUserId,
            inviter?.roles ?? [],
          );
          return Result.ok({
            ...EMPTY,
            sessionRoles: roles,
            writes:
              assignment === null
                ? []
                : [
                    save(invite),
                    ...RoleAssignmentSystem.writesOf(
                      cmd.callerUserId,
                      assignment,
                      nowUtcMs,
                    ),
                    ...AuditSystem.createsOf(
                      [
                        AuditSystem.planRolesChanged(
                          cmd.callerUserId,
                          assignment,
                          grantor,
                          nowUtcMs,
                          cmd.operationId,
                        ),
                      ],
                      ports.hash,
                    ),
                  ],
          });
        }
        if (!StaffInviteSystem.isOwner(actor)) {
          return Result.err(TeamError.inviteUnavailable());
        }
        if (cmd.staffInviteAction === StaffInviteAction.Check) {
          return Result.ok({
            ...EMPTY,
            invite:
              previous && StaffInviteSystem.pending(previous, nowUtcMs)
                ? previous
                : null,
            writes: [],
          });
        }
        if (cmd.staffInviteAction === StaffInviteAction.Revoke) {
          const revoked = StaffInviteSystem.revoke(
            actor,
            previous,
            cmd.revision,
          );
          if (!revoked.ok) return revoked;
          return Result.ok({ ...EMPTY, writes: [save(revoked.value)] });
        }
        const offer =
          cmd.staffInviteAction === StaffInviteAction.Create ? cmd : previous;
        if (offer === null) return Result.err(TeamError.inviteUnavailable());
        const issued = StaffInviteSystem.issue(
          actor,
          previous,
          { ...offer, id, writeOperationId: cmd.operationId },
          snapshot,
          cmd.staffInviteAction === StaffInviteAction.Resend
            ? cmd.revision
            : null,
        );
        if (!issued.ok) return issued;
        return Result.ok({
          ...EMPTY,
          ...issued.value,
          writes: issued.value.send ? [save(issued.value.invite)] : [],
        });
      },
    );
    if (!committed.ok) return committed;
    const { invite, send, sessionRoles } = committed.value;
    if (sessionRoles !== null) {
      const tenant = await ports.loadTenant();
      if (!tenant.ok) return tenant;
      const minted = await ports.mintCustomToken(
        cmd.callerUserId,
        RegistrationSystem.claimsFor(
          RegistrationState.Registered,
          sessionRoles,
          tenant.value,
          cmd.callerSessionRevision,
        ),
      );
      if (!minted.ok) return minted;
      // Re-read after the external mint. A demotion while the provider was
      // answering must never hand back a token with the old access.
      const issuedAtUtcMs = ports.nowUtcMs();
      const issued = await ports.commit(
        (tx) => tx.get<User>([Collections.Users, cmd.callerUserId]),
        (account) => {
          const actor = {
            account,
            userId: cmd.callerUserId,
            nowUtcMs: issuedAtUtcMs,
          };
          if (
            (account?.sessionRevision ?? null) !== cmd.callerSessionRevision ||
            !StaffInviteSystem.canIssueSession(actor, email, sessionRoles)
          ) {
            return Result.err(TeamError.inviteUnavailable());
          }
          return Result.ok({
            writes: AuditSystem.createsOf(
              [
                IdentityAuditSystem.planStaffSession(
                  cmd.callerUserId,
                  cmd.operationId,
                  issuedAtUtcMs,
                ),
              ],
              ports.hash,
            ),
          });
        },
      );
      if (!issued.ok) return issued;
      return Result.ok({
        staffInviteAnswer: StaffInviteAnswer.Accepted,
        customToken: minted.value,
      });
    }
    if (invite === null) return Result.ok(NONE);
    if (!send) return Result.ok(offerOf(invite));
    const sent = await ports.sendStaffInvite(invite);
    const at = ports.nowUtcMs();
    const saved = await ports.commit<StaffInvite | null, Decision, TeamError>(
      (tx) => tx.get<StaffInvite>(path),
      (current) => {
        const updated = StaffInviteSystem.delivered(
          current,
          cmd.operationId,
          sent,
          at,
        );
        if (updated === null) return Result.err(TeamError.inviteUnavailable());
        return Result.ok({
          ...EMPTY,
          invite: updated,
          writes: [save(updated)],
        });
      },
    );
    if (!saved.ok) return saved;
    if (saved.value.invite?.staffInviteDelivery !== StaffInviteDelivery.Sent) {
      return Result.err(TeamError.inviteSendFailed());
    }
    return Result.ok(offerOf(saved.value.invite));
  };
