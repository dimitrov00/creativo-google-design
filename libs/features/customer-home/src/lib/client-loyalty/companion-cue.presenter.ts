import { LocalizedText } from '@creativo/domains/catalog/components';
import type {
  CouponId,
  LocalDate,
  Locale,
  TimeZone,
} from '@creativo/domains/foundation/primitives';
import {
  CompanionCueKind,
  type CompanionCue,
} from '@creativo/domains/loyalty/components';
import { pluralForm } from '@creativo/infrastructure/i18n';
import {
  formatCount,
  formatInstant,
  formatWallClock,
} from '@creativo/ui/foundations/formatting';
import type { CompanionLineVm } from './client-loyalty.vm';

type Say = (key: string, params?: Readonly<Record<string, string>>) => string;

export interface CompanionCueWords {
  readonly lang: Locale;
  readonly zone: TimeZone;
  /** A key of `account.loyalty.cue`. */
  readonly say: Say;
  /** The coupon's name, or the plain word for one whose name did not load. */
  readonly couponName: (id: CouponId) => string;
}

const LONG_DAY = { day: 'numeric', month: 'long' } as const;

/** One cue, one sentence. Only a reward on the way carries a meter. */
export function companionLine(
  cue: CompanionCue,
  { lang, zone, say, couponName }: CompanionCueWords,
): CompanionLineVm {
  const day = (date: LocalDate) => formatWallClock(date, null, lang, LONG_DAY);
  const line = (text: string, meter: number | null = null) => ({
    id: cue.companionCueKind,
    text,
    meter,
  });
  switch (cue.companionCueKind) {
    case CompanionCueKind.CouponExpiring:
      return line(
        say('couponExpiring', {
          title: couponName(cue.cueCouponId),
          date: formatInstant(cue.cueExpiresAtUtcMs, zone, lang, {
            ...LONG_DAY,
            hour: 'numeric',
            minute: '2-digit',
          }),
        }),
      );
    case CompanionCueKind.PointsExpiring:
      return line(
        say('pointsExpiring', {
          count: formatCount(cue.cuePoints, lang),
          date: day(cue.cueLocalDate),
        }),
      );
    case CompanionCueKind.RhythmEnding:
      return line(say('rhythmEnding', { date: day(cue.cueLocalDate) }));
    case CompanionCueKind.RhythmRestorable:
      return line(say('rhythmRestorable', { date: day(cue.cueLocalDate) }));
    case CompanionCueKind.RewardReady:
      return line(
        say('rewardReady', {
          title: LocalizedText.pick(cue.cueRewardName, lang),
        }),
      );
    case CompanionCueKind.RewardNear:
      return line(
        say('rewardNear', {
          count: formatCount(cue.cueShort, lang),
          title: LocalizedText.pick(cue.cueRewardName, lang),
        }),
        cue.cueProgress,
      );
    case CompanionCueKind.MedalNear: {
      const key = !cue.cueInVisits
        ? 'medal'
        : pluralForm(cue.cueRemaining, lang) === 'one'
          ? 'medalVisitOne'
          : 'medalVisits';
      return line(
        say(key, {
          count: formatCount(cue.cueRemaining, lang),
          title: LocalizedText.pick(cue.cueSeriesTitle, lang),
        }),
      );
    }
    case CompanionCueKind.VisitPays:
      return line(
        say('visitPays', { count: formatCount(cue.cuePoints, lang) }),
      );
    case CompanionCueKind.EarnedTotal:
      return line(
        say('earnedTotal', { count: formatCount(cue.cuePoints, lang) }),
      );
  }
}
