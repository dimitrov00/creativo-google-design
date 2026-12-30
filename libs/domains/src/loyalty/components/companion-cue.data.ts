import type { LocalizedText } from '@creativo/domains/catalog/components';
import type {
  BadgeSeriesId,
  CouponId,
  LocalDate,
  RewardId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/** What the companion can bring up — the field `companionCueKind`. */
export const CompanionCueKind = {
  /** A held coupon runs out within the notice window. */
  CouponExpiring: 'COUPON_EXPIRING',
  /** The balance runs out on a day the account already gives notice of. */
  PointsExpiring: 'POINTS_EXPIRING',
  /** The rhythm ends unless they come by this day. */
  RhythmEnding: 'RHYTHM_ENDING',
  /** A broken rhythm can still be restored by this day. */
  RhythmRestorable: 'RHYTHM_RESTORABLE',
  /** The balance already covers a reward on offer. */
  RewardReady: 'REWARD_READY',
  /** The nearest reward the balance does not cover yet. */
  RewardNear: 'REWARD_NEAR',
  /** A medal level more than half way there. */
  MedalNear: 'MEDAL_NEAR',
  /** What the next visit pays. */
  VisitPays: 'VISIT_PAYS',
  /** Nothing else to say: every point earned so far, spent ones included. */
  EarnedTotal: 'EARNED_TOTAL',
} as const;
export type CompanionCueKind =
  (typeof CompanionCueKind)[keyof typeof CompanionCueKind];

/**
 * One true thing worth saying on the client's loyalty page: a fact, its
 * numbers and its day. `CompanionCueSystem.cues` chooses and orders them.
 * The words are the presenter's.
 */
export type CompanionCue =
  | CompanionCue.CouponExpiring
  | CompanionCue.PointsExpiring
  | CompanionCue.RhythmEnding
  | CompanionCue.RhythmRestorable
  | CompanionCue.RewardReady
  | CompanionCue.RewardNear
  | CompanionCue.MedalNear
  | CompanionCue.VisitPays
  | CompanionCue.EarnedTotal;

export namespace CompanionCue {
  export type CouponExpiring = {
    readonly companionCueKind: typeof CompanionCueKind.CouponExpiring;
    readonly cueCouponId: CouponId;
    readonly cueExpiresAtUtcMs: UtcEpochMs;
  };
  export type PointsExpiring = {
    readonly companionCueKind: typeof CompanionCueKind.PointsExpiring;
    readonly cuePoints: number;
    readonly cueLocalDate: LocalDate;
  };
  export type RhythmEnding = {
    readonly companionCueKind: typeof CompanionCueKind.RhythmEnding;
    readonly cueLocalDate: LocalDate;
  };
  export type RhythmRestorable = {
    readonly companionCueKind: typeof CompanionCueKind.RhythmRestorable;
    readonly cueLocalDate: LocalDate;
  };
  export type RewardReady = {
    readonly companionCueKind: typeof CompanionCueKind.RewardReady;
    readonly cueRewardId: RewardId;
    readonly cueRewardName: LocalizedText;
  };
  export type RewardNear = {
    readonly companionCueKind: typeof CompanionCueKind.RewardNear;
    readonly cueRewardId: RewardId;
    readonly cueRewardName: LocalizedText;
    /** Points still missing. */
    readonly cueShort: number;
    /** `0 … 1` of the way to the cost. */
    readonly cueProgress: number;
  };
  export type MedalNear = {
    readonly companionCueKind: typeof CompanionCueKind.MedalNear;
    readonly cueSeriesId: BadgeSeriesId;
    readonly cueSeriesTitle: LocalizedText;
    readonly cueRemaining: number;
    /** The remaining count is of visits, not of the family's own unit. */
    readonly cueInVisits: boolean;
  };
  export type VisitPays = {
    readonly companionCueKind: typeof CompanionCueKind.VisitPays;
    readonly cuePoints: number;
  };
  export type EarnedTotal = {
    readonly companionCueKind: typeof CompanionCueKind.EarnedTotal;
    readonly cuePoints: number;
  };
}
