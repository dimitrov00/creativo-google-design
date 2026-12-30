import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type {
  ArticleId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ArticleState } from '@creativo/domains/marketing/components';
import type { Article } from './article.entity';

type IsNever<T> = [T] extends [never] ? true : false;

export const articleNotNever: IsNever<Article> = false;
export const articleFlat: AllTrue<NoNested<Article>> = true;

declare const article: Article;
export const articleId: ArticleId = article.id;
export const timestamp: UtcEpochMs = article.writtenAtUtcMs;

// Both states carry the two translations, with no private fields added at publication.
if (article.articleState === ArticleState.Published) {
  void article.bodyBg;
  void article.bodyEn;
} else {
  const draft: typeof ArticleState.Draft = article.articleState;
  void draft;
}
