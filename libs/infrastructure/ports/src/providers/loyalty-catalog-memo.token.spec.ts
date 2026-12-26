import { expect, it } from 'vitest';
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Result } from '@creativo/domains/foundation/primitives';
import { localDate } from '@creativo/domains/contracts/testing';
import { loyaltyCatalogFixture } from '@creativo/domains/loyalty/testing';
import { type LoyaltyCatalogRead } from '@creativo/infrastructure/data-access';
import { LOYALTY_CATALOG_MEMO } from './loyalty-catalog-memo.token';
const TODAY = localDate('2026-09-28');
const aRead = (): LoyaltyCatalogRead =>
  Promise.resolve(Result.ok(loyaltyCatalogFixture()));

it('is ONE memo for the session: the root token answers the same one in every injector', () => {
  const root = TestBed.inject(EnvironmentInjector);
  const catalogue = createEnvironmentInjector([], root).get(
    LOYALTY_CATALOG_MEMO,
  );
  const gateway = createEnvironmentInjector([], root).get(LOYALTY_CATALOG_MEMO);
  const read = aRead();

  catalogue.keep(read, TODAY);
  expect(gateway.readOn(TODAY)).toBe(read);

  gateway.invalidate();
  expect(catalogue.readOn(TODAY)).toBeNull();
  expect(gateway).toBe(TestBed.inject(LOYALTY_CATALOG_MEMO));
});
