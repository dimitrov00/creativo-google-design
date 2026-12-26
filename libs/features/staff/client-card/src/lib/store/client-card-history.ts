import { type Signal, computed, signal, untracked } from '@angular/core';
import {
  type ClientCardContext,
  ClientCardRegion,
  type ClientCardSubject,
  hasRecordKey,
} from '../client-card.contracts';
import { lastWorkedVisit } from '../client-card.presenter';
import type { ClientCardWords } from '../client-card.words';
import type { VisitsPageVm } from '../client-pages.vm';
import {
  type HistoryRowsInput,
  historyFacts,
  historyRows,
} from '../history.presenter';
import type { VisitNames } from '../ledger.presenter';
import {
  visitsPageBlank,
  visitsPageVm,
  visitsPaging,
} from '../visits-page.presenter';
import { Roles } from '@creativo/domains/identity/components';
import type { ShopNow } from '@creativo/domains/foundation/components';
import {
  VisitFilter,
  VisitRowOutcome,
} from '@creativo/domains/customers/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  ClientMoneyRecord,
  ClientStatsRecord,
} from '@creativo/domains/customers/entities';
import type { AppointmentPhotoPorts } from '@creativo/domains/customers/ports';
import type { AppointmentReadPorts } from '@creativo/domains/scheduling/ports';
import type {
  AppointmentId,
  CustomerId,
  LocalDate,
  Result,
  TimeZone,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { VisitListSystem } from '@creativo/domains/customers/records';
import {
  VisitRowEntry,
  type VisitRowVm,
  firstNameOf,
} from '@creativo/features/shared/visits';
import { LoadState, PagingState } from '@creativo/shared/view-state';

/** The page size of a history read (§3.6 HF). */
const HISTORY_PAGE_SIZE = 30;

/** Fewer rows than this left by a filter fetches more pages on the same tap (§3.6). */
const FILTER_REFILL_ROWS = 10;

/** …up to this many pages at once. */
const FILTER_REFILL_PAGES = 3;

/** Each day's names, the repeats of one day once, joined in their order («Иван, Никола»). */
function joinedByDay(
  byDay: ReadonlyMap<LocalDate, readonly string[]>,
): ReadonlyMap<LocalDate, string> {
  return new Map(
    [...byDay].map(([day, names]) => [day, [...new Set(names)].join(', ')]),
  );
}

/** The history's pages as the store holds them. */
export interface HistoryState {
  /** The FIRST page's read: the list's skeleton, its rows, or its retry notice. */
  readonly loadState: LoadState;
  /** Every loaded visit, newest first, page after page. */
  readonly appointments: readonly Appointment[];
  /** Where the next page starts — the start instant it reads before; `null` = nothing older. */
  readonly cursor: UtcEpochMs | null;
  /** The «Покажи още» read: `MORE` while idle (the end is the `null` cursor, never stored). */
  readonly pagingState: Exclude<PagingState, typeof PagingState.End>;
  /** Each loaded visit's own photos, counted, for the rows' marks. */
  readonly photoCounts: ReadonlyMap<AppointmentId, number>;
}

const LOADING_HISTORY: HistoryState = {
  loadState: LoadState.Loading,
  appointments: [],
  cursor: null,
  pagingState: PagingState.More,
  photoCounts: new Map(),
};

export interface ClientCardHistoryDeps {
  readonly historyReader: AppointmentReadPorts | null;
  readonly photosReader: AppointmentPhotoPorts | null;
  readonly subject: Signal<ClientCardSubject | null>;
  readonly customerId: Signal<CustomerId | null | undefined>;
  readonly context: Signal<ClientCardContext | null>;
  readonly words: Signal<ClientCardWords | null>;
  readonly shopNow: Signal<ShopNow | null>;
  readonly zone: Signal<TimeZone | null>;
  readonly stats: Signal<ClientStatsRecord | null>;
  readonly money: Signal<ClientMoneyRecord | null>;
  readonly readingAs: Signal<unknown>;
  readonly online: Signal<boolean>;
  readonly profileFailed: Signal<boolean>;
  readonly gateOpen: Signal<boolean>;
  readonly getGeneration: () => number;
  readonly timed: <T>(
    read: () => Promise<Result<T, unknown>>,
  ) => Promise<Result<T, unknown>>;
  readonly withRecord: (
    generation: number,
    uid: UserId | null,
    run: (record: CustomerId) => Promise<void>,
    none?: () => void,
    failed?: () => void,
  ) => Promise<void>;
}

export interface ClientCardHistory {
  readonly state: Signal<HistoryState | null>;
  readonly visitRowsInput: Signal<HistoryRowsInput | null>;
  readonly featuredVisitId: Signal<AppointmentId | null>;
  readonly visitNames: Signal<VisitNames>;
  readonly visitBarbers: Signal<VisitNames>;
  readonly visits: Signal<VisitsPageVm>;
  readonly loadedVisits: Signal<readonly Appointment[]>;
  readonly historyComplete: Signal<boolean>;
  readonly reset: (enabled: boolean) => void;
  /** `uid` is `null` for a walk-in, whose record the store already holds. */
  readonly loadInitial: (generation: number, uid: UserId | null) => void;
  readonly retry: (
    generation: number,
    uid: UserId | null,
    region: ClientCardRegion,
  ) => void;
  readonly loadMore: () => void;
  readonly setFilter: (filter: VisitFilter) => void;
}

/**
 * Paginated client visit history, photo counts, filter refill, and worked-row
 * summaries for `ClientCardStore`.
 */
export function createClientCardHistory(
  deps: ClientCardHistoryDeps,
): ClientCardHistory {
  const _history = signal<HistoryState | null>(null);
  const _filter = signal<VisitFilter>(VisitFilter.All);

  /**
   * What the staff rows are worded with — the built `historyRows` (by
   * year) and revision 3's `visitsRows` (by month) take the same input,
   * and the medal detail words its counted visits with it. `null` until
   * the card is open on a person with a record, worded, and their history
   * is read (in any state: a loading history is an empty page of rows).
   */
  const visitRowsInput: Signal<HistoryRowsInput | null> = computed(() => {
    const subject = deps.subject();
    const context = deps.context();
    const history = _history();
    const words = deps.words();
    if (
      !hasRecordKey(subject) ||
      context === null ||
      history === null ||
      words === null
    ) {
      return null;
    }
    return {
      appointments: history.appointments,
      subjectUserId: subject.userId,
      subjectCustomerId: deps.customerId() ?? null,
      currentAppointmentId: context.appointmentId,
      now: deps.shopNow(),
      timeZone: deps.zone(),
      photoCounts: history.photoCounts,
      // No viewer reads as no roles (pass D, D-10.6); a read-as reads none.
      clientWords:
        deps.readingAs() === null &&
        Roles.readsClientWords(context.viewer?.roles ?? []),
      catalog: context.catalog,
      words,
    };
  });

  /** Every loaded visit as a staff row (the built history page's list, before the filter). */
  const historyRowVms = computed((): readonly VisitRowVm[] => {
    const input = visitRowsInput();
    return input === null ? [] : historyRows(input);
  });

  /** The featured visit's id — its photos ride its card, so the rail leaves them out. */
  const featuredVisitId = computed(() => {
    const context = deps.context();
    const history = _history();
    const subject = deps.subject();
    const words = deps.words();
    // No rows before the shop's "now" is known (the overview waits for the
    // zone before it asks): nothing to feature yet.
    if (
      context === null ||
      history?.loadState !== LoadState.Ready ||
      !hasRecordKey(subject) ||
      words === null ||
      deps.shopNow() === null
    ) {
      return null;
    }
    const byId = new Map(historyRowVms().map((row) => [row.id, row]));
    const featured = lastWorkedVisit(
      history.appointments,
      (appointment) => byId.get(appointment.id) as VisitRowVm,
      context.appointmentId,
    );
    return featured?.appointment.id ?? null;
  });

  /**
   * The loaded history's WORKED visit rows, in the history's order. A
   * visit row's id is its appointment's (`AppointmentRowVm.id`), so the
   * maps below key it as it is.
   */
  const workedRows = computed(() =>
    historyRowVms().flatMap((row) =>
      row.visitRowEntry === VisitRowEntry.Visit &&
      row.outcome === VisitRowOutcome.Worked
        ? [row]
        : [],
    ),
  );

  /**
   * What each worked visit on the loaded history was — the rows' own titles
   * («Фейд, Оформяне на брада»), so a ledger row names its visit the way
   * the history does — by its APPOINTMENT id and by its shop day (a ledger
   * row asks for its appointment first, then for its day). Two worked
   * visits on one day are named together.
   */
  const visitNames = computed((): VisitNames => {
    const byAppointment = new Map<AppointmentId, string>();
    const byDay = new Map<LocalDate, string[]>();
    for (const row of workedRows()) {
      byAppointment.set(row.id, row.title);
      byDay.set(row.localDate, [
        ...(byDay.get(row.localDate) ?? []),
        row.title,
      ]);
    }
    return { byAppointment, byDay: joinedByDay(byDay) };
  });

  /**
   * Who worked a visit, under the same keys — the row's trailing face, by
   * FIRST NAME, as every fact line of the card names him («12.09 · Иван»:
   * the glance's visit card, the history rows; «Иван Колев» in the
   * activity rows named one person two ways a swipe apart, review 3,
   * round 2); two worked visits on one day name their barbers together.
   * «2 бръснари» is a count, not a name, and stays whole.
   */
  const visitBarbers = computed((): VisitNames => {
    const byAppointment = new Map<AppointmentId, string>();
    const byDay = new Map<LocalDate, string[]>();
    for (const row of workedRows()) {
      if (row.trailing === null) continue;
      const name = row.trailing.several
        ? row.trailing.name
        : firstNameOf(row.trailing.name);
      byAppointment.set(row.id, name);
      byDay.set(row.localDate, [...(byDay.get(row.localDate) ?? []), name]);
    }
    return { byAppointment, byDay: joinedByDay(byDay) };
  });

  /**
   * «Посещения» (§2.5) — the two quiet lines and the shared browser's
   * input, by month. The built `history`'s gates: the first page's read,
   * behind the profile's; before the words or the subject the page is
   * blank, without a reader it has failed.
   */
  const visits: Signal<VisitsPageVm> = computed(() => {
    const words = deps.words();
    const history = _history();
    const filter = _filter();
    const rows = visitRowsInput();
    if (words === null || !hasRecordKey(deps.subject())) {
      return visitsPageBlank(LoadState.Loading, filter);
    }
    if (history === null || rows === null) {
      return visitsPageBlank(LoadState.Failed, filter);
    }
    // The shop's zone gates the rows (`now`) as it gates the page: while it
    // is pending `gateOpen` is shut, so the page is LOADING, never FAILED.
    const loadState =
      deps.profileFailed() || history.loadState === LoadState.Failed
        ? LoadState.Failed
        : !deps.gateOpen() || history.loadState === LoadState.Loading
          ? LoadState.Loading
          : LoadState.Ready;
    const stats = deps.stats();
    return visitsPageVm({
      loadState,
      rows,
      filter,
      stats,
      spend: historyFacts(stats, deps.money(), words).spend,
      paging: visitsPaging({
        cursor: history.cursor,
        pagingState: history.pagingState,
        online: deps.online(),
        stats,
        words,
      }),
    });
  });

  /** The history's loaded pages, newest first: `countsToward` and «По години» read them. */
  const loadedVisits: Signal<readonly Appointment[]> = computed(
    () => _history()?.appointments ?? [],
  );

  /** The loaded pages are the client's WHOLE history: read, and no cursor left. */
  const historyComplete: Signal<boolean> = computed(() => {
    const history = _history();
    return history?.loadState === LoadState.Ready && history.cursor === null;
  });

  /** The rows' photo marks; a failed count is no marks, not a failed list. */
  const loadCounts = async (
    generation: number,
    appointments: readonly Appointment[],
  ): Promise<void> => {
    const photos = deps.photosReader;
    if (photos === null || appointments.length === 0) return;
    const ids: readonly AppointmentId[] = appointments.map(
      (appointment) => appointment.id,
    );
    const result = await deps.timed(() => photos.countPhotosByAppointment(ids));
    if (generation !== deps.getGeneration() || !result.ok) return;
    // Positions preserved: `counts[i]` counts `ids[i]`.
    const counts = result.value;
    _history.update((history) =>
      history === null
        ? null
        : {
            ...history,
            photoCounts: new Map([
              ...history.photoCounts,
              ...ids.map((id, index) => [id, counts[index] ?? 0] as const),
            ]),
          },
    );
  };

  const loadFirstPage = async (
    generation: number,
    customerId: CustomerId,
  ): Promise<void> => {
    const reader = deps.historyReader;
    if (reader === null) return;
    if (_history()?.loadState !== LoadState.Ready) {
      _history.set(LOADING_HISTORY);
    }
    const result = await deps.timed(() =>
      reader.pageClientHistory(customerId, null, HISTORY_PAGE_SIZE),
    );
    if (generation !== deps.getGeneration()) return;
    if (!result.ok) {
      if (_history()?.loadState !== LoadState.Ready) {
        _history.set({
          ...LOADING_HISTORY,
          loadState: LoadState.Failed,
        });
      }
      return;
    }
    _history.set({
      loadState: LoadState.Ready,
      appointments: result.value.appointments,
      cursor: result.value.nextBeforeUtcMs,
      pagingState: PagingState.More,
      photoCounts: new Map(),
    });
    void loadCounts(generation, result.value.appointments);
  };

  /** The next page; `true` when one was added. */
  const fetchMore = async (): Promise<boolean> => {
    const reader = deps.historyReader;
    const customerId = untracked(deps.customerId) ?? null;
    const history = untracked(_history);
    if (
      reader === null ||
      customerId === null ||
      history === null ||
      history.loadState !== LoadState.Ready ||
      history.cursor === null ||
      history.pagingState === PagingState.Loading ||
      !untracked(deps.online)
    ) {
      return false;
    }
    const generation = deps.getGeneration();
    const cursor = history.cursor;
    _history.set({ ...history, pagingState: PagingState.Loading });
    const result = await deps.timed(() =>
      reader.pageClientHistory(customerId, cursor, HISTORY_PAGE_SIZE),
    );
    if (generation !== deps.getGeneration()) return false;
    const now = _history();
    if (now === null) return false;
    if (!result.ok) {
      _history.set({ ...now, pagingState: PagingState.Failed });
      return false;
    }
    _history.set({
      ...now,
      appointments: [...now.appointments, ...result.value.appointments],
      cursor: result.value.nextBeforeUtcMs,
      pagingState: PagingState.More,
    });
    void loadCounts(generation, result.value.appointments);
    return true;
  };

  const refill = async (filter: VisitFilter): Promise<void> => {
    for (let page = 0; page < FILTER_REFILL_PAGES; page += 1) {
      if (untracked(_filter) !== filter) return;
      const shown = untracked(historyRowVms).filter((row) =>
        VisitListSystem.matches(row, filter),
      ).length;
      if (shown >= FILTER_REFILL_ROWS) return;
      if (!(await fetchMore())) return;
    }
  };

  return {
    state: _history.asReadonly(),
    visitRowsInput,
    featuredVisitId,
    visitNames,
    visitBarbers,
    visits,
    loadedVisits,
    historyComplete,
    reset: (enabled) => {
      _filter.set(VisitFilter.All);
      _history.set(enabled ? LOADING_HISTORY : null);
    },
    loadInitial: (generation, uid) => {
      void deps.withRecord(
        generation,
        uid,
        (customerId) => loadFirstPage(generation, customerId),
        () =>
          _history.update((history) =>
            history === null
              ? null
              : { ...LOADING_HISTORY, loadState: LoadState.Ready },
          ),
        () =>
          _history.update((history) =>
            history === null || history.loadState === LoadState.Ready
              ? history
              : { ...LOADING_HISTORY, loadState: LoadState.Failed },
          ),
      );
    },
    retry: (generation, uid, region) => {
      if (_history()?.loadState === LoadState.Failed) {
        void deps.withRecord(generation, uid, (record) =>
          loadFirstPage(generation, record),
        );
      } else if (
        region === ClientCardRegion.History &&
        _history()?.pagingState === PagingState.Failed
      ) {
        void fetchMore();
      }
    },
    loadMore: () => {
      void fetchMore();
    },
    setFilter: (filter) => {
      untracked(() => _filter.set(filter));
      void refill(filter);
    },
  };
}
