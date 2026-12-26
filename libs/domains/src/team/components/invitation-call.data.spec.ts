import { describe, expect, it } from 'vitest';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import { unwrapErr, unwrapOk } from '@creativo/domains/contracts/testing';
import { InvitationCall } from './invitation-call.data';

/*
 * The two invitation answers as the web reads them: a whole answer decodes
 * as it is, and one with anything unusable in it is `PIPELINE_UNKNOWN` —
 * never a half-read promise.
 */

const CREATED = {
  invitationId: 'a1b2c3d4e5f6',
  inviterRewardPoints: 30,
  friendRewardPoints: 20,
};
const REDEEMED = {
  invitationId: 'a1b2c3d4e5f6',
  inviterName: 'Мария',
  friendRewardPoints: 20,
  referralStep: 'JOINED',
};

describe('InvitationCall.decodeCreated', () => {
  it('reads the code and both promises', () => {
    expect(unwrapOk(InvitationCall.decodeCreated(CREATED))).toEqual(CREATED);
  });

  it.each([
    null,
    'a1b2c3d4e5f6',
    {},
    { ...CREATED, invitationId: '' },
    { ...CREATED, inviterRewardPoints: 30.5 },
    { ...CREATED, friendRewardPoints: -1 },
    { ...CREATED, friendRewardPoints: '20' },
  ])('refuses %j', (raw) => {
    expect(unwrapErr(InvitationCall.decodeCreated(raw)).errorCode).toBe(
      PipelineErrorCode.Unknown,
    );
  });
});

describe('InvitationCall.decodeRedeemed', () => {
  it('reads the inviter’s first name, the promise and the first step', () => {
    expect(unwrapOk(InvitationCall.decodeRedeemed(REDEEMED))).toEqual(REDEEMED);
    expect(
      unwrapOk(
        InvitationCall.decodeRedeemed({ ...REDEEMED, referralStep: 'BOOKED' }),
      ).referralStep,
    ).toBe('BOOKED');
  });

  it('an inviter with no name reads as null', () => {
    expect(
      unwrapOk(
        InvitationCall.decodeRedeemed({ ...REDEEMED, inviterName: null }),
      ).inviterName,
    ).toBeNull();
  });

  it.each([
    null,
    {},
    { ...REDEEMED, invitationId: 7 },
    { ...REDEEMED, friendRewardPoints: null },
    // Nobody accepts an invitation after their first visit.
    { ...REDEEMED, referralStep: 'COMPLETED' },
    { ...REDEEMED, referralStep: 'joined' },
  ])('refuses %j', (raw) => {
    expect(unwrapErr(InvitationCall.decodeRedeemed(raw)).errorCode).toBe(
      PipelineErrorCode.Unknown,
    );
  });
});
