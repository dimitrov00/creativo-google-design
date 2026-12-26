/*
 * «ПОСТИЖЕНИЯ» — the collection, a scope, a medal (client-card-redesign
 * §3.3–§3.5), as pure functions of the store's `AchievementsData` and the
 * page's own input. The systems decide standing (`BadgeSystem.standing`,
 * `StandingSystem.closestLevels`, `.recentLevelsByDay`, `.familiesIn`,
 * `.familyCounts`) over the catalogue and the progress AS READ; these
 * modules only word and draw it, so the glance strip, the collection and
 * a detail page can never tell one family two ways.
 *
 * The numeral rule holds everywhere: a medal's rim is its highest EARNED
 * level, a target lives only in words («24/25 до III»), a title never
 * carries a numeral.
 */

export {
  type AchievementsContext,
  BADGE_CATEGORY_ICONS,
  BADGE_EMBLEM_ICONS,
  MEDAL_STATES,
  type MedalOptions,
  PENDING_RING,
  achievementScopeKey,
  achievementScopeOf,
  completesWithThisVisit,
  completingOf,
  draftStart,
  draftVisitOf,
  familiesOf,
  familyCountsOf,
  familyOfMedal,
  familyScopeOf,
  inEndedSeason,
  landsOn,
  localeOf,
  medalFigureName,
  progressList,
  progressOf,
  seasonOfSeries,
  seasonPhaseOf,
  seasonPhaseOfSeries,
  seriesById,
  standingOf,
} from './achievements-context.presenter';

export {
  type FacesBeside,
  familyTile,
  latestTiles,
  medalVm,
  shelfOrdered,
  soonSeriesIds,
} from './achievements-medal.presenter';

export {
  archiveRowOf,
  eventCardVm,
  newestFaceLevel,
  seasonCardVm,
  trackOutlookOf,
} from './achievements-seasons.presenter';

export {
  relatedOf,
  scopePageVm,
  scopeTitleOf,
} from './achievements-scope.presenter';
