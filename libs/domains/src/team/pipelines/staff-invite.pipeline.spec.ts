import { describe, expect, it, vi } from 'vitest';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  bodyOf,
  fixtureHash,
  memoryTxPorts,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { Email } from '@creativo/domains/foundation/components';
import {
  OperationId,
  StaffInviteId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { AuthDeployment, Role } from '@creativo/domains/identity/components';
import {
  fixedTenantPorts,
  memoryAuthAdminPorts,
  memoryIdentityWorld,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  StaffInviteAction,
  StaffInviteAnswer,
  StaffInviteDelivery,
  StaffInviteStatus,
} from '@creativo/domains/team/components';
import { TeamError } from '@creativo/domains/team/errors';
import { staffInvite } from './staff-invite.pipeline';

const email = Email.of('new@example.test');
const owner = registeredUserFixture({
  id: UserId.of('owner'),
  roles: [Role.Admin],
});
const user = registeredUserFixture({ id: UserId.of('desk'), email });
const revision = OperationId.of('issue-first');
const addressKey = StaffInviteId.forEmail(email, fixtureHash);
const invitePath = `${Collections.StaffInvites}/${addressKey}`;
const accountPath = `${Collections.Users}/${user.id}`;
const admin = {
  callerSessionRevision: null,
  callerUserId: owner.id,
  callerRoles: owner.roles,
  verifiedEmail: null,
};
const recipient = {
  callerSessionRevision: null,
  callerUserId: user.id,
  callerRoles: user.roles,
  verifiedEmail: email,
};
const create = {
  ...admin,
  staffInviteAction: StaffInviteAction.Create,
  inviteeFirstName: 'Maria',
  inviteeEmail: email,
  grantedRoles: [Role.Receptionist],
  barberId: null,
  operationId: revision,
} as const;
const accept = {
  ...recipient,
  staffInviteAction: StaffInviteAction.Accept,
  revision,
  operationId: OperationId.of('accept-first'),
} as const;

function harness() {
  const world = memoryIdentityWorld({ users: [owner] });
  const tx = memoryTxPorts(world.store);
  const sender = vi.fn(async () => true);
  const auth = memoryAuthAdminPorts(world);
  const mint = vi.spyOn(auth, 'mintCustomToken');
  const run = staffInvite({
    ...tx,
    ...auth,
    ...fixedTenantPorts(),
    authDeployment: AuthDeployment.DEFAULT,
    staffInviteHash: fixtureHash,
    sendStaffInvite: sender,
  });
  const register = () => world.store.set(accountPath, bodyOf(user));
  return { world, tx, run, register, sender, mint };
}

describe('staffInvite', () => {
  it('sends once before registration, then grants the verified account its new role with an audited session', async () => {
    const { world, tx, run, register, sender } = harness();
    expect(unwrapOk(await run(create))).toMatchObject({
      staffInviteAnswer: StaffInviteAnswer.Offer,
      revision,
    });
    expect((await run(create)).ok).toBe(true);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(world.store.get(invitePath)).toMatchObject({
      staffInviteStatus: StaffInviteStatus.Pending,
      staffInviteDelivery: StaffInviteDelivery.Sent,
    });
    expect((await run(accept)).ok).toBe(false);
    register();
    expect(
      unwrapOk(
        await run({
          ...recipient,
          operationId: OperationId.of('lookup'),
          staffInviteAction: StaffInviteAction.Discover,
        }),
      ),
    ).toMatchObject({ staffInviteAnswer: StaffInviteAnswer.Offer, revision });
    expect((await run({ ...accept, verifiedEmail: null })).ok).toBe(false);
    expect(unwrapOk(await run(accept))).toMatchObject({
      staffInviteAnswer: StaffInviteAnswer.Accepted,
    });
    expect(world.store.get(accountPath)).toMatchObject({
      roles: [Role.Client, Role.Receptionist],
    });
    expect(world.store.get(invitePath)).toMatchObject({
      staffInviteStatus: StaffInviteStatus.Accepted,
      acceptedByUserId: user.id,
    });
    expect(world.minted).toHaveLength(1);
    expect(
      tx.plans.some((plan) =>
        [
          Collections.Users,
          Collections.StaffInvites,
          Collections.AuditLog,
        ].every((collection) => plan.some((op) => op.path[0] === collection)),
      ),
    ).toBe(true);
  });

  it('refuses a stale owner, persists a failed send and requires an explicit resend', async () => {
    const { world, run, sender, register } = harness();
    expect((await run({ ...create, callerRoles: [Role.Client] })).ok).toBe(
      false,
    );
    expect(sender).not.toHaveBeenCalled();
    sender.mockResolvedValueOnce(false);
    expect(await run(create)).toEqual({
      ok: false,
      error: TeamError.inviteSendFailed(),
    });
    expect(world.store.get(invitePath)).toMatchObject({
      staffInviteDelivery: StaffInviteDelivery.Failed,
    });
    register();
    expect((await run(accept)).ok).toBe(false);
    const resent = OperationId.of('resend');
    expect(
      (
        await run({
          ...admin,
          staffInviteAction: StaffInviteAction.Resend,
          inviteeEmail: email,
          revision,
          operationId: resent,
        })
      ).ok,
    ).toBe(true);
    expect((await run(accept)).ok).toBe(false);
    expect(
      (
        await run({
          ...admin,
          staffInviteAction: StaffInviteAction.Revoke,
          inviteeEmail: email,
          revision: resent,
          operationId: OperationId.of('revoke'),
        })
      ).ok,
    ).toBe(true);
    expect((await run({ ...accept, revision: resent })).ok).toBe(false);
    expect(world.minted).toHaveLength(0);
  });

  it('retries a failed mint without reapplying a role withdrawn after commit', async () => {
    const { world, run, register, mint } = harness();
    await run(create);
    register();
    mint.mockResolvedValueOnce({
      ok: false,
      error: PipelineError.bare(PipelineErrorCode.Unavailable),
    });
    expect((await run(accept)).ok).toBe(false);
    expect(world.store.get(invitePath)).toMatchObject({
      staffInviteStatus: StaffInviteStatus.Accepted,
    });
    world.store.set(accountPath, bodyOf(user));
    const retry = await run({
      ...accept,
      operationId: OperationId.of('retry'),
    });
    expect(retry.ok).toBe(true);
    expect(world.store.get(accountPath)).toMatchObject({
      roles: [Role.Client],
    });
    expect(world.minted[0]?.claims).toMatchObject({ roles: [Role.Client] });
  });
});
