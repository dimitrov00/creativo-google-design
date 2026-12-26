import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  domainBreach,
  domainEntries,
  domainFile,
  DOMAIN_SRC,
} from './domain-imports.mjs';
import { extractImports, TIER_IMPORTS } from './check-layering.mjs';

const root = DOMAIN_SRC + '/';
const booking = root + 'booking/systems/availability.system.ts';
const price = root + 'catalog/systems/price.system.ts';
const foundation = root + 'foundation/systems/math.system.ts';
const index = root + 'booking/systems/appointment-index.system.ts';
const files = [
  booking,
  price,
  foundation,
  index,
  root + 'booking/systems/availability.system.spec.ts',
  root + 'booking/systems/index.ts',
  root + 'scheduling/pipelines/shop-zone-read.pipeline.ts',
  root + 'scheduling/pipelines/resolve-shop-zone.pipeline.ts',
  root + 'team/ports/access.port.ts',
  root + 'team/testing/roster.fakes.ts',
  root + 'catalog/systems/price-table.system.ts',
];
const entries = domainEntries(new Set(files));
const check = (path, target, spec = false) =>
  domainBreach(path, target, entries, TIER_IMPORTS, spec);

describe('domain entry ownership', () => {
  it('derives single-file, ordinary and focused entries without counting specs or barrels', () => {
    assert.equal(
      entries.get('@creativo/domains/booking/systems').path,
      booking,
    );
    assert.equal(entries.get('@creativo/domains/booking/indexing').path, index);
    assert.equal(
      entries.get('@creativo/domains/catalog/systems').path,
      root + 'catalog/systems/index.ts',
    );
    const zone = entries.get('@creativo/domains/scheduling/zone');
    assert.equal(zone.path, root + 'scheduling/pipelines/zone.api.ts');
    assert.equal(
      domainFile(zone.path).alias,
      '@creativo/domains/scheduling/zone',
    );
    assert.equal(zone.tier, 'pipelines');
    assert.equal(domainFile(root + 'index.ts'), null);
    assert.equal(domainFile(root + 'unowned/systems/x.ts'), null);
  });

  it('allows direct siblings and independent systems across owners', () => {
    assert.equal(check(booking, './appointment-index.system'), null);
    assert.equal(check(booking, '@creativo/domains/catalog/systems'), null);
    assert.equal(check(price, '@creativo/domains/booking/indexing'), null);
  });

  it('rejects upward, private, self, product and test-only imports', () => {
    for (const path of [
      '@creativo/domains/booking/systems',
      '@creativo/domains/team/ports',
      '@creativo/domains/scheduling/zone',
      '@creativo/domains/team/testing',
      '@creativo/domains/catalog/systems/private',
      '@creativo/ui/foundations',
      '@creativo/features/session',
      './nested/../price',
      '../price',
      './index',
    ])
      assert.ok(check(booking, path), path);
    assert.ok(check(foundation, '@creativo/domains/booking/systems'));
    assert.equal(check(booking, '@creativo/domains/team/testing', true), null);
  });

  it('checks dynamic imports, type queries and re-exports too', () => {
    const references = extractImports(
      booking,
      [
        "export * from '@creativo/domains/team/ports';",
        "const value = import('@creativo/domains/scheduling/zone');",
        "type Contract = import('@creativo/domains/team/ports').Port;",
      ].join('\n'),
    );
    assert.equal(references.length, 3);
    for (const { specifier } of references)
      assert.ok(check(booking, specifier));
  });
});
