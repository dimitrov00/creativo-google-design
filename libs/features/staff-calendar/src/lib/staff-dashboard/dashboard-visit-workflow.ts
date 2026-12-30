import { computed, signal, untracked, type Signal } from '@angular/core';
import type { TranslocoService } from '@jsverse/transloco';
import {
  type AppointmentId,
  type AppointmentPhotoId,
  BarberId,
  type ClientOperationId,
  DraftPersonKey,
  DurationMinutes,
  EndMinute,
  LocalDate,
  type LocationId,
  MinuteOfDay,
  type Result,
  SeatId,
  type Tag,
  TrackMinute,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import type {
  AppointmentPhoto,
  Customer,
} from '@creativo/domains/customers/entities';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  BookingCall,
  CancellationReason,
  EditCommand,
  StaffVerb,
  VisitEditWrite,
  VisitEditWriteOutcome,
} from '@creativo/domains/booking/components';
import {
  Combinability,
  CouponValue,
} from '@creativo/domains/loyalty/components';
import type { VisitSides } from '@creativo/domains/customers/components';
import {
  AppointmentLifecycleSystem,
  StaffEditPlanSystem,
  type StaffEditWords,
} from '@creativo/domains/booking/systems';
import {
  IntervalSetSystem,
  ZonedTimeSystem,
} from '@creativo/domains/foundation/systems';
import type { SideWrites } from '@creativo/domains/customers/records';
import { VisitDraftSystem } from '@creativo/domains/scheduling/systems';
import type { SaveVisitEditCommand } from '@creativo/domains/booking/pipelines';
import type { CLOCK_PORTS } from '@creativo/infrastructure/ports';
import type {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { formatDayPill } from '@creativo/ui/foundations/formatting';
import type { UiAlertAction } from '@creativo/ui/presentation';
import { StaffDayStore, StaffView } from '../staff-day.store';
import type { BlockEditorRange } from '../block-editor/staff-block-editor';
import type {
  GridPendingSlot,
  GridSlotPick,
} from '../time-grid/staff-time-grid';
import type {
  VisitEditorBarberOption,
  VisitEditorCodeResult,
  VisitEditorCommit,
  VisitEditorFrameDay,
  VisitEditorLeg,
  VisitEditorLibraryImage,
  VisitEditorPhoto,
  VisitEditorServiceOption,
  VisitEditorVm,
} from '../visit-editor/staff-visit-editor';
import * as VisitSeed from '../visit-editor/visit-seed';
import { recordOption } from '../visit-editor/client-search';
import type { RowVerb } from '../row-verb';
import {
  BUSY_SETTLE_MS,
  isOverlapOffer,
  isStaleRefusal,
  rowShape,
  sidesMovedError,
} from './staff-day-save';
import {
  type CreateFrom,
  NEW_VISIT_BLANKS,
  createChairOf,
  createFromSlot,
} from './create-from';
import {
  createDashboardVisitGallery,
  type DashboardVisitGalleryPorts,
} from './dashboard-visit-gallery';
import { createVisitAccess } from './dashboard-visit-access';
import { editorVmOf } from './editor-vm';
import { rowOf } from './lane-vm';
import type { ScheduleAccess } from './schedule-access';
import { bindDirectoryBooking } from './directory-booking';
import {
  discardActionsOf,
  serviceOptionsOf,
  type StaffCatalogNames,
  type StaffChromeWords,
} from './staff-day-chrome.presenter';
import {
  type DayRowContext,
  occupantNeighbours,
  occupyingRows,
} from './staff-day.presenter';
import { guestLabelsOf } from './staff-day-guest.words';
import {
  AgendaRow,
  DiscardAnswer,
  type DayRowVm,
  type LaneVm,
  type StaffDayWords,
} from './staff-day.vm';
import { transitionOf } from './transition-of';

/** The opening midnight — where a minute that nobody could read falls back to (`0`, a minute of every day). */
const MIDNIGHT = MinuteOfDay.ofProven(0);
/** The closing midnight as an exclusive end (`1440`, `(0, 1440]`). */
const CLOSING = EndMinute.ofProven(24 * 60);

/**
 * Which sheet's ✕ is waiting on «Отхвърли промените?» — the visit sheet's
 * or the create sheet's (the field `discardPending`). Internal: compared
 * here only, printed nowhere.
 */
export const DiscardTarget = {
  Visit: 'VISIT',
  Create: 'CREATE',
} as const;
export type DiscardTarget = Tag<typeof DiscardTarget>;

/**
 * Which door the ＋ menu opened — a BOOKING (the visit sheet) or a BLOCK
 * (the block sheet). Passed to `openCreate`, never stored.
 */
export const CreateIntent = {
  Booking: 'BOOKING',
  Block: 'BLOCK',
} as const;
export type CreateIntent = (typeof CreateIntent)[keyof typeof CreateIntent];

interface FrameSubject {
  readonly appointmentId: AppointmentId | null;
  readonly chair: BarberId | null;
  readonly day: LocalDate | null;
}

type ClockPort =
  typeof CLOCK_PORTS extends import('@angular/core').InjectionToken<infer V>
    ? V
    : never;

export interface DashboardVisitWorkflowDeps {
  readonly store: StaffDayStore;
  readonly resolved: (appointmentId: AppointmentId, cancelled: boolean) => void;
  readonly transloco: TranslocoService;
  readonly catalog: CatalogContentService;
  readonly content: CatalogWording;
  readonly clock: ClockPort;
  readonly gates: ScheduleAccess;
  readonly dayWords: Signal<StaffDayWords>;
  readonly chromeWords: Signal<StaffChromeWords>;
  readonly lanes: Signal<readonly LaneVm[]>;
  readonly lanesOn: (day: LocalDate) => readonly LaneVm[];
  readonly rowContext: Signal<DayRowContext>;
  readonly nowMinute: Signal<MinuteOfDay>;
  readonly scopeOptions: Signal<
    readonly {
      readonly id: BarberId;
      readonly name: string;
      readonly tone: number;
    }[]
  >;
  readonly barberOptions: Signal<readonly VisitEditorBarberOption[]>;
  readonly blockChairs: Signal<readonly VisitEditorBarberOption[]>;
  readonly catalogNames: StaffCatalogNames;
  readonly barberNameOf: (id: BarberId) => string;
  readonly toneOf: (id: string) => number;
  readonly shopOfChair: (barberId: BarberId) => LocationId | null;
  readonly presentOnly: () => void;
  readonly restoreFocusToRow: (rowKey: string) => void;
  readonly openBlockSheet: (
    barberId: BarberId,
    range?: {
      readonly startMinute: TrackMinute;
      readonly endMinute: TrackMinute;
    },
  ) => void;
  readonly setBlockDayAndProbe: (dayKey: LocalDate) => void;
  readonly clearVisitClientOptions: () => void;
  readonly putDown: () => void;
  readonly setNotice: (message: string | null) => void;
  readonly setNoticeRef: (id: ClientOperationId | null) => void;
  readonly clearUndo: () => void;
  readonly refuse: (error: PipelineError | null, fallbackKey?: string) => void;
  readonly offerUndo: (row: DayRowVm, did: RowVerb, inverse: RowVerb) => void;
  readonly offerUndoOf: (
    message: string,
    inverse: () => Promise<boolean>,
  ) => void;
  readonly describeError: (error: PipelineError) => string;
  readonly act: (row: DayRowVm, to: RowVerb) => Promise<void>;
  readonly getRowWaitMs: () => number;
  readonly isVisitEditorDirty: () => boolean;
  readonly isCreateEditorDirty: () => boolean;
  /** «Добави в галерията на услугата»'s reads and callable. */
  readonly gallery: DashboardVisitGalleryPorts;
}

export function createDashboardVisitWorkflow(deps: DashboardVisitWorkflowDeps) {
  const access = createVisitAccess(deps.store, deps.gates);
  const editChairs = computed(() =>
    deps.barberOptions().filter(deps.gates.editChair),
  );
  const gallery = createDashboardVisitGallery({
    ports: deps.gallery,
    visitPhotos: deps.store.visitPhotos,
    visitOf: (appointmentId) => access.find(appointmentId) ?? null,
    services: deps.catalog.allServices,
    text: (localized) => deps.content.text(localized),
    translate: (key, params) => deps.transloco.translate(key, params),
    setNotice: deps.setNotice,
    refuse: deps.refuse,
  });

  /** The visit the sheet is showing, or `null` (string row key). */
  const sheetRow = signal<string | null>(null);
  /** The trail through a party (newest last). */
  const visitTrail = signal<readonly string[]>([]);

  const visitDraftDay = signal<LocalDate | null>(null);
  const visitDraftChair = signal<BarberId | null>(null);
  const repeatRequest = signal<Omit<BookingCall, 'attemptId'> | null>(null);
  const createDraftDay = signal<LocalDate | null>(null);
  const createDraftChair = signal<BarberId | null>(null);

  /** Bumped when a save lands, so the sheet can rebaseline. */
  const visitSavedMark = signal(0);

  /** Bumped for one visit when the sheet must re-seed from the live row. */
  const visitReseedMark = signal<{
    readonly appointmentId: AppointmentId | null;
    readonly n: number;
  }>({ appointmentId: null, n: 0 });

  const rowWatch = signal<{
    readonly find: () => DayRowVm | null;
    readonly done: (row: DayRowVm | null) => boolean;
    readonly settle: () => void;
  } | null>(null);

  /** The visit whose save from the editor is in flight. */
  const savingVisitId = signal<AppointmentId | null>(null);

  /** The code the barber typed, answered. */
  const visitCodeResult = signal<VisitEditorCodeResult | null>(null);

  /** A search hit waiting for its day's rows. */
  const foundVisit = signal<AppointmentId | null>(null);

  /** Which sheet's ✕ is waiting on «Отхвърли промените?», or none. */
  const discardPending = signal<DiscardTarget | null>(null);

  /** Active cancellation sheet target. */
  const cancelId = signal<AppointmentId | null>(null);
  const cancelRow = signal<string | null>(null);
  const blockAfterCancel = signal<{
    readonly appointmentId: AppointmentId;
    readonly day: LocalDate;
    readonly chair: BarberId;
    readonly startMinute: TrackMinute;
    readonly endMinute: TrackMinute;
  } | null>(null);
  const cancelSeatIds = signal<readonly SeatId[]>([]);
  const cancelReasonCode = signal<CancellationReason | null>(null);
  const cancelNote = signal('');
  const mayConfirmCancel = computed(() => {
    const block = blockAfterCancel();
    return (
      access.cancel(cancelId(), cancelSeatIds()) &&
      (!block || deps.gates.blocks(block.chair))
    );
  });
  const canAddCancelNote = computed(() => {
    const key = cancelRow();
    return (
      key !== null &&
      access.edit(cancelId()) &&
      visitRowOf(key)?.attachmentsClosed === false
    );
  });
  const cancelNoteFiled = signal(false);

  /** The last create's nonce — counted, never read off the clock. */
  let createSeq = 0;

  const createVisit = signal<{
    readonly barberId: BarberId;
    readonly dayKey?: LocalDate;
    readonly startMinute: MinuteOfDay;
    readonly minutes?: DurationMinutes;
    readonly nonce: number;
    readonly legs?: readonly VisitEditorLeg[];
    readonly leftOffServices?: readonly VisitEditorLeg[];
    readonly customer?: Customer;
    readonly client?: {
      readonly id: UserId | null;
      readonly label: string;
      readonly phone: string | null;
    };
    readonly bookedFrom?: AppointmentId;
  } | null>(null);

  /** Which create door the ＋ is showing: the kind menu. */
  const createMenu = signal(false);
  /** The free-time row whose «Нов час · Блокирай време» menu is open. */
  const gapMenu = signal<string | null>(null);
  /** The grid's pending slot. */
  const pendingSlot = signal<
    (GridPendingSlot & { readonly from: CreateFrom }) | null
  >(null);

  function visitRowOf(rowKey: string): DayRowVm | undefined {
    // The grid spans visible days. Exclude the editor's background probe
    // and keep the agenda's filter for the already projected anchor day.
    const visible = deps.store.visibleDays();
    const anchor = deps.store.dayKey();
    return (
      rowOf(
        rowKey,
        [],
        deps.lanes(),
        deps.store
          .dayCells()
          .filter(
            (cell) => cell.dayKey !== anchor && visible.includes(cell.dayKey),
          ),
        deps.rowContext(),
      ) ?? undefined
    );
  }

  function rowFor(
    rowKey: string,
    seatIds: readonly SeatId[] = [],
  ): DayRowVm | null {
    return rowOf(
      rowKey,
      seatIds,
      deps.lanes(),
      deps.store.dayCells(),
      deps.rowContext(),
    );
  }

  function settleRowWatch(): void {
    rowWatch()?.settle();
  }

  function awaitRow(
    find: () => DayRowVm | null,
    done: (row: DayRowVm | null) => boolean,
  ): Promise<void> {
    return new Promise((resolve) => {
      rowWatch()?.settle();
      let timer: ReturnType<typeof setTimeout> | null = null;
      const settle = () => {
        if (timer !== null) clearTimeout(timer);
        if (rowWatch()?.settle === settle) rowWatch.set(null);
        resolve();
      };
      timer = setTimeout(settle, deps.getRowWaitMs());
      rowWatch.set({ find, done, settle });
    });
  }

  function stampWall(atUtcMs: UtcEpochMs) {
    const zone = deps.store.zone();
    return zone === null ? null : ZonedTimeSystem.toLocal(atUtcMs, zone);
  }

  function toEditorPhoto(photo: AppointmentPhoto): VisitEditorPhoto {
    return {
      ...photo,
      barberName:
        deps.barberOptions().find((chair) => chair.id === photo.barberId)
          ?.label ?? null,
      gallery: gallery.offerOf(photo),
    };
  }

  function editorVmOfRow(row: DayRowVm): VisitEditorVm | null {
    // Only offer verbs the current session can perform on the entire booking.
    const allowed = (to: RowVerb) => access.act(row, to);
    return editorVmOf(
      {
        ...row,
        primary:
          row.primary !== null && allowed(row.primary) ? row.primary : null,
        overflow: row.overflow.filter(allowed),
      },
      {
        dayKey: row.localDate,
        lanes: deps.lanesOn(row.localDate),
        storeLanes: deps.store.cellFor(row.localDate)?.lanes ?? [],
        zoneAt: deps.store.zoneAt(),
        dayWords: deps.dayWords(),
        lang: deps.transloco.getActiveLang(),
        teamNote: deps.store.teamNote(),
        photos: deps.store.visitPhotos().map((photo) => toEditorPhoto(photo)),
        photoBusy: deps.store.photoBusy(),
        now: deps.store.shopNow(),
        stampWall,
        acting:
          deps.store.isPending(row.appointmentId) ||
          savingVisitId() === row.appointmentId,
      },
    );
  }

  const visitSheetRow = computed<DayRowVm | null>(() => {
    const key = sheetRow();
    return key === null ? null : (visitRowOf(key) ?? null);
  });

  function mayRemoveSeats(ids: readonly SeatId[]): boolean {
    const visit = access.find(visitSheetRow()?.appointmentId ?? null);
    return visit !== undefined && deps.gates.removeSeats(visit, ids);
  }

  const mayCancelRow = computed(() => {
    const row = visitSheetRow();
    return row !== null && access.act(row, BookingStatus.Cancelled);
  });

  const visitEditorVm = computed<VisitEditorVm | null>(() => {
    const row = visitSheetRow();
    return row === null ? null : editorVmOfRow(row);
  });

  /** The chair's menu on the day the open visit is drafted for. */
  function offersOn(barberId: BarberId): readonly VisitEditorServiceOption[] {
    const day =
      visitDraftDay() ??
      createDraftDay() ??
      visitSheetRow()?.localDate ??
      createVisit()?.dayKey ??
      deps.store.dayKey();
    return serviceOptionsOf(deps.catalog.allServiceVms(), barberId, day, {
      ...deps.catalogNames,
      price: (money) => deps.content.price(money),
    });
  }

  const visitServiceOptions = computed<readonly VisitEditorServiceOption[]>(
    () => {
      const barberId: BarberId | null =
        visitDraftChair() ??
        visitEditorVm()?.chairId ??
        createVisit()?.barberId ??
        null;
      return barberId === null ? [] : offersOn(barberId);
    },
  );

  function frameDayFor(
    subject: FrameSubject,
    draftDay: LocalDate | null,
    draftChair: BarberId | null,
  ): VisitEditorFrameDay | null {
    const day = draftDay ?? subject.day;
    const barberId = draftChair ?? subject.chair;
    if (day === subject.day && barberId === subject.chair) return null;
    const cell = day === null ? null : deps.store.cellFor(day);
    const lane = cell?.lanes.find((entry) => entry.barberId === barberId);
    const neighbours =
      barberId === null
        ? []
        : occupantNeighbours(
            lane?.appointments ?? [],
            barberId,
            subject.appointmentId,
            deps.toneOf(barberId),
            deps.dayWords(),
          );
    const roster = IntervalSetSystem.hull(lane?.rostered ?? []);
    return {
      neighbours,
      rosterStartMinute: roster?.startMinutes ?? MIDNIGHT,
      rosterEndMinute: roster?.endMinutes ?? CLOSING,
      nowMinute: day === deps.store.todayKey() ? deps.nowMinute() : null,
    };
  }

  const visitFrameDay = computed<VisitEditorFrameDay | null>(() => {
    const row = visitSheetRow();
    if (row === null) return null;
    return frameDayFor(
      {
        appointmentId: row.appointmentId,
        chair: visitEditorVm()?.chairId ?? null,
        day: row.localDate,
      },
      visitDraftDay(),
      visitDraftChair(),
    );
  });

  const createFrameDay = computed<VisitEditorFrameDay | null>(() => {
    const create = createVisit();
    if (create === null) return null;
    return frameDayFor(
      {
        appointmentId: null,
        chair: create.barberId,
        day: create.dayKey ?? deps.store.dayKey(),
      },
      createDraftDay(),
      createDraftChair(),
    );
  });

  const createVm = computed<VisitEditorVm | null>(() => {
    const create = createVisit();
    if (create === null) return null;
    const dayKey = create.dayKey ?? deps.store.dayKey();
    if (dayKey === null) return null;
    const lane = deps
      .lanesOn(dayKey)
      .find((entry) => entry.barberId === create.barberId);
    const storeLane = deps.store
      .cellFor(dayKey)
      ?.lanes.find((entry) => entry.barberId === create.barberId);
    const roster = IntervalSetSystem.hull(storeLane?.rostered ?? []);
    const neighbours = occupyingRows(lane, storeLane?.appointments ?? [], null);
    const chair = deps
      .scopeOptions()
      .find((option) => option.id === create.barberId);
    const locationId = deps.shopOfChair(create.barberId);
    const customer = create.customer;
    return {
      ...NEW_VISIT_BLANKS,
      ...(customer ? { people: [recordOption(customer)] } : {}),
      rowId: `new-${create.nonce}`,
      locationId,
      timeZone: deps.store.zoneAt()(locationId),
      dayKey,
      dayLabel: formatDayPill(dayKey, deps.transloco.getActiveLang()),
      startMinute: create.startMinute,
      endMinute: TrackMinute.plus(
        create.startMinute,
        create.minutes ?? VisitDraftSystem.DEFAULT_SPAN_MINUTES,
      ),
      legs: create.legs ?? [],
      leftOffServices: create.leftOffServices ?? [],
      clientLabel: customer?.displayName ?? create.client?.label ?? '',
      clientUserId: customer?.userId ?? create.client?.id ?? null,
      clientCustomerId: customer?.id ?? null,
      phone: customer?.phone ?? create.client?.phone ?? null,
      phoneHref: customer?.phone ?? create.client?.phone ?? null,
      statusLabel: deps.dayWords().newVisitTitle,
      chairId: create.barberId,
      chairName: chair?.name ?? deps.barberNameOf(create.barberId),
      chairTone: chair?.tone ?? deps.toneOf(create.barberId),
      neighbours,
      rosterStartMinute: roster?.startMinutes ?? MIDNIGHT,
      rosterEndMinute: roster?.endMinutes ?? CLOSING,
      now: deps.store.shopNow(),
      acting: deps.store.creating(),
    };
  });

  function hopToPeer(rowKey: string): void {
    const current = sheetRow();
    if (current !== null && current !== rowKey) {
      visitTrail.update((trail) => [...trail, current]);
    }
    sheetRow.set(rowKey);
  }

  function backAlongTrail(): void {
    const trail = visitTrail();
    const previous = trail.at(-1);
    if (previous === undefined) return;
    visitTrail.set(trail.slice(0, -1));
    sheetRow.set(previous);
  }

  function onVisitDayChanged(dayKey: LocalDate): void {
    visitDraftDay.set(dayKey);
    deps.store.probeDay(dayKey);
  }

  function onVisitChairChanged(barberId: BarberId): void {
    visitDraftChair.set(barberId);
  }

  function onCreateChairChanged(barberId: BarberId): void {
    createDraftChair.set(barberId);
    createVisit.update((create) =>
      create === null || create.barberId === barberId
        ? create
        : { ...create, barberId },
    );
  }

  function onCreateDayChanged(dayKey: LocalDate): void {
    createDraftDay.set(dayKey);
    deps.store.probeDay(dayKey);
  }

  function openVisitSheet(row: DayRowVm): void {
    deps.presentOnly();
    sheetRow.set(row.id);
    deps.store.probeNote(row.appointmentId);
    deps.store.probePhotos(row.appointmentId);
    deps.store.probeGrants(
      row.ownerCustomerId,
      row.discounts.flatMap((discount) =>
        discount.grantId === null ? [] : [discount.grantId],
      ),
    );
    visitCodeResult.set(null);
  }

  function openFoundVisit(id: AppointmentId): void {
    foundVisit.set(id);
  }

  function openFoundWhenDrawn(): void {
    const id = foundVisit();
    if (id === null) return;
    if (!deps.store.searching()) {
      untracked(() => foundVisit.set(null));
      return;
    }
    const row = deps
      .lanes()
      .flatMap((lane) => lane.entries)
      .find(
        (entry): entry is DayRowVm =>
          entry.agendaRow === AgendaRow.Visit && entry.appointmentId === id,
      );
    if (row === undefined) return;
    untracked(() => {
      foundVisit.set(null);
      openVisitSheet(row);
    });
  }

  function closeVisitSheet(): void {
    deps.putDown();
    const key = sheetRow();
    sheetRow.set(null);
    visitTrail.set([]);
    visitDraftDay.set(null);
    visitDraftChair.set(null);
    deps.store.probeDay(null);
    deps.store.probeNote(null);
    deps.store.probePhotos(null);
    deps.store.probeGrants(null);
    visitCodeResult.set(null);
    if (key !== null) deps.restoreFocusToRow(key);
  }

  function closeCreateSheet(): void {
    repeatRequest.set(null);
    createVisit.set(null);
    createDraftDay.set(null);
    createDraftChair.set(null);
    deps.store.probeDay(null);
  }

  function dismissVisitSheet(): void {
    if (deps.isVisitEditorDirty()) {
      discardPending.set(DiscardTarget.Visit);
      return;
    }
    closeVisitSheet();
  }

  function dismissCreateSheet(): void {
    if (deps.isCreateEditorDirty()) {
      discardPending.set(DiscardTarget.Create);
      return;
    }
    closeCreateSheet();
  }

  function confirmDiscard(): void {
    const which = discardPending();
    discardPending.set(null);
    if (which === DiscardTarget.Visit) closeVisitSheet();
    if (which === DiscardTarget.Create) closeCreateSheet();
  }

  const discardActions = computed<readonly UiAlertAction[]>(() =>
    discardActionsOf(deps.chromeWords()),
  );

  function onDiscardPick(id: string): void {
    if (id === DiscardAnswer.Discard) confirmDiscard();
    else discardPending.set(null);
  }

  async function resolveCodeFromEditor(code: string): Promise<void> {
    const id = visitSheetRow()?.appointmentId ?? null;
    const coupon = await deps.store.resolveCode(code);
    if ((visitSheetRow()?.appointmentId ?? null) !== id) return;
    if (coupon !== null) {
      visitCodeResult.set({
        code,
        promo: {
          label: coupon.name,
          value: CouponValue.sliceOf(coupon),
          exclusive: Combinability.isExclusive(coupon.combinability),
        },
        voucher: null,
        refusal: null,
      });
      return;
    }
    const found = await deps.store.resolveVoucher(code, id);
    if ((visitSheetRow()?.appointmentId ?? null) !== id) return;
    visitCodeResult.set({
      code,
      promo: null,
      voucher:
        found === null
          ? null
          : {
              voucherId: found.voucher.id,
              code: found.voucher.code,
              availableCents: found.voucher.balanceCents,
            },
      refusal: found?.refusal ?? null,
    });
  }

  async function actFromSheet(row: DayRowVm, to: RowVerb): Promise<void> {
    if (!access.act(row, to)) return;
    if (StaffVerb.didNotHappen(to)) sheetRow.set(null);
    await deps.act(row, to);
  }

  async function actFromEditor(
    appointmentId: AppointmentId | null,
    verb: RowVerb,
  ): Promise<void> {
    const row = visitSheetRow();
    if (row === null || row.appointmentId !== appointmentId) return;
    if (
      verb !== row.primary &&
      !row.overflow.some((offered) => offered === verb)
    ) {
      return;
    }
    await actFromSheet(row, verb);
  }

  function walkInWords(): StaffEditWords {
    return {
      walkIn: deps.transloco.translate('staff.visit.walkIn'),
      walkInNumbered: (number) =>
        deps.transloco.translate('staff.visit.walkInNumbered', { number }),
    };
  }

  function visitGuestLabels(appointmentId: AppointmentId): readonly string[] {
    const visit = access.find(appointmentId);
    return visit ? guestLabelsOf(visit.seats) : [];
  }

  function commandsFor(
    commit: VisitEditorCommit,
    row: DayRowVm | null,
  ): Result<readonly BookingCall.EditCommand[], PipelineError> {
    return StaffEditPlanSystem.commandsFor(
      commit,
      row,
      row === null ? [] : visitGuestLabels(row.appointmentId),
      walkInWords(),
    );
  }

  function saveCommandOf(
    appointmentId: AppointmentId,
    commit: VisitEditorCommit,
    row: DayRowVm | null,
    drawn: VisitSides,
    before: VisitEditorCommit | null,
    writes: SideWrites | null,
  ): SaveVisitEditCommand {
    const liveNote = deps.store.teamNoteOf(appointmentId);
    return {
      appointmentId,
      commit,
      row,
      drawn,
      live: {
        note: liveNote ?? null,
        noteHeard: liveNote !== undefined,
        tipCents: row === null ? null : row.tipCents,
        tipHeard: row !== null,
      },
      guestLabels: row === null ? [] : visitGuestLabels(row.appointmentId),
      words: walkInWords(),
      before,
      writes,
    };
  }

  async function reseedWhenBack(
    appointmentId: AppointmentId,
    find: () => DayRowVm | null,
    shape: string,
  ): Promise<void> {
    await awaitRow(find, (row) => row !== null && rowShape(row) === shape);
    visitReseedMark.update(({ n }) => ({ appointmentId, n: n + 1 }));
  }

  async function reloadStale(
    appointmentId: AppointmentId,
    row: DayRowVm | null,
    error: PipelineError | null,
  ): Promise<void> {
    const actual = Number(error?.serverParams['actual']);
    if (row !== null && Number.isInteger(actual)) {
      const find = () => rowFor(row.id, row.seatIds);
      await awaitRow(
        find,
        (live) => live !== null && (live.revision ?? -1) >= actual,
      );
    }
    visitReseedMark.update(({ n }) => ({ appointmentId, n: n + 1 }));
  }

  function offerSaveUndo(
    appointmentId: AppointmentId,
    rowBefore: DayRowVm,
    before: VisitEditorCommit,
    writes: SideWrites,
    shapeNeutral: boolean,
    wrote: VisitSides,
  ): void {
    const shape = rowShape(rowBefore);
    const find = () => rowFor(rowBefore.id, rowBefore.seatIds);
    deps.offerUndoOf(
      deps.transloco.translate('staff.day.undo.saved'),
      async () => {
        if (!shapeNeutral) {
          await awaitRow(
            find,
            (row) => row === null || rowShape(row) !== shape,
          );
        }
        const write = () => {
          const command = saveCommandOf(
            appointmentId,
            before,
            find() ?? rowBefore,
            wrote,
            null,
            writes,
          );
          // Re-evaluate the inverse too. Undoing an added seat removes it.
          const visit = access.find(appointmentId);
          if (
            !visit ||
            !deps.gates.saveVisit(
              visit,
              StaffEditPlanSystem.savePlan(command).commands,
            )
          ) {
            deps.refuse(null, 'staff.visit.readOnly');
            return null;
          }
          return deps.store.saveVisit(command);
        };
        let landed = await write();
        if (landed === null) return false;
        if (
          landed.visitEditWriteOutcome === VisitEditWriteOutcome.BatchRefused &&
          isOverlapOffer(deps.store.errorFor(appointmentId))
        ) {
          await new Promise((resolve) => setTimeout(resolve, BUSY_SETTLE_MS));
          landed = await write();
          if (landed === null) return false;
        }
        if (!VisitEditWrite.landed(landed)) {
          const error =
            landed.visitEditWriteOutcome === VisitEditWriteOutcome.Stale
              ? sidesMovedError()
              : deps.store.errorFor(appointmentId);
          deps.clearUndo();
          deps.setNotice(
            deps.transloco.translate('staff.day.undo.refused', {
              reason: error === null ? '' : deps.describeError(error),
            }),
          );
          deps.setNoticeRef(error?.operationId ?? null);
          if (!VisitEditWrite.batchLanded(landed) && isStaleRefusal(error)) {
            void reloadStale(appointmentId, find(), error);
          }
          return false;
        }
        void reseedWhenBack(appointmentId, find, shape);
        return true;
      },
    );
  }

  async function saveFromEditor(
    appointmentId: AppointmentId,
    commit: VisitEditorCommit,
    row: DayRowVm | null,
    vm: VisitEditorVm | null = visitEditorVm(),
  ): Promise<boolean> {
    const before =
      row !== null && vm !== null && vm.appointmentId === appointmentId
        ? VisitSeed.snapshotCommitOf(vm)
        : null;
    const drawn: VisitSides = commit.drawn ?? {
      note: deps.store.teamNote(),
      tipCents: row?.tipCents ?? null,
    };
    const command = saveCommandOf(
      appointmentId,
      commit,
      row,
      drawn,
      before,
      null,
    );
    const plan = StaffEditPlanSystem.savePlan(command);
    const visit = access.find(appointmentId);
    if (
      !visit ||
      !deps.gates.saveVisit(visit, plan.commands) ||
      (plan.writes.note && !access.edit(appointmentId))
    ) {
      deps.refuse(null, 'staff.visit.readOnly');
      return false;
    }
    const landed = await deps.store.saveVisit(command);
    if (VisitEditWrite.batchLanded(landed)) {
      visitSavedMark.update((mark) => mark + 1);
      if (
        plan.commands.some(
          (command) =>
            command.editCommand === EditCommand.Move ||
            command.editCommand === EditCommand.Restaff,
        )
      )
        deps.resolved(appointmentId, false);
    }
    if (!VisitEditWrite.landed(landed)) {
      const error =
        landed.visitEditWriteOutcome === VisitEditWriteOutcome.Stale
          ? sidesMovedError()
          : deps.store.errorFor(appointmentId);
      deps.refuse(error);
      if (!VisitEditWrite.batchLanded(landed) && isStaleRefusal(error)) {
        void reloadStale(appointmentId, row, error);
      }
      return false;
    }
    const mayUndo =
      !plan.commands.some(
        (command) => command.editCommand === EditCommand.AddSeat,
      ) || access.cancel(appointmentId);
    if (before !== null && row !== null && plan.reversible && mayUndo) {
      deps.setNotice(null);
      offerSaveUndo(
        appointmentId,
        row,
        before,
        plan.writes,
        plan.shapeNeutral,
        { note: commit.note, tipCents: commit.tipCents },
      );
      return true;
    }
    deps.clearUndo();
    deps.setNotice(deps.transloco.translate('staff.day.undo.saved'));
    return true;
  }

  async function adoptPhotoFromEditor(
    vm: VisitEditorVm,
    image: VisitEditorLibraryImage,
  ): Promise<void> {
    if (vm.appointmentId === null || vm.chairId === null) return;
    if (vm.attachmentsClosed || !access.edit(vm.appointmentId)) return;
    const done = await deps.store.adoptPhoto({
      appointmentId: vm.appointmentId,
      barberId: vm.chairId,
      clientCustomerId: vm.clientCustomerId,
      clientLabel: vm.clientLabel,
      path: image.path,
      url: image.url,
      label: image.label,
    });
    if (!done) deps.refuse(null, 'staff.visit.photoFailed');
  }

  async function attachPhotoFromEditor(
    vm: VisitEditorVm,
    file: File,
  ): Promise<void> {
    if (vm.appointmentId === null || vm.chairId === null) return;
    if (vm.attachmentsClosed || !access.edit(vm.appointmentId)) return;
    const done = await deps.store.attachPhoto({
      appointmentId: vm.appointmentId,
      barberId: vm.chairId,
      clientCustomerId: vm.clientCustomerId,
      clientLabel: vm.clientLabel,
      file,
    });
    if (!done) deps.refuse(null, 'staff.visit.photoFailed');
  }

  async function removePhotoFromEditor(
    photoId: AppointmentPhotoId,
  ): Promise<void> {
    const photo = deps.store
      .visitPhotos()
      .find((entry) => entry.id === photoId);
    if (!photo || !access.edit(photo.appointmentId)) return;
    if (!(await deps.store.removePhoto(photo))) {
      deps.refuse(null, 'staff.visit.photoRemoveFailed');
    }
  }

  async function commitFromEditor(
    appointmentId: AppointmentId | null,
    commit: VisitEditorCommit,
  ): Promise<void> {
    if (appointmentId === null) return;
    const row = visitSheetRow();
    savingVisitId.set(appointmentId);
    try {
      const landed = await saveFromEditor(appointmentId, commit, row);
      if (landed && row !== null && sheetRow() === row.id) {
        closeVisitSheet();
      }
    } finally {
      savingVisitId.set(null);
    }
  }

  function dismissCancel(): void {
    cancelId.set(null);
    blockAfterCancel.set(null);
  }

  function toggleReason(code: CancellationReason): void {
    cancelReasonCode.update((current) => (current === code ? null : code));
  }

  function startCancelSheet(row: DayRowVm): void {
    if (!access.act(row, BookingStatus.Cancelled)) return;
    cancelRow.set(row.id);
    cancelId.set(row.appointmentId);
    cancelSeatIds.set(
      AppointmentLifecycleSystem.transitionSeats(BookingStatus.Cancelled, row),
    );
    cancelReasonCode.set(null);
    cancelNote.set('');
    cancelNoteFiled.set(false);
  }

  async function confirmCancel(): Promise<void> {
    const appointmentId = cancelId();
    if (appointmentId === null || !mayConfirmCancel()) return;
    const rowId = cancelRow();
    const seatIds = cancelSeatIds();
    const note = canAddCancelNote() ? cancelNote().trim() : '';
    const reasonCode = BookingCall.staffCancelReason(cancelReasonCode(), note);
    const cancel = (seatId: SeatId | null): Promise<boolean> =>
      deps.store.transition(
        transitionOf(
          appointmentId,
          BookingStatus.Cancelled,
          reasonCode,
          seatId,
        ),
      );

    let done: boolean;
    let landed: boolean;
    if (seatIds.length === 0) {
      done = await cancel(null);
      landed = done;
    } else {
      const refused: SeatId[] = [];
      for (const seatId of seatIds) {
        if (!access.cancel(appointmentId, [seatId]) || !(await cancel(seatId)))
          refused.push(seatId);
      }
      done = refused.length === 0;
      landed = refused.length < seatIds.length;
      if (!done && cancelId() === appointmentId) {
        cancelSeatIds.set(refused);
      }
    }

    const stillOpen = cancelId() === appointmentId;
    if (done) {
      deps.resolved(appointmentId, true);
      if (stillOpen) cancelId.set(null);
      const row = rowId === null ? undefined : visitRowOf(rowId);
      const inverse = AppointmentLifecycleSystem.inverseOf(
        BookingStatus.Cancelled,
        seatIds.length === 0,
      );
      if (row && inverse !== null) {
        deps.offerUndo(row, BookingStatus.Cancelled, inverse);
      }
      const blocked = blockAfterCancel();
      if (blocked?.appointmentId === appointmentId) {
        blockAfterCancel.set(null);
        if (deps.gates.blocks(blocked.chair)) {
          deps.openBlockSheet(blocked.chair, blocked);
          if (blocked.day !== deps.store.dayKey())
            deps.setBlockDayAndProbe(blocked.day);
        }
      }
    }

    if (
      reasonCode === CancellationReason.Other &&
      access.edit(appointmentId) &&
      landed &&
      !(stillOpen && cancelNoteFiled())
    ) {
      if (stillOpen) cancelNoteFiled.set(true);
      if (!(await deps.store.appendTeamNote(appointmentId, note))) {
        deps.refuse(null, 'staff.day.cancelNoteFailed');
      }
    }
  }

  const createChair = (): BarberId | null =>
    createChairOf(deps.store.scope(), deps.scopeOptions(), deps.lanes());

  function nowSnapped(): MinuteOfDay {
    return VisitDraftSystem.walkInStart(
      deps.nowMinute(),
      VisitDraftSystem.DEFAULT_SPAN_MINUTES,
    );
  }

  function openCreate(createIntent: CreateIntent, from?: CreateFrom): void {
    createMenu.set(false);
    gapMenu.set(null);
    pendingSlot.set(null);
    if (!deps.store.ready()) return;
    const chair = from?.barberId ?? createChair();
    if (chair === null) return;
    const dayKey = from?.dayKey;
    const otherDay = dayKey !== undefined && dayKey !== deps.store.dayKey();
    if (createIntent === CreateIntent.Block) {
      const range = from && {
        startMinute: from.openFromMinutes,
        endMinute: from.endMinutes,
      };
      const aimed = from ? chair : deps.gates.aimed(chair, deps.blockChairs());
      if (aimed === null) return;
      deps.openBlockSheet(aimed, range);
      if (otherDay) {
        deps.setBlockDayAndProbe(dayKey);
      }
      return;
    }
    deps.presentOnly();
    deps.clearVisitClientOptions();
    createVisit.set({
      barberId: chair,
      dayKey,
      startMinute: from?.bookableFromMinutes ?? nowSnapped(),
      minutes: from?.minutes,
      nonce: ++createSeq,
    });
    if (otherDay) onCreateDayChanged(dayKey);
  }

  bindDirectoryBooking(
    () => deps.store.ready() && deps.store.settled(),
    startForCustomer,
    (key) => deps.setNotice(deps.transloco.translate(key)),
  );

  /** Seed the ordinary new-visit sheet, without a previous appointment. */
  function startForCustomer(customer: Customer): boolean {
    if (createVisit() !== null || sheetRow() !== null) return false;
    const chair = createChair();
    if (chair === null || deps.shopOfChair(chair) === null) return false;
    openCreate(CreateIntent.Booking);
    createVisit.update((draft) => draft && { ...draft, customer });
    return createVisit() !== null;
  }

  function pickSlot(pick: GridSlotPick): void {
    const shownDay = deps.store.dayKey();
    if (shownDay === null) return;
    const from = createFromSlot(
      pick,
      deps.store.view() === StaffView.Day ? 'chairs' : 'dates',
      shownDay,
      createChair(),
      pick.endMinute === undefined
        ? VisitDraftSystem.DEFAULT_SPAN_MINUTES
        : VisitDraftSystem.floorSpan(pick.endMinute - pick.startMinute),
    );
    if (from === null) return;
    pendingSlot.set({
      columnId: pick.columnId,
      startMinute: pick.startMinute,
      endMinute: from.endMinutes,
      from,
    });
  }

  function rebookFromEditor(vm: VisitEditorVm): void {
    const chair = vm.chairId;
    if (chair === null) return;
    const start = MinuteOfDay.of(vm.startMinute);
    if (!start.ok) return;
    closeVisitSheet();
    deps.presentOnly();
    deps.clearVisitClientOptions();
    const plan = VisitDraftSystem.rebook(vm.legs, {
      catalogueKnown: deps.catalog.servicesKnown(),
      offersOf: (leg) => offersOn(leg.barberId),
      mint: (leg, index) =>
        SeatId.of(
          `draft-${leg.serviceId}-${index}-${deps.clock.nowUtcMs().toString(36)}`,
        ),
      storedSpan: VisitDraftSystem.floorSpan(
        TrackMinute.span(vm.startMinute, vm.endMinute),
      ),
    });
    createVisit.set({
      barberId: chair,
      startMinute: start.value,
      ...(plan.spanMinutes === null ? {} : { minutes: plan.spanMinutes }),
      nonce: ++createSeq,
      legs: plan.legs,
      leftOffServices: plan.leftOff,
      client: {
        id: vm.clientUserId,
        label: vm.clientLabel,
        phone: vm.phone,
      },
      ...(vm.appointmentId === null ? {} : { bookedFrom: vm.appointmentId }),
    });
  }

  function draftVisitOn(range: BlockEditorRange): void {
    const start = MinuteOfDay.of(range.startMinute);
    if (!start.ok) return;
    deps.presentOnly();
    deps.clearVisitClientOptions();
    createVisit.set({
      barberId: range.barberId,
      dayKey: range.dayKey,
      startMinute: start.value,
      minutes: VisitDraftSystem.floorSpan(
        TrackMinute.span(range.startMinute, range.endMinute),
      ),
      nonce: ++createSeq,
    });
  }

  async function blockInsteadFromEditor(vm: VisitEditorVm): Promise<void> {
    const row = visitSheetRow();
    if (row === null || row.appointmentId !== vm.appointmentId) return;
    const chair = vm.legs[0]?.barberId ?? visitDraftChair() ?? null;
    if (
      chair === null ||
      !deps.gates.blocks(chair) ||
      !access.act(row, BookingStatus.Cancelled)
    )
      return;
    await actFromSheet(row, BookingStatus.Cancelled);
    closeVisitSheet();
    blockAfterCancel.set({
      appointmentId: row.appointmentId,
      day: row.localDate,
      chair,
      startMinute: vm.startMinute,
      endMinute: vm.endMinute,
    });
  }

  async function createFromEditor(
    commit: VisitEditorCommit,
    repeat = false,
  ): Promise<void> {
    const create = createVisit();
    if (create === null) return;
    const clientUserId = create.client?.id ?? null;
    const request = StaffEditPlanSystem.bookingRequest(
      commit,
      {
        homeLocationId: deps.shopOfChair(create.barberId),
        clientId:
          clientUserId === null ? null : DraftPersonKey.account(clientUserId),
        bookedFrom: create.bookedFrom ?? null,
      },
      walkInWords(),
    );
    if (request === null) return;
    if (!request.ok) {
      deps.refuse(request.error, 'staff.visit.createFailed');
      return;
    }
    if (repeat) return repeatRequest.set(request.value);
    const done = await deps.store.createBooking(request.value, create);
    if (createVisit()?.nonce !== create.nonce) return;
    if (done) closeCreateSheet();
    else deps.refuse(deps.store.createError(), 'staff.visit.createFailed');
  }

  return {
    access,
    editChairs,
    mayConfirmCancel,
    mayCancelRow,
    mayRemoveSeats,
    sheetRow,
    visitTrail,
    visitDraftDay,
    visitDraftChair,
    createDraftDay,
    createDraftChair,
    visitSavedMark,
    visitReseedMark,
    rowWatch,
    savingVisitId,
    visitCodeResult,
    discardPending,
    discardActions,
    cancelId,
    cancelSeatIds,
    cancelReasonCode,
    cancelNote,
    canAddCancelNote,
    createVisit,
    createMenu,
    gapMenu,
    pendingSlot,
    visitSheetRow,
    visitEditorVm,
    visitServiceOptions,
    visitFrameDay,
    createFrameDay,
    createVm,
    visitRowOf,
    rowFor,
    settleRowWatch,
    editorVmOfRow,
    hopToPeer,
    backAlongTrail,
    onVisitDayChanged,
    onVisitChairChanged,
    onCreateChairChanged,
    onCreateDayChanged,
    openVisitSheet,
    openFoundVisit,
    openFoundWhenDrawn,
    closeVisitSheet,
    closeCreateSheet,
    dismissVisitSheet,
    dismissCreateSheet,
    confirmDiscard,
    onDiscardPick,
    resolveCodeFromEditor,
    actFromSheet,
    actFromEditor,
    saveFromEditor,
    commandsFor,
    adoptPhotoFromEditor,
    attachPhotoFromEditor,
    removePhotoFromEditor,
    addPhotoToGallery: gallery.addToGallery,
    commitFromEditor,
    dismissCancel,
    toggleReason,
    startCancelSheet,
    confirmCancel,
    createChair,
    openCreate,
    pickSlot,
    rebookFromEditor,
    draftVisitOn,
    blockInsteadFromEditor,
    repeatRequest,
    createFromEditor,
  };
}
