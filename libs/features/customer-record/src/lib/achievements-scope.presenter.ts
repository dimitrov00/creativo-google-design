import {
  type BadgeCategoryKind,
  BadgeSubject,
  SeasonKind,
  SeasonPhase,
} from '@creativo/domains/loyalty/components';
import { FamilyScopeFilter } from '@creativo/domains/customers/components';
import { LocalizedText } from '@creativo/domains/catalog/components';
import { ScopeSection } from '@creativo/domains/team/components';
import type { BadgeSeries, Season } from '@creativo/domains/loyalty/entities';
import {
  type BadgeCategoryId,
  type ServiceCategoryId,
  type ServiceId,
  defect,
} from '@creativo/domains/foundation/primitives';
import {
  LoyaltyCatalogSystem,
  SeasonSystem,
} from '@creativo/domains/loyalty/systems';
import { StandingSystem } from '@creativo/domains/customers/systems';
import { localeFor } from '@creativo/infrastructure/i18n';
import type { UiIconName } from '@creativo/ui/foundations';
import { formatDayShort } from '@creativo/ui/foundations/formatting';
import {
  type AchievementsContext,
  BADGE_CATEGORY_ICONS,
  BADGE_EMBLEM_ICONS,
  MEDAL_STATES,
  RAIL_LIMIT,
  familiesOf,
  familyCountsOf,
  familyScopeOf,
  localeOf,
  medalFigureName,
  progressList,
  seasonPhaseOf,
} from './achievements-context.presenter';
import {
  familyTile,
  medalVm,
  shelfOrdered,
} from './achievements-medal.presenter';
import { archivedSeasons, seasonTrack } from './achievements-seasons.presenter';
import { AchievementScope } from './client-card.contracts';
import { dayRange } from './client-card.format';
import type { ClientCardWords } from './client-card.words';
import type {
  AchievementTileVm,
  AchievementsData,
  DetailRelatedVm,
  ScopePageVm,
  ScopeSectionVm,
} from './client-pages.vm';

/** The scope's title — the page's `h2` and the bar's compact title; `null` for a scope the catalogue lacks. */
export function scopeTitleOf(
  data: AchievementsData,
  scope: AchievementScope,
  words: ClientCardWords,
): string | null {
  const locale = localeFor(words.lang);
  switch (scope.achievementScope) {
    case AchievementScope.Category: {
      const category = LoyaltyCatalogSystem.category(
        data.catalog,
        scope.categoryId,
      );
      return category === null
        ? null
        : LocalizedText.pick(category.title, locale);
    }
    case AchievementScope.Season: {
      const season = LoyaltyCatalogSystem.season(data.catalog, scope.seasonId);
      return season === null ? null : LocalizedText.pick(season.title, locale);
    }
    case AchievementScope.Archive:
      return words.achievements.archive;
    case AchievementScope.Day:
      return words.achievements.dayTitle(
        formatDayShort(scope.day, data.today, words.lang),
      );
  }
}

function sectionOf(
  key: string,
  title: string | null,
  families: readonly BadgeSeries[],
  data: AchievementsData,
  ctx: AchievementsContext,
  counted: boolean,
): ScopeSectionVm {
  // Earned, the filled discs under it: «Общи · 1 от 1» over a hollow ring
  // read as earned (wave D r6).
  const earned = StandingSystem.earnedAmong(families, progressList(data));
  return {
    key,
    title,
    detail: counted
      ? ctx.words.achievements.familyCount(earned, families.length)
      : null,
    tiles: shelfOrdered(families, data).map((series) =>
      familyTile(series, data, ctx),
    ),
  };
}

/**
 * A category's sections, by what its families are about: mastery by the
 * service's category («Коса», «Брада»), then «Общи»; barbers and shops as
 * «Бръснари», «Салони», «Общи»; any other shelf one unlabelled grid
 * (`StandingSystem.sectionsOf`). The shop's service categories are the
 * host's: branded at the edge, named by the host (D-2.5, D-2.8).
 */
function categorySections(
  kind: BadgeCategoryKind,
  categoryId: BadgeCategoryId,
  families: readonly BadgeSeries[],
  data: AchievementsData,
  ctx: AchievementsContext,
): readonly ScopeSectionVm[] {
  const words = ctx.words.achievements;
  const categoryOf = new Map<ServiceId, ServiceCategoryId>();
  const names = new Map<string, string>();
  for (const series of families) {
    if (series.badgeSubject !== BadgeSubject.Service) continue;
    const category = ctx.catalog.serviceCategory(series.subjectServiceId);
    if (category === null) continue;
    categoryOf.set(series.subjectServiceId, category.id);
    if (!names.has(category.id)) names.set(category.id, category.name);
  }
  return StandingSystem.sectionsOf(kind, families, categoryOf).map(
    (section) => {
      switch (section.scopeSection) {
        case ScopeSection.ServiceCategory: {
          const key =
            section.key ?? defect('a service category section without its id');
          return sectionOf(
            key,
            names.get(key) ?? null,
            section.families,
            data,
            ctx,
            true,
          );
        }
        case ScopeSection.Barbers:
          return sectionOf(
            'barbers',
            words.sectionBarbers,
            section.families,
            data,
            ctx,
            true,
          );
        case ScopeSection.Shops:
          return sectionOf(
            'shops',
            words.sectionShops,
            section.families,
            data,
            ctx,
            true,
          );
        case ScopeSection.General:
          return sectionOf(
            'general',
            words.sectionGeneral,
            section.families,
            data,
            ctx,
            true,
          );
        case ScopeSection.Whole:
          return sectionOf(
            categoryId,
            null,
            section.families,
            data,
            ctx,
            false,
          );
      }
    },
  );
}

/** An archived season or event as a tile that opens its own scope. */
function archivedSeasonTile(
  season: Season,
  data: AchievementsData,
  ctx: AchievementsContext,
): AchievementTileVm {
  const words = ctx.words;
  const locale = localeOf(ctx);
  const title = LocalizedText.pick(season.title, locale);
  const range = dayRange(
    season.windowFrom,
    season.windowUntil,
    data.today,
    words.lang,
  );
  const track =
    season.trackSeriesId === null
      ? null
      : LoyaltyCatalogSystem.series(data.catalog, season.trackSeriesId);
  const opens: AchievementScope = {
    achievementScope: AchievementScope.Season,
    seasonId: season.id,
  };
  if (track !== null) {
    return {
      key: season.id,
      medal: medalVm(track, data, ctx, {
        title,
        caption: range,
        meter: false,
      }),
      opens,
    };
  }
  const counts = familyCountsOf(data, FamilyScopeFilter.season(season.id));
  const familyCount = words.achievements.familyCount(
    counts.earned,
    counts.total,
  );
  const state = MEDAL_STATES[StandingSystem.scopeMedalState(counts)];
  return {
    key: season.id,
    medal: {
      seriesId: season.id,
      // The season's OWN medal: no family is drawn (DEP-4).
      familyId: null,
      state,
      icon: BADGE_EMBLEM_ICONS[season.emblem],
      src: null,
      monogram: null,
      level: null,
      title,
      caption: range,
      value: null,
      valueText: null,
      isNew: false,
      accessibleName: `${title}, ${familyCount}, ${range}`,
      figureName: medalFigureName({ state, level: null, isNew: false }, ctx),
    },
    opens,
  };
}

/** One scope page (§3.4): a category, a season, the archive or a day; `null` for a scope the catalogue lacks. */
export function scopePageVm(
  data: AchievementsData,
  scope: AchievementScope,
  ctx: AchievementsContext,
): ScopePageVm | null {
  const words = ctx.words;
  const title = scopeTitleOf(data, scope, words);
  if (title === null) return null;
  switch (scope.achievementScope) {
    case AchievementScope.Category: {
      const category = LoyaltyCatalogSystem.category(
        data.catalog,
        scope.categoryId,
      );
      if (category === null) return null;
      const filter = familyScopeOf(scope);
      const families = familiesOf(data, filter);
      const counts = familyCountsOf(data, filter);
      return {
        title,
        subline: words.achievements.scopeSubline(
          ctx.subjectName,
          counts.started,
          counts.total,
        ),
        track: null,
        ended: null,
        sections: categorySections(
          category.badgeCategoryKind,
          scope.categoryId,
          families,
          data,
          ctx,
        ),
      };
    }
    case AchievementScope.Season: {
      const season = LoyaltyCatalogSystem.season(data.catalog, scope.seasonId);
      if (season === null) return null;
      // An ended season lists only what was earned (CF) — StandingSystem's.
      const families = StandingSystem.seasonListed(
        season,
        familiesOf(data, familyScopeOf(scope)),
        progressList(data),
        data.today,
      );
      const ended = seasonPhaseOf(season, data) === SeasonPhase.Ended;
      return {
        title,
        subline: dayRange(
          season.windowFrom,
          season.windowUntil,
          data.today,
          words.lang,
        ),
        track: seasonTrack(season, data, ctx),
        // CF — that it closed, once: the subline above holds the dates, and
        // the rim and the track's ringed node the level it closed on (the
        // level stays in the track's value text, for a reader).
        ended: ended ? words.achievements.seasonEnded : null,
        sections:
          families.length === 0
            ? []
            : [sectionOf(season.id, null, families, data, ctx, false)],
      };
    }
    case AchievementScope.Archive: {
      return {
        title,
        subline: ctx.subjectName,
        track: null,
        ended: null,
        sections: SeasonSystem.byClosingYear(archivedSeasons(data)).map(
          ({ year, seasons }) => ({
            key: String(year),
            title: String(year),
            detail: null,
            tiles: seasons.map((season) =>
              archivedSeasonTile(season, data, ctx),
            ),
          }),
        ),
      };
    }
    case AchievementScope.Day: {
      const families = familiesOf(data, familyScopeOf(scope));
      return {
        title,
        subline: ctx.subjectName,
        track: null,
        ended: null,
        sections:
          families.length === 0
            ? []
            : [sectionOf(scope.day, null, families, data, ctx, false)],
      };
    }
  }
}

/** DE — the family's neighbours on its shelf or in its season; a tap replaces the detail. */
export function relatedOf(
  series: BadgeSeries,
  data: AchievementsData,
  ctx: AchievementsContext,
): DetailRelatedVm | null {
  const locale = localeOf(ctx);
  let scopeTitle: string | null = null;
  let icon: UiIconName | null = null;
  if (series.categoryId !== null) {
    const category = LoyaltyCatalogSystem.category(
      data.catalog,
      series.categoryId,
    );
    if (category !== null) {
      scopeTitle = LocalizedText.pick(category.title, locale);
      icon = BADGE_CATEGORY_ICONS[category.badgeCategoryKind];
    }
  } else if (series.seasonId !== null) {
    const season = LoyaltyCatalogSystem.season(data.catalog, series.seasonId);
    if (season !== null) {
      scopeTitle = LocalizedText.pick(season.title, locale);
      icon =
        season.seasonKind === SeasonKind.Event
          ? 'loyalty.event'
          : 'loyalty.season';
    }
  }
  // Its shelf's or its season's families, in shelf order — an ended
  // season's only what was earned (CF), as its scope page lists them; the
  // tiles then carry no meter and no target (`medalVm`).
  const tiles = StandingSystem.neighboursOf(
    data.catalog,
    progressList(data),
    series,
    data.today,
  )
    .slice(0, RAIL_LIMIT)
    .map((s) => familyTile(s, data, ctx));
  if (scopeTitle === null || tiles.length === 0) return null;
  return { title: ctx.words.achievement.more(scopeTitle), icon, tiles };
}
