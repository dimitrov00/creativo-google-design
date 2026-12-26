import {
  StreakPeriodMark,
  StreakPhase,
  type StreakState,
} from '@creativo/domains/loyalty/components';
import type { LocalDate } from '@creativo/domains/foundation/primitives';
import type { UiStreakMark, UiStreakPeriod } from '@creativo/ui/loyalty';
import { formatWallClock } from '@creativo/ui/foundations/formatting';
import type { ClientRhythmVm, ClientRhythmWords } from './client-rhythm.vm';

const MARK_MAP: Readonly<Record<StreakPeriodMark, UiStreakMark>> = {
  [StreakPeriodMark.Kept]: 'kept',
  [StreakPeriodMark.Protected]: 'protected',
  [StreakPeriodMark.Repaired]: 'repaired',
  [StreakPeriodMark.Missed]: 'missed',
};

const MAX_HOME_PERIODS = 6;

function shortDay(day: LocalDate, locale: string): string {
  return formatWallClock(day, null, locale, {
    day: 'numeric',
    month: '2-digit',
  });
}

function replaceParam(template: string, key: string, value: string): string {
  return template.replace(`{{${key}}}`, value);
}

/**
 * Pure presenter wording a client's active rhythm streak for Client Home
 * and the Client Loyalty view (Law 10).
 */
export function clientRhythmVm(
  streak: StreakState,
  locale: string,
  words: ClientRhythmWords,
): ClientRhythmVm {
  const unit = streak.current === 1 ? words.unitOne : words.unitMany;
  const closed = streak.periods.slice(-(MAX_HOME_PERIODS - 1));
  const periods: UiStreakPeriod[] = closed.map((fact, idx) => {
    const caption = shortDay(fact.on, locale);
    const mark = MARK_MAP[fact.streakPeriodMark];
    const word =
      mark === 'missed'
        ? words.periodMissed
        : mark === 'protected'
          ? words.periodProtected
          : words.periodKept;
    return {
      id: `${fact.on}-${idx}`,
      mark,
      caption,
      description: `${caption}: ${word}`,
    };
  });

  const frozen = streak.streakPhase === StreakPhase.Frozen;
  if (streak.streakPhase !== StreakPhase.Broken) {
    const dueLabel =
      streak.dueBy !== null ? shortDay(streak.dueBy, locale) : words.openLabel;
    periods.push({
      id: 'current',
      mark: 'current',
      caption: dueLabel,
      description:
        streak.dueBy !== null
          ? replaceParam(words.periodOpen, 'date', dueLabel)
          : words.openLabel,
    });
  }

  let stateLine = words.active;
  if (streak.streakPhase === StreakPhase.Frozen) {
    stateLine = words.frozen;
  } else if (streak.streakPhase === StreakPhase.Broken) {
    stateLine = words.broken;
  } else if (streak.dueBy !== null) {
    stateLine = replaceParam(
      words.dueBy,
      'date',
      shortDay(streak.dueBy, locale),
    );
  }

  const bestLabel =
    streak.best > streak.current && streak.best > 0
      ? replaceParam(words.best, 'best', String(streak.best))
      : null;

  return {
    count: streak.current,
    unit,
    bestLabel,
    stateLine,
    trackName: `${words.title}: ${streak.current} ${unit}`,
    frozen,
    periods,
  };
}
