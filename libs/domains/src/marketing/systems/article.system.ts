import {
  ArticleAction,
  ArticleCopy,
  ArticleState,
} from '@creativo/domains/marketing/components';
import type { Article } from '@creativo/domains/marketing/entities';
import {
  type ArticleId,
  type UtcEpochMs,
  Locale,
} from '@creativo/domains/foundation/primitives';

export type ArticleEdit = {
  readonly id: ArticleId;
  readonly previous: Article | null;
  readonly copy: ArticleCopy;
  readonly articleAction: ArticleAction;
};

/** Publishing is a state change on the exact bilingual draft reviewed.
 * To edit public copy, withdraw it first. Each step advances the revision. */
export const ArticleSystem = {
  page: 12,
  pageOf(entries: readonly Article[], count: number) {
    return { rows: entries.slice(0, count), more: entries.length > count };
  },
  language(article: ArticleCopy, locale: Locale) {
    return locale === Locale.Bg
      ? { title: article.titleBg, body: article.bodyBg }
      : { title: article.titleEn, body: article.bodyEn };
  },
  stale(previous: Article, articles: readonly Article[]): boolean {
    return (
      articles.find((row) => row.id === previous.id)?.articleRevision !==
      previous.articleRevision
    );
  },
  decide(edit: ArticleEdit, now: UtcEpochMs): Article | null {
    const { id, previous, copy, articleAction } = edit;
    if (
      !ArticleCopy.valid(copy) ||
      (previous && (previous.id !== id || !ArticleCopy.validDocument(previous)))
    )
      return null;
    switch (articleAction) {
      case ArticleAction.Save:
        if (previous && previous.articleState !== ArticleState.Draft)
          return null;
        break;
      case ArticleAction.Publish:
        if (
          previous?.articleState !== ArticleState.Draft ||
          !ArticleCopy.complete(copy) ||
          !ArticleCopy.same(previous, copy)
        )
          return null;
        break;
      case ArticleAction.Withdraw:
        if (
          previous?.articleState !== ArticleState.Published ||
          !ArticleCopy.same(previous, copy)
        )
          return null;
        break;
      default:
        return null;
    }
    const article = {
      id,
      articleState:
        articleAction === ArticleAction.Publish
          ? ArticleState.Published
          : ArticleState.Draft,
      articleRevision: (previous?.articleRevision ?? 0) + 1,
      writtenAtUtcMs: now,
      titleBg:
        articleAction === ArticleAction.Save
          ? copy.titleBg.trim()
          : copy.titleBg,
      titleEn:
        articleAction === ArticleAction.Save
          ? copy.titleEn.trim()
          : copy.titleEn,
      bodyBg:
        articleAction === ArticleAction.Save ? copy.bodyBg.trim() : copy.bodyBg,
      bodyEn:
        articleAction === ArticleAction.Save ? copy.bodyEn.trim() : copy.bodyEn,
    };
    return ArticleCopy.validDocument(article) ? article : null;
  },
} as const;
