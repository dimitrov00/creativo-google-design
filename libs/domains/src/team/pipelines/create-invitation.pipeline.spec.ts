import { describe, expect, it } from 'vitest';
import {
  AccountLifecycle,
  BlockReason,
} from '@creativo/domains/identity/components';
import { FlagName, WriteAction } from '@creativo/domains/contracts/components';
import { ReferralReward } from '@creativo/domains/loyalty/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type { User } from '@creativo/domains/identity/entities';
import { EngagementErrorCode } from '@creativo/domains/loyalty/errors';
import { InvitationId } from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import {
  bodyOf,
  FIXTURE_NOW_UTC_MS,
  fixtureHash,
  memoryClockPorts,
  memoryFlagsPorts,
  memoryStore,
  memoryTxPorts,
  recordingTelemetry,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  provisionedUserFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { createInvitation } from './create-invitation.pipeline';

/*
 * `createInvitation` — the caller's one invitation: made the first time,
 * answered as it is ever after, for a registered account while the shop
 * offers referrals.
 */

const USER = registeredUserFixture();
const CODE = InvitationId.forInviter(USER.id, '30-20', fixtureHash);
const BOTH = [FlagName.ReferralsInvitations, FlagName.LoyaltyPoints];

function rig(user: User | null = USER, on: readonly FlagName[] = BOTH) {
  const store = memoryStore(
    user === null
      ? []
      : [{ path: [Collections.Users, user.id], body: bodyOf(user) }],
  );
  const tx = memoryTxPorts(store);
  const telemetry = recordingTelemetry();
  return {
    store,
    tx,
    telemetry,
    run: createInvitation({
      ...tx,
      ...telemetry,
      ...memoryClockPorts(),
      ...memoryFlagsPorts(on),
      hash: fixtureHash,
    }),
  };
}

describe('createInvitation', () => {
  it('makes the invitation with the reward in force and the first name alone', async () => {
    const { tx, run } = rig();
    expect(unwrapOk(await run({ callerUserId: USER.id }))).toEqual({
      invitationId: CODE,
      inviterRewardPoints: 30,
      friendRewardPoints: 20,
    });
    expect(tx.plans).toEqual([
      [
        {
          writeAction: WriteAction.Create,
          path: [Collections.Invitations, CODE],
          body: {
            inviterUserId: USER.id,
            inviterName: 'Maria',
            redemptionCount: 0,
            createdAtUtcMs: FIXTURE_NOW_UTC_MS,
            ...ReferralReward.IN_FORCE,
          },
        },
      ],
    ]);
  });

  it('answers the same link again and writes nothing', async () => {
    const { store, run } = rig();
    const first = unwrapOk(await run({ callerUserId: USER.id }));
    const before = JSON.stringify([...store]);
    expect(unwrapOk(await run({ callerUserId: USER.id }))).toEqual(first);
    expect(JSON.stringify([...store])).toBe(before);
  });

  it('without a session: refused before any read', async () => {
    const { tx, run } = rig();
    expect(unwrapErr(await run({ callerUserId: null })).errorCode).toBe(
      EngagementErrorCode.InvitationUnauthenticated,
    );
    expect(tx.transactions).toEqual([]);
  });

  it.each([
    [[]],
    [[FlagName.ReferralsInvitations]],
    [[FlagName.LoyaltyPoints]],
  ])('with only %j on: switched off, before any read', async (on) => {
    const { tx, run } = rig(USER, on);
    expect(unwrapErr(await run({ callerUserId: USER.id })).errorCode).toBe(
      EngagementErrorCode.InvitationSwitchedOff,
    );
    expect(tx.transactions).toEqual([]);
  });

  it.each([
    ['an unfinished registration', provisionedUserFixture()],
    [
      'a blocked caller',
      { ...USER, ...AccountLifecycle.block(BlockReason.Manual, null) },
    ],
    ['no account', null],
  ])(
    '%s: refused, nothing written, one line without a name',
    async (_, user) => {
      const { store, telemetry, run } = rig(user);
      const size = store.size;
      expect(unwrapErr(await run({ callerUserId: USER.id })).errorCode).toBe(
        EngagementErrorCode.InvitationRegistrationRequired,
      );
      expect(store.size).toBe(size);
      expect(telemetry.lines).toEqual([
        {
          level: 'info',
          msg: LogEvent.InvitationCreateRefused,
          fields: {
            errorCode: EngagementErrorCode.InvitationRegistrationRequired,
          },
        },
      ]);
    },
  );
});
