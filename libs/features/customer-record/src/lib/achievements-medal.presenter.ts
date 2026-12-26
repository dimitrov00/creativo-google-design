import {
  BadgeSubject,
  MedalCaption,
  MedalMeter,
  MedalState,
  type SeriesStanding,
} from '@creativo/domains/loyalty/components';
import { LocalizedText } from '@creativo/domains/catalog/components';
import type {
  BadgeProgress,
  BadgeSeries,
} from '@creativo/domains/loyalty/entities';
import {
  type BadgeSeriesId,
  type LocalDate,
  defect,
} from '@creativo/domains/foundation/primitives';
import {
  BadgeSystem,
  LoyaltyCatalogSystem,
  type MedalMeterReading,
} from '@creativo/domains/loyalty/systems';
import { StandingSystem } from '@creativo/domains/customers/systems';
import type { UiIconName } from '@creativo/ui/foundations';
import {
  formatCount,
  formatDayLong,
  formatDayShort,
} from '@creativo/ui/foundations/formatting';
import {
  type AchievementsContext,
  BADGE_EMBLEM_ICONS,
  MEDAL_STATES,
  type MedalOptions,
  PENDING_RING,
  RAIL_LIMIT,
  completesWithThisVisit,
  completingOf,
  inEndedSeason,
  landsOn,
  localeOf,
  medalFigureName,
  progressList,
  progressOf,
} from './achievements-context.presenter';
import {
  AchievementScope,
  type ClientCardCatalog,
} from './client-card.contracts';
import { levelNumeral, monogramOf } from './client-card.format';
import type {
  AchievementTileVm,
  AchievementsData,
  MedalVm,
} from './client-pages.vm';

/**
 * Owner art › the subject's art (the barber's face, the service's or the
 * shop's cover) — ONE FACE PER FAMILY, catalogue-wide (§3.3.3, wave D r6):
 *
 * - A season's or an event's family never draws its subject's art (nor its
 *   letter, `monogramFor`): the service's cover is the perennial family's
 *   face, and «Есенна брада», «Брада на седмицата» and «Оформяне на брада»
 *   were one beard photo three times on one scroll. It draws its own
 *   emblem, a limited edition's.
 * - Two families whose subjects share one picture (a shop that reuses a
 *   photo: the seed's «Пълна грижа» wears «Класическа подстрижка»'s cover,
 *   «Баща и син» «Модерна визия»'s) are not one face twice: the first in
 *   the catalogue's order keeps it, the other draws its letter, the
 *   avatar-fallback grammar — on every page alike, so a family never
 *   changes face between the shelf, its scope and its detail.
 */
function artOf(
  series: BadgeSeries,
  data: AchievementsData,
  ctx: AchievementsContext,
): string | null {
  if (series.artPath !== null) {
    const owner = ctx.catalog.badgeArtSrc?.(series.artPath) ?? null;
    if (owner !== null) return owner;
  }
  if (series.seasonId !== null) return null;
  const src = subjectArtOf(series, ctx);
  return src !== null && artOwnersOf(data, ctx).get(src) === series.id
    ? src
    : null;
}

/** Which family each subject picture belongs to, per catalogue and shop (`artOwnersOf`). */
const ART_OWNERS = new WeakMap<
  AchievementsData['catalog'],
  WeakMap<ClientCardCatalog, ReadonlyMap<string, string>>
>();

/**
 * Each subject picture to the one family that draws it (`artOf`): the
 * first in the catalogue's order — shelf by shelf, each in its own order,
 * the live families before the retired — among the families no season
 * holds.
 */
function artOwnersOf(
  data: AchievementsData,
  ctx: AchievementsContext,
): ReadonlyMap<string, string> {
  let byShop = ART_OWNERS.get(data.catalog);
  if (byShop === undefined) {
    byShop = new WeakMap();
    ART_OWNERS.set(data.catalog, byShop);
  }
  const known = byShop.get(ctx.catalog);
  if (known !== undefined) return known;
  const shelved = data.catalog.categories.flatMap((category) =>
    LoyaltyCatalogSystem.seriesIn(data.catalog, category.id),
  );
  const owners = new Map<string, string>();
  for (const series of [
    ...shelved.filter((s) => !BadgeSystem.isRetired(s)),
    ...shelved.filter((s) => BadgeSystem.isRetired(s)),
  ]) {
    if (series.seasonId !== null) continue;
    const src = subjectArtOf(series, ctx);
    if (src !== null && !owners.has(src)) owners.set(src, series.id);
  }
  byShop.set(ctx.catalog, owners);
  return owners;
}

/** The picture of the thing a family is about, if the catalogue has one. */
function subjectArtOf(
  series: BadgeSeries,
  ctx: AchievementsContext,
): string | null {
  switch (series.badgeSubject) {
    case null:
      return null;
    case BadgeSubject.Barber:
      return ctx.catalog.barberAvatarSrc(series.subjectBarberId);
    case BadgeSubject.Service:
      return ctx.catalog.serviceCoverSrc(series.subjectServiceId);
    case BadgeSubject.Location:
      return ctx.catalog.locationCoverSrc(series.subjectLocationId);
  }
}

/**
 * The letter a family about ONE thing draws when it has no art — the
 * avatar-fallback grammar, so a shelf of shops or barbers without covers
 * or portraits reads «Ц» · «М», never a row of identical storefronts
 * (§3.3: families drawn with their own art).
 *
 * A service family takes its title's letter («Фейд» → «Ф»): it is named
 * after its service. A barber's or a shop's family is titled as a phrase
 * («С Иван», «Със Стефан» — every barber an «С»), so its letter comes from
 * the name the catalogue gives the barber or the shop («Иван» → «И»,
 * «Център» → «Ц»). A subject the catalogue no longer knows, a family about
 * no one thing, and a season's or an event's family (a limited edition
 * wears its own emblem, `artOf`) draw their emblem.
 */
function monogramFor(
  series: BadgeSeries,
  ctx: AchievementsContext,
): string | null {
  if (series.seasonId !== null) return null;
  let name: string | null;
  switch (series.badgeSubject) {
    case null:
      return null;
    case BadgeSubject.Service:
      name = LocalizedText.pick(series.title, localeOf(ctx));
      break;
    case BadgeSubject.Barber:
      name = ctx.catalog.barberName(series.subjectBarberId);
      break;
    case BadgeSubject.Location:
      name = ctx.catalog.locationName(series.subjectLocationId);
      break;
  }
  return name === null ? null : monogramOf(name, ctx.words.lang);
}

/** The caption a medal carries on a rail or a grid, by the numeral rule. */
function captionOf(
  series: BadgeSeries,
  standing: SeriesStanding,
  progress: BadgeProgress | null,
  withThisVisit: boolean,
  data: AchievementsData,
  ctx: AchievementsContext,
): string | null {
  const words = ctx.words.achievements;
  const last = BadgeSystem.latestEarned(progress);
  // The caption reads the UNGATED day a calendar-driven level lands (the
  // meter alone reads it only towards a next level it draws).
  const on = landsOn(series, standing, data);
  switch (
    BadgeSystem.captionOf(
      series,
      standing,
      last,
      inEndedSeason(series, data),
      withThisVisit,
      on,
    )
  ) {
    case MedalCaption.WithThisVisit:
      return words.withThisVisit;
    case MedalCaption.None:
      // An ended season's family stopped where it stopped (CF): its rim
      // says where, and no target is left to word — never «3/4 до IV». Nor
      // its day: a season's last visit completes several of its families
      // at once, so the day repeated the state line of the detail beside
      // it («7.08»).
      return null;
    case MedalCaption.LandsOn:
      if (on === null) return defect('a LANDS_ON caption without its day');
      // The date is one unit: a narrow tile wraps before it («II на» ·
      // «1.03.2027 г.»), never inside it (an orphaned «г.»).
      return words.toLevelOn(
        levelNumeral(BadgeSystem.nextLevelNumber(standing)),
        formatDayShort(on, data.today, ctx.words.lang).replace(/ /gu, ' '),
      );
    case MedalCaption.NotYet:
      return ctx.words.achievement.oneOffNotYet;
    case MedalCaption.ToLevel:
      return words.toLevel(
        standing.value,
        standing.target ?? defect('a TO_LEVEL caption without a target'),
        levelNumeral(BadgeSystem.nextLevelNumber(standing)),
      );
    case MedalCaption.OnDay:
      if (last === null) return defect('an ON_DAY caption without a level');
      return formatDayShort(last.earnedLocalDate, data.today, ctx.words.lang);
    case MedalCaption.Complete:
      return words.complete;
  }
}

/**
 * The thin meter as `BadgeSystem.meterOf` reads it, worded: all but closed
 * with «с това посещение» (`PENDING_RING`), the fraction with the way to
 * the next level — by the day it lands for a calendar-driven family — or
 * none.
 */
function meterWords(
  reading: MedalMeterReading,
  toNext: {
    readonly value: number;
    readonly target: number;
    readonly level: string;
  } | null,
  nextLevel: string,
  on: LocalDate | null,
  data: AchievementsData,
  ctx: AchievementsContext,
): { readonly value: number; readonly text: string } | null {
  switch (reading.medalMeter) {
    case MedalMeter.Pending:
      return {
        value: PENDING_RING,
        text: ctx.words.achievements.nextWithThisVisit(nextLevel),
      };
    case MedalMeter.Fraction: {
      if (toNext === null) return defect('a FRACTION meter without a level');
      return {
        value: reading.fraction,
        text:
          on === null
            ? ctx.words.achievement.stateToNext(
                toNext.value,
                toNext.target,
                toNext.level,
              )
            : ctx.words.achievement.stateToNextOn(
                toNext.level,
                formatDayShort(on, data.today, ctx.words.lang),
              ),
      };
    }
    case MedalMeter.None:
      return null;
  }
}

/**
 * One family as `ui-medal` draws it (§5.1.13): its state, its art, the rim
 * numeral of its highest earned level, a caption in words, the thin meter,
 * «Ново» when earned since the previous visit and the place asks for it
 * (`markNew`), and one sentence for a screen reader.
 */
export function medalVm(
  series: BadgeSeries,
  data: AchievementsData,
  ctx: AchievementsContext,
  options: MedalOptions = {},
): MedalVm {
  const lang = ctx.words.lang;
  const locale = localeOf(ctx);
  const progress = progressOf(data, series);
  const standing = BadgeSystem.standing(series, progress);
  const withThisVisit = completesWithThisVisit(series, data, ctx);
  const title = options.title ?? LocalizedText.pick(series.title, locale);
  const src = artOf(series, data, ctx);
  const monogram = src === null ? monogramFor(series, ctx) : null;
  const isNew =
    (options.markNew ?? false) &&
    StandingSystem.isFamilyNew(
      standing,
      BadgeSystem.latestEarned(progress),
      data.previousVisitUtcMs,
    );
  // An ended season's family has no next level to be drawn towards (CF).
  const reach = BadgeSystem.toNext(standing, inEndedSeason(series, data));
  const toNext =
    reach === null
      ? null
      : {
          value: reach.value,
          target: reach.target,
          level: levelNumeral(reach.level),
        };
  // THE PENDING FACE (wave D r4, Critique 3): a level the visit on screen
  // completes is the one thing to say now, so it never looks like the
  // dullest medal on the card. Short of earned it is drawn in progress —
  // the solid ring, the art or glyph in full ink, never the grey dashed
  // silhouette — and its meter stands where the visit takes it: all but
  // closed (`PENDING_RING`). An earned family's rim keeps its highest
  // EARNED level (the numeral rule); its meter stands the same. The
  // sentence still says where it truly stands.
  const nextLevel = levelNumeral(BadgeSystem.nextLevelNumber(standing));
  // A calendar-driven family (tenure) is worded by the day its next level
  // lands, not by days counted (`landsOn`); its meter keeps the fraction.
  const on = toNext === null ? null : landsOn(series, standing, data);
  const meter =
    (options.meter ?? true)
      ? meterWords(
          BadgeSystem.meterOf(standing, reach, withThisVisit),
          toNext,
          nextLevel,
          on,
          data,
          ctx,
        )
      : null;
  const caption =
    options.caption ??
    ((options.captioned ?? true)
      ? captionOf(series, standing, progress, withThisVisit, data, ctx)
      : null);

  const achievement = ctx.words.achievement;
  const withVisitSuffix = withThisVisit
    ? `, ${ctx.words.achievements.withThisVisit}`
    : '';
  let accessibleName: string;
  if (standing.medalState === MedalState.Earned) {
    const earnedOn = BadgeSystem.earnedOn(progress, standing.highestLevel);
    accessibleName =
      achievement.medalEarnedName(
        title,
        levelNumeral(standing.highestLevel),
        earnedOn === null ? '' : formatDayLong(earnedOn, data.today, lang),
        toNext === null
          ? ''
          : on !== null
            ? achievement.nextOnSuffix(
                toNext.level,
                formatDayLong(on, data.today, lang),
              )
            : achievement.nextSuffix(toNext.value, toNext.target, toNext.level),
        isNew ? achievement.newSuffix : '',
      ) + withVisitSuffix;
  } else if (standing.medalState === MedalState.InProgress && toNext !== null) {
    accessibleName =
      (on !== null
        ? `${title}${achievement.nextOnSuffix(
            toNext.level,
            formatDayLong(on, data.today, lang),
          )}`
        : achievement.medalProgressName(
            title,
            toNext.value,
            toNext.target,
            toNext.level,
          )) + withVisitSuffix;
  } else if (standing.medalState === MedalState.InProgress) {
    accessibleName = `${title}, ${achievement.oneOffNotYet}${withVisitSuffix}`;
  } else {
    const first = series.levels[0];
    accessibleName =
      achievement.medalNotStartedName(
        title,
        LocalizedText.pick(
          first === undefined ? series.requirement : first.requirement,
          locale,
        ),
      ) + withVisitSuffix;
  }

  const state = MEDAL_STATES[BadgeSystem.faceState(standing, withThisVisit)];
  const level =
    standing.highestLevel > 0 ? levelNumeral(standing.highestLevel) : null;
  return {
    seriesId: series.id,
    familyId: series.id,
    state,
    icon: BADGE_EMBLEM_ICONS[series.emblem],
    src,
    monogram,
    level,
    title: (options.titled ?? true) ? title : null,
    caption,
    value: meter?.value ?? null,
    valueText: meter?.text ?? null,
    isNew,
    accessibleName,
    figureName: medalFigureName({ state, level, isNew }, ctx),
  };
}

/** A family as a tile of a rail or a grid; a tap opens its detail. */
export function familyTile(
  series: BadgeSeries,
  data: AchievementsData,
  ctx: AchievementsContext,
  options: MedalOptions = {},
): AchievementTileVm {
  return {
    key: series.id,
    medal: medalVm(series, data, ctx, options),
    opens: null,
  };
}

/**
 * What a disc SHOWS, to tell two discs apart on one screen: its art, else
 * its letter, else its glyph — whatever family it belongs to (wave D r5).
 * One face per family holds across the catalogue's seasons too since
 * wave D r6 (§3.3.3: «Съботен» and «Лятна събота» wore one sofa, every
 * season's track one rosette), so on the seeded catalogue a face names one
 * family; this still keys by face for a shop whose own catalogue repeats
 * one. The rim is left out on purpose: one face at two levels still reads
 * as one medal twice.
 */
function faceKey(
  src: string | null,
  monogram: string | null,
  icon: UiIconName | null,
): string {
  return src !== null
    ? `art:${src}`
    : monogram !== null
      ? `letter:${monogram}`
      : `glyph:${icon ?? ''}`;
}

/** The face a medal draws (`faceKey`). */
export function faceOf(medal: MedalVm): string {
  return faceKey(medal.src, medal.monogram, medal.icon);
}

/** The face a family draws (`faceKey`), without wording it. */
function familyFace(
  series: BadgeSeries,
  data: AchievementsData,
  ctx: AchievementsContext,
): string {
  const src = artOf(series, data, ctx);
  return faceKey(
    src,
    src === null ? monogramFor(series, ctx) : null,
    BADGE_EMBLEM_ICONS[series.emblem],
  );
}

/**
 * A shelf's order: earned (highest level first) → in progress (closest
 * first) → not started (series order). The catalogue's own order breaks
 * every tie, so the families keep their places as they progress
 * (`StandingSystem.shelfOrdered`).
 */
export function shelfOrdered(
  families: readonly BadgeSeries[],
  data: AchievementsData,
): readonly BadgeSeries[] {
  return StandingSystem.shelfOrdered(families, progressList(data));
}

// ── «Скоро» and «Последни» ─────────────────────────────────────────────

/**
 * The families «Скоро» shows, in order: the single acts this very visit
 * completes (a birthday visit — `closestLevels` holds only counted levels),
 * then `closestLevels` under the diversity rule. The glance strip reads the
 * same list, so the strip and the rail never disagree; the rail only
 * leaves out what its own page already draws — the season track its
 * season card words, the families «Последни» shows (`soonTiles`).
 * `StandingSystem.soonIds`.
 */
export function soonSeriesIds(
  data: AchievementsData,
  ctx: AchievementsContext,
  limit: number,
): readonly BadgeSeriesId[] {
  return StandingSystem.soonIds(
    data.catalog,
    progressList(data),
    data.today,
    completingOf(data, ctx),
    limit,
  );
}

/**
 * The faces the page draws beside «Последни» on its first screen — the
 * season card's (AF) — for a day group to keep clear of (`latestTiles`).
 */
export interface FacesBeside {
  /** Large discs: the card's track medal. */
  readonly medals: ReadonlySet<string>;
  /** Small discs: the card's preview of its families. */
  readonly previews: ReadonlySet<string>;
}

export const NOTHING_BESIDE: FacesBeside = {
  medals: new Set(),
  previews: new Set(),
};

/**
 * «Последни»: earned levels by their day, newest first. A day with one
 * level is that family, captioned with the day; a day with several is ONE
 * item — the DS's stack, titled by the family on its face and how many
 * more the day holds («Лятна събота +1»), captioned «13.06» — opening that
 * day's scope. One count, once, and the date is always the caption, so the
 * rail's timeline reads along one line.
 *
 * A family shows once, on the newest day it moved: its medal already wears
 * its highest level, so an older day repeating it would draw the same face
 * twice (the rail's one rule, §3.3). A day whose every family is already
 * on the rail is left out; the rail stops at eight items.
 *
 * A day's face is the newest of its families whose face nothing near it
 * draws yet (wave D r5): not a face the rail already shows, nor the season
 * card's medal — the summer track's rosette at III over the autumn card's
 * rosette read as one medal at two levels — and, failing that, not one of
 * the card's small previews either. Only when every family of the day
 * clashes does its newest stay the face.
 */
export function latestTiles(
  data: AchievementsData,
  ctx: AchievementsContext,
  beside: FacesBeside = NOTHING_BESIDE,
): readonly AchievementTileVm[] {
  const words = ctx.words;
  const faces = new Set<string>();
  const tiles: AchievementTileVm[] = [];
  const push = (tile: AchievementTileVm) => {
    tiles.push(tile);
    faces.add(faceOf(tile.medal));
  };
  // A family once, on the newest day it moved; a day with nothing fresh is
  // left out (`StandingSystem.recentFreshLevelsByDay`).
  for (const day of StandingSystem.recentFreshLevelsByDay(progressList(data))) {
    if (tiles.length >= RAIL_LIMIT) break;
    const newest = day.fresh[0];
    if (newest === undefined) continue;
    const short = formatDayShort(day.localDate, data.today, words.lang);
    if (day.levels.length === 1) {
      const series = LoyaltyCatalogSystem.series(
        data.catalog,
        newest.badgeSeriesId,
      );
      if (series === null) continue;
      push(
        familyTile(series, data, ctx, {
          caption: short,
          meter: false,
          markNew: true,
        }),
      );
      continue;
    }
    const series = day.fresh
      .flatMap((level, index) => {
        const family = LoyaltyCatalogSystem.series(
          data.catalog,
          level.badgeSeriesId,
        );
        if (family === null) return [];
        const face = familyFace(family, data, ctx);
        const clash =
          faces.has(face) || beside.medals.has(face)
            ? 2
            : beside.previews.has(face)
              ? 1
              : 0;
        return [{ family, index, clash }];
      })
      .sort((a, b) => a.clash - b.clash || a.index - b.index)[0]?.family;
    if (series === undefined) continue;
    // What on the title line, when on the caption line — the single tile's
    // grammar, so every date on the rail sits on one line to scan: the
    // face's family and the day's other levels, counted once («В ритъм
    // +2», the count bound to the name), over «28.09».
    const count = day.levels.length;
    const medal = medalVm(series, data, ctx, {
      title: `${LocalizedText.pick(series.title, localeOf(ctx))}\u00a0+${formatCount(
        count - 1,
        words.lang,
      )}`,
      caption: short,
      meter: false,
    });
    const isNew = StandingSystem.isNewSince(
      newest.earnedAtUtcMs,
      data.previousVisitUtcMs,
    );
    push({
      key: day.localDate,
      medal: {
        ...medal,
        isNew,
        accessibleName:
          words.achievements.dayGroupName(
            formatDayLong(day.localDate, data.today, words.lang),
            count,
          ) + (isNew ? words.achievement.newSuffix : ''),
      },
      opens: { achievementScope: AchievementScope.Day, day: day.localDate },
    });
  }
  return tiles;
}
