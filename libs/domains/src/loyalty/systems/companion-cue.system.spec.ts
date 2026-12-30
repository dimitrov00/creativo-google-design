import { describe, expect, it } from 'vitest';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  deepFreeze,
} from '@creativo/domains/contracts/testing';
import {
  CouponGrantId,
  CouponId,
  LocalDate,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  CompanionCueKind,
  DiscountMethod,
  GrantCapacityTerms,
  GrantExpiryTerms,
  GrantLifecycle,
  Points,
  StreakPhase,
} from '@creativo/domains/loyalty/components';
import type { CouponGrant } from '@creativo/domains/loyalty/entities';
import {
  couponRewardFixture,
  loyaltyAccountFixtures,
  loyaltyCatalogFixture,
} from '@creativo/domains/loyalty/testing';
import {
  CompanionCueSystem,
  type CompanionCueInput,
} from './companion-cue.system';
import { LoyaltyCatalogSystem } from './loyalty-catalog.system';

const GEORGI = loyaltyAccountFixtures.georgi;
const CATALOG = loyaltyCatalogFixture();
const REWARD = couponRewardFixture(CouponId.of('cut'));

const quiet: CompanionCueInput = {
  account: { ...GEORGI.account, lifetimeEarned: 0, streaks: [] },
  today: FIXTURE_TODAY,
  nowUtcMs: FIXTURE_NOW_UTC_MS,
  pointsOn: true,
  rhythms: CATALOG.streaks,
  grants: [],
  rewards: { offers: [], goal: null },
  nearest: [],
  pointsPerVisit: null,
};

const kinds = (input: Partial<CompanionCueInput>) =>
  CompanionCueSystem.cues(deepFreeze({ ...quiet, ...input })).map(
    (cue) => cue.companionCueKind,
  );

const held = (id: string, days: number): CouponGrant => ({
  id: CouponGrantId.of(id),
  couponId: CouponId.of(id),
  customerId: GEORGI.customerId,
  holderUserId: UserId.of('user_1'),
  grantedAtUtcMs: FIXTURE_NOW_UTC_MS,
  discountMethod: DiscountMethod.PercentOff,
  discountPercent: 10,
  ...GrantLifecycle.active(
    GrantCapacityTerms.singleUse(),
    GrantExpiryTerms.at(UtcEpochMs.plusDays(FIXTURE_NOW_UTC_MS, days)),
  ),
});

describe('CompanionCueSystem.cues', () => {
  it('says nothing when there is nothing true to say', () => {
    expect(kinds({})).toEqual([]);
    expect(kinds({ grants: null, rewards: null })).toEqual([]);
  });

  it('falls back to the total earned, and only while points are on', () => {
    const account = { ...quiet.account, lifetimeEarned: 608 };
    expect(kinds({ account })).toEqual([CompanionCueKind.EarnedTotal]);
    expect(kinds({ account, pointsOn: false })).toEqual([]);
    expect(kinds({ account, pointsPerVisit: Points.of(25) })).toEqual([
      CompanionCueKind.VisitPays,
    ]);
  });

  it('names the coupon that runs out first, and only in its last week', () => {
    expect(kinds({ grants: [held('later', 8)] })).toEqual([]);
    expect(kinds({ grants: [held('past', 0)] })).toEqual([]);
    expect(
      CompanionCueSystem.cues({
        ...quiet,
        grants: [held('second', 7), held('first', 2)],
      }),
    ).toEqual([
      {
        companionCueKind: CompanionCueKind.CouponExpiring,
        cueCouponId: 'first',
        cueExpiresAtUtcMs: UtcEpochMs.plusDays(FIXTURE_NOW_UTC_MS, 2),
      },
    ]);
  });

  it('warns of expiring points from the notice day, never with points off', () => {
    const account = {
      ...quiet.account,
      pointsExpireOn: LocalDate.addDays(FIXTURE_TODAY, 5),
      pointsExpiryNoticeFrom: FIXTURE_TODAY,
    };
    expect(kinds({ account })).toEqual([CompanionCueKind.PointsExpiring]);
    expect(kinds({ account, pointsOn: false })).toEqual([]);
    expect(
      kinds({ account, today: LocalDate.addDays(FIXTURE_TODAY, -1) }),
    ).toEqual([]);
  });

  it('leaves a healthy rhythm to its card and speaks when it is about to end', () => {
    const [streak] = GEORGI.account.streaks;
    if (!streak) throw new Error('Georgi keeps a rhythm');
    const until = LocalDate.addDays(FIXTURE_TODAY, 3);
    const ending = {
      ...quiet.account,
      streaks: [
        {
          ...streak,
          streakPhase: StreakPhase.InGrace,
          phaseGraceUntil: until,
        } as typeof streak,
      ],
    };
    expect(
      kinds({ account: { ...GEORGI.account, lifetimeEarned: 0 } }),
    ).toEqual([]);
    expect(
      CompanionCueSystem.cues({ ...quiet, account: ending }),
    ).toMatchObject([
      {
        companionCueKind: CompanionCueKind.RhythmEnding,
        cueLocalDate: until,
      },
    ]);
    // Without the published rule there is no telling that it still counts.
    expect(kinds({ account: ending, rhythms: [] })).toEqual([]);
  });

  it('offers what the points already buy before what they nearly do', () => {
    const goal = { reward: REWARD, short: 42, progress: 0.9 };
    expect(kinds({ rewards: { offers: [], goal } })).toEqual([
      CompanionCueKind.RewardNear,
    ]);
    expect(kinds({ rewards: { offers: [{ reward: REWARD }], goal } })).toEqual([
      CompanionCueKind.RewardReady,
    ]);
  });

  it('mentions a medal past half way, and orders every cue by what is at stake', () => {
    const nearest = LoyaltyCatalogSystem.nearestAchievements(
      LoyaltyCatalogSystem.clientAchievements(
        CATALOG,
        GEORGI.badgeProgress,
        FIXTURE_TODAY,
      ),
      3,
    );
    expect(nearest).toHaveLength(3);
    expect(nearest[0]?.canMove).toBe(true);
    const input = {
      grants: [held('cut', 1)],
      rewards: { offers: [{ reward: REWARD }], goal: null },
      nearest,
      pointsPerVisit: Points.of(25),
    };
    expect(kinds(input)).toEqual([
      CompanionCueKind.CouponExpiring,
      CompanionCueKind.RewardReady,
      CompanionCueKind.MedalNear,
      CompanionCueKind.VisitPays,
    ]);
    expect(kinds(input)).toEqual(kinds(input));
    expect(kinds({ nearest: nearest.slice(0, 0) })).toEqual([]);
  });
});
