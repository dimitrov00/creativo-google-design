import {
  ReferralProgress,
  ReferralReward,
  ReferralRewardOutcome,
  ReferralStep,
  type WriteOp,
} from '@core/components';
import {
  type Appointment,
  Collections,
  type Customer,
  type InvitedFriend,
  type LoyaltyAccount,
  QueryOp,
  type Referral,
  type TierDefinition,
} from '@core/entities';
import type { RepositoryError } from '@core/errors';
import type {
  ClockPorts,
  CommitPorts,
  DefaultLocationPorts,
  FlagsPorts,
  HashPorts,
  LocationLoadPorts,
  QuerySpec,
  ReadTx,
} from '@core/ports';
import { CustomerId, Result, type UtcEpochMs } from '@core/primitives';
import {
  type AttemptFailure,
  type AwardMoment,
  ReferralOfferSystem,
  type ReferralPayout,
  ReferralSystem,
  TriggerAttemptSystem,
  ZonedTimeSystem,
} from '@core/systems';
import { clientHistory } from './project-client-stats.pipeline';
import { invitedFriendPath } from './redeem-invitation.pipeline';
import { readShopZone } from './shop-zone-read.pipeline';

/**
 * `trackReferrals` — an invited friend's referral follows their appointments
 * (`referral-rewards-design.md` §5), beside the client statistics and off
 * the same event: whoever an appointment write moved, before ∪ after.
 *
 * Each client in a transaction of their own: their referral first, and
 * nothing more when they have none or it is done, which is nearly everyone
 * — one read. Otherwise their appointments say where they are now
 * (`ReferralSystem.stepOf`). A step moved is written to the referral and to
 * the inviter's copy of it. The FIRST visit done also pays, in the same
 * commit: the friend their points, and the inviter theirs unless the limit
 * is reached or their record was erased.
 *
 * State-based and once only: a redelivery finds the referral `COMPLETED` and
 * writes nothing, and so does a visit reopened after it paid. While the shop
 * offers no referrals nothing is read; the next write of a friend's
 * appointment after they are back on picks the referral up where it is.
 */

export type TrackReferralsCommand = {
  readonly customerIds: readonly CustomerId[];
};

export type ReferralsTracked = {
  /** Referrals that moved a step. */
  readonly written: number;
  readonly failures: readonly unknown[];
  readonly attemptFailure: AttemptFailure | null;
};

export type TrackReferralsPorts = CommitPorts &
  ClockPorts &
  HashPorts &
  FlagsPorts &
  LocationLoadPorts &
  DefaultLocationPorts;

/** A referral that moved: where to, and what it takes. */
type Moved = {
  readonly referral: Referral;
  readonly step: ReferralStep;
  /** The inviter's copy; `null` once it is purged or was erased with them. */
  readonly invitedFriend: InvitedFriend | null;
  /** `null` until the friend has come. */
  readonly payout: ReferralPayout | null;
};

/** The inviter's rewards paid since `since` — composite index `referrals` (inviterUserId, referralRewardOutcome, referralCompletedAtUtcMs). */
function paidSince(referral: Referral, since: UtcEpochMs): QuerySpec {
  return {
    collection: [Collections.Referrals],
    where: [
      {
        field: 'inviterUserId',
        op: QueryOp.Eq,
        value: referral.inviterUserId,
      },
      {
        field: 'referralRewardOutcome',
        op: QueryOp.Eq,
        value: ReferralRewardOutcome.Paid,
      },
      { field: 'referralCompletedAtUtcMs', op: QueryOp.Gte, value: since },
    ],
    orderBy: [{ field: 'referralCompletedAtUtcMs', descending: false }],
    limit: ReferralReward.LIMIT_FRIENDS,
  };
}

/** Every tier: a handful of catalogue rows. */
const TIERS: QuerySpec = {
  collection: [Collections.TierDefinitions],
  where: [],
  orderBy: [],
  limit: 20,
};

async function readPayout(
  tx: ReadTx,
  referral: Referral,
  hash: HashPorts['hash'],
  nowUtcMs: UtcEpochMs,
): Promise<ReferralPayout> {
  const inviterId = CustomerId.forUser(referral.inviterUserId, hash);
  const [[record, inviter, friend], paid] = await Promise.all([
    tx.getAll<Customer | LoyaltyAccount>([
      [Collections.Customers, inviterId],
      [Collections.LoyaltyAccounts, inviterId],
      [Collections.LoyaltyAccounts, referral.id],
    ]),
    tx.query<Referral>(
      paidSince(referral, ReferralSystem.limitWindowStart(nowUtcMs)),
    ),
  ]);
  const inviterAccount = (inviter ?? null) as LoyaltyAccount | null;
  const friendAccount = (friend ?? null) as LoyaltyAccount | null;
  return {
    inviterRecord: (record ?? null) as Customer | null,
    inviterAccount,
    friendAccount,
    paidInWindow: paid.length,
    tiers:
      inviterAccount === null || friendAccount === null
        ? await tx.query<TierDefinition>(TIERS)
        : [],
  };
}

/** One client's read set; `null` when they have no referral to move. */
async function readMoved(
  tx: ReadTx,
  customerId: CustomerId,
  hash: HashPorts['hash'],
  nowUtcMs: UtcEpochMs,
): Promise<Moved | null> {
  const referral = await tx.get<Referral>([Collections.Referrals, customerId]);
  if (referral === null || ReferralProgress.isCompleted(referral)) return null;
  const history = await tx.query<Appointment>(clientHistory(customerId));
  const step = ReferralSystem.stepOf(customerId, history);
  if (step === referral.referralStep) return null;
  const invitedFriend = await tx.get<InvitedFriend>(
    invitedFriendPath(referral),
  );
  return {
    referral,
    step,
    invitedFriend,
    payout:
      step === ReferralStep.Completed
        ? await readPayout(tx, referral, hash, nowUtcMs)
        : null,
  };
}

/** One client's referral, in its own transaction. An infrastructure failure rejects. */
async function trackReferral(
  ports: TrackReferralsPorts,
  customerId: CustomerId,
  moment: AwardMoment,
): Promise<Result<{ readonly moved: boolean }, RepositoryError>> {
  return ports.commit(
    (tx) => readMoved(tx, customerId, ports.hash, moment.nowUtcMs),
    (
      moved,
    ): Result<
      { readonly moved: boolean; readonly writes: readonly WriteOp[] },
      never
    > => {
      if (moved === null) return Result.ok({ moved: false, writes: [] });
      const { referral, invitedFriend, payout, step } = moved;
      const paths = {
        referral: [Collections.Referrals, referral.id],
        invitedFriend:
          invitedFriend === null ? null : invitedFriendPath(referral),
      };
      return Result.ok({
        moved: true,
        writes:
          payout === null
            ? ReferralSystem.stepWrites(step, paths)
            : ReferralSystem.completionWrites(
                referral,
                CustomerId.forUser(referral.inviterUserId, ports.hash),
                payout,
                moment,
                paths,
              ),
      });
    },
  );
}

export const trackReferrals =
  (ports: TrackReferralsPorts) =>
  async (
    cmd: TrackReferralsCommand,
  ): Promise<Result<ReferralsTracked, RepositoryError>> => {
    if (
      cmd.customerIds.length === 0 ||
      !ReferralOfferSystem.isOffered(ports.flagOn)
    ) {
      return Result.ok({ written: 0, failures: [], attemptFailure: null });
    }
    // The shop's day the ledger files the points under (the default
    // location's, as the client statistics read it).
    const zone = await readShopZone(ports)(null);
    if (!zone.ok) return zone;
    const { utcEpochMs, localDate } = ZonedTimeSystem.shopNow(
      ports.nowUtcMs(),
      zone.value,
    );
    const moment: AwardMoment = { nowUtcMs: utcEpochMs, localDate };
    // One at a time: the people of one visit share its inviter's account as
    // often as not, and would only contend.
    const failures: unknown[] = [];
    let written = 0;
    for (const customerId of cmd.customerIds) {
      try {
        const tracked = await trackReferral(ports, customerId, moment);
        if (!tracked.ok) failures.push(tracked.error);
        else if (tracked.value.moved) written += 1;
      } catch (error) {
        failures.push(error);
      }
    }
    return Result.ok({
      written,
      failures,
      attemptFailure: TriggerAttemptSystem.decisiveFailure(failures),
    });
  };
