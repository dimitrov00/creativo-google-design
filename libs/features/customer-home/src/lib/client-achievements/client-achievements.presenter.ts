import { Metric, MetricRef } from '@creativo/domains/analytics/components';
import { LocalizedText } from '@creativo/domains/catalog/components';
import type {
  LocalDate,
  Locale,
} from '@creativo/domains/foundation/primitives';
import {
  type AwardSummary,
  BadgeEmblem,
  BadgeSubject,
  LadderRung,
  MedalDetailState,
  MedalProgressCard,
  MedalRingState,
  PerkId,
  SeasonPhase,
} from '@creativo/domains/loyalty/components';
import { AwardKind } from '@creativo/domains/loyalty/primitives';
import {
  BadgeSystem,
  type ClientAchievement,
} from '@creativo/domains/loyalty/systems';
import type { UiIconName } from '@creativo/ui/foundations';
import {
  formatCount,
  formatWallClock,
} from '@creativo/ui/foundations/formatting';
import type { UiMedalState } from '@creativo/ui/loyalty';
import type {
  ClientAchievementDetailVm,
  ClientMedalVm,
} from './client-achievements.vm';

const EMBLEM_ICONS: Readonly<Record<BadgeEmblem, UiIconName>> = {
  [BadgeEmblem.Visits]: 'loyalty.badge.visits',
  [BadgeEmblem.Streak]: 'loyalty.badge.streak',
  [BadgeEmblem.Referral]: 'loyalty.badge.referral',
  [BadgeEmblem.SelfService]: 'loyalty.badge.selfService',
  [BadgeEmblem.Birthday]: 'loyalty.badge.birthday',
  [BadgeEmblem.Welcome]: 'loyalty.badge.welcome',
  [BadgeEmblem.Service]: 'loyalty.badge.service',
  [BadgeEmblem.Barber]: 'loyalty.badge.barber',
  [BadgeEmblem.Shop]: 'loyalty.badge.shop',
  [BadgeEmblem.Anniversary]: 'loyalty.badge.anniversary',
  [BadgeEmblem.EarlyBird]: 'loyalty.badge.earlyBird',
  [BadgeEmblem.Weekend]: 'loyalty.badge.weekend',
  [BadgeEmblem.OnTime]: 'loyalty.badge.onTime',
  [BadgeEmblem.Waitlist]: 'loyalty.badge.waitlist',
  [BadgeEmblem.Profile]: 'loyalty.badge.profile',
  [BadgeEmblem.Party]: 'loyalty.badge.party',
  [BadgeEmblem.Explorer]: 'loyalty.badge.explorer',
  [BadgeEmblem.YearRound]: 'loyalty.badge.yearRound',
  [BadgeEmblem.Comeback]: 'loyalty.badge.comeback',
  [BadgeEmblem.Event]: 'loyalty.badge.event',
  [BadgeEmblem.Summer]: 'loyalty.badge.summer',
  [BadgeEmblem.Autumn]: 'loyalty.badge.autumn',
  [BadgeEmblem.Vacation]: 'loyalty.badge.vacation',
  [BadgeEmblem.Sailing]: 'loyalty.badge.sailing',
  [BadgeEmblem.Icecream]: 'loyalty.badge.icecream',
  [BadgeEmblem.Umbrella]: 'loyalty.badge.umbrella',
  [BadgeEmblem.Fog]: 'loyalty.badge.fog',
  [BadgeEmblem.Handshake]: 'loyalty.badge.handshake',
  [BadgeEmblem.Grooming]: 'loyalty.badge.grooming',
  [BadgeEmblem.BeardOil]: 'loyalty.badge.beardOil',
  [BadgeEmblem.Spa]: 'loyalty.badge.spa',
};

const RING_STATE_MAP: Readonly<Record<MedalRingState, UiMedalState>> = {
  [MedalRingState.NotStarted]: 'notStarted',
  [MedalRingState.InProgress]: 'inProgress',
  [MedalRingState.Earned]: 'earned',
  [MedalRingState.Complete]: 'complete',
};

const ROMAN_LEVELS: readonly string[] = ['', 'I', 'II', 'III', 'IV', 'V'];

function romanLevel(level: number): string {
  return ROMAN_LEVELS.at(level) ?? String(level);
}

type Translate = (key: string, values?: Record<string, string>) => string;

/** The medal's barber slot shows a single letter until a public photo is ready. */
export function barberMonogram(
  name: LocalizedText,
  lang: Locale,
): string | null {
  const letter = /\p{L}/u.exec(LocalizedText.pick(name, lang))?.[0];
  return letter?.toLocaleUpperCase(lang) ?? null;
}

const PERKS: Readonly<Record<PerkId, string>> = {
  [PerkId.PriorityWaitlist]: 'priority',
  [PerkId.BookFurtherAhead]: 'advance',
  [PerkId.FreeReschedule]: 'reschedule',
};

function awardLabel(award: AwardSummary, lang: Locale, t: Translate): string {
  switch (award.awardKind) {
    case AwardKind.Points:
      return t(award.awardPoints === 1 ? 'point' : 'points', {
        count: formatCount(award.awardPoints, lang),
      });
    case AwardKind.Coupon:
      return t('coupon', {
        name: LocalizedText.pick(award.awardCouponTitle, lang),
      });
    case AwardKind.Freeze:
      return t(award.awardFreezeCount === 1 ? 'protection' : 'protections', {
        count: formatCount(award.awardFreezeCount, lang),
      });
    case AwardKind.Perk: {
      const label = t(PERKS[award.awardPerkId]);
      return award.awardPerkForDays === null
        ? label
        : t(award.awardPerkForDays === 1 ? 'dayPerk' : 'daysPerk', {
            name: label,
            count: formatCount(award.awardPerkForDays, lang),
          });
    }
  }
}

function day(date: LocalDate, lang: Locale): string {
  return formatWallClock(date, null, lang, { dateStyle: 'medium' });
}

/** The grid stays light. Only a selected medal needs dates, rules and rewards. */
export function clientMedalVm(
  entry: ClientAchievement,
  lang: Locale,
  t: Translate,
): ClientMedalVm {
  const { series, standing, archived } = entry;
  const title = LocalizedText.pick(series.title, lang);
  const level = BadgeSystem.isSingleLevel(series)
    ? null
    : romanLevel(standing.highestLevel) || null;
  const target = BadgeSystem.toNext(standing, archived);
  const caption =
    target === null
      ? null
      : `${formatCount(target.value, lang)}/${formatCount(target.target, lang)}`;
  const state = RING_STATE_MAP[BadgeSystem.ringState(standing, false)];
  const figureLabel = [
    t(state === 'earned' ? 'earnedMedal' : state),
    level ? t('level', { level }) : null,
  ]
    .filter(Boolean)
    .join(', ');
  return {
    id: series.id,
    title,
    caption,
    state,
    level,
    icon: EMBLEM_ICONS[series.emblem],
    barberId:
      series.badgeSubject === BadgeSubject.Barber
        ? series.subjectBarberId
        : null,
    value: archived ? null : BadgeSystem.ringFraction(series, standing),
    figureLabel: `, ${figureLabel}`,
    label: [title, caption, figureLabel].filter(Boolean).join(', '),
  };
}

function statusLine(
  entry: ClientAchievement,
  lang: Locale,
  t: Translate,
): string {
  const { series, standing, progress, seasonPhase } = entry;
  const state = BadgeSystem.detailState(
    series,
    standing,
    progress,
    seasonPhase === SeasonPhase.Ended,
    BadgeSystem.isRetired(series),
  );
  const date = state.day === null ? '' : day(state.day, lang);
  if (seasonPhase === SeasonPhase.Announced && !entry.archived)
    return t('upcoming');
  switch (state.medalDetailState) {
    case MedalDetailState.Retired:
      return t('retired');
    case MedalDetailState.Repeated:
      return t('repeated', { count: formatCount(state.count, lang), date });
    case MedalDetailState.SeasonEnded:
      return t('ended');
    case MedalDetailState.OneOffEarned:
      return t('earnedOn', { date });
    case MedalDetailState.OneOffNotYet:
    case MedalDetailState.NotStarted:
      return t('notStarted');
    case MedalDetailState.UnderWay:
      return t('inProgress');
    case MedalDetailState.Complete:
      return t('complete');
    case MedalDetailState.CompleteSince:
      return t('completedOn', { date });
    case MedalDetailState.LevelSince:
      return t('earnedLevel', { level: romanLevel(state.level), date });
  }
}

function qualificationNote(
  entry: ClientAchievement,
  t: Translate,
): string | null {
  const { series } = entry;
  if (entry.archived) return null;
  switch (series.metric) {
    case Metric.PointsLifetime:
      return t('earnedPoints');
    case Metric.VisitsOnTime:
      return t('onTime');
    case Metric.ReferralsCompleted:
      return t('referrals');
    case null:
      if (!BadgeSystem.isOneOff(series)) return t('rhythmRule');
      return series.repeatable ? t('annual') : null;
    default:
      return MetricRef.countsVisits(series.metric)
        ? t('completedVisits')
        : null;
  }
}

/** Word the published rules, never infer eligibility from the artwork. */
export function clientMedalDetailVm(
  entry: ClientAchievement,
  lang: Locale,
  t: Translate,
): ClientAchievementDetailVm {
  const { series, standing, progress, canMove, season, archived } = entry;
  const card = BadgeSystem.progressCard(
    series,
    standing,
    progress,
    canMove,
    null,
    false,
  );
  const single = BadgeSystem.isSingleLevel(series);
  const nextLevel = romanLevel(BadgeSystem.nextLevelNumber(standing));
  const calendar = MetricRef.isCalendarDriven(series);
  const requirement = calendar
    ? t('tenure')
    : series.metric === null && !BadgeSystem.isOneOff(series)
      ? t('rhythm')
      : series.badgeSubject === BadgeSubject.Barber
        ? t('barberVisits')
        : LocalizedText.pick(series.requirement, lang);
  const window = season
    ? t('season', {
        name: LocalizedText.pick(season.title, lang),
        from: day(season.windowFrom, lang),
        until: day(season.windowUntil, lang),
      })
    : series.metricWindowDays !== null
      ? t(series.metricWindowDays === 1 ? 'dayWindow' : 'window', {
          count: formatCount(series.metricWindowDays, lang),
        })
      : null;
  const levels = BadgeSystem.ladder(
    series,
    standing,
    progress,
    canMove,
    archived,
  );
  const reward = (awards: readonly AwardSummary[]) =>
    awards.map((award) => awardLabel(award, lang, t)).join(' · ') || t('badge');
  return {
    medal: clientMedalVm(entry, lang, t),
    stateLine: statusLine(entry, lang, t),
    heading: t(archived ? 'pastRequirement' : 'requirement'),
    window,
    requirement,
    singleReward: single && levels[0] ? reward(levels[0].level.awards) : null,
    value:
      card.medalProgressCard === MedalProgressCard.OneOff
        ? null
        : formatCount(card.value, lang),
    unit:
      card.unitShown && card.target !== null
        ? t('of', { total: formatCount(card.target, lang) })
        : null,
    remaining:
      card.remaining === null
        ? null
        : t(single ? 'remaining' : 'toLevel', {
            count: formatCount(card.remaining, lang),
            level: nextLevel,
          }),
    note: qualificationNote(entry, t),
    levels: single
      ? []
      : levels.map(({ level, earned, ladderRung }) => ({
          name: t('level', { level: romanLevel(level.level) }),
          requirement:
            BadgeSystem.countsInVisits(series) && level.target !== null
              ? t(level.target === 1 ? 'visit' : 'visits', {
                  count: formatCount(level.target, lang),
                })
              : LocalizedText.pick(level.requirement, lang),
          awarded:
            earned === null
              ? null
              : t('earnedOn', { date: day(earned.earnedLocalDate, lang) }),
          reward: reward(level.awards),
          next: ladderRung === LadderRung.Next,
        })),
  };
}
