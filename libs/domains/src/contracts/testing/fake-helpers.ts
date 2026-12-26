import { defer, of, type Observable } from 'rxjs';
import { Result } from '@creativo/domains/foundation/primitives';
import type { MemoryStore } from './test-support';

/** One emission of `value()` as read at subscription time, as a stream port answers. */
export function stream<T>(value: () => T): Observable<Result.Ok<T>> {
  return defer(() => of(Result.ok(value())));
}

export function byString(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function bySortOrder<E extends { readonly sortOrder: number }>(
  a: E,
  b: E,
): number {
  return a.sortOrder - b.sortOrder;
}

/**
 * Firestore's order on `orderBy(field)`: the field, then — on a tie — the
 * document id in the direction of the LAST `orderBy` (`__name__`).
 */
export function byFieldThenId<E extends { readonly id: string }>(
  field: (entry: E) => number,
  direction: 1 | -1,
): (a: E, b: E) => number {
  return (a, b) => direction * (field(a) - field(b) || byString(a.id, b.id));
}

/** Every entity of one collection in the world's store, by id. */
export function entitiesOf<E>(
  store: MemoryStore,
  collection: string,
): readonly E[] {
  const prefix = `${collection}/`;
  const found: { readonly id: string; readonly entity: E }[] = [];
  for (const [key, body] of store) {
    if (!key.startsWith(prefix)) continue;
    const id = key.slice(prefix.length);
    if (id.includes('/')) continue;
    found.push({ id, entity: { id, ...body } as E });
  }
  return found
    .sort((a, b) => byString(a.id, b.id))
    .map((entry) => entry.entity);
}
