import {
  BadgeEmblem,
  MedalMeter,
  MedalRingState,
  MedalState,
} from '@creativo/domains/loyalty/components';
import { LocalizedText } from '@creativo/domains/catalog/components';
import type {
  BadgeProgress,
  BadgeSeries,
} from '@creativo/domains/loyalty/entities';
import type { Locale } from '@creativo/domains/foundation/primitives';
import { BadgeSystem } from '@creativo/domains/loyalty/systems';
import type { UiIconName } from '@creativo/ui/foundations';
import type { UiMedalState } from '@creativo/ui/loyalty';
import type {
  ClientAchievementsVm,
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
  return ROMAN_LEVELS[level] ?? String(level);
}

/**
 * Pure presenter wording a client's earned and in-progress achievements
 * from `BadgeSystem` standings (Law 10).
 */
export function clientAchievementsVm(input: {
  readonly series: readonly BadgeSeries[];
  readonly progress: readonly BadgeProgress[];
  readonly lang: Locale;
}): ClientAchievementsVm {
  const { series, progress, lang } = input;
  const byId = new Map(progress.map((entry) => [entry.id, entry]));
  const earned: ClientMedalVm[] = [];
  const inProgress: ClientMedalVm[] = [];

  const ordered = [...series]
    .filter((item) => item.retiredAtUtcMs === null || byId.has(item.id))
    .sort((a, b) => a.order - b.order);

  for (const item of ordered) {
    const entry = byId.get(item.id) ?? null;
    const standing = BadgeSystem.standing(item, entry);
    const toNext = BadgeSystem.toNext(standing, false);
    const meter = BadgeSystem.meterOf(standing, toNext, false);
    const ring = BadgeSystem.ringState(standing, false);
    const title = LocalizedText.pick(item.title, lang);
    const single = BadgeSystem.isSingleLevel(item);
    const level =
      !single && standing.highestLevel > 0
        ? romanLevel(standing.highestLevel)
        : null;
    const caption = toNext !== null ? `${toNext.value}/${toNext.target}` : null;
    const label = caption !== null ? `${title}, ${caption}` : title;

    const medal: ClientMedalVm = {
      id: item.id,
      title,
      caption,
      state: RING_STATE_MAP[ring],
      level,
      icon: EMBLEM_ICONS[item.emblem],
      value: meter.medalMeter === MedalMeter.Fraction ? meter.fraction : null,
      label,
    };

    if (standing.medalState === MedalState.Earned) {
      earned.push(medal);
    } else {
      inProgress.push(medal);
    }
  }

  return { earned, inProgress };
}
