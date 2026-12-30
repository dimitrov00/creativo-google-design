import { describe, expect, it } from 'vitest';
import {
  CancellationReason,
  CancelledBy,
  SeatOutcome,
  SeatOccupant,
  SeatLabel,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import { ErasureStatus } from '@creativo/domains/governance/components';
import { FlagName } from '@creativo/domains/contracts/components';
import {
  RedemptionCount,
  ReferralProgress,
  ReferralReward,
  ReferralRewardOutcome,
} from '@creativo/domains/loyalty/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Invitation } from '@creativo/domains/team/entities';
import type {
  JournalEntry,
  LoyaltyAccount,
  Referral,
} from '@creativo/domains/loyalty/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  CustomerId,
  SeatId,
  InvitationId,
  InvitedFriendId,
  Result,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  appointmentFixture,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  bodyOf,
  customerOf,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  memoryFlagsPorts,
  memoryStore,
  type MemoryStore,
  memoryTxPorts,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { loyaltyCatalogFixture } from '@creativo/domains/loyalty/testing';
import {
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import { redeemInvitation } from '@creativo/domains/team/pipelines';
import { trackReferrals } from './track-referrals.pipeline';

/*
 * `trackReferrals` — a friend's appointments move their referral, and the
 * first visit done pays both people, once. Each case starts from an
 * invitation accepted through the real `redeemInvitation`, so the two
 * pipelines are proven on the same documents.
 */

const INVITER = UserId.of('u-inviter');
const INVITER_RECORD = customerOf(INVITER);
const FRIEND = registeredUserFixture({ id: FIXTURE_IDS.client });
const FRIEND_RECORD = customerOf(FRIEND.id);
const CODE = InvitationId.of('inv-abc');
const COPY_KEY = `users/${INVITER}/invitedFriends/${CODE}_000001`;
const REFERRAL_KEY = `referrals/${FRIEND_RECORD}`;
const VISIT_KEY = `appointments/${FIXTURE_IDS.appointment}`;
const NOW = FIXTURE_NOW_UTC_MS;
const ON = [FlagName.ReferralsInvitations, FlagName.LoyaltyPoints];

const BOOKED = SeatOutcome.scheduled();
const WORKED = SeatOutcome.worked(NOW);
const CALLED_OFF = SeatOutcome.cancelled(
  NOW,
  CancelledBy.Client,
  CancellationReason.ClientChangedPlans,
  null,
);

function visit(outcome: SeatOutcome): Appointment {
  return appointmentFixture({ seats: [seatFixture({ outcome })] });
}

const INVITATION: Invitation = {
  id: CODE,
  inviterUserId: INVITER,
  inviterName: 'Иван',
  redemptionCount: RedemptionCount.zero(),
  createdAtUtcMs: NOW,
  ...ReferralReward.IN_FORCE,
};

/** Another friend of the inviter's whose first visit already paid, `daysAgo` days ago. */
function paidReferral(n: number, daysAgo: number): Referral {
  return {
    id: CustomerId.of(`cus_paid_${n}`),
    invitationId: CODE,
    inviterUserId: INVITER,
    invitedFriendId: InvitedFriendId.of(`paid_${n}`),
    friendJoinedAtUtcMs: UtcEpochMs.plusDays(NOW, -60),
    referralCompletedAtUtcMs: UtcEpochMs.plusDays(NOW, -daysAgo),
    ...ReferralReward.IN_FORCE,
    ...ReferralProgress.completed(ReferralRewardOutcome.Paid),
  };
}

async function rig(on: readonly FlagName[] = ON) {
  const store: MemoryStore = memoryStore([
    { path: [Collections.Invitations, CODE], body: bodyOf(INVITATION) },
    { path: [Collections.Users, FRIEND.id], body: bodyOf(FRIEND) },
    ...loyaltyCatalogFixture().tiers.map((tier) => ({
      path: [Collections.TierDefinitions, tier.id],
      body: bodyOf(tier),
    })),
  ]);
  const accept = redeemInvitation({
    ...memoryTxPorts(store),
    ...recordingTelemetry(),
    ...memoryFlagsPorts(ON),
  });
  unwrapOk(await accept({ invitationId: CODE, refereeUserId: FRIEND.id }));
  const tx = memoryTxPorts(store);
  const ports = {
    ...tx,
    ...memoryFlagsPorts(on),
    ...memoryLocationLoadPorts(
      memoryProgramsWorld({ locations: [locationFixture()] }),
    ),
    ...memoryDefaultLocationPorts(),
  };
  return {
    store,
    tx,
    ports,
    /** The friend's one appointment as it now is, and the event it fires. */
    async visitIs(outcome: SeatOutcome) {
      store.set(VISIT_KEY, bodyOf(visit(outcome)));
      return unwrapOk(
        await trackReferrals(ports)({ customerIds: [FRIEND_RECORD] }),
      );
    },
    account: (customerId: CustomerId) =>
      store.get(`loyaltyAccounts/${customerId}`) as LoyaltyAccount | undefined,
    journal: () =>
      [...store]
        .filter(([key]) => key.startsWith('clientJournal/'))
        .map(([, body]) => body as unknown as JournalEntry),
  };
}

describe('trackReferrals — the steps', () => {
  it('a booking, its cancellation and the visit each move both documents', async () => {
    const r = await rig();
    for (const [outcome, step] of [
      [BOOKED, 'BOOKED'],
      [CALLED_OFF, 'JOINED'],
      [BOOKED, 'BOOKED'],
      [WORKED, 'COMPLETED'],
    ] as const) {
      expect((await r.visitIs(outcome)).written, step).toBe(1);
      expect(r.store.get(REFERRAL_KEY)).toMatchObject({ referralStep: step });
      expect(r.store.get(COPY_KEY)).toMatchObject({ referralStep: step });
    }
  });

  it('the same step again writes nothing', async () => {
    const r = await rig();
    await r.visitIs(BOOKED);
    const before = JSON.stringify([...r.store]);
    expect(await r.visitIs(BOOKED)).toEqual({
      written: 0,
      failures: [],
      attemptFailure: null,
    });
    expect(JSON.stringify([...r.store])).toBe(before);
  });

  it('somebody nobody invited costs one read', async () => {
    const r = await rig();
    unwrapOk(
      await trackReferrals(r.ports)({
        customerIds: [CustomerId.of('cus_nobody')],
      }),
    );
    expect(r.tx.transactions).toHaveLength(1);
    expect(r.tx.transactions[0]?.reads).toEqual([['referrals', 'cus_nobody']]);
    expect(r.tx.plans).toEqual([[]]);
  });

  it('while either flag is off nothing is read', async () => {
    for (const on of [[], [FlagName.LoyaltyPoints]]) {
      const r = await rig(on);
      expect((await r.visitIs(WORKED)).written).toBe(0);
      expect(r.tx.transactions).toEqual([]);
    }
  });
});

describe('trackReferrals — the first visit pays', () => {
  it('20 points for the friend and 30 for the inviter, each a first account with one ledger row', async () => {
    const r = await rig();
    await r.visitIs(WORKED);
    expect(r.account(FRIEND_RECORD)).toMatchObject({
      balance: 20,
      lifetimeEarned: 20,
      seq: 1,
    });
    expect(r.account(INVITER_RECORD)).toMatchObject({
      balance: 30,
      lifetimeEarned: 30,
      seq: 1,
    });
    expect(
      r
        .journal()
        .map((row) => [row.customerId, row.labelCode, row.balanceAfter])
        .sort(),
    ).toEqual(
      [
        [FRIEND_RECORD, 'points.invited', 20],
        [INVITER_RECORD, 'points.referral', 30],
      ].sort(),
    );
    expect(r.store.get(REFERRAL_KEY)).toMatchObject({
      referralRewardOutcome: 'PAID',
      referralCompletedAtUtcMs: NOW,
    });
    expect(r.store.get(COPY_KEY)).not.toHaveProperty(
      'referralCompletedAtUtcMs',
    );
  });

  it('once only: a redelivery, a reopened visit and the next visit pay nothing more', async () => {
    const r = await rig();
    await r.visitIs(WORKED);
    const paid = JSON.stringify([...r.store].filter(([k]) => k !== VISIT_KEY));
    for (const outcome of [WORKED, BOOKED, CALLED_OFF, WORKED]) {
      expect((await r.visitIs(outcome)).written).toBe(0);
    }
    expect(JSON.stringify([...r.store].filter(([k]) => k !== VISIT_KEY))).toBe(
      paid,
    );
  });

  it('only credits the linked guest’s own work and preserves both balances through a program pause', async () => {
    const r = await rig();
    const host = UserId.of('party-owner');
    const hostRecord = customerOf(host);
    const setGuest = (outcome: SeatOutcome) => {
      r.store.set(
        VISIT_KEY,
        bodyOf(
          appointmentFixture({
            ownerUserId: host,
            ownerCustomerId: hostRecord,
            subjectCustomerIds: [hostRecord, FRIEND_RECORD],
            subjectUserIds: [host, FRIEND.id],
            seats: [
              seatFixture({
                outcome: WORKED,
                occupant: SeatOccupant.account(
                  host,
                  hostRecord,
                  SubjectRelationship.Self,
                ),
              }),
              seatFixture({
                seatId: SeatId.of('visitor'),
                outcome: WORKED,
                occupant: SeatOccupant.anonymous(SeatLabel.of('Guest')),
              }),
              seatFixture({
                seatId: SeatId.of('friend'),
                outcome,
                occupant: SeatOccupant.account(
                  FRIEND.id,
                  FRIEND_RECORD,
                  SubjectRelationship.Companion,
                ),
              }),
            ],
          }),
        ),
      );
    };
    const sync = (flags: readonly FlagName[]) =>
      trackReferrals({
        ...r.ports,
        ...memoryFlagsPorts(flags),
      })({ customerIds: [hostRecord, FRIEND_RECORD] });
    setGuest(SeatOutcome.noShow(NOW));
    unwrapOk(await sync(ON));
    expect(r.journal()).toEqual([]);
    setGuest(WORKED);
    unwrapOk(await sync(ON));
    expect(r.account(hostRecord)).toBeUndefined();
    expect(r.account(FRIEND_RECORD)?.balance).toBe(20);
    expect(r.account(INVITER_RECORD)?.balance).toBe(30);
    expect(r.store.get(COPY_KEY)).not.toHaveProperty('appointmentId');
    expect(JSON.stringify(r.store.get(COPY_KEY))).not.toContain(FRIEND_RECORD);
    const paid = [...r.store];
    unwrapOk(await sync([]));
    unwrapOk(await sync(ON));
    expect([...r.store]).toEqual(paid);
  });

  it('adds to an account that is there', async () => {
    const r = await rig();
    await r.visitIs(WORKED);
    const first = r.account(INVITER_RECORD) as LoyaltyAccount;
    // A second friend, whose visit is the inviter's next reward.
    const second = UserId.of('u-second');
    const record = customerOf(second);
    r.store.set(REFERRAL_KEY.replace(FRIEND_RECORD, record), {
      ...bodyOf(paidReferral(2, 0)),
      invitedFriendId: 'second',
      referralStep: 'JOINED',
      referralRewardOutcome: null,
      referralCompletedAtUtcMs: null,
    });
    r.store.set(
      'appointments/second',
      bodyOf(
        appointmentFixture({
          subjectCustomerIds: [record],
          seats: [
            {
              ...seatFixture({ outcome: WORKED }),
              subjectCustomerId: record,
            } as ReturnType<typeof seatFixture>,
          ],
        }),
      ),
    );
    unwrapOk(await trackReferrals(r.ports)({ customerIds: [record] }));
    expect(r.account(INVITER_RECORD)).toMatchObject({
      balance: first.balance + 30,
      seq: 2,
      version: 2,
    });
  });

  it('the sixth friend in 30 days earns the inviter nothing; the friend still gets theirs', async () => {
    const r = await rig();
    for (let n = 1; n <= 5; n++) {
      r.store.set(`referrals/cus_paid_${n}`, bodyOf(paidReferral(n, n)));
    }
    await r.visitIs(WORKED);
    expect(r.store.get(COPY_KEY)).toMatchObject({
      referralRewardOutcome: 'OVER_LIMIT',
    });
    expect(r.account(INVITER_RECORD)).toBeUndefined();
    expect(r.account(FRIEND_RECORD)).toMatchObject({ balance: 20 });
  });

  it('a reward older than 30 days no longer counts', async () => {
    const r = await rig();
    for (let n = 1; n <= 4; n++) {
      r.store.set(`referrals/cus_paid_${n}`, bodyOf(paidReferral(n, n)));
    }
    r.store.set('referrals/cus_paid_5', bodyOf(paidReferral(5, 31)));
    await r.visitIs(WORKED);
    expect(r.account(INVITER_RECORD)).toMatchObject({ balance: 30 });
  });

  it('a delayed completion after friend erasure cannot revive the referral or issue new points', async () => {
    const r = await rig();
    r.store.set(
      `customers/${FRIEND_RECORD}`,
      bodyOf(
        customerFixture({
          id: FRIEND_RECORD,
          userId: null,
          erasureStatus: ErasureStatus.Erased,
        }),
      ),
    );
    r.store.delete(COPY_KEY);
    expect((await r.visitIs(WORKED)).written).toBe(0);
    expect(r.store.has(COPY_KEY)).toBe(false);
    expect(r.journal()).toEqual([]);
  });

  it('an erased inviter is paid nothing and gets no copy back', async () => {
    const r = await rig();
    r.store.set(
      `customers/${INVITER_RECORD}`,
      bodyOf(
        customerFixture({
          id: INVITER_RECORD,
          userId: INVITER,
          erasureStatus: ErasureStatus.Erased,
        }),
      ),
    );
    r.store.delete(COPY_KEY);
    await r.visitIs(WORKED);
    expect(r.store.get(REFERRAL_KEY)).toMatchObject({
      referralRewardOutcome: 'INVITER_GONE',
    });
    expect(r.store.has(COPY_KEY)).toBe(false);
    expect(r.account(INVITER_RECORD)).toBeUndefined();
    expect(r.account(FRIEND_RECORD)).toMatchObject({ balance: 20 });
  });
});

describe('trackReferrals — failures', () => {
  it('one client’s failed commit is reported and does not stop the next', async () => {
    const r = await rig();
    r.store.set(VISIT_KEY, bodyOf(visit(BOOKED)));
    const failure = RepositoryError.writeFailed(null, 'aborted');
    let calls = 0;
    const answer = unwrapOk(
      await trackReferrals({
        ...r.ports,
        commit: async (read, decide) => {
          calls += 1;
          return calls === 1
            ? Result.err(failure)
            : r.ports.commit(read, decide);
        },
      })({ customerIds: [CustomerId.of('cus_first'), FRIEND_RECORD] }),
    );
    expect(answer.written).toBe(1);
    expect(answer.failures).toEqual([failure]);
    expect(answer.attemptFailure).not.toBeNull();
  });

  it('a zone that cannot be read is the store’s failure, before any transaction', async () => {
    const r = await rig();
    const down = RepositoryError.readFailed('locations/loc-center', 'down');
    expect(
      await trackReferrals({
        ...r.ports,
        loadLocation: async () => Result.err(down),
      })({ customerIds: [FRIEND_RECORD] }),
    ).toEqual(Result.err(down));
    expect(r.tx.transactions).toEqual([]);
  });
});
