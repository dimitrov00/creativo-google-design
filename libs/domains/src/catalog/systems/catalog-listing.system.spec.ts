import { describe, expect, it } from 'vitest';
import {
  ServiceLifecycle,
  ServiceStatus,
} from '@creativo/domains/catalog/components';
import {
  BarberId,
  LocationId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import {
  barberFixture,
  FIXTURE_TERMS,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { deepFreeze, localDate } from '@creativo/domains/contracts/testing';
import { CatalogListingSystem } from './catalog-listing.system';

const ivan = BarberId.of('b-ivan');
const petar = BarberId.of('b-petar');
const offering = (barberId: BarberId) => ({
  barberId,
  overrides: [],
  ...FIXTURE_TERMS,
});

describe('CatalogListingSystem.listedServices', () => {
  const listed = [barberFixture({ id: ivan })];
  const everyone = serviceFixture({ id: ServiceId.of('svc-a'), offerings: [] });
  const ivansOnly = serviceFixture({
    id: ServiceId.of('svc-b'),
    offerings: [offering(ivan)],
  });
  const shared = serviceFixture({
    id: ServiceId.of('svc-c'),
    offerings: [offering(petar), offering(ivan)],
  });
  const petarsOnly = serviceFixture({
    id: ServiceId.of('svc-d'),
    offerings: [offering(petar)],
  });

  it('restricts both the service and its terms to the chosen shop without changing the catalog', () => {
    const here = LocationId.of('centre');
    const away = LocationId.of('mladost');
    const chairs = deepFreeze([
      barberFixture({ id: ivan, locationIds: [] }),
      barberFixture({ id: petar, locationIds: [away] }),
    ]);
    const offers = deepFreeze([
      { ...everyone, locationIds: [away] },
      { ...shared, locationIds: [] },
      { ...petarsOnly, locationIds: [] },
    ]);
    const actual = CatalogListingSystem.atLocation(offers, chairs, here);
    expect(actual).toEqual([
      { ...shared, locationIds: [], offerings: [offering(ivan)] },
    ]);
    expect(CatalogListingSystem.atLocation(offers, chairs, here)).toEqual(
      actual,
    );
    expect(CatalogListingSystem.atLocation(offers, chairs, away)).toEqual(
      offers,
    );
  });

  it('keeps a service everyone performs, and one only listed barbers perform — the same objects', () => {
    const out = CatalogListingSystem.listedServices(
      [everyone, ivansOnly],
      listed,
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toBe(everyone);
    expect(out[1]).toBe(ivansOnly);
  });

  it('drops an unlisted performer from a shared service, and drops a service only unlisted barbers perform', () => {
    const out = CatalogListingSystem.listedServices(
      [shared, petarsOnly],
      listed,
    );
    expect(out.map((service) => service.id)).toEqual([ServiceId.of('svc-c')]);
    expect(out[0]?.offerings.map((entry) => entry.barberId)).toEqual([ivan]);
  });

  it('drops a service nobody may book yet or any more — a draft, an upcoming one, an archived one', () => {
    const draft = serviceFixture({
      id: ServiceId.of('svc-draft'),
      offerings: [],
      ...ServiceLifecycle.draft(),
    });
    const upcoming = serviceFixture({
      id: ServiceId.of('svc-upcoming'),
      offerings: [offering(ivan)],
      ...ServiceLifecycle.upcoming(localDate('2027-03-01')),
    });
    const archived = serviceFixture({
      id: ServiceId.of('svc-archived'),
      offerings: [],
      serviceStatus: ServiceStatus.Archived,
    });
    const out = CatalogListingSystem.listedServices(
      [draft, everyone, upcoming, archived],
      listed,
    );
    expect(out).toEqual([everyone]);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const services = deepFreeze([everyone, shared, petarsOnly]);
    const barbers = deepFreeze(listed);
    const once = CatalogListingSystem.listedServices(services, barbers);
    expect(CatalogListingSystem.listedServices(services, barbers)).toEqual(
      once,
    );
  });
});
