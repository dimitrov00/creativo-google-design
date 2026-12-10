import {
  computed,
  signal,
  untracked,
  type ElementRef,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import { type BarberId, DraftPersonKey, SeatId } from '@core/primitives';
import { ClientQueryShape, CountryIso2, Email } from '@core/components';
import {
  ClientQuerySystem,
  type ParsedClientQuery,
  PhoneSystem,
  TextMatchSystem,
  VisitDraftSystem,
} from '@core/systems';
import type {
  AUTH_DEPLOYMENT_PORTS,
  CLOCK_PORTS,
} from '@creativo/infrastructure/firebase-app';
import { coverRowsOf } from '@creativo/features/shared/catalog';
import { rankClients } from './client-query';
import {
  clientRowVm,
  createLinesOf,
  createPartsOf,
  createRowNameOf,
  searchGlyphOf,
} from './visit-client-row.presenter';
import {
  serviceApplyVm,
  serviceCoverTilesOf,
  servicePeopleVm,
  serviceRowVm,
} from './visit-editor.presenter';
import {
  pickDiffOf,
  picksOf,
  type ServicePicks,
  withoutPicks,
} from './service-picks';
import {
  EMPTY_NEW_CLIENT,
  type NewClientForm,
  newClientPerson,
  prefilledNewClient,
  walkInFallbackOf,
} from './new-client-form';
import {
  type ClientRowVm,
  EditorPage,
  type ServiceApplyVm,
  type VisitEditorWords,
} from './visit-editor.vm';
import type {
  DraftClient,
  EditorStackPage,
  PageArrival,
  VisitDraft,
  VisitEditorClientOption,
  VisitEditorClientSection,
  VisitEditorServiceOption,
} from './visit-editor.types';

type ClockPort =
  typeof CLOCK_PORTS extends import('@angular/core').InjectionToken<infer V>
    ? V
    : never;
type DeploymentPort =
  typeof AUTH_DEPLOYMENT_PORTS extends import('@angular/core').InjectionToken<{
    readonly authDeployment: infer D;
  }>
    ? D
    : never;

export interface VisitEditorPickersDeps {
  readonly host: ElementRef<HTMLElement>;
  readonly clock: ClockPort;
  readonly deployment: DeploymentPort;
  readonly draft: WritableSignal<VisitDraft>;
  readonly page: WritableSignal<EditorStackPage | null>;
  readonly query: WritableSignal<string>;
  readonly isNew: Signal<boolean>;
  readonly gone: Signal<boolean>;
  readonly words: Signal<VisitEditorWords>;
  readonly storedSeats: Signal<ReadonlySet<SeatId>>;
  readonly pinnedPerson: Signal<DraftPersonKey | null>;
  readonly uiServices: Signal<readonly VisitEditorServiceOption[]>;
  readonly uiClients: Signal<readonly VisitEditorClientOption[]>;
  readonly uiClientSections: Signal<readonly VisitEditorClientSection[]>;
  readonly uiClientBook: Signal<readonly VisitEditorClientOption[]>;
  readonly uiClientSearching: Signal<boolean>;
  readonly chairOf: (id: BarberId | null) => {
    id: BarberId | null;
    name: string;
    tone: number;
  };
  readonly push: (
    editorPage: EditorPage,
    subjectId: string | null,
    originTestId: string | null,
    arrival?: PageArrival,
  ) => void;
  readonly replace: (
    editorPage: EditorPage,
    subjectId: string | null,
    originTestId: string | null,
  ) => void;
  readonly pop: () => void;
  readonly focusLater: (selector: string) => void;
  readonly onQuery: (value: string) => void;
}

export function createVisitEditorPickers(deps: VisitEditorPickersDeps) {
  let minted = 0;

  function mintSeatId(option: VisitEditorServiceOption): SeatId {
    return SeatId.of(
      `draft-${option.id}-${deps.clock.nowUtcMs().toString(36)}-${minted++}`,
    );
  }

  // ── Service picker ───────────────────────────────────────────────────

  const servicePicksBy = signal<ReadonlyMap<string, ServicePicks>>(new Map());

  const servicePerson = computed<string>(
    () =>
      deps.page()?.subjectId ??
      deps.draft().clients[0]?.id ??
      DraftPersonKey.PLACEHOLDER,
  );

  const currentPicks = computed<ServicePicks>(
    () =>
      servicePicksBy().get(servicePerson()) ??
      picksOf(deps.draft().legs, servicePerson()),
  );

  const serviceOptions = computed(() => deps.uiServices());

  const serviceRows = computed(() => {
    const [q, w] = [deps.query(), deps.words()];
    return serviceOptions()
      .filter((service) => TextMatchSystem.matches(service.label, q))
      .map((option) => serviceRowVm(option, q, w));
  });

  const serviceGrids = computed(() =>
    coverRowsOf(
      serviceCoverTilesOf(serviceRows(), currentPicks()),
      (tile) => tile.serviceId,
      (tile) => tile.option.variantId !== null,
    ),
  );

  function addServiceLeg(
    option: VisitEditorServiceOption,
    forClientId: DraftPersonKey | null = null,
  ): void {
    deps.draft.update((draft) => {
      const chair = deps.chairOf(draft.chairId);
      return {
        ...draft,
        durationOverride: null,
        legs: [
          ...draft.legs,
          {
            seatId: mintSeatId(option),
            serviceId: option.serviceId,
            variantId: option.variantId,
            serviceLabel: option.serviceLabel ?? option.label,
            durationMinutes: option.minutes,
            priceCents: option.priceCents,
            currency: option.currency,
            priceLabel: option.priceLabel,
            typedPriceCents: null,
            barberId: chair.id,
            barberName: chair.name,
            barberTone: chair.tone,
            overridden: false,
            clientId:
              forClientId ?? draft.clients[0]?.id ?? DraftPersonKey.PLACEHOLDER,
          },
        ],
      };
    });
  }

  function countService(option: VisitEditorServiceOption, count: number): void {
    const next = new Map(currentPicks());
    if (count <= 0) next.delete(option.id);
    else next.set(option.id, count);
    servicePicksBy.update((by) => new Map(by).set(servicePerson(), next));
  }

  function pickService(option: VisitEditorServiceOption): void {
    countService(option, currentPicks().has(option.id) ? 0 : 1);
  }

  const serviceDiffs = computed(() =>
    [...servicePicksBy()].map(([person, picked]) => ({
      person,
      diff: pickDiffOf(picksOf(deps.draft().legs, person), picked),
    })),
  );

  const serviceApply = computed<ServiceApplyVm | null>(() => {
    if (deps.page()?.editorPage !== EditorPage.Service) return null;
    const diffs = serviceDiffs().map((entry) => entry.diff);
    const sum = (key: 'added' | 'removed') =>
      diffs.reduce((total, diff) => total + diff[key], 0);
    return serviceApplyVm(sum('added'), sum('removed'), deps.words());
  });

  const unserved = computed<DraftClient | null>(() => {
    const draft = deps.draft();
    if (draft.clients.length <= 1 && draft.legs.length > 0) return null;
    return (
      draft.clients.find(
        (client) => !draft.legs.some((leg) => leg.clientId === client.id),
      ) ?? null
    );
  });

  const everyoneServed = computed(() => unserved() === null);

  const serviceWanted = computed(
    () =>
      !deps.gone() &&
      (!everyoneServed() || (!deps.isNew() && deps.draft().legs.length === 0)),
  );

  function openServicePage(forClientId: DraftPersonKey | null = null): void {
    servicePicksBy.set(new Map());
    deps.push(EditorPage.Service, forClientId, 'staff-visit-add-service');
  }

  function serveNext(): void {
    const next = unserved();
    if (next !== null) openServicePage(next.id);
  }

  function applyServices(): void {
    const options = new Map(
      serviceOptions().map((option) => [option.id, option] as const),
    );
    for (const { person, diff } of serviceDiffs()) {
      deps.draft.update((draft) => ({
        ...draft,
        legs: withoutPicks(draft.legs, person, diff.remove),
        durationOverride: null,
      }));
      for (const [id, count] of diff.add) {
        const option = options.get(id);
        for (let seat = 0; option && seat < count; seat += 1) {
          addServiceLeg(option, DraftPersonKey.of(person));
        }
      }
    }
    const forSomeone = deps.page()?.subjectId != null;
    servicePicksBy.set(new Map());
    deps.pop();
    if (forSomeone) serveNext();
  }

  function goToServices(): void {
    openServicePage(unserved()?.id ?? null);
  }

  const servicePeople = computed(() => {
    const page = deps.page();
    return page?.editorPage === EditorPage.Service
      ? servicePeopleVm(deps.draft().clients, page.subjectId)
      : [];
  });

  function serveFor(personKey: string): void {
    deps.page.update((page) => page && { ...page, subjectId: personKey });
  }

  let detachPickerKeysFn: (() => void) | null = null;

  function onPickerKey(event: KeyboardEvent): void {
    if (
      event.key.length !== 1 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    ) {
      return;
    }
    const field = deps.host.nativeElement.querySelector<HTMLInputElement>(
      '[data-testid="staff-visit-service-query"]',
    );
    if (!field) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, [contenteditable]')) return;
    if (target?.closest?.('dialog[open]')) return;
    event.preventDefault();
    field.focus();
    field.value += event.key;
    deps.onQuery(field.value);
  }

  function listenForPickerKeys(): void {
    if (detachPickerKeysFn !== null) return;
    const doc = deps.host.nativeElement.ownerDocument;
    const onKey = (event: Event) => onPickerKey(event as KeyboardEvent);
    doc.addEventListener('keydown', onKey, true);
    detachPickerKeysFn = () => {
      doc.removeEventListener('keydown', onKey, true);
      detachPickerKeysFn = null;
    };
  }

  function detachPickerKeys(): void {
    detachPickerKeysFn?.();
  }

  // ── Client search, picked group & new-client form ────────────────────

  const newClient = signal<NewClientForm>(EMPTY_NEW_CLIENT);
  const newClientCountry = signal<CountryIso2 | null>(
    deps.deployment.defaultCountry,
  );
  const newClientMail = computed(() => Email.parse(newClient().email));
  const newClientMailInvalid = computed(
    () => newClient().email.trim().length > 0 && newClientMail() === null,
  );
  const newClientMailLeft = signal(false);
  const newClientReady = computed(() => !newClientMailInvalid());
  const newClientFallback = computed(() =>
    walkInFallbackOf(
      deps.draft().clients.map((client) => client.label),
      deps.words(),
    ),
  );

  const callingCode = computed(() =>
    PhoneSystem.callingCodeOr(
      newClientCountry() ?? deps.deployment.defaultCountry,
      ClientQuerySystem.DEFAULT_CALLING_CODE,
    ),
  );

  const parsedQuery = computed<ParsedClientQuery>(() =>
    ClientQuerySystem.parse(deps.query()),
  );

  const searchActive = computed(
    () => parsedQuery().clientQueryShape !== ClientQueryShape.Empty,
  );
  const searchFocused = signal(false);
  const searchEngaged = computed(() => {
    switch (deps.page()?.editorPage) {
      case EditorPage.ClientSearch:
        return searchFocused() || searchActive();
      case EditorPage.Service:
        return searchFocused() || deps.query().trim().length > 0;
      default:
        return false;
    }
  });

  function toRowVm(
    client: VisitEditorClientOption,
    parsed: ParsedClientQuery,
    chosen: ReadonlySet<DraftPersonKey>,
    exact: boolean,
  ): ClientRowVm {
    return clientRowVm(client, {
      parsed,
      chosen,
      exact,
      pinned: deps.pinnedPerson(),
      callingCode: callingCode(),
      words: deps.words(),
    });
  }

  const searchPool = computed<readonly VisitEditorClientOption[]>(() => {
    if (!searchActive()) return deps.uiClients();
    const pool = new Map<DraftPersonKey, VisitEditorClientOption>();
    const held = [
      ...deps.uiClientSections().flatMap((section) => section.clients),
      ...deps.uiClientBook(),
    ];
    for (const client of held) {
      if (!pool.has(client.id)) pool.set(client.id, client);
    }
    for (const client of deps.uiClients()) {
      const known = pool.get(client.id);
      pool.set(
        client.id,
        known === undefined ? client : { ...known, ...client },
      );
    }
    return [...pool.values()];
  });

  const clientResults = computed<readonly ClientRowVm[]>(() => {
    const parsed = parsedQuery();
    const chosen = new Set(deps.draft().clients.map((client) => client.id));
    return rankClients(
      searchPool().filter((client) => !chosen.has(client.id)),
      parsed,
      callingCode(),
    ).map(({ client, exact }) => toRowVm(client, parsed, chosen, exact));
  });

  const clientSections = computed(() => {
    const chosen = new Set(deps.draft().clients.map((client) => client.id));
    const nothing = ClientQuerySystem.parse('');
    return deps
      .uiClientSections()
      .map((section) => ({
        ...section,
        clients: section.clients
          .filter((client) => !chosen.has(client.id))
          .map((client) => toRowVm(client, nothing, chosen, false)),
      }))
      .filter((section) => section.clients.length > 0);
  });

  const searchGlyph = computed(() =>
    searchGlyphOf(parsedQuery().clientQueryShape),
  );
  const createParts = computed(() =>
    createPartsOf(parsedQuery(), callingCode()),
  );
  const createLines = computed(() => createLinesOf(createParts()));
  const createRowName = computed(() =>
    createRowNameOf(createParts(), deps.words()),
  );
  const exactMatch = computed(() => clientResults().some((row) => row.exact));
  const createRowShown = computed(() => searchActive());

  const enterPending = signal(false);

  function focusFirstResult(event: Event | null): void {
    const list =
      deps.page()?.editorPage === EditorPage.Service
        ? 'staff-visit-service-list'
        : 'staff-visit-client-results';
    const first = deps.host.nativeElement.querySelector<HTMLElement>(
      `[data-testid="${list}"] [role="checkbox"]`,
    );
    if (first === null) return;
    event?.preventDefault();
    first.focus();
  }

  function openNewClient(): void {
    newClient.set(
      prefilledNewClient(parsedQuery(), deps.deployment.defaultCountry),
    );
    newClientMailLeft.set(false);
    newClientCountry.set(deps.deployment.defaultCountry);
    deps.replace(EditorPage.ClientNew, null, 'staff-visit-add-client');
    deps.focusLater('[data-testid="staff-visit-new-name"]');
  }

  function toggleClient(option: VisitEditorClientOption): void {
    deps.draft.update((draft) => {
      const existing = draft.clients.find((client) => client.id === option.id);
      if (existing) {
        return VisitDraftSystem.withoutClient(
          draft,
          existing.id,
          deps.storedSeats(),
        );
      }
      return {
        ...draft,
        clients: [...draft.clients, { ...option }],
        legs: VisitDraftSystem.adoptPlaceholderLegs(
          draft.clients.length,
          draft.legs,
          option.id,
          deps.storedSeats(),
        ),
      };
    });
  }

  function answerEnter(event: Event | null): void {
    const rows = clientResults();
    if (parsedQuery().clientQueryShape === ClientQueryShape.Empty) return;
    const [only] = rows;
    if (rows.length === 1 && only !== undefined) {
      if (!only.selected) toggleClient(only);
      deps.onQuery('');
      return;
    }
    if (rows.length === 0) {
      openNewClient();
      return;
    }
    focusFirstResult(event);
  }

  function onSearchEnter(event: Event): void {
    event.preventDefault();
    if (parsedQuery().clientQueryShape === ClientQueryShape.Empty) return;
    if (deps.uiClientSearching() && !exactMatch()) {
      enterPending.set(true);
      return;
    }
    answerEnter(event);
  }

  function settleEnterEffectBody(): void {
    if (deps.uiClientSearching() || !enterPending()) return;
    untracked(() => {
      enterPending.set(false);
      answerEnter(null);
    });
  }

  function leaveSearch(event: KeyboardEvent): void {
    event.preventDefault();
    (event.target as HTMLElement | null)?.blur();
  }

  const pickedClients = computed<readonly VisitEditorClientOption[]>(() => {
    const known = [
      ...deps.uiClientSections().flatMap((section) => section.clients),
      ...deps.uiClientBook(),
      ...deps.uiClients(),
    ];
    return deps.draft().clients.map((client) => {
      const fuller = known.find((option) => option.id === client.id);
      return {
        ...client,
        email: client.email ?? fuller?.email ?? null,
        meta: client.meta ?? fuller?.meta ?? null,
        customerId: client.customerId ?? fuller?.customerId ?? null,
        avatarSrc:
          client.avatarSrc ??
          known.find((option) => option.id === client.id && option.avatarSrc)
            ?.avatarSrc ??
          null,
      };
    });
  });

  const pickedRows = computed<readonly ClientRowVm[]>(() => {
    const chosen = new Set(deps.draft().clients.map((client) => client.id));
    const nothing = ClientQuerySystem.parse('');
    return pickedClients().map((client) =>
      toRowVm(client, nothing, chosen, false),
    );
  });

  function removeClient(clientId: DraftPersonKey): void {
    deps.draft.update((draft) =>
      VisitDraftSystem.withoutClient(draft, clientId, deps.storedSeats()),
    );
  }

  const clientsRemovable = computed(
    () => !deps.gone() && deps.draft().clients.length > 1,
  );

  function setNewClientName(name: string): void {
    newClient.update((form) => ({ ...form, name }));
  }

  function setNewClientPhone(phone: string | null): void {
    newClient.update((form) => ({ ...form, phone }));
  }

  function setNewClientEmail(email: string): void {
    newClient.update((form) => ({ ...form, email }));
  }

  function saveNewClient(): void {
    if (!newClientReady()) return;
    const id = DraftPersonKey.minted(
      deps.clock.nowUtcMs().toString(36),
      minted++,
    );
    deps.draft.update((draft) => ({
      ...draft,
      clients: [
        ...draft.clients,
        newClientPerson(id, newClient(), newClientMail(), newClientFallback()),
      ],
      legs: VisitDraftSystem.adoptPlaceholderLegs(
        draft.clients.length,
        draft.legs,
        id,
        deps.storedSeats(),
      ),
    }));
    deps.query.set('');
    deps.page.set(null);
    deps.focusLater('[data-testid="staff-visit-add-client"]');
    serveNext();
  }

  return {
    mintSeatId,
    serviceOptions,
    serviceRows,
    serviceGrids,
    pickService,
    countService,
    serviceApply,
    applyServices,
    openServicePage,
    listenForPickerKeys,
    detachPickerKeys,
    addServiceLeg,
    unserved,
    everyoneServed,
    serviceWanted,
    goToServices,
    serveNext,
    servicePeople,
    serveFor,
    clearServicePicks: () => servicePicksBy.set(new Map()),
    parsedQuery,
    clientResults,
    searchActive,
    searchFocused,
    searchEngaged,
    clientSections,
    searchGlyph,
    createLines,
    createRowName,
    exactMatch,
    createRowShown,
    onSearchEnter,
    settleEnterEffectBody,
    clearEnterPending: () => enterPending.set(false),
    focusFirstResult,
    leaveSearch,
    pickedClients,
    pickedRows,
    toggleClient,
    removeClient,
    clientsRemovable,
    newClient,
    newClientCountry,
    newClientMailInvalid,
    newClientMailLeft,
    newClientReady,
    newClientFallback,
    openNewClient,
    setNewClientName,
    setNewClientPhone,
    setNewClientEmail,
    saveNewClient,
  };
}
