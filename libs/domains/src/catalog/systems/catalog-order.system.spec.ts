import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@creativo/domains/contracts/testing';
import { CatalogError } from '@creativo/domains/catalog/errors';
import { Result, ServiceId } from '@creativo/domains/foundation/primitives';
import { permuted } from './catalog-order.system';

describe('catalog order', () => {
  const a = ServiceId.of('a');
  const b = ServiceId.of('b');
  const c = ServiceId.of('c');
  const docs = deepFreeze([
    { id: a, sortOrder: 3 },
    { id: b, sortOrder: 3 },
    { id: c, sortOrder: 8 },
  ]);
  const order = (ids: readonly ServiceId[]) =>
    permuted(docs, ids, CatalogError.serviceNotFound, 'serviceIds');

  it('orders ties deterministically without changing the source or unchanged records', () => {
    const ids = deepFreeze([b, a, c]);
    const expected = Result.ok([{ id: a, sortOrder: 4 }]);
    expect(order(ids)).toEqual(expected);
    expect(order(ids)).toEqual(expected);
    expect(order([a, c])).toEqual(Result.ok([]));
    expect(order([])).toEqual(Result.ok([]));
  });

  it('refuses duplicates and missing documents before writing anything', () => {
    const missing = ServiceId.of('missing');
    expect(order([b, b])).toEqual(
      Result.err(CatalogError.editInvalidInput('serviceIds')),
    );
    expect(order([c, missing])).toEqual(
      Result.err(CatalogError.serviceNotFound(missing)),
    );
  });
});
