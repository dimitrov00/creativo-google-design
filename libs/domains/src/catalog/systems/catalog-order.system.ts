import { Result } from '@creativo/domains/foundation/primitives';
import { CatalogError } from '@creativo/domains/catalog/errors';

/** One document moved to a new place. */
export type Placed<I> = { readonly id: I; readonly sortOrder: number };

/**
 * The places the documents named take, in the order sent: the `sortOrder`
 * values they hold between them, ascending — strictly rising, so two that
 * shared a place come apart — and only the documents whose place changes.
 */
export function permuted<I extends string, E>(
  documents: readonly { readonly id: I; readonly sortOrder: number }[],
  ids: readonly I[],
  unknown: (id: I) => E,
  field: string,
): Result<readonly Placed<I>[], E | CatalogError.EditInvalidInput> {
  const named: { readonly id: I; readonly sortOrder: number }[] = [];
  for (const id of ids) {
    if (named.some((document) => document.id === id)) {
      return Result.err(CatalogError.editInvalidInput(field));
    }
    const found = documents.find((document) => document.id === id);
    if (found === undefined) return Result.err(unknown(id));
    named.push(found);
  }
  const places = named.map((document) => document.sortOrder);
  places.sort((a, b) => a - b);
  for (let i = 1; i < places.length; i++) {
    const previous = places[i - 1] as number;
    if ((places[i] as number) <= previous) places[i] = previous + 1;
  }
  const moved: Placed<I>[] = [];
  for (let i = 0; i < named.length; i++) {
    const document = named[i] as { readonly id: I; readonly sortOrder: number };
    const sortOrder = places[i] as number;
    if (document.sortOrder !== sortOrder) {
      moved.push({ id: document.id, sortOrder });
    }
  }
  return Result.ok(moved);
}
