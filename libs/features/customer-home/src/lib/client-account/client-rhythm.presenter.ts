import {
  FreezeReason,
  StreakIntervalSource,
  StreakOutlook,
  StreakPeriodMark,
  StreakPhase,
  StreakQualifier,
  StreakState,
  StreakTrackMarkKind,
} from '@creativo/domains/loyalty/components';
import type { StreakDefinition } from '@creativo/domains/loyalty/entities';
import {
  StreakRuleSystem,
  StreakSystem,
} from '@creativo/domains/loyalty/systems';
import { LocalizedText } from '@creativo/domains/catalog/components';
import type {
  LocalDate,
  Locale,
  ServiceCategoryId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { localeFor } from '@creativo/infrastructure/i18n';
import {
  formatCount,
  formatWallClock,
} from '@creativo/ui/foundations/formatting';
import type { UiStreakMark, UiStreakPeriod } from '@creativo/ui/loyalty';
import { clientRhythmMark } from './client-rhythm-mark.presenter';
import type { ClientRhythmVm, ClientRhythmWords } from './client-rhythm.vm';

const MARK_KEY = {
  [StreakPeriodMark.Kept]: 'periodKept',
  [StreakPeriodMark.Protected]: 'periodProtected',
  [StreakPeriodMark.Repaired]: 'periodRepaired',
  [StreakPeriodMark.Missed]: 'periodMissed',
} as const;

const TRACK_MARK = {
  [StreakTrackMarkKind.Kept]: 'kept',
  [StreakTrackMarkKind.Protected]: 'protected',
  [StreakTrackMarkKind.Repaired]: 'repaired',
  [StreakTrackMarkKind.Missed]: 'missed',
  [StreakTrackMarkKind.Current]: 'current',
} as const satisfies Record<StreakTrackMarkKind, UiStreakMark>;

const MAX_MARKS = 6;

interface RhythmContext {
  readonly head?: StreakDefinition;
  readonly today?: LocalDate | null;
}

/** Only show an exhaustive list. An unavailable name never becomes a raw id. */
export function rhythmSelection<Id extends ServiceId | ServiceCategoryId>(
  ids: readonly Id[],
  entries: readonly { readonly id: Id; readonly name: LocalizedText }[],
  lang: Locale,
): string | null {
  const names = new Map(entries.map(({ id, name }) => [id, name]));
  const labels: string[] = [];
  for (const id of ids) {
    const name = names.get(id);
    if (!name) return null;
    labels.push(LocalizedText.pick(name, lang));
  }
  return new Intl.ListFormat(lang, { type: 'disjunction' }).format(labels);
}

/** The visits' captions share one grain: the month while each has its own,
 * the day once two share one. The open period names no day here, because the
 * sentence under the track does. */
function rhythmTrack(
  streak: StreakState,
  today: LocalDate | null,
  lang: Locale,
  { say, month }: ClientRhythmWords,
  stateLine: string,
): readonly UiStreakPeriod[] {
  if (!today) return [];
  const { marks, byMonth } = StreakSystem.track(streak, {
    today,
    inChairToday: false,
    paused: false,
    limit: MAX_MARKS,
  });
  return marks.map((mark, index) => ({
    id: mark.open ? 'open' : `${mark.on}-${index}`,
    mark: TRACK_MARK[mark.streakTrackMarkKind],
    caption:
      mark.visitDay === null
        ? ''
        : byMonth
          ? month(Number(mark.visitDay.slice(5, 7)))
          : formatWallClock(mark.visitDay, null, lang, {
              day: 'numeric',
              month: 'numeric',
            }),
    description:
      mark.open || mark.streakTrackMarkKind === StreakTrackMarkKind.Current
        ? stateLine
        : `${say(MARK_KEY[mark.streakTrackMarkKind])} · ${formatWallClock(
            mark.on,
            null,
            lang,
            { dateStyle: 'medium' },
          )}`,
  }));
}

/** Never offer a repair unless the shop day confirms that it is still possible.
 * A booking on hold and an extension have their own dates, distinct from dueBy. */
function nextVisit(
  streak: StreakState,
  today: LocalDate | null,
  say: ClientRhythmWords['say'],
  date: (day: LocalDate) => string,
): string {
  if (streak.streakPhase === StreakPhase.Frozen) {
    const paused =
      streak.phaseFreezeReason === FreezeReason.Pause ||
      streak.phaseFreezeReason === FreezeReason.ClientPause;
    return say(paused ? 'frozen' : 'protected', {
      date: date(streak.phaseFrozenUntil),
    });
  }
  if (streak.streakPhase === StreakPhase.Broken) {
    const outlook =
      today &&
      StreakSystem.outlook(streak, {
        today,
        inChairDue: null,
        paused: false,
        lastQualifiedOn: null,
      });
    return outlook?.streakOutlook === StreakOutlook.BrokenRepairable &&
      outlook.day
      ? say('restore', { date: date(outlook.day) })
      : say('broken');
  }
  if (streak.heldOn) return say('held', { date: date(streak.heldOn) });
  if (streak.streakPhase === StreakPhase.InGrace)
    return say('graceUntil', { date: date(streak.phaseGraceUntil) });
  return streak.dueBy
    ? say('dueBy', { date: date(streak.dueBy) })
    : say('active');
}

/**
 * The open period keeps the terms that started it, even after a rule change.
 * Never substitute the shop defaults when the catalogue cannot be verified.
 */
export function clientRhythmVm(
  streak: StreakState,
  locale: string,
  words: ClientRhythmWords,
  { head, today = null }: RhythmContext = {},
): ClientRhythmVm {
  const { say, days } = words;
  const lang = localeFor(locale);
  const date = (day: LocalDate) =>
    formatWallClock(day, null, lang, { day: 'numeric', month: 'long' });
  const rule =
    head === undefined
      ? null
      : today
        ? StreakRuleSystem.inForceOn(head, today)
        : StreakRuleSystem.scheduled(head) === null
          ? StreakRuleSystem.current(head)
          : null;
  const summary = rule && StreakRuleSystem.summary(rule);
  const inactive = summary?.enabled === false;
  const mark = clientRhythmMark(streak, lang, words, inactive);
  const stateLine = inactive ? say('off') : nextVisit(streak, today, say, date);
  const best = StreakSystem.record(streak);
  // The headline already shows the next deadline. History only contains recorded events.
  const periods = streak.periods.slice(-MAX_MARKS).map((fact, i) => ({
    id: `${fact.on}-${i}`,
    date: formatWallClock(fact.on, null, lang, { dateStyle: 'medium' }),
    outcome: say(MARK_KEY[fact.streakPeriodMark]),
  }));

  const detail: { title: string; text: string }[] = [];
  const qualifier = summary?.enabled ? summary.qualifier : null;
  if (!inactive) {
    const terms = StreakState.periodTerms(streak);
    const interval =
      terms?.intervalDays ??
      (summary &&
        StreakRuleSystem.statedInterval(summary.interval, null).intervalDays);
    const grace = terms?.graceDays ?? summary?.graceDays;
    const timing =
      interval === null
        ? say('timingUnknown')
        : say(
            terms?.source === StreakIntervalSource.Personal
              ? 'personal'
              : 'interval',
            {
              days: days(interval, lang),
            },
          );
    detail.push({
      title: say('timingTitle'),
      text: grace
        ? `${timing} ${say('grace', { days: days(grace, lang) })}`
        : timing,
    });
    const whatCounts = !qualifier
      ? say('checkService')
      : say(
          qualifier.streakQualifier === StreakQualifier.AnyVisit
            ? 'all'
            : 'selected',
        );
    detail.push({
      title: say('countsTitle'),
      text: rule?.minGapDays
        ? `${whatCounts} ${say('gap', { days: days(rule.minGapDays, lang) })}`
        : whatCounts,
    });
    if (summary?.hold) {
      detail.push({
        title: say('holdTitle'),
        text: say(grace ? 'hold' : 'holdWithoutGrace', {
          days: days(summary.hold.maxDaysPastDue, lang),
        }),
      });
    }
    if (summary?.protections) {
      const { maxBanked, earnEvery } = summary.protections;
      detail.push({
        title: say('protectionsTitle', {
          held: streak.freezesBanked,
          max: maxBanked,
        }),
        text: say(earnEvery === 1 ? 'protectEach' : 'protections', {
          count: earnEvery,
        }),
      });
    }
    if (summary) {
      const recovery =
        rule && summary.repair
          ? say(rule.repairPerYear === 1 ? 'repairOnce' : 'repair', {
              days: days(summary.repair.windowDays, lang),
              count: rule.repairPerYear,
            })
          : say(summary.holdsCount ? 'holdCount' : 'restart');
      detail.push({
        title: say('breakTitle'),
        text: summary.shopExcuses ? `${recovery} ${say('excused')}` : recovery,
      });
    }
  }

  return {
    ...mark,
    bestLabel:
      best === null ? null : say('best', { best: formatCount(best, lang) }),
    stateLine,
    since: streak.runStartedOn
      ? say('since', {
          figure: mark.figure,
          unit: mark.unit,
          date: formatWallClock(streak.runStartedOn, null, lang, {
            dateStyle: 'medium',
          }),
        })
      : null,
    track: inactive ? [] : rhythmTrack(streak, today, lang, words, stateLine),
    periods,
    qualifier,
    detail,
  };
}
