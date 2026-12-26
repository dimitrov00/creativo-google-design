import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ClientStatsRecord,
  Customer,
} from '@creativo/domains/customers/entities';
import { LoadSlice, LoadState, PagingState } from '@creativo/shared/view-state';
import {
  clientFixture,
  clientListBed,
  erasedClient,
  figuresFixture,
} from './client-list-bed.spec-support';
import { ClientListStore } from './client-list.store';

const ANNA = clientFixture('cus_anna', 'Анна Петрова', '+359888000001');
const BORIS = clientFixture('cus_boris', 'Борис Колев', '+359888000002');
const MARIA = clientFixture('cus_maria', 'Мария Иванова', '+359888000003');

/** A shop of `count` clients, whose names sort as they are numbered. */
const crowd = (count: number): readonly Customer[] =>
  Array.from({ length: count }, (_, index) => {
    const number = String(index).padStart(3, '0');
    return clientFixture(`cus_${number}`, `Клиент ${number}`);
  });

const flush = () => vi.advanceTimersByTimeAsync(0);
const rest = () => vi.advanceTimersByTimeAsync(300);

async function open(
  customers: readonly Customer[],
  stats: readonly ClientStatsRecord[] = [],
  before?: (bed: ReturnType<typeof clientListBed>) => void,
) {
  const bed = clientListBed({ customers, stats });
  before?.(bed);
  TestBed.configureTestingModule({
    providers: [...bed.providers, ClientListStore],
  });
  const store = TestBed.inject(ClientListStore);
  await flush();
  return { bed, store, ids: () => store.customers().map((entry) => entry.id) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('ClientListStore — the list', () => {
  it('reads the first page by name, and the figures of whoever is on it', async () => {
    const stats = figuresFixture(BORIS, { lifetimeVisitsCompleted: 4 });
    const { store, ids, bed } = await open([MARIA, ANNA, BORIS], [stats]);
    expect(store.loadState()).toBe(LoadState.Ready);
    expect(ids()).toEqual([ANNA.id, BORIS.id, MARIA.id]);
    expect(store.pagingState()).toBe(PagingState.End);
    expect(bed.asked.figures).toEqual([[ANNA.id, BORIS.id, MARIA.id]]);
    expect(store.stats().get(BORIS.id)).toEqual(stats);
    // Read and found to have none: known, which «not read» is not.
    expect(store.stats().get(ANNA.id)).toBeNull();
  });

  it('is empty for a shop with nobody on its list — an erased record is nobody', async () => {
    const { store } = await open([erasedClient(ANNA)]);
    expect(store.loadState()).toBe(LoadState.Empty);
  });

  it('says a failed first page, and reads it again when asked', async () => {
    const { store, bed } = await open([ANNA], [], (it) => it.fails('list'));
    expect(store.loadState()).toBe(LoadState.Failed);
    bed.fails('list', false);
    await store.load();
    expect(store.loadState()).toBe(LoadState.Ready);
  });

  it('brings the next page under the first, its figures only — and holds the list when it fails', async () => {
    const all = crowd(40);
    const { store, bed } = await open(all);
    expect(store.customers()).toHaveLength(30);
    expect(store.pagingState()).toBe(PagingState.More);

    bed.fails('list');
    await store.more();
    expect(store.pagingState()).toBe(PagingState.Failed);
    expect(store.customers()).toHaveLength(30);

    bed.fails('list', false);
    await store.more();
    expect(store.customers().map((entry) => entry.id)).toEqual(
      all.map((entry) => entry.id),
    );
    expect(store.pagingState()).toBe(PagingState.End);
    expect(bed.asked.figures.map((ids) => ids.length)).toEqual([30, 10]);
  });

  it('keeps the rows when their figures cannot be read, and asks for them again', async () => {
    const { store, bed } = await open([ANNA], [], (it) => it.fails('figures'));
    expect(store.loadState()).toBe(LoadState.Ready);
    expect(store.figuresFailed()).toBe(true);
    expect(store.stats().has(ANNA.id)).toBe(false);
    bed.fails('figures', false);
    store.retryFigures();
    await flush();
    expect(store.figuresFailed()).toBe(false);
    expect(store.stats().has(ANNA.id)).toBe(true);
  });

  it('counts a shop zone it could not read among the figures it cannot say', async () => {
    const { store, bed } = await open([ANNA], [], (it) => it.fails('zone'));
    expect(store.now()).toBeNull();
    expect(store.figuresFailed()).toBe(true);
    bed.fails('zone', false);
    store.retryFigures();
    await flush();
    expect(store.now()).not.toBeNull();
    expect(store.figuresFailed()).toBe(false);
  });
});

describe('ClientListStore — the search', () => {
  it('asks once the typing rests, and gives the list back when it is cleared', async () => {
    const { store, ids, bed } = await open([ANNA, BORIS, MARIA]);
    store.search('Ма');
    store.search('Мар');
    expect(store.searching()).toBe(true);
    expect(store.searched()).toBe(false);
    await rest();
    expect(bed.asked.prefixes).toEqual(['мар']);
    expect(store.searching()).toBe(false);
    expect(ids()).toEqual([MARIA.id]);
    store.search('');
    expect(store.searched()).toBe(false);
    expect(ids()).toEqual([ANNA.id, BORIS.id, MARIA.id]);
  });

  it('finds a client by the number as it is said, whoever is on the page', async () => {
    const { store, ids } = await open([ANNA, BORIS, MARIA]);
    store.search('0888 000 002');
    await rest();
    expect(ids()).toEqual([BORIS.id]);
  });

  it('answers nobody as an answer, and a failed index as a failure', async () => {
    const { store, bed, ids } = await open([ANNA]);
    store.search('Зорница');
    await rest();
    expect(store.searched()).toBe(true);
    expect(ids()).toEqual([]);

    store.search('');
    bed.fails('search');
    store.search('Анна');
    await rest();
    expect(store.searchFailed()).toBe(true);
    // The list stays: the question went unanswered.
    expect(ids()).toEqual([ANNA.id]);
  });

  it('drops the answer to a question no longer asked', async () => {
    const { store, ids } = await open([ANNA, BORIS]);
    store.search('Анна');
    vi.advanceTimersByTime(300);
    store.search('');
    await rest();
    expect(store.searched()).toBe(false);
    expect(ids()).toEqual([ANNA.id, BORIS.id]);
  });
});

describe('ClientListStore — the client the address names', () => {
  it('opens one on the list without a read', async () => {
    const { store, bed } = await open([ANNA]);
    await store.open(ANNA.id);
    expect(LoadSlice.dataOf(store.opened())).toEqual(ANNA);
    expect(bed.asked.records).toEqual([]);
    await store.open(null);
    expect(store.opened()).toBeNull();
  });

  it('reads one further down the list, and says a failed read', async () => {
    const all = crowd(40);
    const last = all[39] as Customer;
    const { store, bed } = await open(all);
    bed.fails('record');
    await store.open(last.id);
    expect(store.opened()?.loadState).toBe(LoadState.Failed);
    bed.fails('record', false);
    await store.open(last.id);
    expect(LoadSlice.dataOf(store.opened())).toEqual(last);
  });

  it('names nobody for an erased record, an unknown one, and no id at all', async () => {
    const gone = erasedClient(ANNA);
    const { store } = await open([gone, BORIS]);
    for (const raw of [gone.id, 'cus_nobody', '']) {
      await store.open(raw);
      expect(store.opened()?.loadState).toBe(LoadState.Empty);
    }
  });

  it('reads a client again once their card closed: renamed in place, erased off the list', async () => {
    const { store, bed, ids } = await open([ANNA, BORIS]);
    const renamed = clientFixture('cus_anna', 'Анна Димова');
    bed.holds([renamed, BORIS]);
    await store.recheck(ANNA.id);
    expect(store.customers()[0]?.displayName).toBe('Анна Димова');

    bed.fails('record');
    await store.recheck(ANNA.id);
    expect(ids()).toEqual([ANNA.id, BORIS.id]);

    bed.fails('record', false);
    bed.holds([erasedClient(renamed), BORIS]);
    await store.recheck(ANNA.id);
    expect(ids()).toEqual([BORIS.id]);

    bed.holds([]);
    await store.recheck(BORIS.id);
    expect(store.loadState()).toBe(LoadState.Empty);
  });
});
