import { describe, expect, it } from 'vitest';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { Role } from '@creativo/domains/identity/components';
import { StaffInviteAnswer, StaffInviteCall } from './staff-invite-call.data';
import { StaffInviteDelivery } from './staff-invite.data';

const offer = deepFreeze({
  staffInviteAnswer: StaffInviteAnswer.Offer,
  revision: 'revision-first',
  inviterFirstName: 'Ana',
  inviteeFirstName: 'Nina',
  grantedRoles: [Role.Receptionist],
  barberId: null,
  expiresAtUtcMs: FIXTURE_NOW_UTC_MS,
  staffInviteDelivery: StaffInviteDelivery.Sent,
});

describe('StaffInviteCall.decode', () => {
  it('only carries the reviewed offer to the screen', () => {
    expect(
      unwrapOk(
        StaffInviteCall.decode({
          ...offer,
          inviteeEmail: 'not-for-display@example.test',
          inviterUserId: 'private-id',
          customToken: 'unexpected',
        }),
      ),
    ).toEqual(offer);
    const empty = { staffInviteAnswer: StaffInviteAnswer.None };
    expect(
      unwrapOk(
        StaffInviteCall.decode({
          ...empty,
          customToken: 'unexpected',
        }),
      ),
    ).toEqual(empty);
  });

  it('rejects unusable revisions, grants, expiry stamps and delivery states', () => {
    for (const fields of [
      { revision: '' },
      { expiresAtUtcMs: 'tomorrow' },
      { barberId: 'nested/id' },
      { staffInviteDelivery: 'QUEUED' },
      { grantedRoles: [] },
      { grantedRoles: [Role.Sysadmin] },
      { grantedRoles: [Role.Receptionist, Role.Admin] },
      { grantedRoles: [Role.Client] },
    ]) {
      expect(StaffInviteCall.decode({ ...offer, ...fields }).ok).toBe(false);
    }
  });

  it('an acceptance without a fresh session cannot complete', () => {
    const accepted = { staffInviteAnswer: StaffInviteAnswer.Accepted };
    expect(StaffInviteCall.decode(accepted).ok).toBe(false);
    expect(StaffInviteCall.decode({ ...accepted, customToken: '' }).ok).toBe(
      false,
    );
  });
});
