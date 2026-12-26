import {
  type CollectionReference,
  documentId,
  query,
  where,
} from 'firebase/firestore';
import { Result } from '@creativo/domains/foundation/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { readQuery } from './observe';

/** Firestore's cap on the values of one `in` filter. */
const IN_FILTER_MAX = 30;

/** `ids`, each once, in chunks one `in` filter can carry. */
function chunksOf<Id extends string>(
  ids: readonly Id[],
  size: number,
): readonly (readonly Id[])[] {
  const distinct = [...new Set(ids)];
  const chunks: Id[][] = [];
  for (let start = 0; start < distinct.length; start += size) {
    chunks.push(distinct.slice(start, start + size));
  }
  return chunks;
}

/**
 * The documents of `ids` in one collection — `documentId() in`, thirty ids
 * a query, all asked at once — and NO other filter. An id with no document
 * is simply not answered; no ids, no read; one refused query fails the
 * whole read.
 */
export async function readByIds<E>(
  ref: CollectionReference,
  ids: readonly string[],
  path: string,
): Promise<Result<readonly E[], RepositoryError>> {
  const batches = await Promise.all(
    chunksOf(ids, IN_FILTER_MAX).map((batch) =>
      readQuery<E>(query(ref, where(documentId(), 'in', batch)), path),
    ),
  );
  const found: E[] = [];
  for (const batch of batches) {
    if (!batch.ok) return batch;
    found.push(...batch.value);
  }
  return Result.ok(found);
}
