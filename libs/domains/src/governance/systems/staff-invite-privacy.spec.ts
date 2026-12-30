import { describe, expect, it } from 'vitest';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  FIXTURE_NOW_UTC_MS,
  fixtureWalkInHash,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AuditEntryId,
  OperationId,
  StaffInviteId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  OTHER_SENTINELS,
  PRIVACY_SENTINELS,
  privacyWorld,
} from '@creativo/domains/governance/testing';
import { Role } from '@creativo/domains/identity/components';
import {
  StaffInviteDispatch,
  StaffInviteLifecycle,
} from '@creativo/domains/team/components';
import type { StaffInvite } from '@creativo/domains/team/entities';
import { ClientErasureSystem } from './client-erasure.system';
import { ClientExportSystem } from './client-export.system';

const world = privacyWorld();
const person = world.personFootprint;
const received: StaffInvite = {
  id: StaffInviteId.of('received'),
  inviterUserId: world.admin,
  inviterFirstName: 'Owner',
  inviteeFirstName: 'Maria',
  inviteeEmail: PRIVACY_SENTINELS.email,
  createdAtUtcMs: FIXTURE_NOW_UTC_MS,
  expiresAtUtcMs: UtcEpochMs.plusDays(FIXTURE_NOW_UTC_MS, 7),
  barberId: null,
  grantedRoles: [Role.Receptionist],
  writeOperationId: OperationId.of('invite-operation'),
  ...StaffInviteLifecycle.pending(),
  ...StaffInviteDispatch.sent(FIXTURE_NOW_UTC_MS),
};
const sent = {
  ...received,
  id: StaffInviteId.of('sent'),
  inviterUserId: world.person.userId,
  inviteeEmail: OTHER_SENTINELS.email,
};

describe('staff invitation privacy', () => {
  it('exports the offer once without identifiers, names, email or delivery details', () => {
    const result = unwrapOk(
      ClientExportSystem.exportOf(
        { ...person, staffInvites: [received, received] },
        FIXTURE_NOW_UTC_MS,
        AuditEntryId.of('invite-export'),
        fixtureWalkInHash,
      ),
    );
    expect(JSON.parse(result.json).staffInvites).toEqual([
      {
        staffInviteStatus: received.staffInviteStatus,
        createdAtUtcMs: received.createdAtUtcMs,
        expiresAtUtcMs: received.expiresAtUtcMs,
        grantedRoles: received.grantedRoles,
      },
    ]);
  });

  it('deletes sent and received offers once, leaving unrelated offers alone', () => {
    const unrelated = {
      ...sent,
      id: StaffInviteId.of('other-offer'),
      inviterUserId: world.admin,
    };
    expect(
      ClientErasureSystem.looseWrites({
        person,
        notifications: [],
        pushDevices: [],
        waitlistRequests: [],
        waitlistOutcomes: [],
        invitedFriends: [],
        referral: null,
        referralCopy: null,
        invitations: [],
        visitFeedback: [],
        staffInvites: [received, sent, received, unrelated],
        sessions: [],
      }),
    ).toEqual([
      WriteOp.remove([Collections.StaffInvites, received.id]),
      WriteOp.remove([Collections.StaffInvites, sent.id]),
    ]);
  });
});
