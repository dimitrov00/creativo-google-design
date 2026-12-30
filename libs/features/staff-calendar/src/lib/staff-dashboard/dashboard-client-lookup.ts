import { computed, signal, type Signal } from '@angular/core';
import { Profile } from '@creativo/domains/identity/entities';
import {
  DraftPersonKey,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { ClientQueryShape } from '@creativo/domains/customers/components';
import { Registration } from '@creativo/domains/identity/components';
import { Seat, SeatSubject } from '@creativo/domains/booking/components';
import {
  ClientQuerySystem,
  SearchFieldsSystem,
  VisitListSystem,
} from '@creativo/domains/customers/records';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import type {
  AVATAR_PORTS,
  AUTH_DEPLOYMENT_PORTS,
  CUSTOMER_SEARCH_PORTS,
  PROFILE_PORTS,
  USER_SEARCH_PORTS,
} from '@creativo/infrastructure/ports';
import type { CatalogWording } from '@creativo/features/catalog-browser';
import type { BarberDayLane, StaffDayStore } from '../staff-day.store';
import type {
  VisitEditorClientOption,
  VisitEditorClientSection,
} from '../visit-editor/staff-visit-editor';
import * as VisitSeed from '../visit-editor/visit-seed';
import { rankClients } from '../visit-editor/client-query';
import { clientSearchOptions } from '../visit-editor/client-search';
import { bookClientOption, recentClientOption } from './staff-day.presenter';
import type { StaffDayWords } from './staff-day.vm';

/** One question per typed name, not one per keystroke. */
const CLIENT_SEARCH_DEBOUNCE_MS = 220;
/** The most accounts one lookup key answers with (index #8's `limit`). */
const CLIENT_SEARCH_LIMIT = 20;
/** How many of the book's matches get their portrait looked up per query. */
const BOOK_FACES_PER_QUERY = 12;
/** How many recent visitors «Скорошни» lists — a display cap. */
const RECENT_CLIENTS_CAP = 8;

type PortValue<T> = T extends import('@angular/core').InjectionToken<infer V>
  ? V
  : never;

export interface DashboardClientLookupDeps {
  readonly store: StaffDayStore;
  readonly content: CatalogWording;
  readonly dayWords: Signal<StaffDayWords>;
  readonly userSearch: PortValue<typeof USER_SEARCH_PORTS>;
  readonly customerSearch: PortValue<typeof CUSTOMER_SEARCH_PORTS>;
  readonly avatars: PortValue<typeof AVATAR_PORTS>;
  readonly profiles: PortValue<typeof PROFILE_PORTS> | null;
  readonly deployment: PortValue<
    typeof AUTH_DEPLOYMENT_PORTS
  >['authDeployment'];
  /**
   * Whether the person may search the shop's WHOLE clientele — the owner's
   * `CLIENT_SEARCH` cell. Without it the omnibox still finds the people of
   * the loaded visits, and the two indexes are not asked: `firestore.rules`
   * would refuse both.
   */
  readonly searchesClients: () => boolean;
}

export function createDashboardClientLookup(deps: DashboardClientLookupDeps) {
  /** The client search's results, refreshed as the barber types. */
  const visitClientOptions = signal<readonly VisitEditorClientOption[]>([]);
  /** «Скорошни» — the shop's last visitors, newest first. */
  const visitClientSections = signal<readonly VisitEditorClientSection[]>([]);
  /** Everyone in the loaded days — searched by the omnibox, never listed. */
  const visitClientBook = signal<readonly VisitEditorClientOption[]>([]);
  const visitClientSearching = signal(false);

  const avatarUrls = signal<Readonly<Record<string, string | null>>>({});
  const avatarLookups = new Set<string>();

  const companionNames = signal<Readonly<Record<string, string>>>({});
  const companionLookups = new Set<string>();

  /** The shop's dial code, the query's own default when its country has none. */
  const shopCallingCode = PhoneSystem.callingCodeOr(
    deps.deployment.defaultCountry,
    ClientQuerySystem.DEFAULT_CALLING_CODE,
  );

  let clientSearchSeq = 0;
  let clientSearchTimer: ReturnType<typeof setTimeout> | null = null;

  function clearSearchTimer(): void {
    if (clientSearchTimer !== null) {
      clearTimeout(clientSearchTimer);
      clientSearchTimer = null;
    }
  }

  function resolveAvatars(ids: readonly DraftPersonKey[]): void {
    for (const id of ids) {
      // A guest has no account and no portrait to look for.
      const owner = DraftPersonKey.accountOf(id);
      if (owner === null || avatarLookups.has(id)) continue;
      avatarLookups.add(id);
      void deps.avatars.findAvatar(owner).then((found) => {
        const url = found.ok ? (found.value?.url ?? null) : null;
        avatarUrls.update((urls) => ({ ...urls, [id]: url }));
      });
    }
  }

  function resolveCompanionNames(ids: readonly UserId[]): void {
    const profiles = deps.profiles;
    if (profiles === null) return;
    for (const id of ids) {
      if (companionLookups.has(id)) continue;
      companionLookups.add(id);
      void profiles.loadProfile(id).then((found) => {
        // A failed read is asked again when the book next changes.
        if (!found.ok) companionLookups.delete(id);
        const user = found.ok ? found.value : null;
        const name =
          user !== null && Registration.isRegistered(user)
            ? Profile.fullName(user)
            : '';
        if (name.length === 0) return;
        companionNames.update((names) => ({ ...names, [id]: name }));
      });
    }
  }

  function resolveCompanionsForLanes(lanes: readonly BarberDayLane[]): void {
    const ids = new Set<UserId>();
    for (const lane of lanes) {
      for (const appointment of lane.appointments) {
        for (const seat of appointment.seats) {
          if (
            seat.seatSubject === SeatSubject.Account &&
            Seat.isCompanion(seat)
          ) {
            ids.add(seat.subjectUserId);
          }
        }
      }
    }
    resolveCompanionNames([...ids]);
  }

  function withFaces(
    options: readonly VisitEditorClientOption[],
  ): readonly VisitEditorClientOption[] {
    const urls = avatarUrls();
    return options.map((option) => ({
      ...option,
      avatarSrc: urls[option.id] ?? null,
    }));
  }

  const visitClientOptionsWithFaces = computed(() =>
    withFaces(visitClientOptions()),
  );

  const visitClientSectionsWithFaces = computed(() =>
    visitClientSections().map((section) => ({
      ...section,
      clients: withFaces(section.clients),
    })),
  );

  const visitClientBookWithFaces = computed(() => withFaces(visitClientBook()));

  async function browseClients(): Promise<void> {
    await deps.store.ensureWindow();
    const words = deps.dayWords();
    const nowUtcMs = deps.store.nowUtcMs();
    const shopNowAt = deps.store.shopNowAt();
    const past = VisitListSystem.begunNewestFirst(
      deps.store.window(),
      shopNowAt,
      nowUtcMs,
    );
    const recent: VisitEditorClientOption[] = ClientQuerySystem.recentAccounts(
      past,
      RECENT_CLIENTS_CAP,
    ).map(({ userId, visit }) =>
      recentClientOption(userId, visit, {
        words,
        zoneKnown: deps.store.zone() !== null,
        locale: deps.content.locale(),
      }),
    );
    const book: VisitEditorClientOption[] = ClientQuerySystem.bookAccounts(
      deps.store.window(),
    ).map(({ userId, visit, contactName }) =>
      bookClientOption(userId, visit, contactName),
    );
    visitClientBook.set(book);
    visitClientSections.set([
      {
        id: VisitSeed.VisitEditorClientSectionId.Recent,
        title: words.recentClients,
        clients: recent,
      },
    ]);
    resolveAvatars(recent.map((client) => client.id));
  }

  async function runClientSearch(
    keys: readonly string[],
    seq: number,
  ): Promise<void> {
    const answers = await Promise.all(
      keys.map(async (key) => {
        const prefix = SearchFieldsSystem.normalizeQuery(key);
        if (prefix.length === 0) return null;
        const [accounts, records] = await Promise.all([
          deps.userSearch.searchUsers(prefix, CLIENT_SEARCH_LIMIT),
          deps.customerSearch.searchCustomers(prefix, CLIENT_SEARCH_LIMIT),
        ]);
        return { accounts, records };
      }),
    );
    if (seq !== clientSearchSeq) return;
    const options = clientSearchOptions(answers);
    visitClientOptions.set(options);
    visitClientSearching.set(false);
    resolveAvatars(options.map((option) => option.id));
  }

  function searchClients(query: string): void {
    clearSearchTimer();
    const parsed = ClientQuerySystem.parse(query);
    const keys = ClientQuerySystem.lookupKeys(parsed, shopCallingCode);
    if (parsed.clientQueryShape !== ClientQueryShape.Empty) {
      resolveAvatars(
        rankClients(visitClientBook(), parsed, shopCallingCode)
          .slice(0, BOOK_FACES_PER_QUERY)
          .map(({ client }) => client.id),
      );
    }
    const seq = ++clientSearchSeq;
    if (keys.length === 0 || !deps.searchesClients()) {
      visitClientOptions.set([]);
      visitClientSearching.set(false);
      return;
    }
    visitClientSearching.set(true);
    clientSearchTimer = setTimeout(() => {
      clientSearchTimer = null;
      void runClientSearch(keys, seq);
    }, CLIENT_SEARCH_DEBOUNCE_MS);
  }

  return {
    visitClientOptions,
    visitClientSections,
    visitClientBook,
    visitClientSearching,
    companionNames,
    avatarUrls: avatarUrls.asReadonly(),
    visitClientOptionsWithFaces,
    visitClientSectionsWithFaces,
    visitClientBookWithFaces,
    shopCallingCode,
    browseClients,
    searchClients,
    resolveCompanionsForLanes,
    clearSearchTimer,
  };
}
