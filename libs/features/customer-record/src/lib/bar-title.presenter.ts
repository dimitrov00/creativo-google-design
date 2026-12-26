import {
  BadgeSeriesId,
  type LocalDate,
} from '@creativo/domains/foundation/primitives';
import { LocalizedText } from '@creativo/domains/catalog/components';
import { localeFor } from '@creativo/infrastructure/i18n';
import { formatDayShort } from '@creativo/ui/foundations/formatting';
import {
  achievementScopeOf,
  scopeTitleOf,
  seriesById,
} from './achievements.presenter';
import { AchievementScope, ClientCardPage } from './client-card.contracts';
import type { ClientCardWords } from './client-card.words';
import type { AchievementsData } from './client-pages.vm';

/** What the titles of the client stack's pages are worded from. */
export interface BarTitleInput {
  readonly words: ClientCardWords;
  /** The person's name as the card shows it. */
  readonly displayName: string | null;
  /** The medals' data; `null` until it is read. */
  readonly achievements: AchievementsData | null;
  /** The shop's day; `null` until its zone is known. */
  readonly today: LocalDate | null;
  /** The date under the photo the page shows; `null` when it is not read. */
  readonly photoDate: string | null;
}

/**
 * The compact title of a page in the client stack: the person on `client`,
 * the page's name on the module pages, the scope's or the family's title on
 * `achievementCategory` / `achievementDetail`, the date on a `photo`. `null`
 * for data not loaded yet.
 */
export function barTitleOf(
  page: ClientCardPage,
  subjectId: string | null,
  input: BarTitleInput,
): string | null {
  const { words, achievements } = input;
  switch (page) {
    case ClientCardPage.Client:
      return input.displayName;
    case ClientCardPage.ClientLoyalty:
      return words.loyalty.title;
    case ClientCardPage.ClientAchievements:
      return words.achievements.title;
    case ClientCardPage.ClientHistory:
      return words.visitsModule.title;
    case ClientCardPage.ClientLedger:
      return words.ledgerPage.title;
    case ClientCardPage.ClientRecords:
      return words.achievements.records;
    case ClientCardPage.AchievementCategory: {
      const scope = subjectId === null ? null : achievementScopeOf(subjectId);
      if (scope === null) return null;
      if (achievements !== null)
        return scopeTitleOf(achievements, scope, words);
      if (scope.achievementScope === AchievementScope.Archive) {
        return words.achievements.archive;
      }
      if (
        scope.achievementScope === AchievementScope.Day &&
        input.today !== null
      ) {
        return words.achievements.dayTitle(
          formatDayShort(scope.day, input.today, words.lang),
        );
      }
      return null;
    }
    case ClientCardPage.AchievementDetail: {
      const series =
        subjectId === null || achievements === null
          ? null
          : seriesById(achievements, BadgeSeriesId.of(subjectId));
      return series === null
        ? null
        : LocalizedText.pick(series.title, localeFor(words.lang));
    }
    case ClientCardPage.Photo:
      return input.photoDate;
  }
}
