import {
  CapacityEntry,
  type CatalogCall,
  CatalogEdit,
  StaffPermissions,
} from '@core/components';
import type { CapacityMonth } from '@core/entities';
import { Callables } from '@core/ports';
import {
  ClientOperationId,
  LocalDate,
  MinuteCount,
  ServiceId,
  ServiceVariantId,
} from '@core/primitives';
import { OfferingPriceSystem, ServiceScheduleSystem } from '@core/systems';
import {
  ANALYTICS_FIXTURE_BARBERS,
  ANALYTICS_FIXTURE_SHOPS,
  type MemoryStore,
} from '@core/testing';
import { callerOf } from '../frame/frame-shop';
import { DataState, Persona } from './frame-settings';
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

describe('the Services screen’s variants in the showcase', () => {
  const FADE = ServiceId.of('svc-fade');
  const ADDED = 'op-variant-long-000001';

  /** One act on the catalogue, as the service sheet sends it, by the owner. */
  const edit = (
    store: MemoryStore,
    policy: ReturnType<typeof shopOf>['policy'],
    operationId: string,
    request: CatalogCall.Request,
  ) => {
    const op = ClientOperationId.parse(operationId);
    if (!op.ok) throw new Error(operationId);
    return perform(
      store,
      policy,
      {
        callable: Callables.EditCatalog,
        input: { ...request, operationId: op.value },
        operationId,
      },
      callerOf(Persona.Owner),
    );
  };
  const fade = (store: MemoryStore) =>
    tablesOf(store).services.find((service) => service.id === FADE);

  it('adds, reprices and removes a variant through the same pipeline the callable runs', async () => {
    const shop = shopOf(DataState.LivedIn);
    const store = storeOf(shop, storedUsers(), StaffPermissions.UNSET);

    const added = await edit(store, shop.policy, ADDED, {
      catalogEdit: CatalogEdit.AddVariant,
      serviceId: FADE,
      variantName: { en: 'Long hair', bg: 'Дълга коса' },
      variantIcon: null,
      priceCents: 3800,
      currency: 'EUR',
      durationMinutes: 55,
      setupMinutes: 0,
      cleanupMinutes: 0,
    });
    expect(added.ok).toBe(true);
    const long = ServiceVariantId.of(ADDED);
    const stored = fade(store);
    expect(stored?.variants.map((variant) => variant.variantId)).toEqual([
      long,
    ]);
    // Every barber performs the fade at their own base, which the variant
    // never reprices; nobody named quotes the variant's own.
    if (stored === undefined) throw new Error('no fade');
    const ivan = stored.offerings[0]?.barberId ?? null;
    expect(OfferingPriceSystem.price(stored, ivan, long).amountCents).toBe(
      3200,
    );
    expect(OfferingPriceSystem.price(stored, null, long).amountCents).toBe(
      3800,
    );

    const removed = await edit(store, shop.policy, 'op-variant-gone-000002', {
      catalogEdit: CatalogEdit.RemoveVariant,
      serviceId: FADE,
      variantId: long,
    });
    expect(removed.ok).toBe(true);
    expect(fade(store)?.variants).toEqual([]);
  });

  it('keeps a draft private and schedules a change, which the booking quotes from its day on', async () => {
    const shop = shopOf(DataState.LivedIn);
    const store = storeOf(shop, storedUsers(), StaffPermissions.UNSET);
    const stored = fade(store);
    if (stored === undefined) throw new Error('no fade');
    const fields = {
      name: stored.name,
      description: stored.description,
      categoryId: stored.categoryId,
      priceCents: 3600,
      currency: stored.currency,
      durationMinutes: stored.durationMinutes,
      setupMinutes: stored.setupMinutes,
      cleanupMinutes: stored.cleanupMinutes,
    };

    const drafted = await edit(store, shop.policy, 'op-draft-fade-000003', {
      catalogEdit: CatalogEdit.SaveServiceDraft,
      serviceId: FADE,
      ...fields,
    });
    expect(drafted.ok).toBe(true);
    expect(tablesOf(store).serviceDrafts.map((draft) => draft.id)).toEqual([
      FADE,
    ]);

    const scheduled = await edit(store, shop.policy, 'op-sched-fade-000004', {
      catalogEdit: CatalogEdit.ScheduleServiceChange,
      serviceId: FADE,
      fromLocalDate: TOMORROW,
      ...fields,
    });
    expect(scheduled.ok).toBe(true);
    // Scheduling publishes the draft: it leaves with the act.
    expect(tablesOf(store).serviceDrafts).toEqual([]);
    const changed = fade(store);
    if (changed === undefined) throw new Error('no fade');
    expect(changed.scheduledFromLocalDate).toBe(TOMORROW);
    // Nobody named quotes the service's own terms: the old today, the new
    // from tomorrow (a barber's own price is never scheduled).
    const quoted = (day: LocalDate) =>
      OfferingPriceSystem.price(
        ServiceScheduleSystem.asOf(changed, day),
        null,
        null,
      ).amountCents;
    expect(quoted(TODAY)).toBe(stored.priceCents);
    expect(quoted(TOMORROW)).toBe(3600);
  });
});
