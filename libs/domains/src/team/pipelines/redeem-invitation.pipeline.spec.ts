import { describe, expect, it } from 'vitest';
import {
  AccountLifecycle,
  BlockReason,
} from '@creativo/domains/identity/components';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  FlagName,
  WriteAction,
  WriteOp,
} from '@creativo/domains/contracts/components';
import {
  RedemptionCount,
  ReferralReward,
} from '@creativo/domains/loyalty/components';
import { SeatOutcome } from '@creativo/domains/booking/components';
import {
  InvitationId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { EngagementErrorCode } from '@creativo/domains/loyalty/errors';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type { Invitation } from '@creativo/domains/team/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  bodyOf,
  customerOf,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  memoryFlagsPorts,
  memoryStore,
  memoryTxPorts,
  recordingTelemetry,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  customerFixture,
  provisionedUserFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { redeemInvitation } from './redeem-invitation.pipeline';

/*
 * `redeemInvitation` (flip-3 plan F3-2; `referral-rewards-design.md` §5) —
 * the friend accepts: the verified caller, ONE transaction, and one plan of
 * three writes. Who may accept is `ReferralSystem`'s spec; this one holds the
 * read set, the order of the refusals and what each leaves behind.
 */

const INVITER = UserId.of('u-inviter');
const FRIEND = registeredUserFixture({ id: FIXTURE_IDS.client });
const FRIEND_RECORD = customerOf(FRIEND.id);
const CODE = InvitationId.of('inv-abc');
const COPY = `${CODE}_000003`;
const INVITATION_PATH = [Collections.Invitations, CODE];
const REFERRAL_PATH = [Collections.Referrals, FRIEND_RECORD];
const COPY_PATH = [
  Collections.Users,
  INVITER,
  Subcollections.InvitedFriends,
  COPY,
];
const ON = [FlagName.ReferralsInvitations, FlagName.LoyaltyPoints];

const INVITATION: Invitation = {
  id: CODE,
  inviterUserId: INVITER,
  inviterName: 'Иван',
  redemptionCount: RedemptionCount.of(2),
  createdAtUtcMs: FIXTURE_NOW_UTC_MS,
  ...ReferralReward.IN_FORCE,
};

type World = {
  readonly invitation: Invitation | null;
  readonly user: User | null;
  readonly visits: readonly Appointment[];
  readonly inviterRecord: Customer | null;
  readonly on: readonly FlagName[];
};

function rig(overrides: Partial<World> = {}) {
  const world: World = {
    invitation: INVITATION,
    user: FRIEND,
    visits: [],
    inviterRecord: null,
    on: ON,
    ...overrides,
  };
  const documents: {
    readonly path: readonly string[];
    readonly body: ReturnType<typeof bodyOf>;
  }[] = [];
  const put = (collection: string, entity: { readonly id: string } | null) => {
    if (entity !== null) {
      documents.push({ path: [collection, entity.id], body: bodyOf(entity) });
    }
  };
  put(Collections.Invitations, world.invitation);
  put(Collections.Users, world.user);
  put(Collections.Customers, world.inviterRecord);
  for (const visit of world.visits) put(Collections.Appointments, visit);
  const store = memoryStore(documents);
  const tx = memoryTxPorts(store);
  const telemetry = recordingTelemetry();
  const ports = { ...tx, ...telemetry, ...memoryFlagsPorts(world.on) };
  return { store, tx, telemetry, ports, run: redeemInvitation(ports) };
}

const ACCEPT = { invitationId: CODE, refereeUserId: FRIEND.id };

describe('redeemInvitation', () => {
  it('never publishes a new inviter copy for an erased client with a stale session', async () => {
    const { store, run, tx } = rig();
    store.set(
      `customers/${FRIEND_RECORD}`,
      bodyOf(
        customerFixture({
          id: FRIEND_RECORD,
          userId: null,
          erasureStatus: ErasureStatus.Erased,
        }),
      ),
    );
    expect((await run(ACCEPT)).ok).toBe(false);
    expect(tx.plans).toEqual([]);
  });

  it('writes the referral, the inviter’s copy and the count in ONE plan, and says who invited them', async () => {
    const { tx, run } = rig();
    expect(unwrapOk(await run(ACCEPT))).toEqual({
      invitationId: CODE,
      inviterName: 'Иван',
      friendRewardPoints: 20,
      referralStep: 'JOINED',
    });
    expect(tx.plans).toEqual([
      [
        WriteOp.create(REFERRAL_PATH, {
          invitationId: CODE,
          inviterUserId: INVITER,
          invitedFriendId: COPY,
          friendJoinedAtUtcMs: FIXTURE_NOW_UTC_MS,
          referralCompletedAtUtcMs: null,
          ...ReferralReward.IN_FORCE,
          referralStep: 'JOINED',
        }),
        WriteOp.create(COPY_PATH, {
          friendFirstName: 'Maria',
          friendJoinedAtUtcMs: FIXTURE_NOW_UTC_MS,
          ...ReferralReward.IN_FORCE,
          referralStep: 'JOINED',
        }),
        WriteOp.update(INVITATION_PATH, { redemptionCount: 3 }),
      ],
    ]);
  });

  it('a friend with a visit already booked starts one step further', async () => {
    const { store, run } = rig({ visits: [appointmentFixture()] });
    expect(unwrapOk(await run(ACCEPT)).referralStep).toBe('BOOKED');
    expect(store.get(REFERRAL_PATH.join('/'))).toMatchObject({
      referralStep: 'BOOKED',
    });
  });

  it('answers the same invitation accepted again as it did the first time, and writes nothing', async () => {
    const { store, run } = rig();
    const first = unwrapOk(await run(ACCEPT));
    const before = JSON.stringify([...store]);
    expect(unwrapOk(await run(ACCEPT))).toEqual(first);
    expect(JSON.stringify([...store])).toBe(before);
  });

  it('accepts nobody twice: another invitation after the first, and the first once its friend has come', async () => {
    const other = InvitationId.of('inv-other');
    const { store, run } = rig();
    unwrapOk(await run(ACCEPT));
    store.set(`${Collections.Invitations}/${other}`, bodyOf(INVITATION));
    const refusedAs = async (invitationId: InvitationId) => {
      const before = JSON.stringify([...store]);
      expect(unwrapErr(await run({ ...ACCEPT, invitationId }))).toEqual({
        errorCode: EngagementErrorCode.InvitationAlreadyRedeemed,
        invitationId,
      });
      expect(JSON.stringify([...store])).toBe(before);
    };
    await refusedAs(other);
    const path = REFERRAL_PATH.join('/');
    store.set(path, {
      ...store.get(path),
      referralStep: 'COMPLETED',
      referralRewardOutcome: 'PAID',
    });
    await refusedAs(CODE);
  });

  it.each([
    [
      'no such invitation',
      { invitation: null },
      EngagementErrorCode.InvitationNotFound,
    ],
    [
      'an inviter whose record was erased',
      {
        inviterRecord: customerFixture({
          id: customerOf(INVITER),
          userId: INVITER,
          erasureStatus: ErasureStatus.Erased,
        }),
      },
      EngagementErrorCode.InvitationNotFound,
    ],
    [
      'an unfinished registration',
      { user: provisionedUserFixture({ id: FRIEND.id }) },
      EngagementErrorCode.InvitationRegistrationRequired,
    ],
    [
      'a blocked caller',
      {
        user: {
          ...FRIEND,
          ...AccountLifecycle.block(BlockReason.Manual, null),
        },
      },
      EngagementErrorCode.InvitationRegistrationRequired,
    ],
    [
      'the inviter themself',
      { invitation: { ...INVITATION, inviterUserId: FRIEND.id } },
      EngagementErrorCode.InvitationSelfRedemption,
    ],
    [
      'somebody who has been here before',
      {
        visits: [
          appointmentFixture({
            seats: [
              seatFixture({ outcome: SeatOutcome.worked(FIXTURE_NOW_UTC_MS) }),
            ],
          }),
        ],
      },
      EngagementErrorCode.InvitationNotNewClient,
    ],
  ])('%s: refused, nothing written, one line', async (_, world, errorCode) => {
    const { store, telemetry, run } = rig(world);
    const before = JSON.stringify([...store]);
    expect(unwrapErr(await run(ACCEPT)).errorCode).toBe(errorCode);
    expect(JSON.stringify([...store])).toBe(before);
    expect(telemetry.lines).toEqual([
      {
        level: 'info',
        msg: LogEvent.InvitationRedeemRefused,
        fields: { invitationId: CODE, errorCode },
      },
    ]);
  });

  it('refuses no caller, and everybody while referrals are off, before anything is read', async () => {
    const signedOut = rig();
    expect(
      unwrapErr(await signedOut.run({ ...ACCEPT, refereeUserId: null }))
        .errorCode,
    ).toBe(EngagementErrorCode.InvitationUnauthenticated);
    expect(signedOut.tx.transactions).toEqual([]);
    for (const on of [[], [FlagName.ReferralsInvitations]]) {
      const off = rig({ on });
      expect(unwrapErr(await off.run(ACCEPT)).errorCode).toBe(
        EngagementErrorCode.InvitationSwitchedOff,
      );
      expect(off.tx.transactions).toEqual([]);
    }
  });

  it('answers a lost create race as already redeemed; any other store failure as itself', async () => {
    const { ports } = rig();
    const raced = redeemInvitation({
      ...ports,
      commit: async () =>
        Result.err(RepositoryError.alreadyExists(REFERRAL_PATH.join('/'))),
    });
    expect(unwrapErr(await raced(ACCEPT))).toEqual({
      errorCode: EngagementErrorCode.InvitationAlreadyRedeemed,
      invitationId: CODE,
    });
    const down = RepositoryError.writeFailed(null, 'deadline exceeded');
    const failed = redeemInvitation({
      ...ports,
      commit: async () => Result.err(down),
    });
    expect(unwrapErr(await failed(ACCEPT))).toEqual(down);
  });

  it('creates both documents, never overwrites them', async () => {
    const { tx, run } = rig();
    await run(ACCEPT);
    expect(tx.plans[0]?.map((write) => write.writeAction)).toEqual([
      WriteAction.Create,
      WriteAction.Create,
      WriteAction.Update,
    ]);
  });
});
