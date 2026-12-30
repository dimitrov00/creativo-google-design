import { StaffVisitFaces } from './staff-visit-faces';
import { DeskTill } from './desk-till';
import { ScheduleComparisonPanel } from './schedule-comparison';
import { CalendarImportSheet, type CalendarSource } from './calendar-import';
import { WalkInQueue } from './walk-in-queue';
import type { RepeatTarget } from '@creativo/domains/booking/systems';
import { StaffSeriesSheet } from './staff-series-sheet';
import { StaffRepeatSheet } from './staff-repeat-sheet';
import { DayReview } from './day-review';
import { runViewTransition } from '../shared/view-transition';
import { bindAgendaAnchor } from './agenda-anchor';
import { bindPageSpotlight } from './page-spotlight';
import { watchTopBar } from './regular-bar';
import { ROW_WAIT_MS } from './staff-day-save';
import { StaffWeekStrip } from './week-strip';
import { bindRouteInputs } from './route-inputs';
import { AnalyticsEntry } from './analytics-entry';
import { scheduleFilterSummaryVm } from './schedule-status-filter.presenter';
import { StaffHome } from '../staff-home/staff-home';
import { transitionOf } from './transition-of';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  type AfterRenderRef,
  afterEveryRender,
  afterNextRender,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  type AppointmentId,
  BarberId,
  type ClientOperationId,
  DurationMinutes,
  LocalDate,
  type LocationId,
  MinuteOfDay,
  SeatId,
  Tag,
  TrackMinute,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { BookingErrorCode } from '@creativo/domains/booking/errors';
import { PipelineError } from '@creativo/domains/contracts/errors';
import {
  CancellationReason,
  Seat,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  Principal,
  type Role,
  Roles,
} from '@creativo/domains/identity/components';
import type { ShopNow } from '@creativo/domains/foundation/components';
import { AppointmentLifecycleSystem } from '@creativo/domains/booking/systems';
import {
  GridLayoutSystem,
  ScheduleFilterSystem,
} from '@creativo/domains/scheduling/systems';
import { LocationScopeSystem } from '@creativo/domains/foundation/systems';
import {
  AUTH_DEPLOYMENT_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  CUSTOMER_PORTS,
  CUSTOMER_SEARCH_PORTS,
  ID_PORTS,
  PROFILE_PORTS,
  SERVICE_GALLERY_EDIT_PORTS,
  USER_SEARCH_PORTS,
} from '@creativo/infrastructure/ports';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/session';
import { AGENDA_FIELDS, AgendaField, AgendaFields } from '../agenda-fields';
import {
  StaffVisitEditor,
  type VisitEditorBarberOption,
  type VisitEditorLibraryImage,
  type VisitEditorShopOption,
  type VisitEditorVm,
} from '../visit-editor/staff-visit-editor';
import {
  CatalogContentService,
  TeamCatalogService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { StaffEventHead } from '@creativo/features/visit-browser';
import {
  bookingStatusWords,
  cancellationReasonWords,
  operationReferenceWords,
} from '@creativo/features/wording';
import { translateCodedError } from '@creativo/infrastructure/i18n/angular';
import {
  UiButton,
  UiToolbar,
  UiToolbarItemGroup,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
} from '@creativo/ui/menus-and-actions';
import {
  UiChoiceMenu,
  type UiChoiceOption,
  UiSegmentedControl,
  type UiSegment,
  UiChip,
  UiDatePill,
  UiSwitch,
  UiTextField,
} from '@creativo/ui/selection-and-input';
import { UiAvatar } from '@creativo/ui/content';
import {
  UiModalSheet,
  UiSheetLeading,
  UiScrollRow,
  UiAlert,
  type UiAlertAction,
  UiNotice,
  UiSheetActionBar,
  UiSheetHeadline,
  UiToast,
} from '@creativo/ui/presentation';
import {
  UiIcon,
  type UiIconName,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
  UiWeightDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiFlow,
  UiSpacer,
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { UiInteractiveDirective } from '@creativo/ui/inputs';

import {
  STAFF_DAY_PROVIDERS,
  StaffDayStore,
  type BarberDayLane,
  StaffView,
} from '../staff-day.store';
import { bindDashboardHealth } from './dashboard-health';
import {
  type AllDayEntry,
  type GridCommit,
  type GridEvent,
  StaffTimeGrid,
} from '../time-grid/staff-time-grid';
import { movableIdsOf, readOnlyIdsOf, slotTimeLabel } from './create-from';
import { ScheduleAccess } from './schedule-access';
import { BreakFlow } from './break-flow';
import { StaffHoursSheet } from '@creativo/features/working-hours/sheet';
import { laneVmOf } from './lane-vm';
import { GridTimeScale } from '../grid-time-scale';
import { StaffTimeScaleSheet } from '../staff-time-scale-sheet/staff-time-scale-sheet';
import {
  type BlockEditorCommit,
  type BlockEditorRange,
  StaffBlockEditor,
} from '../block-editor/staff-block-editor';
import type { ClientCardCatalog } from '@creativo/features/customer-record';
import { clientCardCatalogOf } from '@creativo/features/customer-record/catalog';
import { ArrivalVerb, ROW_VERB_WORD, type RowVerb } from '../row-verb';
import {
  AgendaRow,
  type AgendaGroupVm,
  type DayRowVm,
  type GapRowVm,
  type StaffTranslate,
} from './staff-day.vm';
import { refusalSentence } from './staff-day-error.words';
import { StaffBlockFailurePipe } from '@creativo/features/working-hours/words';
import {
  barberToneMapOf,
  periodLabelsOf,
  scopeChoicesOf,
  scopeFaceOf,
  shopOptionsOf,
  STAFF_VIEWS,
  staffChromeWordsOf,
  type StaffCatalogNames,
  viewChoicesOf,
  viewSegmentsOf,
  zoneActionsOf,
  zoneLabelOf,
} from './staff-day-chrome.presenter';
import {
  chairMinutesOf,
  type DayRowContext,
  dayRowVm,
  allDayEntriesOf,
  daySummaryWords,
  dayTipsLine,
  exceptionWord,
  footShown,
  gridLaneEvents,
  restingChairs,
  rowMarks,
  rowName,
  rowStateNote,
  staffDayWordsOf,
  whenWords,
} from './staff-day.presenter';
import { StaffSearchSheet } from '../staff-search-sheet/staff-search-sheet';
import { StaffStatusFilterSheet } from '../staff-status-filter-sheet/staff-status-filter-sheet';
import { ScheduleStatusFilter } from '../schedule-status-filter';
import { createDashboardClientLookup } from './dashboard-client-lookup';
import { createDashboardWaitlist } from './dashboard-waitlist';
import { createDashboardBlockSheet } from './dashboard-block-sheet';
import {
  buildAgendaGroups,
  buildGridColumns,
  buildVisitLibraryImages,
  createDashboardGridOps,
} from './dashboard-grid-ops';
import {
  CreateIntent,
  createDashboardVisitWorkflow,
} from './dashboard-visit-workflow';

export { AgendaRow, type DayRowVm } from './staff-day.vm';
export { CreateIntent, DiscardTarget } from './dashboard-visit-workflow';

/** The view picker is the only menu left in the toolbar. */
export const DayPicker = {
  View: 'VIEW',
} as const;
export type DayPicker = Tag<typeof DayPicker>;

/**
 * The page's transient surfaces `presentOnly` keeps while it closes the
 * rest — the date popover, a toolbar picker. Internal.
 */
const DaySurface = {
  Date: 'DATE',
  Picker: 'PICKER',
} as const;
type DaySurface = Tag<typeof DaySurface>;

/** The opening midnight — fallback when the store has no shop zone yet. */
const MIDNIGHT = MinuteOfDay.ofProven(0);

/**
 * `/staff/schedule` — the shop's day, one lane per chair.
 *
 * ### What this screen is for
 * The three questions a person behind the counter actually asks: who is in
 * which chair today, who just walked in (confirm), and how did the visit
 * end (complete / no-show). Everything else — history, filters, feedback —
 * lives downstream of the statuses this screen finally makes real.
 *
 * ### Cancelled rows stay visible
 * Greyed, never hidden: a gap with no explanation reads as a free slot to
 * one barber and a bug to another. The chair's actual availability is the
 * client calendar's job; this sheet is the day's RECORD.
 *
 * ### Real Bulgarian copy
 * Read between cuts: real `staff.*` keys in both catalogs.
 */
@Component({
  selector: 'lib-staff-dashboard',
  imports: [
    StaffVisitFaces,
    NgTemplateOutlet,
    StaffHome,
    DayReview,
    DeskTill,
    ScheduleComparisonPanel,
    WalkInQueue,
    CalendarImportSheet,
    StaffBlockFailurePipe,
    UiAlert,
    UiChoiceMenu,
    UiSegmentedControl,
    StaffSearchSheet,
    StaffStatusFilterSheet,
    StaffTimeGrid,
    StaffTimeScaleSheet,
    StaffRepeatSheet,
    StaffSeriesSheet,
    StaffVisitEditor,
    StaffEventHead,
    TranslocoDirective,
    UiAvatar,
    UiButton,
    UiDatePill,
    UiChip,
    UiFlow,
    UiIcon,
    UiLabel,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiInteractiveDirective,
    UiListGroup,
    UiListRow,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiModalSheet,
    UiSheetLeading,
    UiNotice,
    UiPaddingDirective,
    UiScrollRow,
    UiSheetActionBar,
    UiSheetHeadline,
    UiToast,
    UiSwitch,
    StaffBlockEditor,
    StaffHoursSheet,
    UiSpacer,
    UiStack,
    UiTextDirective,
    UiTextField,
    UiToolbar,
    UiToolbarItemGroup,
    UiVisuallyHiddenDirective,
    UiWeightDirective,
  ],
  providers: [STAFF_DAY_PROVIDERS, StaffWeekStrip, BreakFlow, AnalyticsEntry],
  templateUrl: './staff-dashboard.html',
  styleUrls: ['./staff-dashboard.css', './staff-dashboard.chrome.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'lib-staff-dashboard',
    'data-testid': 'staff-day-page',
    '[attr.data-spotlight]': 'spotlight.rowKeys() === null ? null : ""',
  },
})
export class StaffDashboard {
  protected readonly AgendaRow = AgendaRow;
  protected readonly CreateIntent = CreateIntent;
  protected readonly StaffView = StaffView;
  protected readonly DayPicker = DayPicker;
  protected readonly AgendaField = AgendaField;
  private readonly transloco = inject(TranslocoService);
  private readonly copyTable = toSignal(this.transloco.selectTranslation());
  private readonly say: StaffTranslate = (key, params) =>
    this.transloco.translate<string>(key, params);
  private readonly dayWords = computed(() => {
    this.copyTable();
    return staffDayWordsOf(this.say, this.copyOf('staff.visit.minutes'));
  });
  private readonly chromeWords = computed(() => {
    this.copyTable();
    return staffChromeWordsOf(this.say);
  });
  private readonly title = inject(Title);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  /**
   * The bar is first read IN a render hook, armed after every render until
   * the bar is drawn (it waits under `*transloco`, so the first render may
   * not hold it) and let go once it has been read. Never from a frame
   * callback: a signal set there renders after that frame's paint, and a
   * regular bar's first paint held the compact view menu and the chart's
   * bare glyph, a layout shift. Set in the hook, the same tick renders
   * again before anything is painted.
   */
  protected readonly toolbarBox: AfterRenderRef = afterEveryRender(
    () => {
      if (this.watchToolbar()) this.toolbarBox.destroy();
    },
    { injector: this.injector },
  );

  /**
   * The top bar is at least 600px wide (37.5rem, the width the view
   * segments and the search join it at, `staff-dashboard.chrome.css`): a
   * regular width, where the view menu leaves the item group for the
   * segments and the chart button shows its title beside its glyph
   * (≙ `.labelStyle(.titleAndIcon)` under `horizontalSizeClass == .regular`).
   * Read off the bar's content box, as its container query is
   * (`regular-bar.ts`).
   */
  protected readonly toolbarRegular = signal(false);

  /** Reads the bar and watches it from then on; `false` until it is drawn. */
  private watchToolbar(): boolean {
    return watchTopBar(this.host.nativeElement, this.destroyRef, (regular) =>
      this.toolbarRegular.set(regular),
    );
  }

  private restoreFocusToRow(rowId: string): void {
    afterNextRender(
      () => {
        const row = this.host.nativeElement.querySelector<HTMLElement>(
          `[data-row-id="${CSS.escape(rowId)}"]`,
        );
        if (!row || row.contains(document.activeElement)) return;
        row.focus();
      },
      { injector: this.injector },
    );
  }

  protected readonly catalog = inject(CatalogContentService);
  private readonly team = inject(TeamCatalogService);
  protected readonly content = inject(CatalogWording);
  private readonly catalogNames: StaffCatalogNames = {
    findService: (id) => this.catalog.findAnyService(id),
    text: (localized) => this.content.text(localized),
  };

  private readonly principal = toSignal(
    inject(AUTH_SESSION_PORTS).observePrincipal(),
  );

  private readonly staffAccess = inject(StaffAccessService);
  protected readonly mayReconcile = computed(() => {
    const viewer = this.cardViewer();
    return (
      this.gates.directSession() &&
      !!viewer &&
      Roles.mayReconcile(viewer.roles) &&
      Roles.mayReconcile(this.staffAccess.storedRoles())
    );
  });
  protected readonly mayManageStock = computed(() => {
    const viewer = this.cardViewer();
    return (
      this.gates.directSession() &&
      !!viewer &&
      this.staffAccess.scopeOf(StaffCapability.Inventory) === AccessScope.All &&
      (this.mayReconcile() ||
        (Roles.stockOnly(viewer.roles) &&
          Roles.stockOnly(this.staffAccess.storedRoles())))
    );
  });
  protected readonly mayRefund = computed(
    () =>
      this.mayReconcile() &&
      this.staffAccess.scopeOf(StaffCapability.Refunds) === AccessScope.All,
  );

  protected readonly mayReprice = computed(() => {
    const principal = this.principal();
    return (
      this.gates.directSession() &&
      principal !== undefined &&
      Principal.hasAnyRole(principal, Roles.MONEY)
    );
  });

  protected readonly cardViewer = computed<{
    readonly userId: UserId;
    readonly roles: readonly Role[];
  } | null>(() => {
    const principal = this.principal();
    return principal !== undefined && Principal.isActive(principal)
      ? { userId: principal.userId, roles: [...principal.roles] }
      : null;
  });

  private readonly serviceCategories = toSignal(
    inject(CATALOG_PORTS).observeCategories(),
    { initialValue: null },
  );

  private readonly locationCount = computed(
    () => this.catalog.locations().length,
  );

  protected readonly clientCardCatalog = computed<ClientCardCatalog>(() =>
    clientCardCatalogOf({
      catalog: this.catalog,
      team: this.team,
      content: this.content,
      categories: this.serviceCategories,
      locationCount: this.locationCount(),
    }),
  );

  protected readonly store = inject(StaffDayStore);

  protected readonly gates = inject(ScheduleAccess);
  protected readonly waiting = createDashboardWaitlist(
    this.principal,
    this.clientCardCatalog,
    this.gates.clientele,
  );
  protected readonly breakFlow = inject(BreakFlow);

  readonly day = input<string | null>(null);
  readonly view = input<string | null>(null);
  readonly barber = input<string | null>(null);
  readonly free = input<string | null>(null);
  readonly searchBarber = input<string | null>(null);
  readonly searchFrom = input<string | null>(null);
  readonly visit = input<string | null>(null);

  protected readonly nowUtcMs = this.store.nowUtcMs;
  private readonly clock = inject(CLOCK_PORTS);
  private readonly userSearch = inject(USER_SEARCH_PORTS);

  // ── Controllers ──────────────────────────────────────────────────────

  private readonly clientLookup = createDashboardClientLookup({
    store: this.store,
    content: this.content,
    dayWords: this.dayWords,
    userSearch: this.userSearch,
    customerSearch: inject(CUSTOMER_SEARCH_PORTS),
    avatars: inject(AVATAR_PORTS),
    profiles: inject(PROFILE_PORTS, { optional: true }),
    deployment: inject(AUTH_DEPLOYMENT_PORTS).authDeployment,
    searchesClients: this.gates.clientele,
  });

  private readonly visitEditorRef = viewChild<StaffVisitEditor>('visitEditor');
  private readonly createEditorRef =
    viewChild<StaffVisitEditor>('createEditor');
  protected rowWaitMs = ROW_WAIT_MS;
  private readonly grid = viewChild<StaffTimeGrid>('grid');

  // ── Toolbar & View State ─────────────────────────────────────────────

  protected readonly datePickerOpen = signal(false);

  protected pickDay(dayKey: LocalDate, jump = false): void {
    if (jump) this.store.jumpToDay(dayKey);
    else this.store.goToDay(dayKey);
    this.datePickerOpen.set(false);
    if (jump) this.strip.park(LocalDate.startOfWeek(dayKey));
    if (dayKey === this.store.todayKey()) this.nowAnchor.again();
  }

  protected readonly views = STAFF_VIEWS;

  protected readonly currentViewIcon = computed(
    () =>
      this.views.find((entry) => entry.id === this.store.view())?.icon ??
      'calendar.viewAgenda',
  );

  protected readonly openPicker = signal<DayPicker | null>(null);

  protected readonly filterSummary = computed(() => {
    this.copyTable();
    return scheduleFilterSummaryVm({
      selected: this.store.selectedBarbers(),
      totalBarbers: this.scopeOptions().length,
      allLabel: this.chromeWords().scopeAll,
      nameOf: (id) => this.barberNameOf(id),
      hiddenStatusCount: this.statusFilter.hidden().length,
      blocksHidden: !this.statusFilter.blocksShown(),
      translate: (key, params) => this.transloco.translate<string>(key, params),
    });
  });

  protected readonly filterFaces = computed(() =>
    this.store.selectedBarbers().map((id) => ({
      name: this.barberNameOf(id),
      src: this.barberAvatarOf(id),
    })),
  );

  protected readonly scopeAvatar = computed(() =>
    scopeFaceOf(this.store.scope(), this.clientCardCatalog()),
  );

  protected readonly isGrid = computed(
    () => this.store.view() !== StaffView.Agenda,
  );

  protected readonly barberTones = computed(() =>
    barberToneMapOf(this.team.teamBarberVms().map((vm) => vm.id)),
  );

  protected toneOf(barberId: string): number {
    return this.barberTones().get(barberId) ?? 0;
  }

  protected readonly scopeOptions = computed(() =>
    this.team.liveBarberVms().map((vm) => ({
      id: vm.id,
      name: this.content.text(vm.name),
      avatarSrc: vm.avatarSrc ?? null,
      tone: this.toneOf(vm.id),
    })),
  );

  protected readonly barberOptions = computed<
    readonly VisitEditorBarberOption[]
  >(() =>
    this.scopeOptions().map((option) => ({
      id: option.id,
      label: option.name,
      tone: option.tone,
      avatarSrc: option.avatarSrc,
    })),
  );

  protected readonly shopOptions = computed<readonly VisitEditorShopOption[]>(
    () => shopOptionsOf(this.catalog.locations(), this.catalogNames),
  );

  protected readonly blockChairs = computed(() =>
    this.gates.blockable(this.barberOptions()),
  );
  protected readonly hoursChairs = computed(() =>
    this.gates.hourable(this.barberOptions()),
  );

  protected readonly nowMinute = computed<MinuteOfDay>(
    () => this.store.shopNow()?.currentMinute ?? MIDNIGHT,
  );

  private barberNameOf(barberId: BarberId): string {
    const barber = this.team.findTeamBarber(barberId);
    return barber ? this.content.text(barber.name) : barberId;
  }

  protected barberAvatarOf(barberId: BarberId): string | null {
    return this.team.findTeamBarberVm(barberId)?.avatarSrc ?? null;
  }

  protected readonly companionNames = this.clientLookup.companionNames;

  private readonly rowContext = computed<DayRowContext>(() => ({
    nowUtcMs: this.nowUtcMs(),
    shopNow: this.store.shopNow(),
    zone: this.store.zone(),
    locale: this.content.locale(),
    lang: this.transloco.getActiveLang(),
    companionNames: this.companionNames(),
    avatarUrls:
      this.fields.isOn(AgendaField.Avatar) && this.gates.clientele()
        ? this.clientLookup.avatarUrls()
        : {},
    words: this.dayWords(),
    names: {
      ...this.catalogNames,
      barberName: (id) => this.barberNameOf(id),
      barberAvatarSrc: (id) => this.barberAvatarOf(id),
      toneOf: (id) => this.toneOf(id),
    },
  }));

  protected readonly fields = inject(AgendaFields);
  protected readonly agendaFieldIds = AGENDA_FIELDS;
  protected readonly fieldsOpen = signal(false);
  protected readonly timeScale = inject(GridTimeScale);
  protected readonly statusFilter = inject(ScheduleStatusFilter);
  protected readonly statusFilterOpen = signal(false);
  protected readonly calendarOpen = linkedSignal({
    source: this.principal,
    computation: () => false,
  });
  // A file capability lives only on this schedule and expires on a session change.
  protected readonly calendarSource = linkedSignal({
    source: this.principal,
    computation: (): CalendarSource | null => null,
  });
  protected readonly hoursOpen = signal(false);
  protected readonly queueOpen = signal(false);
  protected readonly health = bindDashboardHealth({
    store: this.store,
    shops: this.catalog.locations,
    context: this.rowContext,
    say: this.say,
    sheetRow: () => this.visitSheetId(),
    openVisit: (row) => this.openVisitSheet(row),
  });
  protected readonly dayHealth = this.health.warnings;
  private drawn<T extends DayRowVm>(rows: readonly T[]): readonly T[] {
    const kept = this.health.kept() ?? this.store.spotlight.visit();
    return ScheduleFilterSystem.shown(rows, this.statusFilter.hidden(), kept);
  }

  protected readonly lanes = computed(() => this.lanesFor(this.store.dayKey()));

  private lanesFor(day: LocalDate | null, lanes = this.store.workingLanes()) {
    const vmById = new Map(
      this.team.teamBarberVms().map((vm) => [vm.id, vm] as const),
    );
    const context = this.rowContext();
    return lanes.map((lane) => {
      const vm = vmById.get(lane.barberId);
      const chair = {
        barberId: lane.barberId,
        barberName: vm ? this.content.text(vm.name) : lane.barberId,
        barberAvatarSrc: vm?.avatarSrc ?? null,
        barberTone: this.toneOf(lane.barberId),
      };
      return laneVmOf(lane, chair, day, context, (rows) => this.drawn(rows));
    });
  }

  protected readonly homeOf = (id: BarberId) => this.shopOfChair(id);
  private shopOfChair(barberId: BarberId): LocationId | null {
    const barber = this.team.findTeamBarber(barberId);
    return LocationScopeSystem.homeOrFirst(
      barber ?? null,
      this.catalog.locations(),
    );
  }

  private presentOnly(keep?: DaySurface): void {
    if (keep !== DaySurface.Date) this.datePickerOpen.set(false);
    if (keep !== DaySurface.Picker) this.openPicker.set(null);
  }

  protected readonly undo = signal<{
    readonly message: string;
    readonly inverse: () => Promise<boolean>;
  } | null>(null);

  private offerUndo(row: DayRowVm, did: RowVerb, inverse: RowVerb): void {
    let write: (() => Promise<boolean>) | null = null;
    if (inverse === ArrivalVerb.Unarrived) {
      write = () => this.store.clearArrival(row.appointmentId);
    } else if (Tag.has(BookingStatus, inverse)) {
      const to = inverse;
      write = () =>
        this.store.transition(transitionOf(row.appointmentId, to, null, null));
    }
    if (write === null) return;
    const allowed = () =>
      did === BookingStatus.Cancelled
        ? this.visits.access.cancel(row.appointmentId)
        : this.visits.access.act(row, inverse);
    this.offerUndoOf(
      this.transloco.translate('staff.day.undo.' + ROW_VERB_WORD[did]),
      () => (allowed() ? write() : Promise.resolve(false)),
    );
  }

  private offerUndoOf(message: string, inverse: () => Promise<boolean>): void {
    this.undo.set({ message, inverse });
  }

  protected readonly notice = signal<string | null>(null);
  protected readonly noticeReference = signal<ClientOperationId | null>(null);

  protected readonly noticeReferenceLine = computed(() => {
    const id = this.noticeReference();
    if (this.undo() !== null || this.notice() === null || id === null)
      return null;
    const words = operationReferenceWords(id, (key, params) =>
      this.transloco.translate<string>(key, params),
    );
    return words === null ? null : { value: id, ...words };
  });

  protected setNotice(message: string | null): void {
    this.noticeReference.set(null);
    this.notice.set(message);
  }

  private refuse(
    error: PipelineError | null,
    fallbackKey = `errors.${BookingErrorCode.CallFailed}`,
  ): void {
    this.undo.set(null);
    this.notice.set(
      error ? this.describeError(error) : this.transloco.translate(fallbackKey),
    );
    this.noticeReference.set(error?.operationId ?? null);
  }

  protected async runUndo(): Promise<void> {
    const offer = this.undo();
    this.undo.set(null);
    if (offer) await offer.inverse();
  }

  protected readonly visits = createDashboardVisitWorkflow({
    store: this.store,
    resolved: this.health.resolved,
    transloco: this.transloco,
    catalog: this.catalog,
    content: this.content,
    clock: this.clock,
    gates: this.gates,
    dayWords: this.dayWords,
    chromeWords: this.chromeWords,
    lanes: this.lanes,
    lanesOn: (day) =>
      day === this.store.dayKey()
        ? this.lanes()
        : this.lanesFor(day, this.store.cellFor(day)?.lanes ?? []),
    rowContext: this.rowContext,
    nowMinute: this.nowMinute,
    scopeOptions: this.scopeOptions,
    barberOptions: this.barberOptions,
    blockChairs: this.blockChairs,
    catalogNames: this.catalogNames,
    barberNameOf: (id) => this.barberNameOf(id),
    toneOf: (id) => this.toneOf(id),
    shopOfChair: (id) => this.shopOfChair(id),
    presentOnly: () => this.presentOnly(),
    restoreFocusToRow: (key) => this.restoreFocusToRow(key),
    openBlockSheet: (barberId, range) =>
      this.blocks.openBlockSheet(barberId, range),
    setBlockDayAndProbe: (dayKey) => {
      this.blocks.blockEdit.update((edit) => edit && { ...edit, dayKey });
      this.blocks.onBlockDayChanged(dayKey);
    },
    clearVisitClientOptions: () => this.clientLookup.visitClientOptions.set([]),
    putDown: () => this.gridOps.putDown(),
    setNotice: (message) => this.setNotice(message),
    setNoticeRef: (id) => this.noticeReference.set(id),
    clearUndo: () => this.undo.set(null),
    refuse: (error, fallbackKey) => this.refuse(error, fallbackKey),
    offerUndo: (row, did, inverse) => this.offerUndo(row, did, inverse),
    offerUndoOf: (message, inverse) => this.offerUndoOf(message, inverse),
    describeError: (error) => this.describeError(error),
    act: (row, to) => this.act(row, to),
    getRowWaitMs: () => this.rowWaitMs,
    isVisitEditorDirty: () => Boolean(this.visitEditorRef()?.dirty()),
    isCreateEditorDirty: () => Boolean(this.createEditorRef()?.dirty()),
    gallery: {
      staff: inject(AccountStateService).account,
      customers: inject(CUSTOMER_PORTS, { optional: true }),
      edit: inject(SERVICE_GALLERY_EDIT_PORTS, { optional: true }),
      ids: inject(ID_PORTS),
    },
  });

  private eventsFor(
    lane: BarberDayLane,
    localDate: LocalDate,
    shopNow: ShopNow | null,
    attribute: boolean,
  ): readonly GridEvent[] {
    const context = this.rowContext();
    return gridLaneEvents(
      this.drawn(
        lane.appointments.map((a) => dayRowVm(a, lane.barberId, context)),
      ),
      this.statusFilter.blocksShown() ? lane.blocks : null,
      {
        barberId: lane.barberId,
        barberName: this.barberNameOf(lane.barberId),
        barberAvatarSrc: this.barberAvatarOf(lane.barberId),
        localDate,
        shopNow,
        attribute,
      },
      this.dayWords(),
      lane.breaks,
    );
  }

  protected readonly gridColumns = computed(() =>
    buildGridColumns({
      view: this.store.view(),
      dayKey: this.store.dayKey(),
      todayKey: this.store.todayKey(),
      shopNow: this.store.shopNow(),
      cells: this.store.dayCells(),
      visibleDays: this.store.visibleDays(),
      scope: this.store.scope(),
      locale: this.content.locale(),
      scopeOptions: this.scopeOptions(),
      barberNameOf: (id) => this.barberNameOf(id),
      eventsFor: (lane, localDate, shopNow, attribute) =>
        this.eventsFor(lane, localDate, shopNow, attribute),
    }),
  );

  private readonly gridOps = createDashboardGridOps({
    store: this.store,
    breakFlow: this.breakFlow,
    gates: this.gates,
    transloco: this.transloco,
    grid: this.grid,
    gridColumns: this.gridColumns,
    homeOf: this.homeOf,
    shopOfChair: (id) => this.shopOfChair(id),
    visitRowOf: (rowKey) =>
      this.visits.access.movable(rowKey)
        ? this.visits.visitRowOf(rowKey)
        : undefined,
    editorVmOf: (row) => this.visits.editorVmOfRow(row),
    openVisitSheet: (row) => this.visits.openVisitSheet(row),
    setNotice: (message) => this.setNotice(message),
    offerUndoOf: (message, inverse) => this.offerUndoOf(message, inverse),
    setSavingVisit: (id) => this.visits.savingVisitId.set(id),
    saveFromEditor: (appointmentId, commit, row, vm) =>
      this.visits.saveFromEditor(appointmentId, commit, row, vm),
  });

  private readonly blocks = createDashboardBlockSheet({
    store: this.store,
    breakFlow: this.breakFlow,
    gates: this.gates,
    dayWords: this.dayWords,
    lanes: this.lanes,
    scopeOptions: this.scopeOptions,
    blockChairs: this.blockChairs,
    createChair: () => this.visits.createChair(),
    toneOf: (id) => this.toneOf(id),
    homeOf: this.homeOf,
    shopOfChair: (id) => this.shopOfChair(id),
    presentOnly: () => this.presentOnly(),
    openDay: (dayKey) => this.openDay(dayKey),
    draftVisitOn: (range) => this.visits.draftVisitOn(range),
    runBreak: (edit) => this.gridOps.runBreak(edit),
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.visits.settleRowWatch();
      this.clientLookup.clearSearchTimer();
    });
    effect(() => this.visits.openFoundWhenDrawn());
    bindRouteInputs(this, this.store);
    this.title.setTitle('Schedule · Creativo');
  }

  // ── Grid, Agenda, and Page Computations ──────────────────────────────

  protected readonly visitServiceOptions = this.visits.visitServiceOptions;

  protected openVisit(rowId: string): void {
    const row = this.visits.visitRowOf(rowId);
    if (row) this.openVisitSheet(row);
  }

  protected readonly movableIds = computed(() =>
    movableIdsOf(this.gridColumns(), this.visits.access.movable),
  );
  protected readonly readOnlyIds = computed(() =>
    readOnlyIdsOf(this.gridColumns(), this.gates.edits),
  );
  protected readonly allDayShut = computed(() =>
    this.gates.allDayShut(this.barberOptions(), this.gridColumns()),
  );

  protected readonly droppedTime = this.gridOps.droppedTime;
  protected dropOnGrid(commit: GridCommit): void {
    this.gridOps.dropOnGrid(commit);
  }

  protected readonly zoneLabel = computed(() =>
    zoneLabelOf(this.nowUtcMs(), this.store.zone()),
  );
  protected readonly deviceZone = signal(
    new Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  protected readonly zoneCorner = computed(() =>
    this.deviceZone() === this.store.zone() ? '' : this.zoneLabel(),
  );
  protected readonly allDay = computed<Record<string, readonly AllDayEntry[]>>(
    () =>
      allDayEntriesOf({
        dayView: this.store.view() === StaffView.Day,
        cells: this.store.dayCells(),
        shownDay: this.store.dayKey(),
        nameOf: (barberId) => this.barberNameOf(barberId),
        avatarOf: (barberId) => this.barberAvatarOf(barberId),
        toneOf: (barberId) => this.toneOf(barberId),
        words: this.dayWords(),
      }),
  );
  protected explainZone(): void {
    this.zoneNoticeOpen.set(true);
  }
  protected readonly zoneNoticeOpen = signal(false);
  protected readonly nowColumnId = computed(() =>
    this.store.view() === StaffView.Day ? null : this.store.todayKey(),
  );

  protected readonly rosterExtent = computed<{
    readonly start: MinuteOfDay | null;
  }>(() => {
    let start: MinuteOfDay | null = null;
    for (const cell of this.store.dayCells()) {
      for (const lane of cell.lanes) {
        for (const window of lane.rostered) {
          if (start === null || window.startMinutes < start) {
            start = window.startMinutes;
          }
        }
      }
    }
    return { start };
  });

  protected readonly periodLabels = computed(() =>
    periodLabelsOf(this.store.visibleDays(), this.content.locale()),
  );
  protected readonly regionLabel = computed(() =>
    this.chromeWords().gridRegion(this.periodLabels().period),
  );

  protected readonly agenda = computed<readonly AgendaGroupVm[]>(() =>
    buildAgendaGroups({
      lanes: this.lanes(),
      dayKey: this.store.dayKey(),
      shopNow: this.store.shopNow(),
      nowUtcMs: this.nowUtcMs(),
      blocksShown: this.statusFilter.blocksShown(),
      freeTimeShown: this.statusFilter.freeTimeShown(),
      agendaFlags: this.fields.visible(),
      words: this.dayWords(),
      lang: this.transloco.getActiveLang(),
      locale: this.content.locale(),
    }),
  );

  protected readonly agendaNowIndex = computed<number | null>(() => {
    if (!this.store.isToday()) return null;
    const groups = this.agenda();
    if (groups.length === 0) return null;
    const at = groups.findIndex((group) => !group.past);
    return at === -1 ? groups.length : at;
  });

  private readonly nowAnchor = bindAgendaAnchor({
    host: this.host,
    injector: this.injector,
    destroyRef: this.destroyRef,
    day: this.store.dayKey,
    nowIndex: this.agendaNowIndex,
    standsDown: computed(() => this.store.spotlight.visit() !== null),
  });
  /** A notice's visit, spotlit (`page-spotlight.ts`). */
  protected readonly spotlight = bindPageSpotlight({
    host: this.host,
    injector: this.injector,
    store: this.store,
    isGrid: this.isGrid,
    anchor: this.nowAnchor,
  });

  protected readonly strip = inject(StaffWeekStrip);

  protected isNowAnchor(index: number): boolean {
    const at = this.agendaNowIndex();
    if (at === null) return false;
    const groups = this.agenda().length;
    return at === index || (at >= groups && index === groups - 1);
  }

  protected readonly analytics = inject(AnalyticsEntry);

  protected openFields(): void {
    this.presentOnly();
    this.fieldsOpen.set(true);
  }

  protected readonly daySummary = computed<string | null>(() => {
    if (this.store.scope() === null) return null;
    const lanes = this.lanes();
    if (lanes.length === 0) return null;
    const gaps: GapRowVm[] = [];
    for (const lane of lanes) {
      for (const entry of lane.entries) {
        if (entry.agendaRow === AgendaRow.Gap) gaps.push(entry);
      }
    }
    const freeMinutes = GridLayoutSystem.totalMinutes(gaps);
    if (freeMinutes === 0) return null;
    return daySummaryWords(freeMinutes, this.dayWords());
  });

  protected readonly dayTips = computed(() =>
    dayTipsLine(
      this.store.lanes(),
      this.transloco.getActiveLang(),
      this.dayWords(),
    ),
  );

  protected readonly resting = computed(() =>
    restingChairs(
      this.store.offToday(),
      this.team.liveBarberVms(),
      this.catalogNames,
      (id) => this.toneOf(id),
    ),
  );

  protected readonly faceWidth = computed(() => {
    const visible = this.fields.visible();
    if (!visible.avatar && !visible.barberAvatar) return '0px';
    return 'calc(var(--control-size-regular) + var(--sys-space-compact))';
  });

  protected whenLabel(entry: DayRowVm): string {
    return whenWords(
      entry,
      this.nowUtcMs(),
      this.transloco.getActiveLang(),
      this.dayWords(),
    );
  }

  protected statusWord(status: BookingStatus): string | null {
    return exceptionWord(status, this.dayWords());
  }

  protected readonly statusWords = bookingStatusWords;

  protected rowLabel(entry: DayRowVm): string {
    return rowName(entry, this.dayWords());
  }

  protected statusNote(entry: DayRowVm): string | null {
    return rowStateNote(entry, this.dayWords());
  }

  protected rowIcons(entry: DayRowVm): readonly UiIconName[] {
    return rowMarks(entry, this.fields.visible());
  }

  protected hasFoot(entry: DayRowVm): boolean {
    return footShown(entry, this.fields.visible());
  }

  protected onVisitRowClick(event: Event, row: DayRowVm): void {
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest('button, a, input, [role="button"]')
    ) {
      return;
    }
    this.openVisitSheet(row);
  }

  protected chairMinutesOf(
    seat: Seat,
    barberId: BarberId,
  ): DurationMinutes | null {
    return chairMinutesOf(seat, barberId, this.catalogNames);
  }

  protected async act(row: DayRowVm, to: RowVerb): Promise<void> {
    if (!this.visits.access.act(row, to)) return;
    if (to === ArrivalVerb.Arrived) {
      const done = await this.store.markArrived(row.appointmentId);
      const inverse = done
        ? AppointmentLifecycleSystem.inverseOf(ArrivalVerb.Arrived, true)
        : null;
      if (inverse !== null) this.offerUndo(row, ArrivalVerb.Arrived, inverse);
      else if (!done) this.refuse(this.store.errorFor(row.appointmentId));
      this.restoreFocusToRow(row.id);
      return;
    }
    if (to === ArrivalVerb.Unarrived) {
      if (!(await this.store.clearArrival(row.appointmentId))) {
        this.refuse(this.store.errorFor(row.appointmentId));
      }
      this.restoreFocusToRow(row.id);
      return;
    }
    if (to === BookingStatus.Cancelled) {
      this.visits.startCancelSheet(row);
      return;
    }
    if (
      to === BookingStatus.Confirmed ||
      to === BookingStatus.Completed ||
      to === BookingStatus.NoShow
    ) {
      const seatIds = AppointmentLifecycleSystem.transitionSeats(to, row);
      const move = (seatId: SeatId | null): Promise<boolean> =>
        this.store.transition(
          transitionOf(row.appointmentId, to, null, seatId),
        );
      let done = true;
      if (seatIds.length === 0) {
        done = await move(null);
      } else {
        for (const seatId of seatIds) {
          done =
            this.visits.access.act(row, to) && (await move(seatId)) && done;
        }
      }
      if (!done) this.refuse(this.store.errorFor(row.appointmentId));
      const inverse = done
        ? AppointmentLifecycleSystem.inverseOf(to, seatIds.length === 0)
        : null;
      if (inverse !== null) {
        this.offerUndo(row, to, inverse);
      } else if (to === BookingStatus.Confirmed) {
        this.undo.set(null);
      }
      this.restoreFocusToRow(row.id);
    }
  }

  // ── Visit Workflow Delegations ───────────────────────────────────────

  protected readonly visitSheetId = this.visits.sheetRow;
  protected readonly visitTrail = this.visits.visitTrail;
  protected hopToPeer(rowId: string): void {
    this.visits.hopToPeer(rowId);
  }
  protected backAlongTrail(): void {
    this.visits.backAlongTrail();
  }
  protected readonly visitSavedMark = this.visits.visitSavedMark;
  protected readonly visitFrameDay = this.visits.visitFrameDay;
  protected readonly createFrameDay = this.visits.createFrameDay;
  protected onVisitDayChanged(dayKey: LocalDate): void {
    this.visits.onVisitDayChanged(dayKey);
  }
  protected onVisitChairChanged(barberId: BarberId): void {
    this.visits.onVisitChairChanged(barberId);
  }
  protected onCreateChairChanged(barberId: BarberId): void {
    this.visits.onCreateChairChanged(barberId);
  }
  protected onCreateDayChanged(dayKey: LocalDate): void {
    this.visits.onCreateDayChanged(dayKey);
  }
  protected readonly visitSheetRow = this.visits.visitSheetRow;
  protected readonly visitEditorVm = this.visits.visitEditorVm;
  protected readonly openFoundVisit = this.visits.openFoundVisit;
  protected readonly openVisitSheet = this.visits.openVisitSheet;
  protected readonly discardPending = this.visits.discardPending;
  protected readonly dismissVisitSheet = this.visits.dismissVisitSheet;
  protected readonly dismissCreateSheet = this.visits.dismissCreateSheet;
  protected readonly confirmDiscard = this.visits.confirmDiscard;
  protected readonly discardActions = this.visits.discardActions;
  protected readonly onDiscardPick = this.visits.onDiscardPick;
  protected readonly zoneActions = computed<readonly UiAlertAction[]>(() =>
    zoneActionsOf(this.chromeWords()),
  );
  protected readonly closeVisitSheet = this.visits.closeVisitSheet;
  protected readonly visitCodeResult = this.visits.visitCodeResult;
  protected readonly resolveCodeFromEditor = this.visits.resolveCodeFromEditor;
  protected readonly actFromSheet = this.visits.actFromSheet;
  protected readonly actFromEditor = this.visits.actFromEditor;
  protected readonly commandsFor = this.visits.commandsFor;
  protected readonly saveFromEditor = this.visits.saveFromEditor;
  protected readonly rowFor = this.visits.rowFor;
  protected readonly visitReseedMark = this.visits.visitReseedMark;
  protected readonly rowWatched = effect(() => {
    const watch = this.visits.rowWatch();
    if (watch === null) return;
    const row = watch.find();
    if (watch.done(row)) untracked(() => watch.settle());
  });
  protected readonly visitLibraryImages = computed<
    readonly VisitEditorLibraryImage[]
  >(() => buildVisitLibraryImages(this.catalog, this.content));
  protected readonly adoptPhotoFromEditor = this.visits.adoptPhotoFromEditor;
  protected readonly attachPhotoFromEditor = this.visits.attachPhotoFromEditor;
  protected readonly removePhotoFromEditor = this.visits.removePhotoFromEditor;
  protected readonly addPhotoToGallery = this.visits.addPhotoToGallery;
  protected readonly commitFromEditor = this.visits.commitFromEditor;
  protected readonly cancelId = this.visits.cancelId;
  protected dismissCancel(): void {
    this.visits.dismissCancel();
  }
  protected readonly cancelSeatIds = this.visits.cancelSeatIds;
  protected readonly cancelReasonCode = this.visits.cancelReasonCode;
  protected readonly cancelNote = this.visits.cancelNote;
  protected readonly canAddCancelNote = this.visits.canAddCancelNote;
  protected readonly reasonCodes = SeatOutcome.OFFERED_REASONS;
  protected readonly reasonWords = cancellationReasonWords;
  protected readonly Reason = CancellationReason;
  protected toggleReason(code: CancellationReason): void {
    this.visits.toggleReason(code);
  }
  protected confirmCancel(): Promise<void> {
    return this.visits.confirmCancel();
  }

  // ── Create Visit & Client Lookup Delegations ─────────────────────────

  protected readonly createVisit = this.visits.createVisit;
  protected readonly createMenu = this.visits.createMenu;
  protected readonly createVm = this.visits.createVm;
  protected readonly openCreate = this.visits.openCreate;
  protected readonly gapMenu = this.visits.gapMenu;
  protected readonly pendingSlot = this.visits.pendingSlot;
  protected readonly slotTime = slotTimeLabel;
  protected readonly pickSlot = this.visits.pickSlot;
  protected readonly closeCreateSheet = this.visits.closeCreateSheet;
  protected readonly rebookFromEditor = this.visits.rebookFromEditor;
  protected readonly seriesTarget = signal<RepeatTarget | null>(null);
  protected readonly repeatRequest = this.visits.repeatRequest;
  protected readonly createFromEditor = this.visits.createFromEditor;

  protected openHours(calendar = false): void {
    this.createMenu.set(false);
    // Let the menu return focus and paint before mounting the modal.
    afterNextRender(
      () => {
        requestAnimationFrame(() => {
          if (this.destroyRef.destroyed || this.createMenu()) return;
          (calendar ? this.calendarOpen : this.hoursOpen).set(true);
        });
      },
      { injector: this.injector },
    );
  }

  protected readonly visitClientOptions = this.clientLookup.visitClientOptions;
  protected readonly visitClientSections =
    this.clientLookup.visitClientSections;
  protected readonly lookUpCompanions = effect(() => {
    const lanes = [
      ...this.store.lanes(),
      ...this.store.dayCells().flatMap((cell) => cell.lanes),
    ];
    untracked(() => this.clientLookup.resolveCompanionsForLanes(lanes));
  });
  protected readonly visitClientOptionsWithFaces =
    this.clientLookup.visitClientOptionsWithFaces;
  protected readonly visitClientSectionsWithFaces =
    this.clientLookup.visitClientSectionsWithFaces;
  protected browseClients(): Promise<void> {
    return this.clientLookup.browseClients();
  }
  protected readonly visitClientBook = this.clientLookup.visitClientBook;
  protected readonly visitClientBookWithFaces =
    this.clientLookup.visitClientBookWithFaces;
  protected readonly visitClientSearching =
    this.clientLookup.visitClientSearching;
  protected readonly shopCallingCode = this.clientLookup.shopCallingCode;
  protected searchClients(query: string): void {
    this.clientLookup.searchClients(query);
  }

  // ── Block Sheet Delegations ──────────────────────────────────────────

  protected readonly blockEdit = this.blocks.blockEdit;
  protected readonly blockLaneId = this.blocks.blockLaneId;
  protected readonly blockLiftArmed = this.blocks.blockLiftArmed;
  protected readonly blockEditorVm = this.blocks.blockEditorVm;
  protected onBlockDayChanged(dayKey: LocalDate): void {
    this.blocks.onBlockDayChanged(dayKey);
  }
  protected openBlockSheet(
    barberId: BarberId,
    range?: {
      readonly startMinute: TrackMinute;
      readonly endMinute: TrackMinute;
    },
  ): void {
    this.blocks.openBlockSheet(barberId, range);
  }
  protected blockInsteadFromEditor(vm: VisitEditorVm): Promise<void> {
    return this.visits.blockInsteadFromEditor(vm);
  }
  protected convertBlockFromEditor(range: BlockEditorRange): Promise<void> {
    return this.blocks.convertBlockFromEditor(range);
  }
  protected openRestDay(
    barberId: BarberId,
    dayKey: LocalDate | null = this.store.dayKey(),
  ): void {
    this.blocks.openRestDay(barberId, dayKey);
  }
  protected openAllDayEntry(pick: {
    readonly columnId: string;
    readonly key: string;
  }): void {
    this.blocks.openAllDayEntry(pick);
  }
  protected openAllDay(columnId: string): void {
    this.blocks.openAllDay(columnId);
  }
  protected openBlock(blockId: string): void {
    this.blocks.openBlock(blockId);
  }
  protected closeBlockSheet(): void {
    this.blocks.closeBlockSheet();
  }
  protected commitBlock(commit: BlockEditorCommit): Promise<void> {
    return this.blocks.commitBlock(commit);
  }
  protected liftFromEditor(): Promise<void> {
    return this.blocks.liftFromEditor();
  }

  // ── Remaining Toolbar & Error Helpers ────────────────────────────────

  protected toggleDatePicker(): void {
    this.setDatePicker(!this.datePickerOpen());
  }

  protected setDatePicker(open: boolean): void {
    this.presentOnly(open ? DaySurface.Date : undefined);
    this.datePickerOpen.set(open);
  }

  protected readonly viewChoices = computed<readonly UiChoiceOption[]>(() =>
    viewChoicesOf(this.views, this.chromeWords()),
  );

  protected pickView(id: string): void {
    const view = this.views.find((option) => option.id === id);
    if (!view || view.id === this.store.view()) return;
    runViewTransition(() => this.store.setView(view.id), this.injector);
  }

  protected readonly viewSegments = computed<readonly UiSegment[]>(() =>
    viewSegmentsOf(this.views, this.chromeWords()),
  );

  protected openDay(dayKey: LocalDate): void {
    runViewTransition(() => {
      this.store.goToDay(dayKey);
      this.store.setView(StaffView.Day);
    }, this.injector);
  }

  protected readonly nowAway = signal(false);

  protected backToNow(): void {
    if (this.store.isToday() && this.isGrid()) {
      this.grid()?.scrollToNow('smooth');
    } else {
      this.store.jumpToToday();
    }
    const today = this.store.todayKey();
    if (today !== null) this.strip.park(LocalDate.startOfWeek(today));
    this.grid()?.focusFrame();
  }

  /** The filter sheet's barber rows: everyone, then each chair. */
  protected readonly scopeChoices = computed(() =>
    scopeChoicesOf(this.scopeOptions(), this.chromeWords()),
  );

  protected pickBarbers(ids: readonly string[]): void {
    this.store.setSelectedBarbers(ids.map((id) => BarberId.of(id)));
  }
  protected resetAllFilters(): void {
    this.store.setSelectedBarbers([]);
    this.statusFilter.showAll();
  }

  private copyOf(key: string): string | null {
    const table =
      this.copyTable() ??
      this.transloco.getTranslation(this.transloco.getActiveLang());
    const raw = (table as Record<string, unknown> | undefined)?.[key];
    return typeof raw === 'string' ? raw : null;
  }

  protected togglePicker(which: DayPicker): void {
    const opening = this.openPicker() !== which;
    this.presentOnly(opening ? DaySurface.Picker : undefined);
    this.openPicker.set(opening ? which : null);
  }

  protected rowError(appointmentId: AppointmentId): string | null {
    const error = this.store.errorFor(appointmentId);
    return error ? this.describeError(error) : null;
  }

  protected readonly cancelError = computed(() => {
    const id = this.cancelId();
    return id === null ? null : this.rowError(id);
  });

  private describeError(error: PipelineError): string {
    return refusalSentence(error, this.say, (code, params) =>
      translateCodedError(this.transloco, { ...params, errorCode: code }),
    );
  }
}
