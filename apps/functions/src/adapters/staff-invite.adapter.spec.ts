import { describe, expect, it, vi } from 'vitest';
import { FIXTURE_NOW_UTC_MS } from '@creativo/domains/contracts/testing';
import { Email } from '@creativo/domains/foundation/components';
import {
  OperationId,
  StaffInviteId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  StaffInviteDispatch,
  StaffInviteLifecycle,
} from '@creativo/domains/team/components';
import type { StaffInvite } from '@creativo/domains/team/entities';
import { postmarkStaffInvite } from './staff-invite.adapter';

const offer: StaffInvite = {
  id: StaffInviteId.of('private-key'),
  inviterUserId: UserId.of('owner'),
  inviterFirstName: 'Ana',
  inviteeFirstName: 'Maria',
  inviteeEmail: Email.of('new@example.test'),
  createdAtUtcMs: FIXTURE_NOW_UTC_MS,
  expiresAtUtcMs: UtcEpochMs.plusDays(FIXTURE_NOW_UTC_MS, 7),
  barberId: null,
  grantedRoles: [Role.Receptionist],
  writeOperationId: OperationId.of('operation-id'),
  ...StaffInviteLifecycle.pending(),
  ...StaffInviteDispatch.notSent(),
};

function harness(
  origin = 'https://app.example.test/',
  token = 'example-token',
) {
  const post = vi
    .fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockResolvedValue(Response.json({ ErrorCode: 0 }));
  const ports = postmarkStaffInvite({
    serverToken: () => token,
    fromAddress: () => 'sender@example.test',
    appOrigin: () => origin,
    post,
  });
  return { post, send: () => ports.sendStaffInvite(offer) };
}

describe('staff invitation delivery, with a recorded transport', () => {
  it('sends a single plain-text, untracked, neutral /join link', async () => {
    const { send, post } = harness();
    expect(await send()).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
    const wire = String(post.mock.calls[0]?.[1].body);
    expect(JSON.parse(wire)).toMatchObject({
      To: offer.inviteeEmail,
      Tag: 'staff-invite',
      MessageStream: 'outbound',
      TrackOpens: false,
      TrackLinks: 'None',
      TextBody: expect.stringContaining('https://app.example.test/join'),
    });
    expect(wire).not.toContain('/join?');
    expect(wire).not.toContain(offer.writeOperationId);
    expect(wire).not.toContain(offer.id);
  });

  it('makes no request for a disabled origin and reports provider refusal without retries', async () => {
    const off = harness('off');
    expect(await off.send()).toBe(false);
    expect(off.post).not.toHaveBeenCalled();
    const { send, post } = harness();
    post.mockResolvedValueOnce(Response.json({ ErrorCode: 406 }));
    expect(await send()).toBe(false);
    post.mockRejectedValueOnce(new Error('offline'));
    expect(await send()).toBe(false);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('makes no request with a disabled token or a malformed invitation link', async () => {
    for (const { send, post } of [
      harness(undefined, ' OFF '),
      harness('http://app.example.test'),
      harness('https://app.example.test?redirect='),
      harness('https://app.example.test/path'),
    ]) {
      expect(await send()).toBe(false);
      expect(post).not.toHaveBeenCalled();
    }
  });
});
