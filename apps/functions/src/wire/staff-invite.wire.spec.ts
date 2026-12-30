import { describe, expect, it } from 'vitest';
import { Role } from '@creativo/domains/identity/components';
import { StaffInviteAction } from '@creativo/domains/team/components';
import { TeamError } from '@creativo/domains/team/errors';
import { decodeStaffInvite } from './staff-invite.wire';

const operationId = 'operation-0123456789ab';
const revision = 'operation-abcdef012345';
const token = {
  email_verified: true,
  email: '  Desk@Example.Test ',
  roles: [Role.Client],
};

describe('staff invitation wire', () => {
  it('uses the verified email and identity alone when a recipient accepts', () => {
    const data = {
      staffInviteAction: StaffInviteAction.Accept,
      callerUserId: 'owner',
      verifiedEmail: 'owner@example.test',
      grantedRoles: [Role.Admin],
      operationId,
      revision,
    };
    expect(
      decodeStaffInvite({ auth: { uid: 'recipient', token }, data }),
    ).toEqual({
      ok: true,
      value: {
        callerUserId: 'recipient',
        callerSessionRevision: null,
        callerRoles: [Role.Client],
        verifiedEmail: 'desk@example.test',
        staffInviteAction: StaffInviteAction.Accept,
        operationId,
        revision,
      },
    });
    expect(
      decodeStaffInvite({
        auth: { uid: 'recipient', token: { ...token, email_verified: false } },
        data,
      }),
    ).toMatchObject({ ok: true, value: { verifiedEmail: null } });
  });

  it('will not accept a missing revision or a non-owner invitation', () => {
    const auth = { uid: 'recipient', token };
    for (const staffInviteAction of [
      StaffInviteAction.Create,
      StaffInviteAction.Accept,
    ]) {
      expect(
        decodeStaffInvite({ auth, data: { operationId, staffInviteAction } }),
      ).toEqual({
        ok: false,
        error: TeamError.inviteUnavailable(),
      });
    }
    expect(decodeStaffInvite({})).toEqual({
      ok: false,
      error: TeamError.unauthenticated(),
    });
  });

  it('rejects invalid addresses, header breaks and malformed role arrays', () => {
    const auth = { uid: 'owner', token: { roles: [Role.Admin] } };
    const data = {
      operationId,
      staffInviteAction: StaffInviteAction.Create,
      inviteeEmail: 'new@example.test',
      inviteeFirstName: 'Ива',
      grantedRoles: [Role.Receptionist],
      barberId: null,
    };
    expect(decodeStaffInvite({ auth, data }).ok).toBe(true);
    for (const invalid of [
      { inviteeFirstName: 'New\nSubject' },
      { inviteeEmail: 'broken' },
      { grantedRoles: ['unknown'] },
      { barberId: '/' },
    ]) {
      expect(
        decodeStaffInvite({ auth, data: { ...data, ...invalid } }).ok,
      ).toBe(false);
    }
  });
});
