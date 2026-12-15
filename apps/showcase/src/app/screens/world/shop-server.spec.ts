import { CapacityEntry, StaffPermissions } from '@core/components';
import type { CapacityMonth } from '@core/entities';
import { LocalDate, MinuteCount } from '@core/primitives';
import {
  ANALYTICS_FIXTURE_BARBERS,
  ANALYTICS_FIXTURE_SHOPS,
  type MemoryStore,
} from '@core/testing';
import { callerOf } from '../frame/frame-shop';
import { DataState } from './frame-settings';
import { storedUsers } from './people';
import { shopOf } from './shop';
import { SHOP_ACTS } from './shop-acts';
import { perform, sweepCapacity } from './shop-server';
import { storeOf, tablesOf } from './shop-store';
import { SHOWCASE_CLOCK } from './showcase-clock';

const { ivan } = ANALYTICS_FIXTURE_BARBERS;
const { centre } = ANALYTICS_FIXTURE_SHOPS;
const TODAY = SHOWCASE_CLOCK.today;
/** A Tuesday under the specs' pin: Ivan works the Centre on it. */
const TOMORROW = LocalDate.addDays(TODAY, 1);

const months = (store: MemoryStore): readonly CapacityMonth[] =>
  tablesOf(store).capacityMonths;

/** Ivan's free minutes at the Centre on `day`, as Book's calendar reads them. */
function ivanFreeOn(store: MemoryStore, day: LocalDate): MinuteCount {
  const month = months(store).find((entry) => entry.id === day.slice(0, 7));
  return month === undefined
    ? MinuteCount.ZERO
    : CapacityEntry.freeMinutesOn(month.entries, day, [ivan], centre);
}

describe('Book’s calendar months in the showcase', () => {
  let store: MemoryStore;
  let policy: ReturnType<typeof shopOf>['policy'];

  beforeEach(() => {
    const shop = shopOf(DataState.LivedIn);
    policy = shop.policy;
    store = storeOf(shop, storedUsers(), StaffPermissions.UNSET);
  });

  it('opens with none, so every day but today would be grey', () => {
    expect(months(store)).toEqual([]);
  });

  it('are swept as production’s 03:00 sweep leaves them, from today on', async () => {
    await sweepCapacity(store, policy);

    const ids = months(store).map((month) => month.id);
    expect(ids[0]).toBe(TODAY.slice(0, 7));
    expect(ids.length).toBeGreaterThan(1);
    expect(ivanFreeOn(store, TOMORROW)).toBeGreaterThan(0);
  });

  it('are swept again after an act that wrote, so a booked chair is taken', async () => {
    await sweepCapacity(store, policy);
    const before = ivanFreeOn(store, TOMORROW);

    const act = SHOP_ACTS['petar-books-a-fade'];
    const answer = await perform(store, policy, act, callerOf(act.persona));

    expect(answer.ok).toBe(true);
    expect(ivanFreeOn(store, TOMORROW)).toBeLessThan(before);
  });
});
