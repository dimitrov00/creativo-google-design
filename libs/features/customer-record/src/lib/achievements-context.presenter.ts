import {
  BadgeCategoryKind,
  BadgeEmblem,
  MedalState,
  type SeasonPhase,
  type SeriesStanding,
} from '@creativo/domains/loyalty/components';
import {
  FamilyScopeFilter,
  PersonalRecord,
  PersonalRecordKind,
} from '@creativo/domains/customers/components';
import type {
  BadgeProgress,
  BadgeSeries,
  Season,
} from '@creativo/domains/loyalty/entities';
import {
  BadgeCategoryId,
  type BadgeSeriesId,
  LocalDate,
  type LocationId,
  type MinuteOfDay,
  SeasonId,
  type TimeZone,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  AchievementsSystem,
  BadgeSystem,
  type DraftVisit,
  LoyaltyCatalogSystem,
  SeasonSystem,
} from '@creativo/domains/loyalty/systems';
import { StandingSystem } from '@creativo/domains/customers/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { localeFor } from '@creativo/infrastructure/i18n';
import type { UiIconName } from '@creativo/ui/foundations';
import type { UiMedalState } from '@creativo/ui/loyalty';
import {
  AchievementScope,
  type ClientCardCatalog,
  type ClientCardLeg,
  type ClientCardStart,
} from './client-card.contracts';
import type { ClientCardWords } from './client-card.words';
import type { AchievementsData, MedalVm } from './client-pages.vm';

/**
 * Every emblem the catalogue can name, to the registry glyph it draws
 * (§8.2, `loyalty.badge.<emblem>`). Closed: a new emblem is a release, and
 * the compiler holds this map to it — there is no fallback glyph.
 */
export const BADGE_EMBLEM_ICONS: Readonly<Record<BadgeEmblem, UiIconName>> = {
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

/** A shelf's heading glyph (§4.6's table). */
export const BADGE_CATEGORY_ICONS: Readonly<
  Record<BadgeCategoryKind, UiIconName>
> = {
  [BadgeCategoryKind.Milestones]: 'loyalty.category.milestones',
  [BadgeCategoryKind.Mastery]: 'loyalty.category.mastery',
  [BadgeCategoryKind.Barbers]: 'loyalty.category.barbers',
  [BadgeCategoryKind.Rhythm]: 'loyalty.category.rhythm',
  [BadgeCategoryKind.Special]: 'loyalty.category.special',
  [BadgeCategoryKind.Records]: 'loyalty.category.records',
};

/** A family's standing as `ui-medal` draws its state; the fourth state, `complete`, is the ring's (`medals.presenter`). */
export const MEDAL_STATES = {
  [MedalState.NotStarted]: 'notStarted',
  [MedalState.InProgress]: 'inProgress',
  [MedalState.Earned]: 'earned',
} as const satisfies Record<MedalState, UiMedalState>;

/**
 * What a medal's FIGURE draws, in words — the rim numeral (drawn on a
 * medal won, the DS's numeral rule), the dashed ring of one not started,
 * the «Ново» marker — to follow its title and caption in a button's name
 * (`UiMedal.uiFigureLabel`; the figure is a drawing, and a button is named
 * by the words it prints, WCAG 2.5.3): «, ниво II, ново». `null` when the
 * drawing says nothing the words do not. Worded from the face as it is
 * drawn, so a medal re-dressed (its rim emptied, its ring completed)
 * passes its new face again.
 */
export function medalFigureName(
  face: Pick<MedalVm, 'state' | 'level' | 'isNew'>,
  ctx: AchievementsContext,
): string | null {
  const achievement = ctx.words.achievement;
  const won = face.state === 'earned' || face.state === 'complete';
  const words = [
    won && face.level !== null ? achievement.figureLevel(face.level) : '',
    face.state === 'notStarted' ? achievement.figureNotStarted : '',
    face.isNew ? achievement.newSuffix : '',
  ].join('');
  return words === '' ? null : words;
}

/** How many tiles a rail or a shelf shows; past that, the shelf's action is the way on. */
export const RAIL_LIMIT = 8;

// ── The page's context ──────────────────────────────────────────────────

/**
 * What a page adds to the store's data: the words, the catalogue's names
 * and art, whose card it is, and the visit on screen as «с това посещение»
 * measures it. The store builds it once (`ClientCardStore.achievementsContext`).
 */
export interface AchievementsContext {
  readonly words: ClientCardWords;
  readonly catalog: ClientCardCatalog;
  /** The person's display name — the scope pages' subline. */
  readonly subjectName: string;
  /**
   * The visit on screen while it can still move a family — open (not
   * settled) — or `null`. Its legs name the services and barbers, the
   * draft's shop the location, and `birthdayToday` the one yearly act a
   * visit completes on its day.
   */
  readonly visit: {
    readonly legs: readonly ClientCardLeg[];
    /** When the visit starts on the shop's wall clock (`ClientCardContext.start`). */
    readonly start: ClientCardStart | null;
    readonly locationId: LocationId | null;
    readonly birthdayToday: boolean;
  } | null;
  /**
   * The shop's zone (Law 7.2: the location's — the default location's, as
   * the card's store resolved it): where the visit's start is read as an
   * instant, for the one rule that needs one.
   */
  readonly zone: TimeZone;
}

// ── Scope keys (the editor's `achievementCategory` subject id, §2.1) ────

/**
 * The scope key's prefixes and its one bare key. Values: external contract
 * — the editor's page key (`EditorStackPage.subjectId`), so they keep
 * their spelling.
 */
const SCOPE_PREFIX = {
  Category: 'category',
  Season: 'season',
  Day: 'day',
} as const;
const SCOPE_ARCHIVE = 'archive';

/** `category:{id}` · `season:{id}` · `archive` · `day:{YYYY-MM-DD}`. */
export function achievementScopeKey(scope: AchievementScope): string {
  switch (scope.achievementScope) {
    case AchievementScope.Category:
      return `${SCOPE_PREFIX.Category}:${scope.categoryId}`;
    case AchievementScope.Season:
      return `${SCOPE_PREFIX.Season}:${scope.seasonId}`;
    case AchievementScope.Archive:
      return SCOPE_ARCHIVE;
    case AchievementScope.Day:
      return `${SCOPE_PREFIX.Day}:${scope.day}`;
  }
}

/**
 * The scope a key names, or `null` for a key that names none. The key is
 * an opaque page key (pass D, D-8.9) minted only by `achievementScopeKey`
 * from a branded scope, so its id half is that id by construction
 * (`BadgeCategoryId.of`, `SeasonId.of`); its day half is read through
 * `LocalDate.parse` — the key was minted from a `LocalDate`, so a key this
 * card made never refuses, and a key that names no shop day names no scope.
 */
export function achievementScopeOf(key: string): AchievementScope | null {
  if (key === SCOPE_ARCHIVE) {
    return { achievementScope: AchievementScope.Archive };
  }
  const [prefix, ...rest] = key.split(':');
  const id = rest.join(':');
  if (id.length === 0) return null;
  switch (prefix) {
    case SCOPE_PREFIX.Category:
      return {
        achievementScope: AchievementScope.Category,
        categoryId: BadgeCategoryId.of(id),
      };
    case SCOPE_PREFIX.Season:
      return {
        achievementScope: AchievementScope.Season,
        seasonId: SeasonId.of(id),
      };
    case SCOPE_PREFIX.Day: {
      const day = LocalDate.parse(id);
      return day.ok
        ? { achievementScope: AchievementScope.Day, day: day.value }
        : null;
    }
    default:
      return null;
  }
}

// ── One family ──────────────────────────────────────────────────────────

/** How a medal sits where it is drawn. */
export interface MedalOptions {
  /** The family's title under the disc (rails, grids). */
  readonly titled?: boolean;
  /** The caption under the title (rails, grids). */
  readonly captioned?: boolean;
  /** The thin meter towards the next level. */
  readonly meter?: boolean;
  /** Replaces the caption (the day on «Последни», a day group's too: «4.09»). */
  readonly caption?: string;
  /** Replaces the title (an archived season's medal carries the season's name, a day group its face's family and count «В ритъм +2»). */
  readonly title?: string;
  /**
   * «Ново» when the family's latest level was earned since the previous
   * visit. Opt-in, because a family is new in ONE place per page (§3.0):
   * «Последни» (AE) and the glance strip's first slot (G1) pass it; «Скоро»,
   * the shelves, the scope grids, a season's families and «Още от …» never
   * do — a medal still to come is not «new», and the chip there repeated
   * the «Последни» fact and reserved its band over the whole rail.
   */
  readonly markNew?: boolean;
}

export function localeOf(ctx: AchievementsContext) {
  return localeFor(ctx.words.lang);
}

export function progressOf(
  data: AchievementsData,
  series: Pick<BadgeSeries, 'id'>,
): BadgeProgress | null {
  return data.progress.get(series.id) ?? null;
}

/** Every started family's progress, as the standing systems read it. */
export function progressList(data: AchievementsData): readonly BadgeProgress[] {
  return [...data.progress.values()];
}

/** The season or event a family belongs to, or `null`. */
export function seasonOfSeries(
  series: Pick<BadgeSeries, 'seasonId'>,
  data: AchievementsData,
): Season | null {
  return series.seasonId === null
    ? null
    : LoyaltyCatalogSystem.season(data.catalog, series.seasonId);
}

/** Where a season's window stands on the card's today. */
export function seasonPhaseOf(
  season: Season,
  data: AchievementsData,
): SeasonPhase {
  return SeasonSystem.phaseOn(season, data.today);
}

/** Where a family's season or event stands today; `null` for a family of no season, or of one the catalogue lacks. */
export function seasonPhaseOfSeries(
  series: Pick<BadgeSeries, 'seasonId'>,
  data: AchievementsData,
): SeasonPhase | null {
  const season = seasonOfSeries(series, data);
  return season === null ? null : seasonPhaseOf(season, data);
}

/**
 * A family by its id, or `null` — an id already branded: a system's answer,
 * a family's slot, or a page key its reader brands once (D-8.9). A drawn
 * medal's id may be a season's: read it through {@link familyOfMedal}.
 */
export function seriesById(
  data: AchievementsData,
  seriesId: BadgeSeriesId,
): BadgeSeries | null {
  return LoyaltyCatalogSystem.series(data.catalog, seriesId);
}

/**
 * The family a drawn medal shows, or `null`: the catalogue's family by the
 * medal's own `familyId` — a typed lookup, so an archived season's OWN
 * medal (a season without a track family, `familyId: null`) draws no
 * family even where its season's id spells a family's (pass E DEP-4;
 * before it, the family whose id EQUALLED `seriesId` was drawn).
 */
export function familyOfMedal(
  data: AchievementsData,
  medal: MedalVm,
): BadgeSeries | null {
  return medal.familyId === null ? null : seriesById(data, medal.familyId);
}

/** Where a family stands for this client. */
export function standingOf(
  series: BadgeSeries,
  data: AchievementsData,
): SeriesStanding {
  return BadgeSystem.standing(series, progressOf(data, series));
}

/** The families a scope page draws, by the systems' scope filter. */
export function familyScopeOf(scope: AchievementScope): FamilyScopeFilter {
  switch (scope.achievementScope) {
    case AchievementScope.Category:
      return FamilyScopeFilter.category(scope.categoryId);
    case AchievementScope.Season:
      return FamilyScopeFilter.season(scope.seasonId);
    case AchievementScope.Archive:
      return FamilyScopeFilter.archive();
    case AchievementScope.Day:
      return FamilyScopeFilter.day(scope.day);
  }
}

/** The families a scope draws, in catalogue order (`StandingSystem.familiesIn`). */
export function familiesOf(
  data: AchievementsData,
  scope: FamilyScopeFilter,
): readonly BadgeSeries[] {
  return StandingSystem.familiesIn(
    data.catalog,
    progressList(data),
    scope,
    data.today,
  );
}

/** A scope's families counted: earned, started, drawn (`StandingSystem.familyCounts`). */
export function familyCountsOf(
  data: AchievementsData,
  scope: FamilyScopeFilter,
): {
  readonly started: number;
  readonly earned: number;
  readonly total: number;
} {
  return StandingSystem.familyCounts(
    data.catalog,
    progressList(data),
    scope,
    data.today,
  );
}

/**
 * THE PENDING RING — how far the arc of a level this visit completes is
 * drawn: all but closed. The closed ring is the `complete` form alone
 * (§3.8: four states told apart by FORM — a grey in-progress face inside
 * a full ring read as complete, review 3, F8); the gap left is the gauge's
 * own cap, and the sentence says the rest («с това посещение»).
 */
export const PENDING_RING = 0.92;

/**
 * The family's season or event has ended on `data.today` (CF): it keeps
 * the levels it reached and can reach no more, so nothing about it reads
 * as progress — no meter, no «3/4 до IV», no «Още …»
 * (`LoyaltyCatalogSystem.inEndedSeason`).
 */
export function inEndedSeason(
  series: BadgeSeries,
  data: AchievementsData,
): boolean {
  return LoyaltyCatalogSystem.inEndedSeason(data.catalog, series, data.today);
}

/**
 * The day a calendar-driven family's next level lands — tenure's: the
 * first worked visit and the level's days («Години с нас» II on the second
 * anniversary). Its caption, state line and sentences word THAT date,
 * never «576/730 до II»: a count of days is not a unit a barber reads at a
 * glance (wave D r4). The meter keeps the day fraction. Never before
 * today: a level due and not yet stamped lands today. `null` for every
 * other family, and for a complete one (`BadgeSystem.landsOn`).
 */
export function landsOn(
  series: BadgeSeries,
  standing: SeriesStanding,
  data: AchievementsData,
): LocalDate | null {
  return BadgeSystem.landsOn(
    series,
    standing,
    PersonalRecord.find(data.account.records, PersonalRecordKind.FirstVisit)
      ?.on ?? null,
    data.today,
  );
}

/**
 * The visit on screen's start as the shop's wall clock holds it — every
 * leg starts at the drafted start (`ClientCardContext.start`); `null` with
 * no leg, no start, or a start that is no minute of the day.
 */
function draftWallStart(
  visit: NonNullable<AchievementsContext['visit']>,
): { readonly localDate: LocalDate; readonly minute: MinuteOfDay } | null {
  const start = visit.start;
  return visit.legs.length === 0 ||
    start === null ||
    start.startMinutes === null
    ? null
    : { localDate: start.localDate, minute: start.startMinutes };
}

/**
 * The visit on screen, as its draft holds it: when its services start —
 * the shop day and the minute of the shop's wall clock, and the instant
 * they name on `zone`, read once here at the edge (Law 7). `null` with no
 * start yet, and for a wall-clock start that names no instant (a
 * spring-forward gap's minute, `ZonedTimeSystem.toUtc`'s refusal).
 */
export function draftStart(
  visit: NonNullable<AchievementsContext['visit']>,
  zone: TimeZone,
): {
  readonly localDate: LocalDate;
  readonly minute: MinuteOfDay;
  readonly utcMs: UtcEpochMs;
} | null {
  const wall = draftWallStart(visit);
  if (wall === null) return null;
  const utcMs = ZonedTimeSystem.toUtc(wall.localDate, wall.minute, zone);
  return utcMs.ok ? { ...wall, utcMs: utcMs.value } : null;
}

/** The drafts already read, per visit on screen (`draftVisitOf`). */
const DRAFTS = new WeakMap<
  NonNullable<AchievementsContext['visit']>,
  DraftVisit
>();

/**
 * The visit on screen as the medal systems read it (`DraftVisit`): its
 * legs' services and barbers and its shop as the ids they are, the minute
 * its services start on the shop's wall clock, read as it is (Law 7.3 —
 * no instant, so no zone: pass D DEP-15), and whether it is the client's
 * birthday visit — built once per visit at the edge (D-2.8). `null` with
 * no visit on screen.
 */
export function draftVisitOf(ctx: AchievementsContext): DraftVisit | null {
  const visit = ctx.visit;
  if (visit === null) return null;
  const known = DRAFTS.get(visit);
  if (known !== undefined) return known;
  const draft: DraftVisit = {
    serviceIds: visit.legs.map((leg) => leg.serviceId),
    barberIds: visit.legs.flatMap((leg) =>
      leg.barberId === null ? [] : [leg.barberId],
    ),
    locationId: visit.locationId,
    startMinutes: draftWallStart(visit)?.minute ?? null,
    birthdayToday: visit.birthdayToday,
  };
  DRAFTS.set(visit, draft);
  return draft;
}

/**
 * «с това посещение» (§3.3.3): the visit on screen is open and would
 * complete the family's next level — one short on a count the visit moves
 * (visits; visits with one of its services, its barber or its shop; an
 * early-bird start by 10:00), a season's families only while the season
 * runs — or it is the client's birthday visit and the yearly act is not
 * yet this year's (`AchievementsSystem.completesWithVisit`). Presenter-only:
 * nothing is written.
 */
export function completesWithThisVisit(
  series: BadgeSeries,
  data: AchievementsData,
  ctx: AchievementsContext,
): boolean {
  const draft = draftVisitOf(ctx);
  if (draft === null) return false;
  const progress = progressOf(data, series);
  return AchievementsSystem.completesWithVisit(
    series,
    BadgeSystem.standing(series, progress),
    BadgeSystem.latestEarned(progress),
    draft,
    seasonPhaseOfSeries(series, data),
    data.today,
  );
}

/** The families of the catalogue the visit on screen completes ({@link completesWithThisVisit}). */
export function completingOf(
  data: AchievementsData,
  ctx: AchievementsContext,
): ReadonlySet<BadgeSeriesId> {
  const ids = new Set<BadgeSeriesId>();
  for (const series of data.catalog.families) {
    if (completesWithThisVisit(series, data, ctx)) ids.add(series.id);
  }
  return ids;
}
