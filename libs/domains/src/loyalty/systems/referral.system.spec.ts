import { describe, expect, it } from 'vitest';
import {
  CancellationReason,
  CancelledBy,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  RedemptionCount,
  ReferralProgress,
  ReferralReward,
  ReferralRewardOutcome,
  ReferralStep,
} from '@creativo/domains/loyalty/components';
import { WriteAction } from '@creativo/domains/contracts/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { Invitation } from '@creativo/domains/team/entities';
import type { InvitedFriend } from '@creativo/domains/loyalty/entities';
import { EngagementErrorCode } from '@creativo/domains/loyalty/errors';
import {
  AppointmentId,
  InvitationId,
  InvitedFriendId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  customerOf,
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { loyaltyAccountFixtures } from '@creativo/domains/loyalty/testing';
import {
  type InvitedPerson,
  type ReferralPayout,
  ReferralSystem,
} from './referral.system';

/*
 * REFER A FRIEND, DECIDED: who may accept, how far the friend is — read off
 * their appointments alone — who is paid, and what one finished referral
 * writes. The points' own arithmetic is `PointsAwardSystem`'s spec.
 */

const INVITER = UserId.of('u-inviter');
const FRIEND = FIXTURE_IDS.client;
const FRIEND_RECORD = FIXTURE_IDS.customer;
const NOW = FIXTURE_NOW_UTC_MS;
const MOMENT = deepFreeze({ nowUtcMs: NOW, localDate: FIXTURE_TODAY });

function invitation(overrides: Partial<Invitation> = {}): Invitation {
  return deepFreeze({
    id: InvitationId.of('invite-1'),
    inviterUserId: INVITER,
    inviterName: 'Иван',
    redemptionCount: RedemptionCount.of(2),
    createdAtUtcMs: UtcEpochMs.plusDays(NOW, -10),
    ...ReferralReward.IN_FORCE,
    ...overrides,
  });
}

function visit(outcome: SeatOutcome, id = 'appt-1'): Appointment {
  return deepFreeze(
    appointmentFixture({
      id: AppointmentId.of(id),
      seats: [seatFixture({ outcome })],
    }),
  );
}

const BOOKED = visit(SeatOutcome.scheduled());
const WORKED = visit(SeatOutcome.worked(NOW), 'appt-worked');
const MISSED = visit(SeatOutcome.noShow(NOW), 'appt-missed');
const CALLED_OFF = visit(
  SeatOutcome.cancelled(
    NOW,
    CancelledBy.Client,
    CancellationReason.ClientChangedPlans,
    null,
  ),
  'appt-off',
);

function person(history: readonly Appointment[] = []): InvitedPerson {
  return {
    userId: FRIEND,
    customerId: FRIEND_RECORD,
    firstName: 'Мария',
    history,
  };
}

const accepted = (history: readonly Appointment[] = []) =>
  unwrapOk(ReferralSystem.accept(invitation(), person(history), NOW));

describe('ReferralSystem.stepOf — from the appointments alone', () => {
  it.each([
    ['nothing booked', [], ReferralStep.Joined],
    ['one booked', [BOOKED], ReferralStep.Booked],
    ['one done', [WORKED], ReferralStep.Completed],
    ['one done and the next booked', [BOOKED, WORKED], ReferralStep.Completed],
    ['one called off', [CALLED_OFF], ReferralStep.Joined],
    ['one missed', [MISSED], ReferralStep.Joined],
    ['one missed, booked again', [MISSED, BOOKED], ReferralStep.Booked],
  ] as const)('%s', (_, history, step) => {
    expect(ReferralSystem.stepOf(FRIEND_RECORD, history)).toBe(step);
  });

  it('a visit somebody else sat is not theirs', () => {
    expect(
      ReferralSystem.stepOf(customerOf(UserId.of('u-somebody')), [WORKED]),
    ).toBe(ReferralStep.Joined);
  });
});

describe('ReferralSystem.accept', () => {
  it('counts the invitation once more and opens the referral under the promise it carries', () => {
    const { invitation: counted, referral, invitedFriend } = accepted();
    expect(counted).toEqual({ ...invitation(), redemptionCount: 3 });
    expect(referral).toEqual({
      id: FRIEND_RECORD,
      invitationId: 'invite-1',
      inviterUserId: INVITER,
      invitedFriendId: 'invite-1_000003',
      friendJoinedAtUtcMs: NOW,
      referralCompletedAtUtcMs: null,
      inviterRewardPoints: 30,
      friendRewardPoints: 20,
      referralStep: 'JOINED',
    });
    expect(invitedFriend).toEqual({
      id: 'invite-1_000003',
      friendFirstName: 'Мария',
      friendJoinedAtUtcMs: NOW,
      inviterRewardPoints: 30,
      friendRewardPoints: 20,
      referralStep: 'JOINED',
    });
  });

  it('gives the inviter no id of the friend’s', () => {
    const told = JSON.stringify(accepted().invitedFriend);
    expect(told).not.toContain(FRIEND);
    expect(told).not.toContain(FRIEND_RECORD);
  });

  it('starts a friend who has already booked at that step', () => {
    expect(accepted([BOOKED]).referralStep).toBe(ReferralStep.Booked);
    expect(accepted([BOOKED]).referral.referralStep).toBe(ReferralStep.Booked);
  });

  it('refuses the inviter themself, and somebody who has been here before', () => {
    expect(
      unwrapErr(
        ReferralSystem.accept(
          invitation({ inviterUserId: FRIEND }),
          person(),
          NOW,
        ),
      ).errorCode,
    ).toBe(EngagementErrorCode.InvitationSelfRedemption);
    expect(
      unwrapErr(ReferralSystem.accept(invitation(), person([WORKED]), NOW))
        .errorCode,
    ).toBe(EngagementErrorCode.InvitationNotNewClient);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const who = deepFreeze(person([BOOKED]));
    expect(ReferralSystem.accept(invitation(), who, NOW)).toEqual(
      ReferralSystem.accept(invitation(), who, NOW),
    );
  });
});

describe('ReferralSystem.rewardOutcome — five friends in 30 days', () => {
  const outcome = (
    paidInWindow: number,
    inviterRecord: ReferralPayout['inviterRecord'] = null,
  ) => ReferralSystem.rewardOutcome({ paidInWindow, inviterRecord });

  it('pays the fifth and not the sixth', () => {
    expect(outcome(0)).toBe(ReferralRewardOutcome.Paid);
    expect(outcome(4)).toBe(ReferralRewardOutcome.Paid);
    expect(outcome(5)).toBe(ReferralRewardOutcome.OverLimit);
  });

  it('pays nobody whose record was erased, or is being', () => {
    expect(outcome(0, { erasureStatus: ErasureStatus.None })).toBe(
      ReferralRewardOutcome.Paid,
    );
    for (const erasureStatus of [
      ErasureStatus.Erasing,
      ErasureStatus.Erased,
    ] as const) {
      expect(outcome(0, { erasureStatus })).toBe(
        ReferralRewardOutcome.InviterGone,
      );
    }
  });

  it('counts back exactly 30 days', () => {
    expect(ReferralSystem.limitWindowStart(NOW)).toBe(
      UtcEpochMs.plusDays(NOW, -30),
    );
  });
});

describe('ReferralSystem — what a step and a visit write', () => {
  const { referral } = accepted();
  const paths = {
    referral: ['referrals', referral.id],
    invitedFriend: ['users', INVITER, 'invitedFriends', 'invite-1_000003'],
  };
  const georgi = loyaltyAccountFixtures.georgi;
  const payout: ReferralPayout = deepFreeze({
    inviterRecord: null,
    inviterAccount: georgi.account,
    friendAccount: null,
    paidInWindow: 0,
    tiers: [],
  });
  const completion = (overrides: Partial<ReferralPayout> = {}) =>
    ReferralSystem.completionWrites(
      referral,
      georgi.customerId,
      { ...payout, ...overrides },
      MOMENT,
      paths,
    );
  const pathsOf = (writes: ReturnType<typeof completion>) =>
    writes.map((write) => `${write.writeAction} ${write.path[0]}`);

  it('a step moves the tag alone, on both documents; the copy may be gone', () => {
    const both = ReferralSystem.stepWrites(ReferralStep.Booked, paths);
    expect(both).toHaveLength(2);
    for (const write of both) {
      expect(write).toMatchObject({
        writeAction: WriteAction.Update,
        fields: { referralStep: 'BOOKED' },
      });
    }
    expect(
      ReferralSystem.stepWrites(ReferralStep.Joined, {
        ...paths,
        invitedFriend: null,
      }),
    ).toHaveLength(1);
  });

  it('the first visit closes both documents and pays both people', () => {
    const writes = completion();
    expect(pathsOf(writes)).toEqual([
      'UPDATE referrals',
      'UPDATE users',
      'CREATE clientJournal',
      'CREATE loyaltyAccounts',
      'CREATE clientJournal',
      'UPDATE loyaltyAccounts',
    ]);
    expect(writes[0]).toMatchObject({
      fields: {
        referralStep: 'COMPLETED',
        referralRewardOutcome: 'PAID',
        referralCompletedAtUtcMs: NOW,
      },
    });
    // The inviter is never told the day.
    expect(writes[1]).toMatchObject({
      fields: { referralStep: 'COMPLETED', referralRewardOutcome: 'PAID' },
    });
    expect(writes[1]).not.toHaveProperty('fields.referralCompletedAtUtcMs');
    expect(writes[2]).toMatchObject({
      body: {
        customerId: FRIEND_RECORD,
        labelCode: 'points.invited',
        balanceAfter: 20,
      },
    });
    expect(writes[4]).toMatchObject({
      body: {
        customerId: georgi.customerId,
        labelCode: 'points.referral',
        balanceAfter: georgi.account.balance + 30,
      },
    });
  });

  it('neither ledger row names the other person', () => {
    const writes = completion();
    const friendRow = JSON.stringify(writes[2]);
    const inviterRow = JSON.stringify(writes[4]);
    expect(inviterRow).not.toContain(FRIEND_RECORD);
    expect(inviterRow).not.toContain('Мария');
    expect(friendRow).not.toContain(INVITER);
    expect(friendRow).not.toContain(georgi.customerId);
  });

  it('past the limit, or with the inviter gone, the friend alone is paid', () => {
    for (const [overrides, outcome] of [
      [{ paidInWindow: 5 }, 'OVER_LIMIT'],
      [
        { inviterRecord: { erasureStatus: ErasureStatus.Erased } },
        'INVITER_GONE',
      ],
    ] as const) {
      const writes = completion(overrides);
      expect(pathsOf(writes)).toEqual([
        'UPDATE referrals',
        'UPDATE users',
        'CREATE clientJournal',
        'CREATE loyaltyAccounts',
      ]);
      expect(writes[0]).toMatchObject({
        fields: { referralRewardOutcome: outcome },
      });
      expect(writes[2]).toMatchObject({ body: { customerId: FRIEND_RECORD } });
    }
  });

  it('is pure: same input → same output', () => {
    expect(completion()).toEqual(completion());
  });
});

describe('ReferralSystem.inReadingOrder', () => {
  const friend = (
    id: string,
    daysAgo: number,
    progress: ReferralProgress,
  ): InvitedFriend => ({
    id: InvitedFriendId.of(id),
    friendFirstName: id,
    friendJoinedAtUtcMs: UtcEpochMs.plusDays(NOW, -daysAgo),
    ...ReferralReward.IN_FORCE,
    ...progress,
  });
  const done = ReferralProgress.completed(ReferralRewardOutcome.Paid);
  const joined = ReferralProgress.open(ReferralStep.Joined);
  const booked = ReferralProgress.open(ReferralStep.Booked);

  it('closest to their visit first, those who have come last, the newest first within each', () => {
    const friends = deepFreeze([
      friend('done-new', 1, done),
      friend('joined-old', 9, joined),
      friend('booked-old', 8, booked),
      friend('joined-new', 2, joined),
      friend('booked-new', 3, booked),
    ]);
    expect(
      ReferralSystem.inReadingOrder(friends).map((entry) => entry.id),
    ).toEqual([
      'booked-new',
      'booked-old',
      'joined-new',
      'joined-old',
      'done-new',
    ]);
  });

  it('counts the steps done, of three', () => {
    expect(ReferralSystem.STEP_COUNT).toBe(3);
    expect(
      [ReferralStep.Joined, ReferralStep.Booked, ReferralStep.Completed].map(
        ReferralSystem.stepsDone,
      ),
    ).toEqual([1, 2, 3]);
  });
});
