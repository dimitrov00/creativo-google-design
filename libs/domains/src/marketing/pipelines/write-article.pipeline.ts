import { RepositoryError } from '@creativo/domains/contracts/errors';
import type { ClockPorts } from '@creativo/domains/contracts/ports';
import { Result } from '@creativo/domains/foundation/primitives';
import type { ArticlePorts } from '@creativo/domains/marketing/ports';
import {
  ArticleSystem,
  type ArticleEdit,
} from '@creativo/domains/marketing/systems';

/** The editor passes its observed version. Firestore rules check revision,
 * role and transition atomically against the current stored document. */
export const writeArticle =
  (ports: ArticlePorts & ClockPorts) => async (edit: ArticleEdit) => {
    const next = ArticleSystem.decide(edit, ports.nowUtcMs());
    if (!next) return Result.err(RepositoryError.malformed(null, 'article'));
    const saved = await ports.saveArticle(next);
    return saved.ok ? Result.ok(next) : saved;
  };
