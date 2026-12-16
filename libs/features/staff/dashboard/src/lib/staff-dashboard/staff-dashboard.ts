import { runViewTransition } from '../shared/view-transition';
import { pinnedChromeHeight } from './pinned-chrome';
import { contentWidthOf, isRegularBar } from './regular-bar';
import { ROW_WAIT_MS } from './staff-day-save';
import { StaffWeekStrip } from './week-strip';
import { bindRouteInputs } from './route-inputs';
import { AnalyticsEntry } from './analytics-entry';
import { StaffHome } from '../staff-home/staff-home';
import { AccountMenuComponent } from '@creativo/features/shared/shell/account-menu';
import { transitionOf } from './transition-of';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { type ServiceCategory } from '@core/entities';
import {
  type AppointmentId,
  type AppointmentPhotoId,
  BarberId,
  BookingStatus,
  type ClientOperationId,
  DurationMinutes,
  LocalDate,
  type LocationId,
  MinuteOfDay,
  type Result,
  SeatId,
  Tag,
  TrackMinute,
  type UserId,
} from '@core/primitives';
import { BookingErrorCode, PipelineError } from '@core/errors';
import {
  BookingCall,
  CancellationReason,
  Principal,
  type Role,
  Roles,
  Seat,
  SeatOutcome,
  type ShopNow,
} from '@core/components';
import {
  AppointmentLifecycleSystem,
  BarberToneSystem,
  GridLayoutSystem,
  LocationScopeSystem,
  ScheduleFilterSystem,
} from '@core/systems';
import {
  AUTH_DEPLOYMENT_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  CUSTOMER_SEARCH_PORTS,
  PROFILE_PORTS,
  USER_SEARCH_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { AGENDA_FIELDS, AgendaField, AgendaFields } from '../agenda-fields';
import {
  StaffVisitEditor,
  type VisitEditorBarberOption,
  type VisitEditorCommit,
  type VisitEditorLibraryImage,
  type VisitEditorShopOption,
  type VisitEditorVm,
} from '../visit-editor/staff-visit-editor';
import {
  CatalogContentService,
  TeamCatalogService,
  CatalogWording,
} from '@creativo/features/shared/catalog';
import { StaffEventHead } from '@creativo/features/shared/visits';
import {
  bookingStatusWords,
  cancellationReasonWords,
  operationReferenceWords,
  translateCodedError,
} from '@creativo/infrastructure/i18n';
import { UiButton } from '@creativo/ui/button';
import {
  UiChoiceMenu,
  type UiChoiceOption,
  UiSegmentedControl,
  type UiSegment,
  UiAvatar,
  UiChip,
  UiDatePill,
  UiModalSheet,
  UiSheetLeading,
  UiSwitch,
  UiTextField,
} from '@creativo/ui/controls';
import { UiIcon, type UiIconName, UiLabel } from '@creativo/ui/icons';
import {
  UiFlow,
  UiScrollRow,
  UiSpacer,
  UiStack,
  UiToolbar,
  UiToolbarItemGroup,
} from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiInteractiveDirective,
  UiPaddingDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
  UiWeightDirective,
} from '@creativo/ui/modifiers';
import {
  UiListGroup,
  UiListRow,
  UiMenu,
  UiAlert,
  type UiAlertAction,
  UiMenuItem,
  UiMenuTrigger,
  UiNotice,
  UiPageActionBar,
  UiSheetActionBar,
  UiSheetHeadline,
  UiToast,
} from '@creativo/ui/patterns';
import {
  STAFF_DAY_PROVIDERS,
  StaffDayStore,
  type BarberDayLane,
  StaffView,
} from '../staff-day.store';
import {
  dayHealthRowsOf,
  dayHealthWordsOf,
} from '../day-health/day-health.presenter';
import type {
  DayHealthChair,
  DayHealthRowVm,
} from '../day-health/day-health.vm';
import {
  type AllDayEntry,
  type GridCommit,
  type GridEvent,
  type GridSlotPick,
  StaffTimeGrid,
} from '../time-grid/staff-time-grid';
import {
  type CreateFrom,
  movableIdsOf,
  readOnlyIdsOf,
  slotTimeLabel,
} from './create-from';
import { ScheduleAccess } from './schedule-access';
import { BreakFlow } from './break-flow';
import { StaffHoursSheet } from '../staff-hours-sheet/staff-hours-sheet';
import { laneVmOf } from './lane-vm';
import { GridTimeScale } from '../grid-time-scale';
import { StaffTimeScaleSheet } from '../staff-time-scale-sheet/staff-time-scale-sheet';
import {
  type BlockEditorCommit,
  type BlockEditorRange,
  StaffBlockEditor,
} from '../block-editor/staff-block-editor';
import type { ClientCardCatalog } from '@creativo/features/staff/client-card';
import { ArrivalVerb, ROW_VERB_WORD, type RowVerb } from '../row-verb';
import {
  AgendaRow,
  SCOPE_ALL,
  type AgendaGroupVm,
  type DayRowVm,
  type GapRowVm,
  type LaneVm,
  type StaffTranslate,
} from './staff-day.vm';
import { refusalSentence } from './staff-day-error.words';
import { StaffBlockFailurePipe } from './staff-block-failure.pipe';
import {
  scopeChoicesOf,
  scopeFaceOf,
  shopOptionsOf,
  staffChromeWordsOf,
  type StaffCatalogNames,
  viewChoicesOf,
  viewSegmentsOf,
  zoneActionsOf,
  zoneLabelOf,
} from './staff-day-chrome.presenter';
import {
  type AgendaFlags,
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
import { periodLabelOf } from './staff-day-chrome.presenter';
import { StaffSearchSheet } from '../staff-search-sheet/staff-search-sheet';
import { StaffStatusFilterSheet } from '../staff-status-filter-sheet/staff-status-filter-sheet';
import { ScheduleStatusFilter } from '../schedule-status-filter';
import { createDashboardClientLookup } from './dashboard-client-lookup';
import { createDashboardBlockSheet } from './dashboard-block-sheet';
import {
  buildAgendaGroups,
  buildClientCardCatalog,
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

/**
 * Which toolbar menu is open (the field `openPicker`) — the view picker is
 * the one since the chair moved into the filter sheet (2026-12-14).
 * Internal: compared here and in the template, printed nowhere.
 */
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

/** A beat of air between the pinned chrome (bar, band) and the marker. */
const CLEARANCE = 12;
/** How many frames the anchor may spend chasing a still-settling layout. */
const ANCHOR_FRAMES = 24;
/** Close enough, in px — sub-pixel layout must not keep the loop alive. */
const ANCHOR_TOLERANCE = 2;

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
    AccountMenuComponent,
    NgTemplateOutlet,
    StaffHome,
    StaffBlockFailurePipe,
    UiAlert,
    UiChoiceMenu,
    UiSegmentedControl,
    StaffSearchSheet,
    StaffStatusFilterSheet,
    StaffTimeGrid,
    StaffTimeScaleSheet,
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
    UiPageActionBar,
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
  },
})
export class StaffDashboard {
  protected readonly AgendaRow = AgendaRow;
  protected readonly CreateIntent = CreateIntent;
  protected readonly StaffView = StaffView;
  protected readonly DayPicker = DayPicker;
  protected readonly SCOPE_ALL = SCOPE_ALL;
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
  private readonly anchoredDay = signal<LocalDate | null>(null);

  protected readonly toolbarBox = afterNextRender(
    () => this.watchToolbar(ANCHOR_FRAMES),
    { injector: this.injector },
  );

  /**
   * The top bar is at least 600px wide (37.5rem, the width the view
   * segments and the search join it at, `staff-dashboard.chrome.css`): a
   * regular width, where the chart button shows its title beside its glyph
   * (≙ `.labelStyle(.titleAndIcon)` under `horizontalSizeClass == .regular`).
   * Read off the bar's content box, as its container query is
   * (`regular-bar.ts`).
   */
  protected readonly toolbarRegular = signal(false);

  private watchToolbar(framesLeft: number): void {
    if (framesLeft <= 0 || this.destroyRef.destroyed) return;
    const bar =
      this.host.nativeElement.querySelector<HTMLElement>('.staff-toolbar');
    const page =
      this.host.nativeElement.querySelector<HTMLElement>('.staff-day');
    if (bar === null || page === null) {
      requestAnimationFrame(() => this.watchToolbar(framesLeft - 1));
      return;
    }
    const publish = () =>
      page.style.setProperty(
        '--staff-toolbar-real',
        `${Math.round(bar.getBoundingClientRect().height)}px`,
      );
    publish();
    // The first answer NOW, in the render hook, so a wide bar's first paint
    // has the chart's title: set from the observer's first callback it drew
    // a frame late, and the widening capsule shifted the cluster.
    this.toolbarRegular.set(isRegularBar(bar, contentWidthOf(bar)));
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver((entries) => {
      publish();
      const width = entries.at(-1)?.contentRect.width ?? 0;
      this.toolbarRegular.set(isRegularBar(bar, width));
    });
    observer.observe(bar);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  protected readonly anchorToNow = effect(() => {
    const day = this.store.dayKey();
    if (this.agendaNowIndex() === null) return;
    if (untracked(() => this.anchoredDay()) === day) return;
    this.anchoredDay.set(day);
    afterNextRender(() => this.settleOnNow(ANCHOR_FRAMES), {
      injector: this.injector,
    });
  });

  private settleOnNow(framesLeft: number): void {
    if (framesLeft <= 0 || this.destroyRef.destroyed) return;
    const marker =
      this.host.nativeElement.querySelector<HTMLElement>('[data-now-anchor]');
    if (!marker) {
      requestAnimationFrame(() => this.settleOnNow(framesLeft - 1));
      return;
    }
    // Under the bar AND the all-day band pinned under it (pinned-chrome.ts).
    const offset = pinnedChromeHeight(this.host.nativeElement) + CLEARANCE;
    const current = marker.getBoundingClientRect().top;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const settled =
      Math.abs(current - offset) < ANCHOR_TOLERANCE ||
      (max > 0 && window.scrollY >= max - 1 && current < window.innerHeight);
    if (settled) return;
    window.scrollTo({
      top: Math.max(0, current + window.scrollY - offset),
      behavior: 'instant',
    });
    requestAnimationFrame(() => this.settleOnNow(framesLeft - 1));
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

  protected readonly mayReprice = computed(() => {
    const principal = this.principal();
    if (principal === undefined) return false;
    return Principal.hasAnyRole(principal, Roles.MONEY);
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
    buildClientCardCatalog({
      catalog: this.catalog,
      team: this.team,
      content: this.content,
      categories: this.serviceCategories() as
        | { readonly ok: true; readonly value: readonly ServiceCategory[] }
        | { readonly ok: false }
        | null,
      locationCount: this.locationCount(),
    }),
  );

  protected readonly store = inject(StaffDayStore);
  protected readonly breakFlow = inject(BreakFlow);
  protected readonly gates = inject(ScheduleAccess);

  readonly day = input<string | null>(null);
  readonly view = input<string | null>(null);
  readonly barber = input<string | null>(null);
  readonly free = input<string | null>(null);
  readonly searchBarber = input<string | null>(null);
  readonly searchFrom = input<string | null>(null);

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
    if (dayKey !== this.store.todayKey()) return;
    this.anchoredDay.set(null);
    afterNextRender(() => this.settleOnNow(ANCHOR_FRAMES), {
      injector: this.injector,
    });
  }

  protected readonly views = [
    { id: StaffView.Agenda, icon: 'calendar.viewAgenda' },
    { id: StaffView.Day, icon: 'calendar.viewDay' },
    { id: StaffView.ThreeDay, icon: 'calendar.viewThreeDay' },
    { id: StaffView.Week, icon: 'calendar.viewWeek' },
  ] as const satisfies readonly {
    readonly id: StaffView;
    readonly icon: UiIconName;
  }[];

  protected readonly currentViewIcon = computed(
    () =>
      this.views.find((entry) => entry.id === this.store.view())?.icon ??
      'calendar.viewAgenda',
  );

  protected readonly openPicker = signal<DayPicker | null>(null);

  protected readonly scopeLabel = computed(() => {
    const scope = this.store.scope();
    if (scope === null) return this.chromeWords().scopeAll;
    return this.barberNameOf(scope);
  });

  protected readonly scopeAvatar = computed(() =>
    scopeFaceOf(this.store.scope(), this.clientCardCatalog()),
  );

  protected readonly isGrid = computed(
    () => this.store.view() !== StaffView.Agenda,
  );

  protected readonly barberTones = computed<ReadonlyMap<string, number>>(() => {
    const ids = this.team.teamBarberVms().map((vm) => vm.id);
    const tones = BarberToneSystem.assignBarberTones(ids);
    return new Map<string, number>(
      ids.map((id, index) => [id, tones.at(index) ?? 0]),
    );
  });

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

  private barberAvatarOf(barberId: BarberId): string | null {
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
  private agendaFlags(): AgendaFlags {
    return Object.fromEntries(
      AGENDA_FIELDS.map((id) => [id, this.fields.isOn(id)]),
    ) as AgendaFlags;
  }
  protected readonly fieldsOpen = signal(false);
  protected readonly timeScale = inject(GridTimeScale);
  protected readonly statusFilter = inject(ScheduleStatusFilter);
  protected readonly statusFilterOpen = signal(false);
  protected readonly hoursOpen = signal(false);
  private drawn<T extends DayRowVm>(rows: readonly T[]): readonly T[] {
    return ScheduleFilterSystem.shown(rows, this.statusFilter.hidden());
  }

  protected readonly lanes = computed<readonly LaneVm[]>(() => {
    const vmById = new Map(
      this.team.teamBarberVms().map((vm) => [vm.id, vm] as const),
    );
    const context = this.rowContext();
    const localDate = this.store.dayKey();

    return this.store.workingLanes().map((lane) => {
      const vm = vmById.get(lane.barberId);
      const chair = {
        barberId: lane.barberId,
        barberName: vm ? this.content.text(vm.name) : lane.barberId,
        barberAvatarSrc: vm?.avatarSrc ?? null,
        barberTone: this.toneOf(lane.barberId),
      };
      return laneVmOf(lane, chair, localDate, context, (rows) =>
        this.drawn(rows),
      );
    });
  });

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
    this.offerUndoOf(
      this.transloco.translate('staff.day.undo.' + ROW_VERB_WORD[did]),
      write,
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

  private readonly visits = createDashboardVisitWorkflow({
    store: this.store,
    transloco: this.transloco,
    catalog: this.catalog,
    content: this.content,
    clock: this.clock,
    gates: this.gates,
    dayWords: this.dayWords,
    chromeWords: this.chromeWords,
    lanes: this.lanes,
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
    visitRowOf: (rowKey) => this.visits.visitRowOf(rowKey),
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
    movableIdsOf(this.gridColumns(), this.gates.edits),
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

  protected readonly periodLabel = computed(() =>
    periodLabelOf(this.store.visibleDays(), this.content.locale()),
  );
  protected readonly regionLabel = computed(() =>
    this.chromeWords().gridRegion(this.periodLabel()),
  );

  protected readonly agenda = computed<readonly AgendaGroupVm[]>(() =>
    buildAgendaGroups({
      lanes: this.lanes(),
      dayKey: this.store.dayKey(),
      shopNow: this.store.shopNow(),
      nowUtcMs: this.nowUtcMs(),
      blocksShown: this.statusFilter.blocksShown(),
      freeTimeShown: this.statusFilter.freeTimeShown(),
      agendaFlags: this.agendaFlags(),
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

  protected readonly dayHealth = computed<readonly DayHealthRowVm[]>(() => {
    const lang = this.content.locale();
    const lanes = this.store.lanes();
    const chairs = new Map<BarberId, DayHealthChair>();
    for (const lane of lanes) {
      chairs.set(lane.barberId, {
        name: this.barberNameOf(lane.barberId),
        tone: this.toneOf(lane.barberId),
      });
    }
    return dayHealthRowsOf({
      lanes,
      chairs,
      words: dayHealthWordsOf(
        (key, params) => this.transloco.translate<string>(key, params),
        lang,
      ),
    });
  });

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
    return rowMarks(entry, this.agendaFlags());
  }

  protected hasFoot(entry: DayRowVm): boolean {
    return footShown(entry, this.agendaFlags());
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
          done = (await move(seatId)) && done;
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
  protected openFoundVisit(id: AppointmentId): void {
    this.visits.openFoundVisit(id);
  }
  protected openVisitSheet(row: DayRowVm): void {
    this.visits.openVisitSheet(row);
  }
  protected readonly discardPending = this.visits.discardPending;
  protected dismissVisitSheet(): void {
    this.visits.dismissVisitSheet();
  }
  protected dismissCreateSheet(): void {
    this.visits.dismissCreateSheet();
  }
  protected confirmDiscard(): void {
    this.visits.confirmDiscard();
  }
  protected readonly discardActions = this.visits.discardActions;
  protected onDiscardPick(id: string): void {
    this.visits.onDiscardPick(id);
  }
  protected readonly zoneActions = computed<readonly UiAlertAction[]>(() =>
    zoneActionsOf(this.chromeWords()),
  );
  protected closeVisitSheet(): void {
    this.visits.closeVisitSheet();
  }
  protected readonly visitCodeResult = this.visits.visitCodeResult;
  protected resolveCodeFromEditor(code: string): Promise<void> {
    return this.visits.resolveCodeFromEditor(code);
  }
  protected actFromSheet(row: DayRowVm, to: RowVerb): Promise<void> {
    return this.visits.actFromSheet(row, to);
  }
  protected actFromEditor(
    appointmentId: AppointmentId | null,
    verb: RowVerb,
  ): Promise<void> {
    return this.visits.actFromEditor(appointmentId, verb);
  }
  protected commandsFor(
    commit: VisitEditorCommit,
    row: DayRowVm | null,
  ): Result<readonly BookingCall.EditCommand[], PipelineError> {
    return this.visits.commandsFor(commit, row);
  }
  protected saveFromEditor(
    appointmentId: AppointmentId,
    commit: VisitEditorCommit,
    row: DayRowVm | null,
    vm?: VisitEditorVm | null,
  ): Promise<boolean> {
    return this.visits.saveFromEditor(appointmentId, commit, row, vm);
  }
  protected rowFor(
    rowId: string,
    seatIds: readonly SeatId[] = [],
  ): DayRowVm | null {
    return this.visits.rowFor(rowId, seatIds);
  }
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
  protected adoptPhotoFromEditor(
    vm: VisitEditorVm,
    image: VisitEditorLibraryImage,
  ): Promise<void> {
    return this.visits.adoptPhotoFromEditor(vm, image);
  }
  protected attachPhotoFromEditor(
    vm: VisitEditorVm,
    file: File,
  ): Promise<void> {
    return this.visits.attachPhotoFromEditor(vm, file);
  }
  protected removePhotoFromEditor(photoId: AppointmentPhotoId): Promise<void> {
    return this.visits.removePhotoFromEditor(photoId);
  }
  protected commitFromEditor(
    appointmentId: AppointmentId | null,
    commit: VisitEditorCommit,
  ): Promise<void> {
    return this.visits.commitFromEditor(appointmentId, commit);
  }

  protected readonly cancelId = this.visits.cancelId;
  protected dismissCancel(): void {
    this.visits.dismissCancel();
  }
  protected readonly cancelSeatIds = this.visits.cancelSeatIds;
  protected readonly cancelReasonCode = this.visits.cancelReasonCode;
  protected readonly cancelNote = this.visits.cancelNote;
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
  protected openCreate(createIntent: CreateIntent, from?: CreateFrom): void {
    this.visits.openCreate(createIntent, from);
  }
  protected readonly gapMenu = this.visits.gapMenu;
  protected readonly pendingSlot = this.visits.pendingSlot;
  protected readonly slotTime = slotTimeLabel;
  protected pickSlot(pick: GridSlotPick): void {
    this.visits.pickSlot(pick);
  }
  protected closeCreateSheet(): void {
    this.visits.closeCreateSheet();
  }
  protected rebookFromEditor(vm: VisitEditorVm): void {
    this.visits.rebookFromEditor(vm);
  }
  protected createFromEditor(commit: VisitEditorCommit): Promise<void> {
    return this.visits.createFromEditor(commit);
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

  protected pickScope(id: string): void {
    this.store.setScope(id === SCOPE_ALL ? null : BarberId.of(id));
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
