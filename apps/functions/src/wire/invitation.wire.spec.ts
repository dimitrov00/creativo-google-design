import {
  InvitationId,
  PrimitiveErrorCode,
  type Result,
} from '@creativo/domains/foundation/primitives';
import {
  EngagementError,
  EngagementErrorCode,
} from '@creativo/domains/loyalty/errors';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { type EdgeError, toHttpsError } from '../edge';
import {
  decodeCreateInvitation,
  decodeRedeemInvitation,
} from './invitation.wire';
import { refusalOf, type WireRequest } from './wire-read';

/*
 * The two invitation callables' wire (Phase 4a 4A-3 (5)): both people are
 * the VERIFIED caller, read first; making an invitation reads no payload,
 * accepting one is `InvitationCall`; a refusal is its struct projected.
 */

const request = (data: unknown, uid: string | null): WireRequest => ({
  data,
  ...(uid === null ? {} : { auth: { uid, token: { roles: ['client'] } } }),
});

function wire(result: Result<unknown, EdgeError>) {
  if (result.ok) throw new Error('expected a refusal');
  const thrown = toHttpsError(result.error);
  return { code: thrown.code, details: thrown.details };
}

describe('createInvitation — the wire', () => {
  it('refuses nobody signed in', () => {
    expect(wire(decodeCreateInvitation(request({}, null)))).toEqual({
      code: 'unauthenticated',
      details: { errorCode: EngagementErrorCode.InvitationUnauthenticated },
    });
  });

  it('the inviter is the verified caller — never one the payload names, nor a reward', () => {
    expect(
      decodeCreateInvitation(
        request({ inviterUserId: 'u-forged', inviterRewardPoints: 999 }, 'u-1'),
      ),
    ).toEqual({ ok: true, value: { callerUserId: 'u-1' } });
  });
});

describe('redeemInvitation — the wire', () => {
  it('refuses nobody before the payload is read', () => {
    for (const data of [null, { invitationId: 'inv-1' }]) {
      expect(wire(decodeRedeemInvitation(request(data, null)))).toEqual({
        code: 'unauthenticated',
        details: {
          errorCode: EngagementErrorCode.InvitationUnauthenticated,
        },
      });
    }
  });

  it('decodes the invitation and the verified referee — never a referee the payload names', () => {
    expect(
      decodeRedeemInvitation(
        request({ invitationId: 'inv-1', refereeUserId: 'u-forged' }, 'u-1'),
      ),
    ).toEqual({
      ok: true,
      value: { invitationId: 'inv-1', refereeUserId: 'u-1' },
    });
  });

  it('refuses a request that names no invitation — an id that is no text included, never coerced', () => {
    for (const data of [{}, { invitationId: '' }, { invitationId: 7 }, null]) {
      expect(wire(decodeRedeemInvitation(request(data, 'u-1')))).toEqual({
        code: 'invalid-argument',
        details: { errorCode: PrimitiveErrorCode.IdEmpty },
      });
    }
  });

  it('leaves a refusal as its struct (`refusalOf`), and throws a store failure', () => {
    const invitation = InvitationId.of('inv-1');
    expect(refusalOf(EngagementError.invitationNotFound(invitation))).toEqual(
      EngagementError.invitationNotFound(invitation),
    );
    expect(() =>
      refusalOf(RepositoryError.writeFailed('invitations/inv-1', 'aborted')),
    ).toThrow('REPOSITORY_WRITE_FAILED');
  });
});
