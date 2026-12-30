import {
  computed,
  signal,
  untracked,
  type ElementRef,
  type Injector,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import {
  BadgeSeriesId,
  type BarberId,
  type CouponGrantId,
  DraftPersonKey,
  MinuteOfDay,
  type SeatId,
  type ServiceId,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { CouponOccasion } from '@creativo/domains/loyalty/components';
import { DiscountSource } from '@creativo/domains/booking/components';
import { PhotoOrigin } from '@creativo/domains/catalog/components';
import type { VisitLeg } from '@creativo/domains/customers/components';
import { CouponGrantSystem } from '@creativo/domains/loyalty/redemption';
import { VisitDraftSystem } from '@creativo/domains/scheduling/systems';
import { LoadState } from '@creativo/shared/view-state';
import {
  type AchievementScope,
  achievementScopeKey,
  achievementScopeOf,
  type ClientCardCatalog,
  type ClientCardContext,
  type ClientCardGrant,
  type ClientCardLeg,
  ClientCardStore,
  type ClientCardSubject,
  type ClientCardViewer,
  type DetailActionVm,
  lastWorkedVisit,
  visitsRows,
  WalletAnchor,
} from '@creativo/features/customer-record';
import {
  lastVisitDayOf,
  type VisitRowVm,
} from '@creativo/features/visit-browser';
import { editorCardPages, WALLET_TILE_WORDS } from './editor-tables';
import { couponValueLine } from './visit-discount.presenter';
import { discountKey } from './visit-editor-billing';
import {
  EditorPage,
  type OfferChoice,
  type VisitEditorWords,
  type VisitWording,
} from './visit-editor.vm';
import {
  type DraftClient,
  type DraftLeg,
  type EditorStackPage,
  PageArrival,
  type VisitDraft,
  type VisitEditorBarberOption,
  type VisitEditorGrantOption,
  type VisitEditorPhoto,
  type VisitEditorServiceOption,
  type VisitEditorShopOption,
  type VisitEditorVm,
} from './visit-editor.types';

/** How long after the focus lands the polite region speaks (old §8.6). */
const ANNOUNCE_DELAY_MS = 150;

export interface VisitEditorClientCardDeps {
  readonly host: ElementRef<HTMLElement>;
  readonly injector: Injector;
  readonly profileOn: boolean;
  readonly vm: Signal<VisitEditorVm>;
  readonly draft: WritableSignal<VisitDraft>;
  readonly page: Signal<EditorStackPage | null>;
  readonly words: Signal<VisitEditorWords>;
  readonly wording: Signal<VisitWording>;
  readonly intlLocale: Signal<string>;
  readonly settled: Signal<boolean>;
  readonly gone: Signal<boolean>;
  readonly pinnedPerson: Signal<DraftPersonKey | null>;
  readonly mayRemoveClient: (id: DraftPersonKey) => boolean;
  readonly clientOfStack: Signal<DraftClient | null>;
  readonly uiServices: Signal<readonly VisitEditorServiceOption[]>;
  readonly uiBarbers: Signal<readonly VisitEditorBarberOption[]>;
  readonly uiShops: Signal<readonly VisitEditorShopOption[]>;
  readonly uiGrants: Signal<readonly VisitEditorGrantOption[]>;
  readonly uiViewer: Signal<ClientCardViewer | null>;
  readonly uiOwnerUserId: Signal<UserId | null>;
  readonly uiClientCardCatalog: Signal<ClientCardCatalog | null>;
  readonly grantChoices: Signal<readonly OfferChoice[]>;
  readonly chairOf: (id: BarberId | null) => {
    id: BarberId | null;
    name: string;
    tone: number;
  };
  readonly mintSeatId: (option: VisitEditorServiceOption) => SeatId;
  readonly addServiceLeg: (
    option: VisitEditorServiceOption,
    forClientId?: DraftPersonKey | null,
  ) => void;
  readonly removeClient: (clientId: DraftPersonKey) => void;
  readonly removeDiscount: (key: string) => void;
  readonly applyOffer: (offer: OfferChoice) => void;
  readonly resetDiscountEntry: () => void;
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
  readonly openAtTop: (arrival?: PageArrival) => void;
  readonly popToLadder: (focusKey?: string) => void;
  readonly focusLater: (selector: string) => void;
}

export function createVisitEditorClientCard(deps: VisitEditorClientCardDeps) {
  const cardStoreRef = signal<ClientCardStore | null>(null);

  function ensureCardStore(): ClientCardStore {
    const known = untracked(cardStoreRef);
    if (known !== null) return known;
    const store = untracked(() => deps.injector.get(ClientCardStore));
    cardStoreRef.set(store);
    return store;
  }

  const loyaltyAnchor = signal<WalletAnchor | null>(null);

  const currentScope = computed<AchievementScope | null>(() => {
    const page = deps.page();
    return page?.editorPage === EditorPage.AchievementCategory &&
      page.subjectId !== null
      ? achievementScopeOf(page.subjectId)
      : null;
  });

  const heldShopCount = computed(() => deps.uiShops().length);
  const heldCatalog = computed<ClientCardCatalog>(() => {
    const services = deps.uiServices;
    const barbers = deps.uiBarbers;
    const shops = deps.uiShops;
    return {
      serviceName: (id: string) => {
        const option = services().find((entry) => entry.serviceId === id);
        return option === undefined
          ? null
          : (option.serviceLabel ?? option.label);
      },
      serviceCoverSrc: () => null,
      serviceCategory: () => null,
      barberName: (id: string) =>
        barbers().find((barber) => barber.id === id)?.label ?? null,
      barberAvatarSrc: (id: string) =>
        barbers().find((barber) => barber.id === id)?.avatarSrc ?? null,
      barberIds: () => barbers().map((barber) => barber.id),
      locationName: (id: string) =>
        shops().find((shop) => shop.id === id)?.label ?? null,
      locationCoverSrc: () => null,
      locationCount: heldShopCount(),
    };
  });

  const cardCatalog = computed<ClientCardCatalog>(
    () => deps.uiClientCardCatalog() ?? heldCatalog(),
  );

  const catalogKeys = new WeakMap<ClientCardCatalog, number>();
  let catalogsSeen = 0;

  function catalogKeyOf(catalog: ClientCardCatalog): number {
    const known = catalogKeys.get(catalog);
    if (known !== undefined) return known;
    catalogsSeen += 1;
    catalogKeys.set(catalog, catalogsSeen);
    return catalogsSeen;
  }

  function cardSubjectOf(client: DraftClient): ClientCardSubject {
    return {
      id: client.id,
      userId: DraftPersonKey.accountOf(client.id),
      customerId: client.customerId ?? null,
      label: client.label,
      phone: client.phone,
      phoneHref: client.phoneHref,
      email: client.email,
      avatarSrc: client.avatarSrc ?? null,
    };
  }

  function isOwnerOf(client: DraftClient): boolean {
    const account = DraftPersonKey.accountOf(client.id);
    return account !== null && account === deps.uiOwnerUserId();
  }

  function cardContextOf(client: DraftClient): ClientCardContext {
    const vm = deps.vm();
    const draft = deps.draft();
    const partyOfOne = draft.clients.length <= 1;
    const startMinutes = MinuteOfDay.of(draft.startMinute);
    const legs: ClientCardLeg[] = draft.legs
      .filter((leg) => partyOfOne || leg.clientId === client.id)
      .map((leg) => ({
        serviceId: leg.serviceId,
        variantId: leg.variantId,
        minutes: leg.durationMinutes,
        barberId: leg.barberId,
      }));
    const isOwner = isOwnerOf(client);
    const onBill = new Set<CouponGrantId | null>(
      draft.discounts
        .filter((discount) => discount.discountSource === DiscountSource.Grant)
        .map((discount) => discount.grantId),
    );
    const held: ClientCardGrant[] = isOwner
      ? deps.uiGrants().map((grant) => ({
          grantId: grant.grantId,
          couponId: grant.couponId,
          value: grant.value,
          title: grant.label,
          valueLabel: couponValueLine(grant.label, grant.value, deps.wording()),
          expiresOn: grant.expiresOn ?? null,
          couponOccasion: grant.couponOccasion,
        }))
      : [];
    const grants = held.filter((grant) => !onBill.has(grant.grantId));
    const grantsOnBill = held.filter((grant) => onBill.has(grant.grantId));
    return {
      appointmentId: vm.appointmentId,
      viewer: deps.uiViewer(),
      isOwner,
      settled: deps.settled(),
      gone: deps.gone(),
      pinned:
        deps.pinnedPerson() === client.id || !deps.mayRemoveClient(client.id),
      partyOfOne,
      start: {
        localDate: draft.dayKey,
        startMinutes: startMinutes.ok ? startMinutes.value : null,
      },
      legs,
      locationId: draft.locationId,
      grants,
      grantsOnBill,
      catalog: cardCatalog(),
    };
  }

  const cardOpening = computed<{
    readonly subject: ClientCardSubject;
    readonly context: ClientCardContext;
    readonly key: string;
  } | null>(
    () => {
      if (!deps.profileOn) return null;
      const client = deps.clientOfStack();
      if (client === null) return null;
      const subject = cardSubjectOf(client);
      const context = cardContextOf(client);
      const key = JSON.stringify([
        subject,
        { ...context, catalog: catalogKeyOf(context.catalog) },
      ]);
      return { subject, context, key };
    },
    { equal: (a, b) => a?.key === b?.key },
  );

  let openedCardKey: string | null = null;

  function openCard(opening: {
    readonly subject: ClientCardSubject;
    readonly context: ClientCardContext;
    readonly key: string;
  }): void {
    if (opening.key === openedCardKey) return;
    openedCardKey = opening.key;
    ensureCardStore().open(opening.subject, opening.context);
  }

  function syncCardEffectBody(): void {
    const opening = cardOpening();
    untracked(() => {
      if (opening === null) {
        openedCardKey = null;
        return;
      }
      openCard(opening);
    });
  }

  function openClient(clientKey: string): void {
    if (deps.profileOn) ensureCardStore();
    deps.push(
      EditorPage.Client,
      clientKey,
      `staff-visit-client-row-${clientKey}`,
    );
    const opening = untracked(cardOpening);
    if (opening !== null) openCard(opening);
  }

  let pressedOrigin: string | null = null;

  function listenForPresses(): () => void {
    const host = deps.host.nativeElement;
    const remember = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : null;
      const control = target?.closest('button, a, [role="button"]') ?? target;
      pressedOrigin =
        control?.closest('[data-testid]')?.getAttribute('data-testid') ?? null;
    };
    host.addEventListener('click', remember, true);
    return () => host.removeEventListener('click', remember, true);
  }

  function originOf(fallback: string | null): string | null {
    const pressed = pressedOrigin;
    pressedOrigin = null;
    return pressed ?? fallback;
  }

  function openLoyalty(anchor: WalletAnchor | null): void {
    const client = deps.clientOfStack();
    if (client === null) return;
    loyaltyAnchor.set(anchor);
    const tile =
      anchor === null
        ? 'client-loyalty-all'
        : // eslint-disable-next-line security/detect-object-injection -- `anchor` is a member of the closed dictionary the table is total over.
          `client-loyalty-${WALLET_TILE_WORDS[anchor]}`;
    deps.push(
      EditorPage.ClientLoyalty,
      client.id,
      originOf(tile),
      anchor === null ? PageArrival.Container : PageArrival.Section,
    );
  }

  function openAchievements(): void {
    const client = deps.clientOfStack();
    if (client === null) return;
    ensureCardStore().setMedalsChip('all');
    deps.push(
      EditorPage.ClientAchievements,
      client.id,
      originOf('client-achievements-all'),
    );
  }

  function openHistory(): void {
    const client = deps.clientOfStack();
    if (client === null) return;
    deps.push(
      EditorPage.ClientHistory,
      client.id,
      originOf('client-visits-all'),
    );
  }

  function openRecords(): void {
    const client = deps.clientOfStack();
    if (client === null) return;
    const fromGlance = deps.page()?.editorPage === EditorPage.Client;
    deps.push(
      EditorPage.ClientRecords,
      client.id,
      originOf(fromGlance ? 'client-records-line' : 'achievements-records-all'),
    );
  }

  function openLedger(): void {
    const client = deps.clientOfStack();
    if (client === null) return;
    deps.push(
      EditorPage.ClientLedger,
      client.id,
      originOf('rewards-action-history'),
    );
  }

  function openCode(): void {
    const client = deps.clientOfStack();
    if (client === null || !isOwnerOf(client)) return;
    deps.resetDiscountEntry();
    deps.push(EditorPage.Discount, null, originOf('rewards-action-code'));
  }

  function openCategory(categoryKey: string): void {
    const client = deps.clientOfStack();
    if (client === null) return;
    ensureCardStore().setMedalsChip(categoryKey);
    deps.push(EditorPage.ClientAchievements, client.id, originOf(null));
  }

  function openMedal(seriesKey: string): void {
    const fromGlance = deps.page()?.editorPage === EditorPage.Client;
    deps.push(
      EditorPage.AchievementDetail,
      seriesKey,
      originOf(fromGlance ? `client-medal-${seriesKey}` : null),
    );
  }

  function replaceMedal(seriesKey: string): void {
    const top = deps.page();
    pressedOrigin = null;
    deps.replace(
      EditorPage.AchievementDetail,
      seriesKey,
      top?.originTestId ?? null,
    );
    deps.openAtTop();
  }

  function openScope(scope: AchievementScope): void {
    deps.push(
      EditorPage.AchievementCategory,
      achievementScopeKey(scope),
      originOf(null),
    );
  }

  function openPastCut(photoKey: string): void {
    deps.push(EditorPage.Photo, photoKey, originOf(`client-photo-${photoKey}`));
  }

  function rewardTicket(grantId: CouponGrantId): string {
    return deps.page()?.editorPage === EditorPage.ClientLoyalty
      ? `rewards-ready-${grantId}`
      : 'client-reward-ready';
  }

  function isBirthdayGrant(grantId: CouponGrantId): boolean {
    const grant = deps.uiGrants().find((entry) => entry.grantId === grantId);
    return (
      grant !== undefined &&
      CouponGrantSystem.isOccasion(
        grant.couponOccasion,
        CouponOccasion.Birthday,
      )
    );
  }

  function openReward(grantId: CouponGrantId): void {
    const client = deps.clientOfStack();
    if (client === null || !isOwnerOf(client)) return;
    const fallback = rewardTicket(grantId);
    deps.resetDiscountEntry();
    const offer = deps
      .grantChoices()
      .find((choice) => choice.grantId === grantId);
    if (offer !== undefined) deps.applyOffer(offer);
    const fromWallet = deps.page()?.editorPage === EditorPage.ClientLoyalty;
    if (fromWallet) pressedOrigin = null;
    deps.push(EditorPage.Discount, null, originOf(fallback));
  }

  function removeReward(grantId: CouponGrantId): void {
    const client = deps.clientOfStack();
    if (client === null || !isOwnerOf(client)) return;
    pressedOrigin = null;
    const line = deps
      .draft()
      .discounts.find(
        (discount) =>
          discount.discountSource === DiscountSource.Grant &&
          discount.grantId === grantId,
      );
    if (line === undefined) return;
    deps.removeDiscount(discountKey(line));
    const ticket = `[data-testid="${rewardTicket(grantId)}"]`;
    deps.focusLater(
      deps.page()?.editorPage === EditorPage.ClientLoyalty
        ? `[data-testid="rewards-action-use"], ${ticket}`
        : isBirthdayGrant(grantId)
          ? `[data-testid="client-birthday-gift"], ${ticket}`
          : ticket,
    );
  }

  const detailAction = computed<DetailActionVm | null>(() => {
    const page = deps.page();
    if (
      page?.editorPage !== EditorPage.AchievementDetail ||
      page.subjectId === null
    ) {
      return null;
    }
    return (
      cardStoreRef()?.detailAction(BadgeSeriesId.of(page.subjectId)) ?? null
    );
  });

  const announcement = signal('');
  let announceTimer: ReturnType<typeof setTimeout> | null = null;

  function clearAnnounceTimer(): void {
    if (announceTimer !== null) {
      clearTimeout(announceTimer);
      announceTimer = null;
    }
  }

  function announce(text: string): void {
    announcement.set('');
    clearAnnounceTimer();
    announceTimer = setTimeout(() => {
      announceTimer = null;
      announcement.set(text);
    }, ANNOUNCE_DELAY_MS);
  }

  function addCountedService(serviceId: ServiceId): void {
    const client = deps.clientOfStack();
    if (client === null) return;
    const options = deps
      .uiServices()
      .filter((entry) => entry.serviceId === serviceId);
    const option =
      options.find((entry) => entry.variantId === null) ?? options[0];
    if (option === undefined) return;
    pressedOrigin = null;
    deps.addServiceLeg(option, client.id);
    deps.focusLater('[data-testid="staff-visit-page-done"]');
    const words = cardStoreRef()?.words() ?? null;
    if (words !== null) {
      announce(words.achievement.added(option.serviceLabel ?? option.label));
    }
  }

  function lastVisitDate(): string | null {
    const store = cardStoreRef();
    const rows =
      store?.visits().loadState === LoadState.Ready
        ? store.visitRowsInput()
        : null;
    if (rows === null || rows === undefined) return null;
    const byId = new Map(visitsRows(rows).map((row) => [row.id, row]));
    const featured = lastWorkedVisit(
      rows.appointments.filter((appointment) => byId.has(appointment.id)),
      (appointment) => byId.get(appointment.id) as VisitRowVm,
      deps.vm().appointmentId,
    );
    if (featured === null) return null;
    return lastVisitDayOf(
      featured.appointment.localDate,
      deps.vm().now,
      deps.intlLocale(),
    );
  }

  function repeatLast(legs: readonly VisitLeg[]): void {
    const client = deps.clientOfStack();
    if (client === null || deps.gone() || !deps.mayRemoveClient(client.id))
      return;
    const date = lastVisitDate();
    const draft = deps.draft();
    const repeated = VisitDraftSystem.pastLegsOnCatalogue(
      legs,
      () => deps.uiServices(),
      (leg, option): DraftLeg => {
        const chair = deps.chairOf(draft.chairId ?? leg.barberId);
        return {
          seatId: deps.mintSeatId(option),
          serviceId: option.serviceId,
          variantId: option.variantId,
          serviceLabel: option.serviceLabel ?? option.label,
          durationMinutes: leg.durationMinutes,
          priceCents: option.priceCents,
          currency: option.currency,
          priceLabel: option.priceLabel,
          typedPriceCents: null,
          barberId: chair.id,
          barberName: chair.name,
          barberTone: chair.tone,
          overridden: leg.durationMinutes !== option.minutes,
          clientId: client.id,
        };
      },
    );
    if (repeated.length === 0) return;
    const partyOfOne = draft.clients.length <= 1;
    deps.draft.update((current) => ({
      ...current,
      durationOverride: null,
      legs: [
        ...current.legs.filter(
          (leg) => !partyOfOne && leg.clientId !== client.id,
        ),
        ...repeated,
      ],
    }));
    deps.popToLadder();
    if (date !== null) announce(deps.words().sameAsLast(date));
  }

  function removeFromCard(): void {
    const client = deps.clientOfStack();
    if (
      client === null ||
      client.id === deps.pinnedPerson() ||
      deps.gone() ||
      !deps.mayRemoveClient(client.id)
    )
      return;
    const clients = deps.draft().clients;
    const index = clients.findIndex((entry) => entry.id === client.id);
    const remaining = clients.filter((entry) => entry.id !== client.id);
    const next = remaining[Math.min(index, remaining.length - 1)];
    deps.removeClient(client.id);
    deps.popToLadder(
      next === undefined
        ? 'staff-visit-add-client'
        : `staff-visit-client-row-${next.id}`,
    );
  }

  function cardBarTitle(): string | null {
    return cardStoreRef()?.displayName() ?? null;
  }

  function cardTitleOf(page: EditorStackPage): string | null {
    switch (page.editorPage) {
      case EditorPage.ClientLoyalty:
      case EditorPage.ClientLedger:
      case EditorPage.ClientRecords:
      case EditorPage.ClientHistory:
      case EditorPage.ClientAchievements:
      case EditorPage.AchievementCategory:
      case EditorPage.AchievementDetail:
        return (
          cardStoreRef()?.barTitle(
            editorCardPages[page.editorPage],
            page.subjectId,
          ) ?? null
        );
      default:
        return null;
    }
  }

  function pastCut(
    photoKey: string | null,
    faceOfPicked: (clientKey: string | null) => string | null,
  ): VisitEditorPhoto | null {
    const store = cardStoreRef();
    const cut =
      photoKey === null ? null : (store?.storedPhotoById(photoKey) ?? null);
    if (store === null || cut === null) return null;
    return {
      ...cut,
      barberName: cardCatalog().barberName(cut.barberId),
      clientLabel: store.displayName() ?? deps.clientOfStack()?.label ?? '',
      clientAvatarSrc:
        store.avatarSrc() ?? faceOfPicked(deps.clientOfStack()?.id ?? null),
      photoOrigin: PhotoOrigin.Shot,
      label: null,
    };
  }

  function pastCutBarTitle(photoKey: string): string | null {
    return (
      cardStoreRef()?.barTitle(editorCardPages[EditorPage.Photo], photoKey) ??
      null
    );
  }

  return {
    loyaltyAnchor,
    currentScope,
    cardCatalog,
    syncCardEffectBody,
    openClient,
    listenForPresses,
    openLoyalty,
    openAchievements,
    openHistory,
    openRecords,
    openLedger,
    openCode,
    openCategory,
    openMedal,
    replaceMedal,
    openScope,
    openPastCut,
    openReward,
    removeReward,
    detailAction,
    addCountedService,
    repeatLast,
    removeFromCard,
    announcement,
    clearAnnounceTimer,
    cardBarTitle,
    cardTitleOf,
    pastCut,
    pastCutBarTitle,
  };
}
