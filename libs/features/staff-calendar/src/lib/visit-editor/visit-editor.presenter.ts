import { CancelledSide } from '@creativo/domains/booking/components';
import { PlacementVerdict } from '@creativo/domains/scheduling/components';
import {
  type BarberId,
  type CustomerId,
  DraftPersonKey,
  type DurationMinutes,
  type SeatId,
  type ServiceId,
  type ServiceVariantId,
  type TrackMinute,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { AppointmentLifecycleSystem } from '@creativo/domains/booking/systems';
import { TextMatchSystem } from '@creativo/domains/foundation/systems';
import type {
  UiChoiceOption,
  UiSegment,
} from '@creativo/ui/selection-and-input';
import type { UiMapPin } from '@creativo/ui/content';
import {
  type ServiceCoverGrid,
  type ServiceCoverTile,
  coverRowsOf,
} from '@creativo/features/catalog-browser';
import { listWords } from '@creativo/features/visit-browser';
import { ClockClosing, formatClock } from '@creativo/ui/foundations/formatting';
import { ROW_VERB_WORD } from '../row-verb';
import type {
  VisitEditorBarberOption,
  VisitEditorPeer,
  VisitEditorResolution,
  VisitEditorServiceOption,
  VisitEditorShopOption,
  VisitEditorVerb,
} from './staff-visit-editor';
import {
  EditorPage,
  type EditorChairOption,
  type FrameVerdictSlice,
  type LegRowVm,
  PhotoDoor,
  type PhotoDoorVm,
  RESOLUTION_HEADS,
  type ResolutionHeadVm,
  ResolutionWord,
  type ServiceApplyVm,
  type ServicePersonVm,
  type ServiceRowVm,
  ShopView,
  TimingMode,
  type VisitEditorWords,
  type VisitExit,
  VisitExitId,
} from './visit-editor.vm';

/*
 * THE VISIT SHEET'S WORDS (Law 10), the ladder and the bar. Domain systems
 * decide duration, placement and eligibility (`AppointmentLifecycleSystem`,
 * `VisitDraftSystem`, `GridLayoutSystem`); they arrive here as values and
 * tags, and this words them. The bill's words are
 * `visit-discount.presenter.ts`, the person rows'
 * `visit-client-row.presenter.ts`.
 */

/** How a host's catalogue answers a word with a figure or a name in it. */
export type VisitEditorTranslate = (
  key: string,
  params: Readonly<Record<string, string | number>>,
) => string;

/**
 * THE WORDS, from the catalogue (VE-11). `copy` is a plain string of the
 * loaded table; `translate` fills a word's params. The four that fill their
 * hole by hand read the raw string, as they always have.
 */
export function visitEditorWordsOf(
  copy: (key: string) => string,
  translate: VisitEditorTranslate,
): VisitEditorWords {
  const tipRoundUp = copy('staff.visit.tipRoundUp');
  const voucherLeft = copy('staff.visit.voucherLeft');
  const discountHasGrant = copy('staff.visit.discountHasGrant');
  const newClientParts = copy('staff.visit.newClientParts');
  return {
    addClient: copy('staff.visit.addClient'),
    addService: copy('staff.visit.addService'),
    discount: copy('staff.visit.discount'),
    newClientTitle: copy('staff.visit.newClientTitle'),
    newTitle: copy('staff.visit.newTitle'),
    photo: copy('staff.visit.photo'),
    photoSystem: copy('staff.visit.photoSystem'),
    photoTake: copy('staff.visit.photoTake'),
    photoUpload: copy('staff.visit.photoUpload'),
    scanTitle: copy('staff.visit.scanTitle'),
    walkIn: copy('staff.visit.walkIn'),
    loyaltyTitle: copy('clientCard.loyalty.title'),
    ledgerTitle: copy('clientCard.ledgerPage.title'),
    recordsTitle: copy('clientCard.achievements.records'),
    visitsTitle: copy('clientCard.visits.title'),
    achievementsTitle: copy('clientCard.achievements.title'),
    duration: copy('staff.visit.duration'),
    end: copy('staff.visit.end'),
    shopList: copy('staff.visit.shopList'),
    shopMap: copy('staff.visit.shopMap'),
    shopUnknown: copy('staff.visit.shopUnknown'),
    today: copy('staff.visit.today'),
    tomorrow: copy('staff.visit.tomorrow'),
    custom: copy('staff.visit.custom'),
    rebook: copy('staff.visit.rebook'),
    cancelVisit: copy('staff.visit.cancelVisit'),
    cancelAndBlock: copy('staff.visit.cancelAndBlock'),
    visitNoPhone: copy('staff.day.visitNoPhone'),
    noAccount: copy('staff.client.noAccount'),
    newClient: copy('staff.visit.newClient'),
    servicesAddOne: copy('staff.visit.servicesAddOne'),
    servicesApply: copy('staff.visit.servicesApply'),
    alone: copy('staff.visit.alone'),
    stacks: copy('staff.visit.stacks'),
    discountAmount: copy('staff.visit.discountAmount'),
    discountChecking: copy('staff.visit.discountChecking'),
    discountFree: copy('staff.visit.discountFree'),
    discountKind: copy('staff.visit.discountKind'),
    discountNone: copy('staff.visit.discountNone'),
    discountPercent: copy('staff.visit.discountPercent'),
    discountScope: copy('staff.visit.discountScope'),
    discountUnknownCode: copy('staff.visit.discountUnknownCode'),
    kindCoupon: copy('staff.visit.kindCoupon'),
    kindCouponDetail: copy('staff.visit.kindCouponDetail'),
    kindPromo: copy('staff.visit.kindPromo'),
    kindPromoDetail: copy('staff.visit.kindPromoDetail'),
    codeAlready: copy('staff.visit.codeAlready'),
    voucher: copy('staff.visit.voucher'),
    voucherEmpty: copy('staff.visit.voucherEmpty'),
    voucherExpired: copy('staff.visit.voucherExpired'),
    voucherNothingLeft: copy('staff.visit.voucherNothingLeft'),
    voucherVoid: copy('staff.visit.voucherVoid'),
    appliedRow: copy('staff.visit.appliedRow'),
    tipNone: copy('staff.visit.tipNone'),
    tipPageAmount: copy('staff.visit.tipPageAmount'),
    forWhom: copy('staff.visit.forWhom'),
    variant: copy('staff.visit.variant'),
    visitCall: copy('staff.day.visitCall'),
    byCatalogue: copy('staff.visit.byCatalogue'),
    atShop: copy('staff.visit.atShop'),
    minutes: (minutes) => translate('staff.visit.minutes', { minutes }),
    catalogMinutes: (minutes) =>
      translate('staff.visit.catalogMinutes', { minutes }),
    cancelFor: (names) => translate('staff.visit.cancelFor', { names }),
    walkInNumbered: (number) =>
      translate('staff.visit.walkInNumbered', { number }),
    servicesAddCount: (count) =>
      translate('staff.visit.servicesAddCount', { count }),
    addOnsFor: (service) => translate('staff.visit.addOnsFor', { service }),
    applyDiscount: (what) => translate('staff.visit.applyDiscount', { what }),
    discountApplied: (count) =>
      translate('staff.visit.discountApplied', { count }),
    discountCount: (count) => translate('staff.visit.discountCount', { count }),
    sameAsLast: (date) =>
      translate('staff.visit.client.announce.sameAsLast', { date }),
    leftOffNamed: (services) =>
      translate('staff.visit.leftOffNamed', { services }),
    leftOffUnnamed: copy('staff.visit.leftOffUnnamed'),
    tipInDock: (amount) => translate('staff.visit.tipInDock', { amount }),
    tipRoundUp: (total) => tipRoundUp.replace('{{total}}', total),
    voucherLeft: (amount) => voucherLeft.replace('{{amount}}', amount),
    discountHasGrant: (label) => discountHasGrant.replace('{{label}}', label),
    newClientParts: (parts) => newClientParts.replace('{{parts}}', parts),
    removeNamed: (name) => translate('staff.visit.removeNamed', { name }),
    removeServiceNamed: (name) =>
      translate('staff.visit.removeServiceNamed', { name }),
    removeClientNamed: (name) =>
      translate('staff.visit.removeClientNamed', { name }),
    removeDiscountNamed: (name) =>
      translate('staff.visit.removeDiscountNamed', { name }),
    removeVoucherNamed: (name) =>
      translate('staff.visit.removeVoucherNamed', { name }),
    pickerName: (label, value) =>
      translate('staff.pickerName', { label, value }),
    list: (items) => listWords(items, translate),
    showOnMap: (location) => translate('staff.visit.showOnMap', { location }),
  };
}

/** The 24-hour face every time on the sheet is written in — a late minute wraps onto the next day's clock. */
export function clockLabel(minute: TrackMinute): string {
  return formatClock(minute, ClockClosing.Wrap);
}

/* ── The pop-ups' options ──────────────────────────────────────────────── */

/** The row title's two words, as choice-menu options. */
export function timingOptions(
  words: VisitEditorWords,
): readonly UiChoiceOption[] {
  return [
    {
      id: TimingMode.Duration,
      label: words.duration,
      testId: 'staff-visit-timing-duration',
    },
    {
      id: TimingMode.End,
      label: words.end,
      testId: 'staff-visit-timing-end',
    },
  ];
}

/** The «Салон» fold's view pill: two icons, the words their names. */
export function shopViews(words: VisitEditorWords): readonly UiSegment[] {
  return [
    {
      id: ShopView.Map,
      label: words.shopMap,
      icon: 'view.map',
      iconOnly: true,
      testId: 'staff-visit-shop-view-map',
    },
    {
      id: ShopView.List,
      label: words.shopList,
      icon: 'view.list',
      iconOnly: true,
      testId: 'staff-visit-shop-view-list',
    },
  ];
}

/**
 * THE DOORS, the commands of «Добави снимка»'s menu — the DS menu the
 * sheet's other pop-ups open in (owner, 2026-09-17: "why is it not using
 * our ui menu the other dropdowns are using?"), as commands, not a value's
 * options (R13). The camera is offered only where the engine has one to ask
 * for (`camera`, the host's or the engine's own answer).
 */
export function photoDoors(
  words: VisitEditorWords,
  camera: boolean,
): readonly PhotoDoorVm[] {
  const doors: PhotoDoorVm[] = [];
  if (camera) {
    doors.push({
      id: PhotoDoor.Camera,
      label: words.photoTake,
      icon: 'media.camera',
      testId: 'staff-visit-photo-take',
    });
  }
  doors.push(
    {
      id: PhotoDoor.Upload,
      label: words.photoUpload,
      icon: 'media.library',
      testId: 'staff-visit-photo-upload',
    },
    {
      id: PhotoDoor.System,
      label: words.photoSystem,
      icon: 'media.gallery',
      testId: 'staff-visit-photo-system',
    },
  );
  return doors;
}

/**
 * `Днес` / `Утре` — most re-datings are one or two days, and aiming at a
 * cell for that is the wrong amount of work. The picker resolves the
 * offsets against `uiToday`, so these cannot drift from the shop's own
 * today the way a locally-computed date could.
 */
export function dayRelatives(
  words: VisitEditorWords,
): readonly { readonly offset: number; readonly label: string }[] {
  return [
    { offset: 0, label: words.today },
    { offset: 1, label: words.tomorrow },
  ];
}

/* ── The «Салон» row ───────────────────────────────────────────────────── */

/** What the row reads: the shop's name, or a dash for one the catalogue no longer lists. */
export function shopReadoutOf(
  shop: VisitEditorShopOption | null,
  words: VisitEditorWords,
): string {
  return shop?.label ?? words.shopUnknown;
}

/**
 * The «Салон» map's pins: a shop each, named by its place, and its edge
 * chip named for what the chip does — it brings the shop into view and
 * picks nothing (`ui-map`: ≙ a control that moves the `Map`'s `position`
 * and leaves its `selection`, as `MapUserLocationButton` re-centres without
 * choosing), so it says «Покажи Център на картата», never the pin's bare
 * name, which picks.
 */
export function shopPinsOf(
  shops: readonly VisitEditorShopOption[],
  words: VisitEditorWords,
): readonly UiMapPin[] {
  return shops.map((shop) => ({
    id: shop.id,
    lat: shop.lat,
    lng: shop.lng,
    label: shop.label,
    indicatorLabel: words.showOnMap(shop.label),
  }));
}

/* ── The frame ─────────────────────────────────────────────────────────── */

/** What the frame's narration says. */
export type FrameSummaryInput = {
  readonly startLabel: string;
  readonly endLabel: string;
  readonly durationMinutes: DurationMinutes;
  readonly chairName: string;
  readonly rosterStartMinute: TrackMinute;
  readonly rosterEndMinute: TrackMinute;
  readonly neighbours: readonly {
    readonly name: string;
    readonly startMinute: TrackMinute;
    readonly endMinute: TrackMinute;
  }[];
  readonly words: VisitEditorWords;
};

/**
 * The AUTHORITATIVE description of the frame, and the only narration of it.
 *
 * Everything drawn inside the frame is `aria-hidden`, so this sentence
 * carries both boundaries, both neighbours and the shift regardless of what
 * the window happens to be showing. Assert its CONTENT in a test: with the
 * visible twin deleted (comment 6), a regression here is invisible to
 * everyone who can see.
 */
export function frameSummaryOf(input: FrameSummaryInput): string {
  const range = `${input.startLabel} – ${input.endLabel}`;
  const shift = `${clockLabel(input.rosterStartMinute)} – ${clockLabel(input.rosterEndMinute)}`;
  const around = input.neighbours
    .map(
      (neighbour) =>
        `${neighbour.name} ${clockLabel(neighbour.startMinute)} – ${clockLabel(neighbour.endMinute)}`,
    )
    .join(', ');
  return [
    `${range}, ${input.words.minutes(input.durationMinutes)}`,
    input.chairName,
    shift,
    around,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * The line under the frame, from `GridLayoutSystem.frameVerdict`'s tag: the
 * neighbour it names and its hours, or when the shift opens. Silent for
 * anything else — and for a verdict whose subject did not arrive.
 */
export function frameVerdictVm(
  verdict: PlacementVerdict | null,
  clash:
    | {
        readonly name: string;
        readonly startMinute: TrackMinute;
        readonly endMinute: TrackMinute;
      }
    | undefined,
  shift: { readonly startMinute: TrackMinute } | null,
): FrameVerdictSlice | null {
  if (verdict === PlacementVerdict.Overlap && clash) {
    return {
      placementVerdict: PlacementVerdict.Overlap,
      name: clash.name,
      start: clockLabel(clash.startMinute),
      end: clockLabel(clash.endMinute),
    };
  }
  if (verdict === PlacementVerdict.Outside && shift) {
    return {
      placementVerdict: PlacementVerdict.Outside,
      time: clockLabel(shift.startMinute),
    };
  }
  return null;
}

/* ── The services' rows ────────────────────────────────────────────────── */

/** The seat as a row reads it — a draft's leg passes as it is. */
export type LegFacts = {
  readonly seatId: SeatId;
  readonly serviceId: ServiceId;
  readonly variantId: ServiceVariantId | null;
  readonly clientId: DraftPersonKey;
  readonly serviceLabel: string;
  readonly durationMinutes: DurationMinutes;
  readonly barberName: string;
  readonly overridden: boolean;
};

/** What the services' rows are worded from. */
export type LegRowsInput = {
  readonly legs: readonly LegFacts[];
  readonly durationOverride: DurationMinutes | null;
  readonly clients: readonly {
    readonly id: DraftPersonKey;
    readonly label: string;
  }[];
  /** The shop's catalogue (D-2.5: a lookup that does or does not answer). */
  readonly services: readonly VisitEditorServiceOption[];
  /** The chair the frame is headed by. */
  readonly chairName: string;
  /** The seats the server already holds (`VisitDraftSystem.storedSeats`). */
  readonly storedSeats: ReadonlySet<SeatId>;
  readonly words: VisitEditorWords;
};

/**
 * THE PERSON A VISIT'S PHOTO NAMES, by id first: two people of one name are two
 * people. The photo's client record; a record that is the visit's own is its
 * account holder, whose draft key is his account; no record is a guest, known by
 * the draft key his label makes, else the account holder. The label only where
 * there is no id to go by: the photo holds no record, or the person holds none
 * (a companion the book does not list). A person with a record of their own is
 * never another record's namesake.
 */
export function photoPersonOf<
  C extends {
    readonly id: DraftPersonKey;
    readonly label: string;
    readonly customerId?: CustomerId | null;
  },
>(
  photo: {
    readonly clientCustomerId: CustomerId | null;
    readonly clientLabel: string;
  },
  clients: readonly C[],
  visit: {
    readonly clientCustomerId: CustomerId | null;
    readonly clientUserId: UserId | null;
  },
): C | null {
  const record = photo.clientCustomerId;
  const holder =
    record === visit.clientCustomerId && visit.clientUserId !== null
      ? DraftPersonKey.account(visit.clientUserId)
      : null;
  return (
    (record !== null
      ? clients.find((client) => client.customerId === record)
      : clients.find(
          (client) => client.id === DraftPersonKey.guest(photo.clientLabel),
        )) ??
    clients.find((client) => client.id === holder) ??
    clients.find(
      (client) =>
        client.label === photo.clientLabel &&
        (record === null || (client.customerId ?? null) === null),
    ) ??
    null
  );
}

/**
 * THE LINE A REBOOKING'S MISSING SERVICE EARNS, or `null` with none left off. It
 * names each service it has a name for. A seat whose service left the catalogue
 * holds only its id, which is never printed: then it says so without a name.
 */
export function leftOffNoticeOf(
  leftOff: readonly {
    readonly serviceId: ServiceId;
    readonly serviceLabel: string;
  }[],
  words: VisitEditorWords,
): string | null {
  if (leftOff.length === 0) return null;
  const named = leftOff
    .filter((leg) => leg.serviceLabel !== leg.serviceId)
    .map((leg) => leg.serviceLabel);
  return named.length === 0
    ? words.leftOffUnnamed
    : words.leftOffNamed(named.join(', '));
}

/** What {@link chairOptionsOf} reads. */
export type ChairOptionsInput = {
  /** The shop's chairs, when the host bound them. */
  readonly roster: readonly VisitEditorBarberOption[];
  readonly legs: readonly {
    readonly barberId: BarberId | null;
    readonly barberName: string;
    readonly barberTone: number;
  }[];
  readonly chairId: BarberId | null;
  readonly chairName: string;
  readonly chairTone: number;
};

/**
 * Every barber a visit knows about, the chair included. THE ROSTER when it is
 * bound: real ids, real portraits. The fallback lists the legs' chairs and then
 * the visit's own, for a host that binds no roster; a pick of its row writes
 * the row's own chair. The chair is listed once, whether or not a leg sits on it
 * (BUG-4).
 */
export function chairOptionsOf(
  input: ChairOptionsInput,
): readonly EditorChairOption[] {
  if (input.roster.length > 0) {
    return input.roster.map((barber) => ({
      key: barber.id,
      id: barber.id,
      name: barber.label,
      tone: barber.tone,
      avatarSrc: barber.avatarSrc,
    }));
  }
  const seen = new Map<string, EditorChairOption>();
  for (const leg of input.legs) {
    const key = leg.barberId ?? '';
    seen.set(key, {
      key,
      id: leg.barberId,
      name: leg.barberName,
      tone: leg.barberTone,
      avatarSrc: null,
    });
  }
  if (!seen.has(input.chairId ?? '')) {
    seen.set(input.chairName, {
      key: input.chairName,
      id: input.chairId,
      name: input.chairName,
      tone: input.chairTone,
      avatarSrc: null,
    });
  }
  return [...seen.values()];
}

/** The catalogue's option for a leg — its service and variant — or none. */
function legOption(
  leg: LegFacts,
  services: readonly VisitEditorServiceOption[],
): VisitEditorServiceOption | undefined {
  return services.find(
    (entry) =>
      entry.serviceId === leg.serviceId &&
      (entry.variantId ?? null) === (leg.variantId ?? null),
  );
}

/**
 * `30 мин · 20,00 €`, and the barber ONLY when he is not the chair.
 *
 * When they agree the frame's owner header has already said it once, and
 * repeating it on every row is the duplication that deleted the `Стол` row.
 */
function legLine(
  leg: LegFacts,
  variant: string | null,
  input: LegRowsInput,
): string {
  const { legs, clients, words } = input;
  /*
   * MINUTES only when they say something the frame does not (owner,
   * 2026-09-09). With one leg the frame's duration IS the leg's, and once
   * the frame has been resized the catalogue's minutes on each leg are a
   * number the visit no longer runs to — both read as "the original
   * minutes" beside the real ones. The leg page still edits them.
   */
  const parts: string[] = [];
  // THE VARIANT leads the line — a description of the service above it.
  if (variant !== null) parts.push(variant);
  if (legs.length > 1 && input.durationOverride === null) {
    parts.push(words.minutes(leg.durationMinutes));
  }
  // No money on the service line (owner, 2026-09-10): the receipt
  // says what each seat costs. Only whose chair, when it is not this one.
  if (leg.barberName !== input.chairName) parts.push(leg.barberName);
  // On a party, whose seat this is — the leg page is where it changes.
  if (clients.length > 1) {
    const person = clients.find((client) => client.id === leg.clientId);
    if (person) parts.push(person.label);
  }
  // Provenance shown, never hidden: a repriced or re-timed seat says so.
  if (leg.overridden) parts.push(words.custom);
  return parts.join(' · ');
}

/**
 * ONE ROW PER SEAT, each worded once. The title is THE SERVICE, bare (owner,
 * 2026-09-10: "the variant could be a description, muted and a size down"):
 * the variant goes on the line beneath, in the footnote every other row keeps
 * its readings in, rather than welded to the name with a middot. The row's
 * spoken name keeps them joined the way the catalogue joins them — «Класическа
 * подстрижка · Дълга коса», as on the search page (owner, 2026-09-09).
 */
export function legRowsVm(input: LegRowsInput): readonly LegRowVm[] {
  const { services, clients, words } = input;
  return input.legs.map((leg) => {
    const option = legOption(leg, services);
    const title = option?.label ?? leg.serviceLabel;
    const clientLabel =
      clients.find((client) => client.id === leg.clientId)?.label ?? '';
    const variantKey =
      services.find(
        (entry) =>
          entry.serviceId === leg.serviceId &&
          entry.variantId !== null &&
          entry.variantId === leg.variantId,
      )?.id ?? null;
    const variantLabel =
      services.find((entry) => entry.id === variantKey)?.variantLabel ?? '—';
    return {
      seatId: leg.seatId,
      clientId: leg.clientId,
      serviceLabel: leg.serviceLabel,
      service: option?.serviceLabel ?? option?.label ?? leg.serviceLabel,
      line: legLine(leg, option?.variantLabel ?? null, input),
      clientLabel,
      stored: input.storedSeats.has(leg.seatId),
      forWhomName: words.pickerName(words.forWhom, clientLabel),
      // A service's variants as choices — empty for a service that has none.
      variantChoices: services
        .filter(
          (entry) =>
            entry.serviceId === leg.serviceId && entry.variantId !== null,
        )
        .map((entry) => ({
          id: entry.id,
          label: entry.variantLabel ?? entry.label,
          testId: `staff-visit-variant-pick-${entry.variantId}`,
        })),
      variantKey,
      variantName: words.pickerName(words.variant, variantLabel),
      removeName: words.removeServiceNamed(title),
    };
  });
}

/** A catalogue row's line: «Дълга коса · 30 мин · 20,00 €». */
export function serviceOptionLine(
  option: VisitEditorServiceOption,
  words: VisitEditorWords,
): string {
  return [
    option.variantLabel || null,
    words.minutes(option.minutes),
    option.priceLabel || null,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

/** A catalogue option as the shared picker grid's tile, the option beside it. */
export type ServiceCoverTileVm = ServiceCoverTile & {
  readonly option: VisitEditorServiceOption;
};

/**
 * The page's options as cover tiles (`cr-service-cover-grid`, the search
 * sheet's and the rhythm rule's grid): the service's name, its variant under
 * it, ticked while the person holds it (`picks`, by option key).
 */
export function serviceCoverTilesOf(
  rows: readonly { readonly option: VisitEditorServiceOption }[],
  picks: ReadonlyMap<string, number>,
): readonly ServiceCoverTileVm[] {
  return rows.map(({ option }) => ({
    id: option.id,
    serviceId: option.serviceId,
    name: option.serviceLabel ?? option.label,
    meta: option.variantLabel ?? '',
    coverSrc: option.coverSrc ?? null,
    checked: (picks.get(option.id) ?? 0) > 0,
    testId: `staff-visit-service-${option.id}`,
    option,
  }));
}

/** A seat's add-ons on the service page, worded: their heading and their tiles. */
export type AddOnRunVm = {
  /** The seat they are placed after — the run's key. */
  readonly id: SeatId;
  /** «Добавки към „Фейд“». */
  readonly title: string;
  readonly grids: readonly ServiceCoverGrid<ServiceCoverTileVm>[];
};

/**
 * A SEAT'S ADD-ONS, as the page's cover tiles (which ones is
 * `AddOnSystem.offeredWith`'s answer, gathered per seat by `addOnRunsOf`):
 * headed after the seat's service, «Добавки към „Фейд“», and each tile
 * timed and priced under its name as a catalogue row words it —
 * «5 мин · 5,00 €»: an add-on is chosen by what it adds to the visit.
 * Ticked while the person holds it (`picks`, by option key), as the
 * catalogue's cards are.
 */
export function addOnRunVm(
  run: {
    readonly anchor: { readonly seatId: SeatId };
    readonly main: VisitEditorServiceOption;
    readonly options: readonly VisitEditorServiceOption[];
  },
  picks: ReadonlyMap<string, number>,
  words: VisitEditorWords,
): AddOnRunVm {
  const tiles = run.options.map((option): ServiceCoverTileVm => ({
    id: option.id,
    serviceId: option.serviceId,
    name: option.serviceLabel ?? option.label,
    meta: serviceOptionLine(option, words),
    coverSrc: option.coverSrc ?? null,
    checked: (picks.get(option.id) ?? 0) > 0,
    testId: `staff-visit-add-on-${option.id}`,
    option,
  }));
  return {
    id: run.anchor.seatId,
    title: words.addOnsFor(run.main.serviceLabel ?? run.main.label),
    grids: coverRowsOf(
      tiles,
      (tile) => tile.serviceId,
      (tile) => tile.option.variantId !== null,
    ),
  };
}

/**
 * A CATALOGUE ROW FOR WHAT WAS TYPED (owner, 2026-11-03: "highlight the
 * matches, case-insensitive, as a background"): the title, and the line's
 * variant, carry the runs `TextMatchSystem` found; the minutes and the price
 * after the variant are never searched, so they stay one plain run.
 */
export function serviceRowVm(
  option: VisitEditorServiceOption,
  query: string,
  words: VisitEditorWords,
): ServiceRowVm {
  const line = serviceOptionLine(option, words);
  const variant = option.variantLabel || '';
  return {
    option,
    titleRuns: TextMatchSystem.segments(
      option.serviceLabel ?? option.label,
      query,
    ),
    lineRuns: [
      ...TextMatchSystem.segments(variant, query),
      ...TextMatchSystem.segments(line.slice(variant.length), ''),
    ],
  };
}

/**
 * THE VISIT'S PEOPLE over the service page's field (owner, 2026-11-06:
 * "in the toolbar the clients should be visible, to add more or change
 * whose booking"): each a chip, the one the picks seat for selected — the
 * page's subject, else the first, whom an unaddressed pick seats for.
 */
export function servicePeopleVm(
  clients: readonly {
    readonly id: string;
    readonly label: string;
    readonly avatarSrc?: string | null;
  }[],
  subjectId: string | null,
): readonly ServicePersonVm[] {
  const chosen = subjectId ?? clients[0]?.id ?? null;
  return clients.map((client) => ({
    id: client.id,
    label: client.label,
    avatarSrc: client.avatarSrc ?? null,
    selected: client.id === chosen,
  }));
}

/**
 * THE DOCK'S PROMISE on the service page: «Добави» for one pick, «Добави
 * 3 услуги» for more — or nothing, and the dock keeps its ✓: the page is
 * only being read.
 */
export function serviceApplyVm(
  added: number,
  removed: number,
  words: VisitEditorWords,
): ServiceApplyVm | null {
  const count = added + removed;
  if (count === 0) return null;
  // Taking a service off is a change, not an add: one word for both then.
  if (removed > 0) return { count, label: words.servicesApply };
  return {
    count,
    label: added === 1 ? words.servicesAddOne : words.servicesAddCount(added),
  };
}

/* ── The bar ───────────────────────────────────────────────────────────── */

/** What the bar's title is worded from at the sheet's root. */
export type SheetTitleInput = {
  /** A pushed page's own name, which stands above all else. */
  readonly pageTitle: string | null;
  readonly isNew: boolean;
  readonly clients: readonly { readonly label: string }[];
  readonly words: VisitEditorWords;
};

/**
 * THE BAR'S TITLE (2026-09-18, the order review): a pushed page's own
 * name, else the seat's PERSON — «Мартин Илиев», «Мартин +1» when the
 * chair holds two, «Случаен клиент» when nobody is seated — and «Нов
 * час» while the visit does not exist yet. Bound to the DRAFT, so it
 * follows an edit instead of contradicting it (the 2026-08-26 worry).
 * It replaces «Редактиране на час», the one line that never scrolled and
 * answered nothing while the name sat below the first screen.
 */
export function sheetTitleOf(input: SheetTitleInput): string {
  if (input.pageTitle !== null) return input.pageTitle;
  if (input.isNew) return input.words.newTitle;
  const [first] = input.clients;
  if (first === undefined) return input.words.walkIn;
  return input.clients.length > 1
    ? `${first.label} +${input.clients.length - 1}`
    : first.label;
}

/** What a pushed page's name is worded from: the facts only the card's store and the sheet hold. */
export type EditorPageTitleInput = {
  readonly editorPage: EditorPage;
  /** The person, as their profile names them once read, else the seat's label. */
  readonly clientName: string | null;
  /** The photo page's day; `null` while the page has no photo. */
  readonly photoTitle: string | null;
  /** The card's own name for a module page (`ClientCardStore.barTitle`). */
  readonly cardTitle: string | null;
  readonly words: VisitEditorWords;
};

/**
 * THE CLIENT STACK'S NAMES are the card's (§2.1): the person as their profile
 * names them once read, a module page's own name, the scope's or the family's
 * title — each falling back to what is known before the card's words and data
 * have loaded.
 */
export function editorPageTitleOf(input: EditorPageTitleInput): string | null {
  const { words, cardTitle } = input;
  switch (input.editorPage) {
    case EditorPage.Client:
      return input.clientName;
    case EditorPage.ClientSearch:
      return words.addClient;
    case EditorPage.ClientNew:
      return words.newClientTitle;
    case EditorPage.Service:
      return words.addService;
    case EditorPage.Discount:
      return words.discount;
    case EditorPage.Scan:
      return words.scanTitle;
    case EditorPage.Photo:
      // The day, as Photos names it — the picture itself is the page.
      return input.photoTitle ?? words.photo;
    case EditorPage.Camera:
      return words.photoTake;
    case EditorPage.Library:
      return words.photoSystem;
    case EditorPage.ClientLoyalty:
      return cardTitle ?? words.loyaltyTitle;
    // Revision 3's two leaves: the wallet's ledger and the records page
    // (§5.3), named by the store's `barTitle` as the module pages are.
    case EditorPage.ClientLedger:
      return cardTitle ?? words.ledgerTitle;
    case EditorPage.ClientRecords:
      return cardTitle ?? words.recordsTitle;
    case EditorPage.ClientHistory:
      return cardTitle ?? words.visitsTitle;
    case EditorPage.ClientAchievements:
    case EditorPage.AchievementCategory:
    case EditorPage.AchievementDetail:
      return cardTitle ?? words.achievementsTitle;
  }
}

/* ── The head of a settled chair ───────────────────────────────────────── */

/**
 * THE HEAD OF A SETTLED CHAIR SAYS WHAT SETTLED IT (owner, 2026-09-11: "the
 * cancellation reason or no-show is not showing in the event detail sheets"):
 * which line it reads — the act, and whose it was — in which ink, under which
 * glyph. `null` on a chair nothing settled.
 */
export function resolutionHeadOf(
  resolution: VisitEditorResolution | null,
): ResolutionHeadVm | null {
  if (resolution === null) return null;
  if (resolution.bookingStatus === BookingStatus.NoShow) {
    return RESOLUTION_HEADS[ResolutionWord.NoShow];
  }
  return resolution.by === CancelledSide.Client
    ? RESOLUTION_HEADS[ResolutionWord.CancelledByClient]
    : RESOLUTION_HEADS[ResolutionWord.CancelledByStaff];
}

/* ── The exits ─────────────────────────────────────────────────────────── */

/** What the sheet's last group is worded from. */
export type VisitExitsInput = {
  readonly bookingStatus: BookingStatus;
  /** Every transition the graph allows, already named. */
  readonly verbs: readonly VisitEditorVerb[];
  /** Has the visit begun (`VisitListSystem.hasStarted`). */
  readonly started: boolean;
  /** How many other chairs share this booking. */
  readonly peerCount: number;
  /** The chair's people, as the draft holds them. */
  readonly clients: readonly { readonly label: string }[];
  /**
   * The person may block time on this chair (`ScheduleAccess.blocks`,
   * staff permissions P8): without it the compound exit is not offered —
   * its second half would be refused.
   */
  readonly mayBlock: boolean;
  readonly words: VisitEditorWords;
};

/**
 * THE EXITS — the sheet's last group. Every act that is not an edit and
 * not a stamp: no-show once the start has passed (before it, nobody has
 * failed to come), cancel, cancel-and-block for the appointment that
 * should have been a block, the way back from a no-show, and the next
 * visit after any settled one. WHICH verbs are exits, in which order, is the
 * lifecycle's (`AppointmentLifecycleSystem.exitVerbs`); this gives each its
 * id, its glyph and its words.
 */
export function visitExitsVm(input: VisitExitsInput): readonly VisitExit[] {
  const { verbs, words } = input;
  const legal = AppointmentLifecycleSystem.exitVerbs(
    input.bookingStatus,
    verbs.map((verb) => verb.rowVerb),
    input.started,
  );
  const out: VisitExit[] = [];
  for (const verb of verbs) {
    if (!legal.verbs.includes(verb.rowVerb)) continue;
    if (verb.rowVerb === BookingStatus.Confirmed) {
      out.push({
        id: VisitExitId.Reinstate,
        label: verb.label,
        icon: 'visit.confirmed',
        destructive: false,
        act: verb.rowVerb,
      });
      continue;
    }
    if (verb.rowVerb === BookingStatus.NoShow) {
      out.push({
        id: VisitExitId.NoShow,
        label: verb.label,
        icon: 'visit.noShow',
        destructive: false,
        act: verb.rowVerb,
      });
      continue;
    }
    out.push({
      // The exit's id is the verb's word — what its test id prints.
      id: ROW_VERB_WORD[verb.rowVerb],
      label: verb.label,
      icon: 'visit.confirmed',
      destructive: verb.destructive,
      act: verb.rowVerb,
    });
  }
  // A FINISHED visit offers the next one here; a visit that is GONE
  // offers it from the dock instead (owner, 2026-09-11), where nothing is
  // due and «Запази» has nothing left to save — one control per act.
  if (legal.rebook) {
    out.push({
      id: VisitExitId.Rebook,
      label: words.rebook,
      icon: 'appointment.book',
      destructive: false,
      act: null,
    });
  }
  if (legal.cancel) {
    // ON A PARTY'S CHAIR the exit calls off THIS chair's share alone —
    // the shell scopes it to the chair's seats — so it says whose
    // (2026-09-24): «Откажи часа» read as the whole booking.
    const names = input.clients.map((client) => client.label).join(', ');
    out.push({
      id: VisitExitId.Cancel,
      label:
        input.peerCount > 0 && names.length > 0
          ? words.cancelFor(names)
          : words.cancelVisit,
      icon: 'visit.cancelled',
      destructive: true,
      act: BookingStatus.Cancelled,
    });
    if (input.mayBlock) {
      out.push({
        id: VisitExitId.CancelBlock,
        label: words.cancelAndBlock,
        icon: 'booking.blocked',
        destructive: true,
        act: null,
      });
    }
  }
  return out;
}

/* ── The people's lines ────────────────────────────────────────────────── */

/**
 * THE LINE UNDER A PERSON'S NAME on their page: what the rows below do
 * not already say (2026-09-24). It printed the number, and the call row
 * right under it printed the same number again; the number is the call
 * row's, and this line keeps the one fact the sheet's own client rows
 * gave up — the last visit — or says there is no number to call.
 */
export function clientLineOf(
  client: { readonly meta: string | null; readonly phone: string | null },
  words: VisitEditorWords,
): string {
  return [client.meta, client.phone ? null : words.visitNoPhone]
    .filter(Boolean)
    .join(' · ');
}

/**
 * A party person's way off, spoken: «Махни от посещението: Мартин» — one
 * interpolated word (`staff.visit.removeClientNamed`), so each language
 * orders its own, as the swipe's `removeActionName` below does.
 */
export function removeClientName(
  label: string,
  words: VisitEditorWords,
): string {
  return words.removeClientNamed(label);
}

/**
 * A party person's swipe action, spoken: «Премахни: Мартин» — one
 * interpolated word (`staff.visit.removeNamed`, the block sheet's chairs say
 * theirs with it too), so each language orders its own. It starts with the
 * word the action shows, «Премахни» (WCAG 2.5.3), which the «−»'s «Махни от
 * посещението» does not.
 */
export function removeActionName(
  label: string,
  words: VisitEditorWords,
): string {
  return words.removeNamed(label);
}

/** The dock's call, spoken: «Обади се — Мартин». */
export function callName(clientLabel: string, words: VisitEditorWords): string {
  return `${words.visitCall} — ${clientLabel}`;
}

/** A peer chair's line: «Иван · 16:00 – 16:30». */
export function peerLine(peer: VisitEditorPeer): string {
  return `${peer.chairName} · ${peer.timeLabel}`;
}
