import type {
  ArticleCopy,
  ArticleState,
} from '@creativo/domains/marketing/components';
import type {
  ArticleId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/** One versioned document. Every field becomes public on publication. */
export type Article = ArticleCopy & {
  readonly id: ArticleId;
  readonly articleRevision: number;
  readonly articleState: ArticleState;
  readonly writtenAtUtcMs: UtcEpochMs;
};
