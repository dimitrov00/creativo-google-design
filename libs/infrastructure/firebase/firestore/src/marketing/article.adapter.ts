import {
  type Firestore,
  collection,
  doc,
  limit,
  orderBy,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import { Collections } from '@creativo/domains/contracts/entities';
import { ArticleState } from '@creativo/domains/marketing/components';
import type { Article } from '@creativo/domains/marketing/entities';
import type { ArticlePorts } from '@creativo/domains/marketing/ports';
import {
  attemptWrite,
  observeConfirmedQuery,
  type ReadGuard,
} from '../internal/observe';

/** A single document per article. The rules require a consecutive revision
 * and unchanged text on publication and withdrawal. A transaction reads
 * from the server so a disconnected editor cannot queue a publication. */
export const articlePorts = (
  db: Firestore,
  guard: ReadGuard,
): ArticlePorts => ({
  observeArticles: (publishedOnly, count) =>
    observeConfirmedQuery<Article>(
      query(
        collection(db, Collections.Articles),
        ...(publishedOnly
          ? [where('articleState', '==', ArticleState.Published)]
          : []),
        orderBy('writtenAtUtcMs', 'desc'),
        limit(count),
      ),
      Collections.Articles,
      guard,
    ),
  saveArticle: ({ id, ...body }) => {
    const ref = doc(db, Collections.Articles, id);
    return attemptWrite(ref.path, () =>
      runTransaction(db, async (tx) => {
        await tx.get(ref);
        tx.set(ref, body);
      }),
    );
  },
});
