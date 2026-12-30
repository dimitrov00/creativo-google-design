import { describe, expect, it } from 'vitest';
import {
  BarberId,
  OperationId,
  StaffInviteId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Email } from '@creativo/domains/foundation/components';
import { BARBER_LINK_DOC } from '@creativo/domains/contracts/entities';
import {
  deepFreeze,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  AccountLifecycle,
  BlockReason,
  Role,
} from '@creativo/domains/identity/components';
import {
  provisionedUserFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { barberFixture } from '@creativo/domains/booking/testing';
import {
  StaffInviteDelivery,
  StaffInviteStatus,
} from '@creativo/domains/team/components';
import { TeamError } from '@creativo/domains/team/errors';
import { StaffInviteSystem as invites } from './staff-invite.system';

const nowUtcMs = utcMs('2026-12-27T10:00:00Z');
const email = Email.of('new@example.test');
const owner = registeredUserFixture({
  id: UserId.of('owner'),
  roles: [Role.Admin],
});
const user = registeredUserFixture({ id: UserId.of('new-staff'), email });
const admin = deepFreeze({ userId: owner.id, account: owner, nowUtcMs });
const actor = deepFreeze({ userId: user.id, account: user, nowUtcMs });
const chair = deepFreeze({ barber: barberFixture(), lock: null });
const occupied = {
  barber: chair.barber,
  lock: { id: BARBER_LINK_DOC, linkedUserId: UserId.of('other') },
};
const revision = OperationId.of('op-first');
const later = OperationId.of('op-later');
const offer = deepFreeze({
  id: StaffInviteId.of('staff-1'),
  inviteeFirstName: 'Maria',
  inviteeEmail: email,
  barberId: chair.barber.id,
  grantedRoles: [Role.Barber],
  writeOperationId: revision,
});
const initial = deepFreeze(
  unwrapOk(invites.issue(admin, null, offer, chair, null)).invite,
);
const sent = deepFreeze(invites.delivered(initial, revision, true, nowUtcMs));

describe('StaffInviteSystem', () => {
  it('refuses a session after a block, erasure, address change or demotion during mint', () => {
    expect(invites.canIssueSession(actor, email, user.roles)).toBe(true);
    for (const account of [
      null,
      { ...user, ...AccountLifecycle.block(BlockReason.Manual, null) },
      { ...user, ...AccountLifecycle.erase(nowUtcMs) },
      { ...user, email: Email.of('changed@example.test') },
      { ...user, roles: [Role.Receptionist] },
    ]) {
      expect(
        invites.canIssueSession({ ...actor, account }, email, user.roles),
      ).toBe(false);
    }
  });

  it('is pure and grants one linked chair while preserving the account', () => {
    const accept = () =>
      invites.accept(actor, email, revision, sent, owner, chair);
    const first = unwrapOk(accept());
    expect(unwrapOk(accept())).toEqual(first);
    expect(first.roles).toEqual([Role.Client, Role.Barber]);
    expect(first.assignment?.lockTaken).toBe(chair.barber.id);
    expect(first.invite.staffInviteStatus).toBe(StaffInviteStatus.Accepted);
    expect(user.roles).toEqual([Role.Client]);
    expect(sent?.staffInviteStatus).toBe(StaffInviteStatus.Pending);
  });

  it('allows a receptionist without a barber and excludes privileged roles', () => {
    const base = { ...offer, barberId: null };
    for (const role of [Role.Receptionist, Role.ContentManager]) {
      expect(
        invites.issue(
          admin,
          null,
          { ...base, grantedRoles: [role] },
          chair,
          null,
        ).ok,
      ).toBe(true);
    }
    for (const role of [Role.Sysadmin, Role.Admin, Role.Client, Role.Barber]) {
      expect(
        invites.issue(
          admin,
          null,
          { ...base, grantedRoles: [role] },
          chair,
          null,
        ).ok,
      ).toBe(false);
    }
  });

  it('keeps a second tap idempotent and only resends an identified offer', () => {
    expect(unwrapOk(invites.issue(admin, sent, offer, chair, null)).send).toBe(
      false,
    );
    const next = { ...offer, writeOperationId: later };
    expect(invites.issue(admin, sent, next, chair, null)).toEqual({
      ok: false,
      error: TeamError.invitePending(),
    });
    const resent = unwrapOk(invites.issue(admin, sent, next, chair, revision));
    expect(resent.send).toBe(true);
    expect(
      invites.delivered(resent.invite, revision, true, nowUtcMs),
    ).toBeNull();
    const delivered = invites.delivered(resent.invite, later, true, nowUtcMs);
    expect(invites.revoke(admin, delivered, revision).ok).toBe(false);
    expect(
      invites.accept(actor, email, revision, delivered, owner, chair).ok,
    ).toBe(false);
    expect(
      invites.accept(actor, email, later, delivered, owner, chair).ok,
    ).toBe(true);
  });

  it('expires exactly seven days after issue', () => {
    const expires = UtcEpochMs.plusDays(nowUtcMs, 7);
    expect(initial.expiresAtUtcMs).toBe(expires);
    expect(
      invites.visible(
        { ...actor, nowUtcMs: UtcEpochMs.plusMs(expires, -1) },
        email,
        sent,
      ),
    ).toBe(true);
    expect(
      invites.accept(
        { ...actor, nowUtcMs: expires },
        email,
        revision,
        sent,
        owner,
        chair,
      ).ok,
    ).toBe(false);
  });

  it('refuses a revoked, undelivered or failed offer and ignores a late sender', () => {
    const revoked = unwrapOk(invites.revoke(admin, sent, revision));
    const failed = invites.delivered(initial, revision, false, nowUtcMs);
    expect(failed?.staffInviteDelivery).toBe(StaffInviteDelivery.Failed);
    for (const invite of [revoked, initial, failed, null]) {
      expect(invites.visible(actor, email, invite)).toBe(false);
      expect(
        invites.accept(actor, email, revision, invite, owner, chair).ok,
      ).toBe(false);
    }
    expect(invites.delivered(revoked, revision, true, nowUtcMs)).toBeNull();
  });

  it('requires both the proven address and the registered account to agree', () => {
    for (const destination of [null, Email.of('wrong@example.test')]) {
      expect(invites.visible(actor, destination, sent)).toBe(false);
      expect(
        invites.accept(actor, destination, revision, sent, owner, chair).ok,
      ).toBe(false);
    }
    for (const account of [
      null,
      provisionedUserFixture({ id: user.id, email }),
      registeredUserFixture({ id: user.id, email, roles: [Role.Sysadmin] }),
      registeredUserFixture({
        id: user.id,
        email: Email.of('other@example.test'),
      }),
      registeredUserFixture({
        id: user.id,
        email,
        linkedBarberId: BarberId.of('other'),
      }),
    ]) {
      expect(
        invites.accept(
          { ...actor, account },
          email,
          revision,
          sent,
          owner,
          chair,
        ).ok,
      ).toBe(false);
    }
    expect(
      invites.accept(actor, email, revision, sent, owner, occupied).ok,
    ).toBe(false);
    expect(invites.accept(actor, email, revision, sent, user, chair).ok).toBe(
      false,
    );
  });

  it('never restores a role withdrawn after acceptance on a token retry', () => {
    const accepted = unwrapOk(
      invites.accept(actor, email, revision, sent, owner, chair),
    );
    const retry = unwrapOk(
      invites.accept(actor, email, revision, accepted.invite, owner, chair),
    );
    expect(retry.assignment).toBeNull();
    expect(retry.roles).toEqual([Role.Client]);
    expect(invites.revoke(admin, accepted.invite, revision).ok).toBe(false);
  });
});
