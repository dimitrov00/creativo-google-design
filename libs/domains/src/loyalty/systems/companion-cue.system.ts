import {
  type LocalDate,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  CompanionCueKind,
  type CompanionCue,
  GrantExpiry,
  type Points,
  StreakOutlook,
} from '@creativo/domains/loyalty/components';
import type {
  CouponGrant,
  LoyaltyAccount,
  RewardCatalogItem,
  StreakDefinition,
} from '@creativo/domains/loyalty/entities';
import { BadgeSystem } from './badge.system';
import type { ClientAchievement } from './loyalty-catalog.system';
import { LoyaltyPassSystem } from './loyalty-pass.system';
import { StreakRuleSystem } from './streak-rule.system';
import { StreakSystem } from './streak.system';

/** A coupon is worth a word in its last week. */
const COUPON_NOTICE_DAYS = 7;
/** A medal is near once more than half of the way to its next level is done. */
const MEDAL_NEAR_FROM = 0.5;

/** What the page has verified. `null` is "could not be read": never spoken of. */
export type CompanionCueInput = {
  readonly account: Pick<
    LoyaltyAccount,
    | 'balance'
    | 'lifetimeEarned'
    | 'tierQualifying'
    | 'pointsExpireOn'
    | 'pointsExpiryNoticeFrom'
    | 'streaks'
  >;
  readonly today: LocalDate;
  readonly nowUtcMs: UtcEpochMs;
  readonly pointsOn: boolean;
  /** The published rhythms. One without its rule in force says nothing. */
  readonly rhythms: readonly StreakDefinition[];
  /** The usable coupons held. */
  readonly grants: readonly CouponGrant[] | null;
  /** `RewardSettlementSystem.preview`'s answer. */
  readonly rewards: {
    readonly offers: readonly { readonly reward: RewardCatalogItem }[];
    readonly goal: {
      readonly reward: RewardCatalogItem;
      readonly short: number;
      readonly progress: number;
    } | null;
  } | null;
  /** The medals closest to a level first (`LoyaltyCatalogSystem.nearestAchievements`). */
  readonly nearest: readonly ClientAchievement[];
  readonly pointsPerVisit: Points | null;
};

function expiringCoupon(input: CompanionCueInput): CompanionCue | null {
  const horizon = UtcEpochMs.plusDays(input.nowUtcMs, COUPON_NOTICE_DAYS);
  let soonest: CompanionCue.CouponExpiring | null = null;
  for (const grant of input.grants ?? []) {
    if (
      !('grantExpiry' in grant) ||
      grant.grantExpiry !== GrantExpiry.ExpiresAt ||
      UtcEpochMs.compare(grant.grantExpiresAtUtcMs, input.nowUtcMs) <= 0 ||
      UtcEpochMs.compare(grant.grantExpiresAtUtcMs, horizon) > 0 ||
      (soonest !== null &&
        UtcEpochMs.compare(
          grant.grantExpiresAtUtcMs,
          soonest.cueExpiresAtUtcMs,
        ) >= 0)
    )
      continue;
    soonest = {
      companionCueKind: CompanionCueKind.CouponExpiring,
      cueCouponId: grant.couponId,
      cueExpiresAtUtcMs: grant.grantExpiresAtUtcMs,
    };
  }
  return soonest;
}

function expiringPoints(input: CompanionCueInput): CompanionCue | null {
  const { lapsing, lapsesOn } = LoyaltyPassSystem.passOf(input.account, {
    pointsOn: input.pointsOn,
    paused: false,
    today: input.today,
  });
  return lapsing === null || lapsesOn === null
    ? null
    : {
        companionCueKind: CompanionCueKind.PointsExpiring,
        cuePoints: lapsing,
        cueLocalDate: lapsesOn,
      };
}

function rhythm(input: CompanionCueInput): CompanionCue | null {
  const streak = input.account.streaks[0];
  if (!streak) return null;
  const head = input.rhythms.find((item) => item.id === streak.streakId);
  if (!StreakRuleSystem.isOnOn(head ?? null, input.today, true)) return null;
  const { streakOutlook, day } = StreakSystem.outlook(streak, {
    today: input.today,
    inChairDue: null,
    paused: false,
    lastQualifiedOn: null,
  });
  if (day === null) return null;
  switch (streakOutlook) {
    case StreakOutlook.AtRisk:
    case StreakOutlook.InGrace:
      return {
        companionCueKind: CompanionCueKind.RhythmEnding,
        cueLocalDate: day,
      };
    case StreakOutlook.BrokenRepairable:
      return {
        companionCueKind: CompanionCueKind.RhythmRestorable,
        cueLocalDate: day,
      };
    default:
      return null;
  }
}

function reward({ rewards }: CompanionCueInput): CompanionCue | null {
  const ready = rewards?.offers[0]?.reward;
  if (ready)
    return {
      companionCueKind: CompanionCueKind.RewardReady,
      cueRewardId: ready.id,
      cueRewardName: ready.name,
    };
  return rewards?.goal
    ? {
        companionCueKind: CompanionCueKind.RewardNear,
        cueRewardId: rewards.goal.reward.id,
        cueRewardName: rewards.goal.reward.name,
        cueShort: rewards.goal.short,
        cueProgress: rewards.goal.progress,
      }
    : null;
}

function medal({ nearest }: CompanionCueInput): CompanionCue | null {
  const entry = nearest[0];
  if (!entry?.canMove) return null;
  const { series, standing } = entry;
  const next = BadgeSystem.toNext(standing, entry.archived);
  const fraction = BadgeSystem.ringFraction(series, standing);
  return next === null || fraction === null || fraction <= MEDAL_NEAR_FROM
    ? null
    : {
        companionCueKind: CompanionCueKind.MedalNear,
        cueSeriesId: series.id,
        cueSeriesTitle: series.title,
        cueRemaining: next.target - next.value,
        cueInVisits: BadgeSystem.countsInVisits(series),
      };
}

function visit(input: CompanionCueInput): CompanionCue | null {
  return input.pointsOn && input.pointsPerVisit
    ? {
        companionCueKind: CompanionCueKind.VisitPays,
        cuePoints: input.pointsPerVisit,
      }
    : null;
}

export const CompanionCueSystem = {
  /**
   * What the companion has to say, most pressing first: what is about to be
   * lost, then what the points are for, then the nearest medal, then what a
   * visit pays. The rhythm speaks only when it is about to end. A healthy
   * one already states its day on its own card. With none of these he still
   * has the total earned, and with no points at all he has nothing.
   */
  cues(input: CompanionCueInput): readonly CompanionCue[] {
    const cues = [
      expiringCoupon(input),
      expiringPoints(input),
      rhythm(input),
      reward(input),
      medal(input),
      visit(input),
    ].filter((cue) => cue !== null);
    return cues.length === 0 &&
      input.pointsOn &&
      input.account.lifetimeEarned > 0
      ? [
          {
            companionCueKind: CompanionCueKind.EarnedTotal,
            cuePoints: input.account.lifetimeEarned,
          },
        ]
      : cues;
  },
} as const;
