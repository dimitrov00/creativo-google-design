import {
  type EarnedDay,
  FamilyScopeFilter,
} from '@creativo/domains/customers/components';
import { LocalizedText } from '@creativo/domains/catalog/components';
import {
  SeasonPhase,
  SeasonTrackState,
} from '@creativo/domains/loyalty/components';
import type { BadgeSeries, Season } from '@creativo/domains/loyalty/entities';
import {
  BadgeSystem,
  LoyaltyCatalogSystem,
  SeasonSystem,
  type SeasonTrackOutlook,
} from '@creativo/domains/loyalty/systems';
import { StandingSystem } from '@creativo/domains/customers/systems';
import type { UiMark } from '@creativo/ui/status';
import {
  formatCount,
  formatDayLong,
  formatDayShort,
} from '@creativo/ui/foundations/formatting';
import {
  type AchievementsContext,
  completesWithThisVisit,
  familiesOf,
  familyCountsOf,
  localeOf,
  medalFigureName,
  progressList,
  seasonPhaseOf,
  standingOf,
} from './achievements-context.presenter';
import {
  type FacesBeside,
  NOTHING_BESIDE,
  faceOf,
  latestTiles,
  medalVm,
  shelfOrdered,
} from './achievements-medal.presenter';
import { dayRange, levelNumeral } from './client-card.format';
import type {
  AchievementsData,
  ArchiveRowVm,
  EventCardVm,
  GaugeVm,
  SeasonCardVm,
  SeasonTrackVm,
} from './client-pages.vm';

/**
 * How a season's track reads today (`SeasonSystem.trackOutlook`): the
 * season's own count where its progress holds one, its phase, and — the
 * visit in the chair counts, as the glance's cue says it does — whether
 * the visit on screen completes the track's next level. Nothing is written.
 */
export function trackOutlookOf(
  season: Season,
  track: BadgeSeries,
  data: AchievementsData,
  ctx: AchievementsContext,
): SeasonTrackOutlook {
  const progress = data.seasonProgress.get(season.id) ?? null;
  return SeasonSystem.trackOutlook(
    track,
    standingOf(track, data),
    progress?.trackValue ?? null,
    progress?.trackLevel ?? null,
    seasonPhaseOf(season, data),
    completesWithThisVisit(track, data, ctx),
  );
}

export function seasonTrack(
  season: Season,
  data: AchievementsData,
  ctx: AchievementsContext,
): SeasonTrackVm | null {
  const track =
    season.trackSeriesId === null
      ? null
      : LoyaltyCatalogSystem.series(data.catalog, season.trackSeriesId);
  if (track === null) return null;
  const words = ctx.words.achievements;
  const standing = standingOf(track, data);
  // An ended season can reach nothing more: its track is the levels it
  // reached, the last one current and none ringed next. The visit in the
  // chair counts in the steps too (wave D r5): the medal beside them wears
  // the pending face with its level «с това посещение», so the steps stand
  // where the visit takes them, the level it lands the current node — what
  // the track shows once the visit is saved.
  const outlook = trackOutlookOf(season, track, data, ctx);
  if (outlook.levels.length === 0) return null;
  const marks: readonly UiMark[] = outlook.levels.map((level) => ({
    value: level.target ?? level.level,
    label: null,
    short: levelNumeral(level.level),
  }));
  const nextLevel = levelNumeral(BadgeSystem.nextLevelNumber(standing));
  const sentence = trackSentence(outlook, nextLevel, ctx);
  const gauge: GaugeVm = {
    value: outlook.drawn,
    min: 0,
    max: outlook.max,
    marks,
    label: LocalizedText.pick(season.title, localeOf(ctx)),
    valueText:
      sentence ?? words.seasonEndedAt(levelNumeral(standing.highestLevel)),
  };
  const medal = medalVm(track, data, ctx, {
    titled: false,
    captioned: false,
    meter: false,
  });
  // The steps' current node prints the level (DV14), so the medal leading
  // them leaves its rim empty — the same numeral twice on one row (§3.0,
  // wave D r5). A finished track of earned levels prints no numeral (its
  // last node is checked, an ended season's always): there the rim is the
  // one place the level is drawn. The medal's sentence keeps the level.
  return {
    seasonId: season.id,
    medal: outlook.finished
      ? medal
      : {
          ...medal,
          level: null,
          figureName: medalFigureName({ ...medal, level: null }, ctx),
        },
    gauge,
    sentence,
  };
}

/** A track's one sentence by its state; an ended window's is none (its gauge says where it closed). */
function trackSentence(
  outlook: SeasonTrackOutlook,
  nextLevel: string,
  ctx: AchievementsContext,
): string | null {
  const words = ctx.words.achievements;
  switch (outlook.seasonTrackState) {
    case SeasonTrackState.Ended:
      return null;
    case SeasonTrackState.Complete:
      return words.complete;
    case SeasonTrackState.Pending:
      return words.nextWithThisVisit(nextLevel);
    case SeasonTrackState.ToNext:
      return words.seasonNext(outlook.remaining, nextLevel);
  }
}

/** AF — the season running today: its medal over its steps, its families under them. */
export function seasonCardVm(
  season: Season,
  data: AchievementsData,
  ctx: AchievementsContext,
): SeasonCardVm | null {
  const track = seasonTrack(season, data, ctx);
  if (track === null) return null;
  const words = ctx.words;
  const title = LocalizedText.pick(season.title, localeOf(ctx));
  const scope = FamilyScopeFilter.season(season.id);
  const counts = familyCountsOf(data, scope);
  const families = familiesOf(data, scope);
  const level = data.seasonProgress.get(season.id)?.trackLevel ?? 0;
  const until = words.achievements.eventUntil(
    formatDayLong(season.windowUntil, data.today, words.lang),
  );
  return {
    ...track,
    title,
    dates: dayRange(
      season.windowFrom,
      season.windowUntil,
      data.today,
      words.lang,
    ),
    // A preview in shelf order: the card draws as many as its line holds
    // and «+N» for the rest (the body's preview); the scope it opens has all.
    families: shelfOrdered(families, data).map((series) =>
      medalVm(series, data, ctx, {
        titled: false,
        captioned: false,
        meter: false,
      }),
    ),
    familiesCaption: words.achievements.seasonFamilies(
      counts.earned,
      counts.total,
    ),
    accessibleName:
      level > 0
        ? `${words.achievements.seasonFact(title, levelNumeral(level))}, ${until}`
        : `${title}, ${until}`,
  };
}

/** What the season card (AF) draws, for «Последни» to keep clear of (`latestTiles`). */
function facesBesideCard(card: SeasonCardVm | null): FacesBeside {
  return card === null
    ? NOTHING_BESIDE
    : {
        medals: new Set([faceOf(card.medal)]),
        previews: new Set(card.families.map(faceOf)),
      };
}

/**
 * The newest earned level AS «Последни» DRAWS IT (wave D r6): the family
 * on the face of its first item — the newest day, beside the running
 * season's card, the r5 clash rank — and that family's level on the day.
 * The glance strip's newest slot reads it, so the strip and the rail one
 * push away draw the newest day as one medal: Мартин's 21.08 is «Всеки
 * летен месец» I on both, never «Лято 2026» III on the glance. `null`
 * before the first earned level.
 */
export function newestFaceLevel(
  data: AchievementsData,
  ctx: AchievementsContext,
): EarnedDay.Level | null {
  const day = StandingSystem.recentLevelsByDay(progressList(data), 1)[0];
  if (day === undefined) return null;
  const season = LoyaltyCatalogSystem.windowsOn(
    data.catalog,
    data.today,
  ).season;
  const card = season === null ? null : seasonCardVm(season, data, ctx);
  const lead = latestTiles(data, ctx, facesBesideCard(card))[0];
  return (
    day.levels.find((level) => level.badgeSeriesId === lead?.medal.familyId) ??
    day.levels[0] ??
    null
  );
}

/** AG — an open event, or an announced one (never hidden, never counted yet). */
export function eventCardVm(
  season: Season,
  data: AchievementsData,
  ctx: AchievementsContext,
): EventCardVm {
  const words = ctx.words;
  const title = LocalizedText.pick(season.title, localeOf(ctx));
  const scope = FamilyScopeFilter.season(season.id);
  const announced = seasonPhaseOf(season, data) === SeasonPhase.Announced;
  const counts = familyCountsOf(data, scope);
  const count = announced
    ? null
    : words.achievements.familyCount(counts.earned, counts.total);
  const when = announced
    ? words.achievements.eventAnnounced(
        formatDayShort(season.windowFrom, data.today, words.lang),
      )
    : words.achievements.eventUntil(
        formatDayShort(season.windowUntil, data.today, words.lang),
      );
  const spoken = announced
    ? words.achievements.eventAnnounced(
        formatDayLong(season.windowFrom, data.today, words.lang),
      )
    : words.achievements.eventUntil(
        formatDayLong(season.windowUntil, data.today, words.lang),
      );
  return {
    seasonId: season.id,
    title,
    when,
    // A preview in shelf order, as the season card's.
    medals: shelfOrdered(familiesOf(data, scope), data).map((series) =>
      medalVm(series, data, ctx, {
        titled: false,
        captioned: false,
        meter: false,
      }),
    ),
    count,
    accessibleName: [title, count, spoken]
      .filter((part): part is string => part !== null)
      .join(', '),
  };
}

/** The ended seasons and events the client took part in, newest first (`LoyaltyCatalogSystem.archivedFor`). */
export function archivedSeasons(data: AchievementsData): readonly Season[] {
  return LoyaltyCatalogSystem.archivedFor(
    data.catalog,
    data.today,
    new Set(data.progress.keys()),
    new Set(data.seasonProgress.keys()),
  );
}

export function archiveRowOf(
  data: AchievementsData,
  ctx: AchievementsContext,
): ArchiveRowVm | null {
  const count = archivedSeasons(data).length;
  if (count === 0) return null;
  const text = formatCount(count, ctx.words.lang);
  return {
    count: text,
    accessibleName: `${ctx.words.achievements.archive}, ${text}`,
  };
}
