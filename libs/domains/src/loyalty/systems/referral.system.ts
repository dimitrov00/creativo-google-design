import { type DocPath, WriteOp } from '@creativo/domains/contracts/components';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  LabelCode,
  type Points,
  PublicLabel,
  RedemptionCount,
  ReferralProgress,
  ReferralReward,
  ReferralRewardOutcome,
  ReferralStep,
} from '@creativo/domains/loyalty/components';
import { SubjectVisitOutcome } from '@creativo/domains/customers/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type { Invitation } from '@creativo/domains/team/entities';
import type {
  InvitedFriend,
  LoyaltyAccount,
  Referral,
  TierDefinition,
} from '@creativo/domains/loyalty/entities';
import { EngagementError } from '@creativo/domains/loyalty/errors';
import {
  AchievementRuleId,
  CorrelationId,
  type CustomerId,
  InvitedFriendId,
  JournalEventId,
  Result,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ClientStatsSystem } from '@creativo/domains/customers/statistics';
import {
  type AwardMoment,
  type PointsAward,
  PointsAwardSystem,
} from './points-award.system';

/*
 * REFER A FRIEND, DECIDED (`docs/design-research/referral-rewards-design.md`):
 * who may accept an invitation, how far a friend has come, and whether the
 * inviter is rewarded when they do. Accepting is an ACCOUNT act (D29: the
 * inviter is a `UserId`); what a referral follows is the friend's client
 * RECORD, the id their visits carry. The points themselves are
 * `PointsAwardSystem`'s.
 */

/** Who accepts, and what the shop knows of them. */
export type InvitedPerson = {
  readonly userId: UserId;
  readonly customerId: CustomerId;
  readonly firstName: string | null;
  /** Every appointment their record holds a seat on. */
  readonly history: readonly Appointment[];
};

/** What accepting an invitation writes: the invitation counted once more, the referral, and the inviter's copy of it. */
export type AcceptedInvitation = {
  readonly invitation: Invitation;
  readonly referral: Referral;
  readonly invitedFriend: InvitedFriend;
  /** Where the friend starts. */
  readonly referralStep: ReferralProgress.OpenStep;
};

/** What paying a finished referral is decided on. */
export type ReferralPayout = {
  /** The inviter's client record; `null` when they have none yet. */
  readonly inviterRecord: Pick<Customer, 'erasureStatus'> | null;
  /** Both accounts as stored; `null` for a client who has never had points. */
  readonly inviterAccount: LoyaltyAccount | null;
  readonly friendAccount: LoyaltyAccount | null;
  /** The inviter's rewards already paid inside the limit's window. */
  readonly paidInWindow: number;
  readonly tiers: readonly TierDefinition[];
};

/** Where a referral and the inviter's copy of it live; the copy's is `null` once there is none. */
export type ReferralPaths = {
  readonly referral: DocPath;
  readonly invitedFriend: DocPath | null;
};

/** The two rules a finished referral pays under, as the ledger cites them. */
const INVITER_RULE = {
  ruleId: AchievementRuleId.of('referral-inviter'),
  version: 1,
};
const FRIEND_RULE = {
  ruleId: AchievementRuleId.of('referral-friend'),
  version: 1,
};

/**
 * One side's award. Its keys are built from the inviter's copy, never from
 * the friend's record: a ledger row must not carry somebody else's id.
 */
function awardOf(
  referral: Referral,
  side: 'inviter' | 'friend',
  points: Points,
): PointsAward {
  const event = `referral:${referral.invitedFriendId}`;
  return {
    points,
    rule: side === 'inviter' ? INVITER_RULE : FRIEND_RULE,
    awardKey: `${event}:${side}`,
    eventId: JournalEventId.of(event),
    correlationId: CorrelationId.of(event),
    label: PublicLabel.of(
      side === 'inviter' ? LabelCode.PointsReferral : LabelCode.PointsInvited,
      [],
    ),
  };
}

/** One side paid: their account, opened when they never had one, and the two writes. */
function payWrites(
  customerId: CustomerId,
  account: LoyaltyAccount | null,
  award: PointsAward,
  tiers: readonly TierDefinition[],
  moment: AwardMoment,
): readonly WriteOp[] {
  return PointsAwardSystem.writesOf(
    PointsAwardSystem.award(
      account ?? PointsAwardSystem.open(customerId, tiers, moment.nowUtcMs),
      award,
      moment,
    ),
    account === null,
  );
}

/** The friends in the order the inviter reads them: closest to their visit first, those who have come last. */
const STEP_ORDER: Readonly<Record<ReferralStep, number>> = {
  [ReferralStep.Booked]: 0,
  [ReferralStep.Joined]: 1,
  [ReferralStep.Completed]: 2,
};

/** How many of the three steps each one stands for. */
const STEPS_DONE: Readonly<Record<ReferralStep, number>> = {
  [ReferralStep.Joined]: 1,
  [ReferralStep.Booked]: 2,
  [ReferralStep.Completed]: 3,
};

export const ReferralSystem = {
  /** The steps on a friend's way: join, book, come. */
  STEP_COUNT: 3,

  /** How many of the {@link ReferralSystem.STEP_COUNT} steps are done. */
  stepsDone(step: ReferralStep): number {
    return STEPS_DONE[step];
  },

  /**
   * A new list in the order the inviter reads it: a booked friend, then one
   * who has joined, then those who have come; the latest to join first
   * within each, the id settling a tie.
   */
  inReadingOrder(friends: readonly InvitedFriend[]): readonly InvitedFriend[] {
    return [...friends].sort(
      (a, b) =>
        STEP_ORDER[a.referralStep] - STEP_ORDER[b.referralStep] ||
        UtcEpochMs.compare(b.friendJoinedAtUtcMs, a.friendJoinedAtUtcMs) ||
        (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
    );
  },

  /** Whether the given user is the original inviter — guards self-invitation. */
  isSelfInvitation(
    invitation: { readonly inviterUserId: UserId },
    candidate: UserId,
  ): boolean {
    return invitation.inviterUserId === candidate;
  },

  /**
   * How far a client has come, from their appointments alone: a worked seat
   * of theirs is a visit; otherwise an open one is a booking. A visit called
   * off, or one they missed, leaves them where they started.
   */
  stepOf(
    customerId: CustomerId,
    history: readonly Appointment[],
  ): ReferralStep {
    let booked = false;
    for (let i = 0; i < history.length; i++) {
      const visit = ClientStatsSystem.subjectVisitOf(
        customerId,
        history[i] as Appointment,
      );
      if (visit === null) continue;
      switch (visit.outcome.subjectVisitOutcome) {
        case SubjectVisitOutcome.Worked:
          return ReferralStep.Completed;
        case SubjectVisitOutcome.Open:
          booked = true;
          break;
        case SubjectVisitOutcome.NoShow:
        case SubjectVisitOutcome.Cancelled:
          break;
      }
    }
    return booked ? ReferralStep.Booked : ReferralStep.Joined;
  },

  /**
   * `person` accepts `invitation`: refused to the inviter themself and to
   * anyone who has already been to the shop. A visit booked before the link
   * was opened counts: they start at that step.
   */
  accept(
    invitation: Invitation,
    person: InvitedPerson,
    nowUtcMs: UtcEpochMs,
  ): Result<
    AcceptedInvitation,
    | EngagementError.InvitationSelfRedemption
    | EngagementError.InvitationNotNewClient
  > {
    if (ReferralSystem.isSelfInvitation(invitation, person.userId)) {
      return Result.err(EngagementError.invitationSelfRedemption());
    }
    const step = ReferralSystem.stepOf(person.customerId, person.history);
    if (step === ReferralStep.Completed) {
      return Result.err(EngagementError.invitationNotNewClient());
    }
    const redemptionCount = RedemptionCount.next(invitation.redemptionCount);
    const invitedFriendId = InvitedFriendId.forAcceptance(
      invitation.id,
      redemptionCount,
    );
    const progress = ReferralProgress.open(step);
    const reward = ReferralReward.of(invitation);
    return Result.ok({
      invitation: { ...invitation, redemptionCount },
      referral: {
        id: person.customerId,
        invitationId: invitation.id,
        inviterUserId: invitation.inviterUserId,
        invitedFriendId,
        friendJoinedAtUtcMs: nowUtcMs,
        referralCompletedAtUtcMs: null,
        ...reward,
        ...progress,
      },
      invitedFriend: {
        id: invitedFriendId,
        friendFirstName: person.firstName,
        friendJoinedAtUtcMs: nowUtcMs,
        ...reward,
        ...progress,
      },
      referralStep: step,
    });
  },

  /** The moment the limit counts from: rewards paid at or after it are inside the window. */
  limitWindowStart(nowUtcMs: UtcEpochMs): UtcEpochMs {
    return UtcEpochMs.plusDays(nowUtcMs, -ReferralReward.LIMIT_DAYS);
  },

  /**
   * What the inviter gets for a friend who has come: nothing when their
   * record was erased, nothing when `paidInWindow` friends have already been
   * rewarded within the window, else the promised points. The friend's own
   * reward depends on none of it.
   */
  rewardOutcome(
    payout: Pick<ReferralPayout, 'inviterRecord' | 'paidInWindow'>,
  ): ReferralRewardOutcome {
    if (ReferralSystem.isErased(payout.inviterRecord)) {
      return ReferralRewardOutcome.InviterGone;
    }
    return payout.paidInWindow >= ReferralReward.LIMIT_FRIENDS
      ? ReferralRewardOutcome.OverLimit
      : ReferralRewardOutcome.Paid;
  },

  /** Whether an inviter's record was erased, or is being. One with no record yet was not. */
  isErased(record: Pick<Customer, 'erasureStatus'> | null): boolean {
    return record !== null && record.erasureStatus !== ErasureStatus.None;
  },

  /** A step short of the visit, either way: the tag alone, on the referral and on the inviter's copy. */
  stepWrites(step: ReferralStep, paths: ReferralPaths): readonly WriteOp[] {
    const fields = { referralStep: step };
    return paths.invitedFriend === null
      ? [WriteOp.update(paths.referral, fields)]
      : [
          WriteOp.update(paths.referral, fields),
          WriteOp.update(paths.invitedFriend, fields),
        ];
  },

  /**
   * The friend has come: the referral closed with its outcome, the inviter's
   * copy closed without the day, and the points. `inviterCustomerId` is the
   * inviter's client record, whose account is paid.
   */
  completionWrites(
    referral: Referral,
    inviterCustomerId: CustomerId,
    payout: ReferralPayout,
    moment: AwardMoment,
    paths: ReferralPaths,
  ): readonly WriteOp[] {
    const progress = ReferralProgress.completed(
      ReferralSystem.rewardOutcome(payout),
    );
    const writes: WriteOp[] = [
      WriteOp.update(paths.referral, {
        ...progress,
        referralCompletedAtUtcMs: moment.nowUtcMs,
      }),
    ];
    if (paths.invitedFriend !== null) {
      writes.push(WriteOp.update(paths.invitedFriend, { ...progress }));
    }
    writes.push(
      ...payWrites(
        referral.id,
        payout.friendAccount,
        awardOf(referral, 'friend', referral.friendRewardPoints),
        payout.tiers,
        moment,
      ),
    );
    if (progress.referralRewardOutcome === ReferralRewardOutcome.Paid) {
      writes.push(
        ...payWrites(
          inviterCustomerId,
          payout.inviterAccount,
          awardOf(referral, 'inviter', referral.inviterRewardPoints),
          payout.tiers,
          moment,
        ),
      );
    }
    return writes;
  },
} as const;
