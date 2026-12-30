import { describe, expect, it } from 'vitest';
import { at, locationFixture } from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  localDate,
} from '@creativo/domains/contracts/testing';
import {
  LocationClosureId,
  LocationId,
} from '@creativo/domains/foundation/primitives';
import { ShopOpening } from '@creativo/domains/scheduling/components';
import { LocationClosuresSystem as closures } from './location-closures.system';
import { RosterSystem } from './roster.system';

describe('LocationClosuresSystem', () => {
  it('applies departures only on the closed date and at the named shop, with no change to either week', () => {
    const shop = locationFixture();
    const shops = deepFreeze([
      shop,
      locationFixture({ id: LocationId.of('other') }),
    ]);
    const closed = deepFreeze({
      id: LocationClosureId.forDay(shop.id, FIXTURE_TODAY),
      locationId: shop.id,
      localDate: FIXTURE_TODAY,
      utcEpochMs: FIXTURE_NOW_UTC_MS,
      writeOperationId: null,
    });
    const view = closures.withDates(shops, [closed]);
    expect(view).toEqual(closures.withDates(shops, [closed]));
    expect(RosterSystem.shopHoursOn(view, FIXTURE_TODAY)[0]?.hours).toEqual([]);
    expect(
      RosterSystem.shopHoursOn(view, FIXTURE_TODAY)[1]?.hours,
    ).toHaveLength(1);
    expect(
      RosterSystem.shopHoursOn(view, localDate('2026-10-05'))[0]?.hours,
    ).toHaveLength(1);
    expect(
      RosterSystem.shopDayHours(
        closures.placementWeek(shop, closed),
        FIXTURE_TODAY,
      ),
    ).toEqual([]);
    expect(
      RosterSystem.shopOpeningAt(shop.openingHours, FIXTURE_TODAY, at(10), [
        FIXTURE_TODAY,
      ]),
    ).toEqual({
      shopOpening: ShopOpening.OpensOn,
      atMinutes: at(9),
      localDate: localDate('2026-09-29'),
    });
  });
});
