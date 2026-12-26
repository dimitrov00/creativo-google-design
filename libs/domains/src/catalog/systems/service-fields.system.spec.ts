import { describe, expect, it } from 'vitest';
import { ServiceCategoryId } from '@creativo/domains/foundation/primitives';
import { cents, serviceFixture } from '@creativo/domains/booking/testing';
import { deepFreeze, textFixture } from '@creativo/domains/contracts/testing';
import { ServiceFieldsSystem } from './service-fields.system';

/* A service's own fields compared and cut — what a save, a draft and a
 * scheduled change's fold all write by. */

const stored = serviceFixture({});

describe('ServiceFieldsSystem', () => {
  it('names nothing when the fields are the stored ones', () => {
    expect(ServiceFieldsSystem.changedOf(stored, { ...stored })).toEqual([]);
  });

  it('names the changed fields ascending, comparing words by value', () => {
    expect(
      ServiceFieldsSystem.changedOf(stored, {
        ...stored,
        name: { ...stored.name },
        description: textFixture('Other', 'Друго'),
        priceCents: cents(stored.priceCents + 100),
        categoryId: ServiceCategoryId.of('beard'),
      }),
    ).toEqual(['categoryId', 'description', 'priceCents']);
  });

  it('cuts the named fields into a root-field update', () => {
    expect(
      ServiceFieldsSystem.valuesOf(stored, ['priceCents', 'currency']),
    ).toEqual({ priceCents: stored.priceCents, currency: stored.currency });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const a = deepFreeze(serviceFixture({}));
    const b = deepFreeze({ ...a, priceCents: cents(1) });
    expect(ServiceFieldsSystem.changedOf(a, b)).toEqual(
      ServiceFieldsSystem.changedOf(a, b),
    );
  });
});
