import {
  type Signal,
  type WritableSignal,
  computed,
  signal,
  untracked,
} from '@angular/core';
import type { ClientCardSubject } from '../client-card.contracts';
import type { ClientCardWords } from '../client-card.words';
import type { LedgerPageVm } from '../client-pages.vm';
import {
  LEDGER_PAGE_READ,
  type VisitNames,
  ledgerPageVm,
  wholeMonthsOf,
} from '../ledger.presenter';
import { WALLET_ACTIVITY_READ } from '../wallet.presenter';
import { JournalFeed } from '@creativo/domains/loyalty/components';
import type {
  JournalEntry,
  LoyaltyAccount,
} from '@creativo/domains/loyalty/entities';
import type { ClientJournalPorts } from '@creativo/domains/loyalty/ports';
import {
  type CustomerId,
  type LocalDate,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import type { ValidLoyaltyCatalog } from '@creativo/domains/loyalty/systems';
import { LoadSlice, LoadState, PagingState } from '@creativo/shared/view-state';

const LOADING = LoadSlice.loading;
const FAILED = LoadSlice.failed;

/**
 * The ledger page «Движение» as the store holds it (revision 3 §2.2.6):
 * the pages read under the chosen pill. Another pill starts over from the
 * top; the pages of the pill before are not kept.
 */
export interface LedgerState {
  /** The pill; its rows are `clientJournal` entries of `JournalFeed.effectsOf(filter)`. */
  readonly filter: JournalFeed;
  /** The FIRST page's read under the pill: the skeleton, the rows, or the retry notice. */
  readonly loadState: LoadState;
  /** Every loaded entry, newest first, page after page. */
  readonly entries: readonly JournalEntry[];
  /** Where the next page starts (the oldest row's `seq`); `null` = nothing older. */
  readonly next: number | null;
  /** The «Покажи още» read: `MORE` while idle (the end is the `null` cursor, never stored). */
  readonly pagingState: Exclude<PagingState, typeof PagingState.End>;
}

const LOADING_LEDGER: LedgerState = {
  filter: JournalFeed.All,
  loadState: LoadState.Loading,
  entries: [],
  next: null,
  pagingState: PagingState.More,
};

export interface ClientCardLedgerDeps {
  readonly journalPorts: ClientJournalPorts | null;
  readonly subject: Signal<ClientCardSubject | null>;
  readonly customerId: Signal<CustomerId | null | undefined>;
  readonly words: Signal<ClientCardWords | null>;
  readonly displayName: Signal<string | null>;
  readonly today: Signal<LocalDate | null>;
  readonly online: Signal<boolean>;
  readonly profileFailed: Signal<boolean>;
  readonly gateOpen: Signal<boolean>;
  readonly account: Signal<LoadSlice<LoyaltyAccount | null> | null>;
  readonly catalog: Signal<LoadSlice<ValidLoyaltyCatalog> | null>;
  readonly visitNames: Signal<VisitNames>;
  readonly visitBarbers: Signal<VisitNames>;
  readonly getGeneration: () => number;
  readonly timed: <T>(
    read: () => Promise<Result<T, unknown>>,
  ) => Promise<Result<T, unknown>>;
  readonly read: <T>(
    generation: number,
    target: WritableSignal<LoadSlice<T> | null>,
    fn: () => Promise<Result<T, unknown>>,
  ) => Promise<boolean>;
  readonly withRecord: (
    generation: number,
    uid: UserId,
    run: (record: CustomerId) => Promise<void>,
    none?: () => void,
    failed?: () => void,
  ) => Promise<void>;
}

export interface ClientCardLedger {
  readonly activity: Signal<LoadSlice<readonly JournalEntry[]> | null>;
  readonly ledger: Signal<LedgerPageVm>;
  readonly entries: Signal<readonly JournalEntry[]>;
  readonly reset: (enabled: boolean) => void;
  readonly loadInitial: (generation: number, uid: UserId) => void;
  readonly retry: (generation: number, uid: UserId) => void;
  readonly setFilter: (kind: JournalFeed) => void;
  readonly loadMore: () => void;
}

/**
 * Wallet journal feed and paginated ledger («Движение») state for
 * `ClientCardStore`.
 */
export function createClientCardLedger(
  deps: ClientCardLedgerDeps,
): ClientCardLedger {
  /** The wallet's feed: the journal's newest rows under «Всички»; `null` = not read. */
  const _activity = signal<LoadSlice<readonly JournalEntry[]> | null>(null);
  /** The ledger page's pages under its pill; `null` = not read (`loyalty.points` off, no reader, a guest). */
  const _ledgerPage = signal<LedgerState | null>(null);
  /** Bumped by every ledger pill and every new person: a page read under an older pill is dropped. */
  let ledgerSequence = 0;

  /**
   * The wallet's feed: the record's journal, its newest rows under
   * «Всички», one per entry, unfolded (`WALLET_ACTIVITY_READ`). No record
   * is no row; a record that could not be read fails the feed.
   */
  const loadFeed = async (generation: number, uid: UserId): Promise<void> => {
    const ports = deps.journalPorts;
    if (ports === null || _activity() === null) return;
    if (_activity()?.loadState !== LoadState.Ready) _activity.set(LOADING);
    await deps.withRecord(
      generation,
      uid,
      async (customerId) => {
        await deps.read(generation, _activity, async () =>
          Result.map(
            await ports.pageClientJournal(
              customerId,
              JournalFeed.effectsOf(JournalFeed.All),
              null,
              WALLET_ACTIVITY_READ,
            ),
            (page) => page.entries,
          ),
        );
      },
      () => {
        if (_activity() !== null) {
          _activity.set(LoadSlice.ready([]));
        }
      },
      () => {
        if (
          _activity()?.loadState !== LoadState.Ready &&
          _activity() !== null
        ) {
          _activity.set(FAILED);
        }
      },
    );
  };

  /**
   * One first page under a pill (`LEDGER_PAGE_READ`), of the record's
   * journal (`withRecord`: no record is an empty page, a record that could
   * not be read fails it); an answer for an older pill, or an older
   * person, is dropped.
   */
  const readLedgerPage = async (
    generation: number,
    uid: UserId,
    kind: JournalFeed,
  ): Promise<void> => {
    const ports = deps.journalPorts;
    if (ports === null) return;
    const sequence = ++ledgerSequence;
    /** The page in force for this read: `null` once another pill or person took over. */
    const current = (): LedgerState | null => {
      if (generation !== deps.getGeneration() || sequence !== ledgerSequence) {
        return null;
      }
      const now = _ledgerPage();
      return now === null || now.filter !== kind ? null : now;
    };
    const fail = () => {
      const now = current();
      if (now !== null && now.loadState !== LoadState.Ready) {
        _ledgerPage.set({ ...now, loadState: LoadState.Failed });
      }
    };
    await deps.withRecord(
      generation,
      uid,
      async (customerId) => {
        const result = await deps.timed(() =>
          ports.pageClientJournal(
            customerId,
            JournalFeed.effectsOf(kind),
            null,
            LEDGER_PAGE_READ,
          ),
        );
        if (current() === null) return;
        if (!result.ok) {
          fail();
          return;
        }
        _ledgerPage.set({
          filter: kind,
          loadState: LoadState.Ready,
          entries: result.value.entries,
          next: result.value.nextBeforeSeq,
          pagingState: PagingState.More,
        });
      },
      () => {
        if (current() === null) return;
        _ledgerPage.set({
          filter: kind,
          loadState: LoadState.Ready,
          entries: [],
          next: null,
          pagingState: PagingState.More,
        });
      },
      fail,
    );
  };

  /**
   * The ledger page's first page under its pill: at open, and on a
   * refresh (the rows stay on screen until the fresh page lands; a refresh
   * that fails keeps them).
   */
  const loadLedgerFirst = (generation: number, uid: UserId): void => {
    const state = _ledgerPage();
    if (state === null || deps.journalPorts === null) return;
    if (state.loadState !== LoadState.Ready) {
      _ledgerPage.set({ ...state, loadState: LoadState.Loading });
    }
    void readLedgerPage(generation, uid, state.filter);
  };

  /**
   * The next page under the pill, appended — of the record the store
   * already resolved (a page was read, so the record is known); a failure
   * keeps the rows and says so in the foot.
   */
  const fetchMoreLedger = async (): Promise<void> => {
    const ports = deps.journalPorts;
    const customerId = untracked(deps.customerId) ?? null;
    const state = untracked(_ledgerPage);
    if (
      ports === null ||
      customerId === null ||
      state === null ||
      state.loadState !== LoadState.Ready ||
      state.next === null ||
      state.pagingState === PagingState.Loading ||
      !untracked(deps.online)
    ) {
      return;
    }
    const generation = deps.getGeneration();
    const sequence = ledgerSequence;
    const after = state.next;
    _ledgerPage.set({ ...state, pagingState: PagingState.Loading });
    const result = await deps.timed(() =>
      ports.pageClientJournal(
        customerId,
        JournalFeed.effectsOf(state.filter),
        after,
        LEDGER_PAGE_READ,
      ),
    );
    if (generation !== deps.getGeneration() || sequence !== ledgerSequence) {
      return;
    }
    const now = _ledgerPage();
    if (now === null || now.filter !== state.filter) return;
    if (!result.ok) {
      _ledgerPage.set({ ...now, pagingState: PagingState.Failed });
      return;
    }
    _ledgerPage.set({
      ...now,
      entries: [...now.entries, ...result.value.entries],
      next: result.value.nextBeforeSeq,
      pagingState: PagingState.More,
    });
  };

  /**
   * «Движение», the ledger page (§2.2.6): the pill, its pages, the foot.
   * Its line needs the balance, so the page waits for the account as the
   * wallet does; a page that is not read (`loyalty.points` off, no reader,
   * a guest, no account) is unreachable and reads as failed, the built
   * history's rule for a list without its reader.
   */
  const ledger: Signal<LedgerPageVm> = computed(() => {
    const words = deps.words();
    const state = _ledgerPage();
    const account = deps.account();
    const filter = state?.filter ?? JournalFeed.All;
    const blank = (loadState: LoadState): LedgerPageVm => ({
      loadState,
      subline: [],
      filter,
      groups: [],
      paging: null,
    });
    if (words === null || deps.subject()?.userId == null) {
      return blank(LoadState.Loading);
    }
    if (state === null || account === null) return blank(LoadState.Failed);
    if (deps.profileFailed()) return blank(LoadState.Failed);
    const today = deps.today();
    if (
      !deps.gateOpen() ||
      today === null ||
      account.loadState === LoadState.Loading
    ) {
      return blank(LoadState.Loading);
    }
    if (account.loadState === LoadState.Failed || account.data === null) {
      return blank(LoadState.Failed);
    }
    return ledgerPageVm({
      loadState: state.loadState,
      entries: state.entries,
      next: state.next,
      loadingMore: state.pagingState === PagingState.Loading,
      failedMore: state.pagingState === PagingState.Failed,
      filter: state.filter,
      holder: deps.displayName() ?? '',
      balance: account.data.balance,
      online: deps.online(),
      visitTitles: deps.visitNames(),
      visitBarbers: deps.visitBarbers(),
      catalog: LoadSlice.dataOf(deps.catalog()),
      today,
      wholeMonths: wholeMonthsOf(state.entries, state.next === null),
      words,
    });
  });

  return {
    activity: _activity.asReadonly(),
    entries: computed(() => _ledgerPage()?.entries ?? []),
    ledger,
    reset: (enabled) => {
      _activity.set(enabled ? LOADING : null);
      _ledgerPage.set(enabled ? LOADING_LEDGER : null);
      ledgerSequence += 1;
    },
    loadInitial: (generation, uid) => {
      void loadFeed(generation, uid);
      loadLedgerFirst(generation, uid);
    },
    retry: (generation, uid) => {
      if (_activity()?.loadState === LoadState.Failed) {
        void loadFeed(generation, uid);
      }
      if (_ledgerPage()?.loadState === LoadState.Failed) {
        loadLedgerFirst(generation, uid);
      } else if (_ledgerPage()?.pagingState === PagingState.Failed) {
        void fetchMoreLedger();
      }
    },
    setFilter: (kind) => {
      untracked(() => {
        const state = _ledgerPage();
        const uid = deps.subject()?.userId ?? null;
        if (state === null || uid === null) return;
        if (state.filter === kind && state.loadState !== LoadState.Failed) {
          return;
        }
        _ledgerPage.set({ ...LOADING_LEDGER, filter: kind });
        void readLedgerPage(deps.getGeneration(), uid, kind);
      });
    },
    loadMore: () => {
      void fetchMoreLedger();
    },
  };
}
