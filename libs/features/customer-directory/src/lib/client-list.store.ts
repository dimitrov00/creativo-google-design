import {
  DestroyRef,
  Injectable,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { ShopNow } from '@creativo/domains/foundation/components';
import type {
  ClientStatsRecord,
  Customer,
} from '@creativo/domains/customers/entities';
import type { CustomerListCursor } from '@creativo/domains/identity/ports';
import {
  CustomerId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ClientDirectorySystem } from '@creativo/domains/customers/systems';
import {
  ClientQuerySystem,
  SearchFieldsSystem,
} from '@creativo/domains/customers/records';
import {
  PhoneSystem,
  ZonedTimeSystem,
} from '@creativo/domains/foundation/systems';
import {
  AUTH_DEPLOYMENT_PORTS,
  CLIENT_STATS_READ_PORTS,
  CLOCK_PORTS,
  CUSTOMER_LIST_PORTS,
  CUSTOMER_PORTS,
  CUSTOMER_SEARCH_PORTS,
} from '@creativo/infrastructure/ports';
import { ShopZoneService } from '@creativo/features/shop-time';
import { LoadSlice, LoadState, PagingState } from '@creativo/shared/view-state';

/** One screenful and the next one's first rows. */
const PAGE_SIZE = 30;
/** One question per typed name, not one per keystroke. */
const SEARCH_DEBOUNCE_MS = 220;
/** The most records one lookup key is answered with. */
const SEARCH_LIMIT = 30;

/**
 * THE CLIENT LIST (owner ruling 2026-12-25): the shop's records by name, a
 * page at a time (`CUSTOMER_LIST_PORTS`), each with its visit figures
 * (`clientStats`, read by id for the rows on screen), and the search over
 * every record (`CUSTOMER_SEARCH_PORTS`), asked and ranked as the add-client
 * page asks and ranks. Holds the records as stored: which are listed, which
 * match and in what order is `ClientDirectorySystem`'s and the reads'.
 *
 * Provided by the page, so the shop's clientele leaves the memory with it.
 */
@Injectable()
export class ClientListStore {
  private readonly directory = inject(CUSTOMER_LIST_PORTS);
  private readonly index = inject(CUSTOMER_SEARCH_PORTS);
  private readonly records = inject(CUSTOMER_PORTS);
  private readonly figures = inject(CLIENT_STATS_READ_PORTS);
  private readonly clock = inject(CLOCK_PORTS);
  private readonly zones = inject(ShopZoneService);

  /** The shop's dial code, the query's own default when its country has none. */
  readonly callingCode = PhoneSystem.callingCodeOr(
    inject(AUTH_DEPLOYMENT_PORTS).authDeployment.defaultCountry,
    ClientQuerySystem.DEFAULT_CALLING_CODE,
  );

  private readonly _loadState = signal<LoadState>(LoadState.Loading);
  private readonly _listed = signal<readonly Customer[]>([]);
  private readonly _nextAfter = signal<CustomerListCursor | null>(null);
  private readonly _pagingState = signal<PagingState>(PagingState.More);

  private readonly _query = signal('');
  private readonly _found = signal<readonly Customer[] | null>(null);
  private readonly _searching = signal(false);
  private readonly _searchFailed = signal(false);
  private searchSeq = 0;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly _stats = signal<
    ReadonlyMap<CustomerId, ClientStatsRecord | null>
  >(new Map());
  private readonly _statsFailed = signal(false);

  private readonly _opened = signal<LoadSlice.WithEmpty<Customer> | null>(null);
  private openSeq = 0;

  private readonly zone = this.zones.defaultZone();
  private readonly zoneFailed = this.zones.defaultZoneFailed();
  private readonly readAtUtcMs = signal<UtcEpochMs>(this.clock.nowUtcMs());

  /** The first page's read: `EMPTY` for a shop with nobody on its list. */
  readonly loadState = this._loadState.asReadonly();
  /** Whether there are more, and how reading them stands. */
  readonly pagingState = this._pagingState.asReadonly();
  /** What is typed in the search, as typed. */
  readonly query = this._query.asReadonly();
  /** What was typed, read as a name, a number or a mail. */
  readonly parsed = computed(() => ClientQuerySystem.parse(this._query()));
  /** The search has answered: {@link customers} are its matches, not the list. */
  readonly searched = computed(() => this._found() !== null);
  /** The question in force has not been answered yet. */
  readonly searching = this._searching.asReadonly();
  readonly searchFailed = this._searchFailed.asReadonly();
  /** The clients on screen: a search's matches, best first, else the list by name. */
  readonly customers = computed<readonly Customer[]>(
    () => this._found() ?? this._listed(),
  );
  /** The figures read so far; `null` for a record that has none, no entry while not known. */
  readonly stats = this._stats.asReadonly();
  /** Some row's figures, or the shop's own clock they are said by, could not be read. */
  readonly figuresFailed = computed(
    () => this._statsFailed() || this.zoneFailed(),
  );
  /** The shop's now, as of the last read; `null` until its zone is known. */
  readonly now = computed<ShopNow | null>(() => {
    const zone = this.zone();
    return zone === null
      ? null
      : ZonedTimeSystem.shopNow(this.readAtUtcMs(), zone);
  });
  /**
   * The client the address names: `EMPTY` when it names nobody on the list
   * (a record that is gone or erased, or no record's id at all); `null`
   * when it names none.
   */
  readonly opened = this._opened.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.restSearch();
      this.searchSeq += 1;
      this.openSeq += 1;
    });
    void this.load();
  }

  /** The list from its first page — on arrival, and again after a failure. */
  async load(): Promise<void> {
    this._loadState.set(LoadState.Loading);
    this.zones.retryDefaultZone();
    const page = await this.directory.pageCustomers(null, PAGE_SIZE);
    if (!page.ok) {
      this._loadState.set(LoadState.Failed);
      return;
    }
    const { customers, nextAfter } = page.value;
    this._listed.set(customers);
    this._nextAfter.set(nextAfter);
    this._pagingState.set(
      nextAfter === null ? PagingState.End : PagingState.More,
    );
    this._loadState.set(
      customers.length === 0 && nextAfter === null
        ? LoadState.Empty
        : LoadState.Ready,
    );
    await this.readFigures(customers);
  }

  /** The next page, or the one that failed again. */
  async more(): Promise<void> {
    const after = this._nextAfter();
    if (after === null || this._pagingState() === PagingState.Loading) return;
    this._pagingState.set(PagingState.Loading);
    const page = await this.directory.pageCustomers(after, PAGE_SIZE);
    if (!page.ok) {
      this._pagingState.set(PagingState.Failed);
      return;
    }
    const { customers, nextAfter } = page.value;
    this._listed.update((listed) => [...listed, ...customers]);
    this._nextAfter.set(nextAfter);
    this._pagingState.set(
      nextAfter === null ? PagingState.End : PagingState.More,
    );
    await this.readFigures(customers);
  }

  /**
   * What was typed: asked once the typing rests. While it is nothing the
   * index can be asked («08», one letter), the list stays.
   */
  search(query: string): void {
    this._query.set(query);
    this.restSearch();
    const seq = ++this.searchSeq;
    this._searchFailed.set(false);
    const prefixes = ClientQuerySystem.lookupKeys(
      this.parsed(),
      this.callingCode,
    )
      .map((key) => SearchFieldsSystem.normalizeQuery(key))
      .filter((prefix) => prefix.length > 0);
    if (prefixes.length === 0) {
      this._found.set(null);
      this._searching.set(false);
      return;
    }
    this._searching.set(true);
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.runSearch(prefixes, seq);
    }, SEARCH_DEBOUNCE_MS);
  }

  /** The figures that could not be read, asked for once more. */
  retryFigures(): void {
    this.zones.retryDefaultZone();
    void this.readFigures(this.customers());
  }

  /** Opens the client an address names, or closes it (`null`). */
  async open(raw: string | null): Promise<void> {
    const seq = ++this.openSeq;
    if (raw === null) {
      this._opened.set(null);
      return;
    }
    const id = CustomerId.parse(raw);
    if (!id.ok) {
      this._opened.set(LoadSlice.empty);
      return;
    }
    const held = this.customers().find((entry) => entry.id === id.value);
    if (held !== undefined) {
      this._opened.set(LoadSlice.ready(held));
      return;
    }
    this._opened.set(LoadSlice.loading);
    const read = await this.records.loadCustomer(id.value);
    if (seq !== this.openSeq) return;
    this._opened.set(
      !read.ok
        ? LoadSlice.failed
        : read.value !== null && ClientDirectorySystem.isListed(read.value)
          ? LoadSlice.ready(read.value)
          : LoadSlice.empty,
    );
  }

  /**
   * A client whose card was open, read again as they stand: the card can
   * change the record (an erasure takes it off the list), and the row
   * says what is stored. A read that fails leaves the row.
   */
  async recheck(id: CustomerId): Promise<void> {
    const read = await this.records.loadCustomer(id);
    if (!read.ok) return;
    const now = read.value;
    const apply = (customers: readonly Customer[]): readonly Customer[] =>
      now !== null && ClientDirectorySystem.isListed(now)
        ? customers.map((entry) => (entry.id === id ? now : entry))
        : customers.filter((entry) => entry.id !== id);
    this._listed.update(apply);
    if (this._listed().length === 0 && this._nextAfter() === null) {
      this._loadState.set(LoadState.Empty);
    }
    this._found.update((found) => (found === null ? null : apply(found)));
  }

  private async runSearch(
    prefixes: readonly string[],
    seq: number,
  ): Promise<void> {
    const answers = await Promise.all(
      prefixes.map((prefix) =>
        this.index.searchCustomers(prefix, SEARCH_LIMIT),
      ),
    );
    // A newer query owns the answer now.
    if (seq !== this.searchSeq) return;
    this._searching.set(false);
    const read: Customer[] = [];
    let answered = false;
    for (const answer of answers) {
      if (!answer.ok) continue;
      answered = true;
      read.push(...answer.value);
    }
    if (!answered) {
      this._searchFailed.set(true);
      return;
    }
    const matches = ClientDirectorySystem.matches(
      read,
      this.parsed(),
      this.callingCode,
    );
    this._found.set(matches);
    await this.readFigures(matches);
  }

  /** The figures of the clients among `customers` they are not known for yet. */
  private async readFigures(customers: readonly Customer[]): Promise<void> {
    const known = this._stats();
    const ids = customers
      .map((customer) => customer.id)
      .filter((id) => !known.has(id));
    if (ids.length === 0) {
      this._statsFailed.set(false);
      return;
    }
    const read = await this.figures.listClientStats(ids);
    this._statsFailed.set(!read.ok);
    if (!read.ok) return;
    this.readAtUtcMs.set(this.clock.nowUtcMs());
    const next = new Map(this._stats());
    for (const id of ids) next.set(id, null);
    for (const record of read.value) next.set(record.id, record);
    this._stats.set(next);
  }

  private restSearch(): void {
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    this.searchTimer = null;
  }
}
