import {
  type FrameInterval,
  readableShiftOf,
  shiftOf,
  withFrame,
} from './frame-draft';
import { commitOf, draftCommitLegsOf, seedDraft, spanOf } from './visit-seed';
import { NgTemplateOutlet } from '@angular/common';
import type { RowVerb } from '../row-verb';
import { clientQueryShapeWords } from '../tag-words';
import {
  type AppointmentId,
  type AppointmentPhotoId,
  type BarberId,
  DraftPersonKey,
  type DurationMinutes,
  EndMinute,
  LocalDate,
  MinuteCount,
  type MinuteDelta,
  MinuteOfDay,
  type PriceCents,
  SeatId,
  Tag,
  TrackMinute,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { BookingLifecycle } from '@creativo/domains/booking/components';
import { FlagName } from '@creativo/domains/contracts/components';
import {
  GridEvent as GridEventTag,
  PlacementVerdict,
} from '@creativo/domains/scheduling/components';
import { PhotoOrigin } from '@creativo/domains/catalog/components';
import type { VisitSides } from '@creativo/domains/customers/components';
import { WallTime } from '@creativo/domains/foundation/components';
import {
  AppointmentEditSystem,
  AppointmentLifecycleSystem,
  BillingSystem,
  StaffEditPlanSystem,
} from '@creativo/domains/booking/systems';
import {
  GridLayoutSystem,
  VisitDraftSystem,
} from '@creativo/domains/scheduling/systems';
import {
  VisitListSystem,
  VisitSidesSystem,
} from '@creativo/domains/customers/records';
import { VisitStorySystem } from '@creativo/domains/customers/systems';
import {
  clientLineOf,
  clockLabel,
  dayRelatives,
  editorPageTitleOf,
  frameSummaryOf,
  frameVerdictVm,
  legRowsVm,
  peerLine,
  removeActionName,
  removeClientName,
  resolutionHeadOf,
  sheetTitleOf,
  timingOptions,
  chairOptionsOf,
  leftOffNoticeOf,
  visitEditorWordsOf,
  visitExitsVm,
  callName,
} from './visit-editor.presenter';
import { canTakeFocus } from './editor-tables';
import {
  DiscountCodeState,
  DiscountKind,
  type EditorBarberRow,
  type EditorChairOption,
  EditorPage,
  editorPageWords,
  type FrameVerdictSlice,
  type LegRowVm,
  PhotoDoor,
  placementVerdictWords,
  ShopView,
  TimingMode,
  type VisitEditorWords,
  type VisitExit,
  VisitExitId,
  type VisitWording,
} from './visit-editor.vm';
import {
  AUTH_DEPLOYMENT_PORTS,
  DEPOSIT_REHEARSAL,
  CLOCK_PORTS,
  FLAGS_PORTS,
} from '@creativo/infrastructure/ports';
import {
  ServiceCoverGridComponent,
  ShowcaseGalleryComponent,
} from '@creativo/features/catalog-browser';
import { ThemeService } from '@creativo/features/shell';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  ClientAchievementsPage,
  AchievementCategoryPage,
  AchievementDetailPage,
  ClientCard,
  type ClientCardCatalog,
  ClientCardStore,
  type ClientCardViewer,
  ClientHistoryPage,
  ClientLedgerPage,
  ClientLoyaltyPage,
  ClientRecordsPage,
} from '@creativo/features/customer-record';
import { UiBadge, UiProgressView } from '@creativo/ui/status';
import {
  UiButton,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
  UiSwipeAction,
  UiSwipeActions,
} from '@creativo/ui/menus-and-actions';
import {
  UiAmountField,
  UiChoiceLeading,
  UiChoiceMenu,
  UiChoiceTiles,
  UiCodeField,
  UiPhoneField,
  UiSegmentedControl,
  UiSlider,
  UiTextField,
  UiTimeField,
  UiUnitField,
  UiChip,
  UiDatePill,
} from '@creativo/ui/selection-and-input';
import {
  UiAsyncImage,
  UiAvatar,
  UiAvatarGroup,
  UiMap,
} from '@creativo/ui/content';
import { UiSearchField } from '@creativo/ui/navigation-and-search';
import {
  UiIcon,
  UiMaterialDirective,
  UiForegroundStyleDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
  UiWeightDirective,
  UiButtonStyleDirective,
  UiHeaderProminenceDirective,
  UiTintDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiFlow,
  UiSpacer,
  UiStack,
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
  SHEET_STAGED,
  climbStages,
} from '@creativo/ui/layout-and-organization';
import { catalogNoteWords, catalogTagWords } from '../shared/catalog-tag.words';
import { StaffEventHead } from '@creativo/features/visit-browser';
import { VisitDeposit } from './visit-deposit.lazy';
import { Role } from '@creativo/domains/identity/components';
import { intlLocaleOf } from '@creativo/infrastructure/i18n';
import {
  formatCurrencyUnit,
  formatDayPill,
} from '@creativo/ui/foundations/formatting';
import { injectFrameFullscreen } from '../shared/frame-fullscreen';
import { injectRowFocus } from '../shared/row-focus';
import {
  UiScrollColumn,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import {
  UiInteractiveDirective,
  UiCameraCapture,
  UiCodeScanner,
} from '@creativo/ui/inputs';
import { UiCouponCard } from '@creativo/ui/loyalty';

import {
  type GridColumn,
  type GridCommit,
  type GridDraft,
  type GridDragCopy,
  type GridEvent,
  type GridWindow,
  StaffTimeGrid,
} from '../time-grid/staff-time-grid';
import {
  type DraftClient,
  type DraftLeg,
  type EditorStackPage,
  type LegMenu,
  LegMenuFace,
  MAX_PAGE_DEPTH,
  PageArrival,
  type VisitDraft,
  type VisitEditorBarberOption,
  type VisitEditorClientOption,
  type VisitEditorClientSection,
  type VisitEditorCodeResult,
  type VisitEditorCommit,
  type VisitEditorFrameDay,
  type VisitEditorGalleryPick,
  type VisitEditorGrantOption,
  type VisitEditorLibraryImage,
  type VisitEditorPhoto,
  type VisitEditorPromoOption,
  type VisitEditorServiceOption,
  type VisitEditorShopOption,
  type VisitEditorVerb,
  type VisitEditorVm,
} from './visit-editor.types';
import { createVisitEditorBilling } from './visit-editor-billing';
import { createVisitEditorPickers } from './visit-editor-pickers';
import { createVisitEditorClientCard } from './visit-editor-client-card';
import { createVisitEditorPhotos } from './visit-editor-photos';

export * from './visit-editor.types';
export { nameSaysRule } from './visit-discount.presenter';
export { parsePriceInput } from './price-input';

const MIN_TYPED_MINUTES = 10; // Ignore shorter durations while typing.
const DAY_MINUTES = 1440;
/** The frame's axis from the shop day's midnight to the closing one — literals on the track. */
const TRACK_DAY_START: TrackMinute = TrackMinute.ofProven(0);
const TRACK_DAY_END: TrackMinute = TrackMinute.ofProven(DAY_MINUTES);

@Component({
  selector: 'lib-staff-visit-editor',
  imports: [
    NgTemplateOutlet,
    StaffTimeGrid,
    TranslocoDirective,
    UiAvatar,
    UiAvatarGroup,
    StaffEventHead,
    VisitDeposit,
    UiBadge,
    UiButton,
    UiChoiceLeading,
    UiAmountField,
    UiChoiceMenu,
    UiChoiceTiles,
    UiDatePill,
    UiButtonStyleDirective,
    UiForegroundStyleDirective,
    UiHeaderProminenceDirective,
    UiTintDirective,
    UiIcon,
    UiLabel,
    UiMap,
    UiSegmentedControl,
    UiInteractiveDirective,
    UiMaterialDirective,
    UiDisclosureGroup,
    UiListGroup,
    UiListRow,
    UiSectionFooter,
    UiSectionHeader,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiPhoneField,
    UiSheetActionBar,
    UiCouponCard,
    UiCodeScanner,
    UiChip,
    UiFlow,
    ServiceCoverGridComponent,
    UiScrollColumn,
    UiSpacer,
    UiStack,
    UiTextDirective,
    UiCodeField,
    UiSlider,
    UiTextField,
    UiSearchField,
    UiSheetHeadline,
    UiSwipeAction,
    UiSwipeActions,
    UiTimeField,
    UiUnitField,
    UiVisuallyHiddenDirective,
    UiWeightDirective,
    UiAsyncImage,
    UiProgressView,
    UiCameraCapture,
    ShowcaseGalleryComponent,
    ClientCard,
    ClientLoyaltyPage,
    ClientLedgerPage,
    ClientAchievementsPage,
    ClientRecordsPage,
    AchievementCategoryPage,
    AchievementDetailPage,
    ClientHistoryPage,
  ],
  providers: [ClientCardStore],
  templateUrl: './staff-visit-editor.html',
  styleUrls: [
    '../../../../working-hours/src/lib/editor-styles/staff-visit-editor.css',
    '../../../../working-hours/src/lib/editor-styles/staff-visit-editor.sections.css',
    '../../../../working-hours/src/lib/editor-styles/staff-visit-editor.rows.css',
    './staff-visit-editor.visit.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'staff-visit',
    'data-testid': 'staff-visit-editor',
    '[attr.data-depth]': 'depth()',
    '[attr.data-dirty]': "dirty() ? '' : null",
    '[attr.data-draft-day]': 'draft().dayKey',
  },
})
export class StaffVisitEditor {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly rowFocus = injectRowFocus();
  private readonly transloco = inject(TranslocoService);
  private readonly copyTable = toSignal(this.transloco.selectTranslation());
  private readonly clock = inject(CLOCK_PORTS);
  private readonly deployment = inject(AUTH_DEPLOYMENT_PORTS).authDeployment;
  protected readonly profileOn = inject(FLAGS_PORTS).flagOn(
    FlagName.ClientProfile,
  );
  protected readonly theme = inject(ThemeService);
  protected readonly stage = signal(inject(SHEET_STAGED) ? 0 : 3);

  readonly vm = input.required<VisitEditorVm>();
  readonly uiMayEdit = input(false);
  readonly uiMayEditWhole = input(false);
  readonly uiMayCancelWhole = input(false);
  readonly uiMayCancel = input(false);
  readonly uiMayRemoveSeats = input<
    ((ids: readonly SeatId[]) => boolean) | null
  >(null);
  readonly uiMayDiscount = input(false);
  readonly uiGrants = input<readonly VisitEditorGrantOption[]>([]);
  readonly uiPromos = input<readonly VisitEditorPromoOption[]>([]);
  readonly uiPromoCode = input<VisitEditorCodeResult | null>(null);
  readonly uiSavedMark = input(0);
  readonly uiReseedMark = input<{
    readonly appointmentId: AppointmentId | null;
    readonly n: number;
  } | null>(null);
  readonly uiFrameDay = input<VisitEditorFrameDay | null>(null);
  readonly uiDropped = input<FrameInterval | null>(null);
  readonly uiServices = input<readonly VisitEditorServiceOption[]>([]);
  readonly uiClients = input<readonly VisitEditorClientOption[]>([]);
  readonly uiClientSections = input<readonly VisitEditorClientSection[]>([]);
  readonly uiClientBook = input<readonly VisitEditorClientOption[]>([]);
  readonly uiClientSearching = input(false);
  readonly uiBarbers = input<readonly VisitEditorBarberOption[]>([]);
  readonly uiMayBlock = input(true);
  readonly uiLibrary = input<readonly VisitEditorLibraryImage[]>([]);
  readonly uiShops = input<readonly VisitEditorShopOption[]>([]);
  readonly uiCamera = input<boolean | null>(null);
  readonly uiOwnerUserId = input<UserId | null>(null);
  readonly uiViewer = input<ClientCardViewer | null>(null);
  readonly uiClientCardCatalog = input<ClientCardCatalog | null>(null);
  readonly uiScan = input<boolean | null>(null);
  readonly seriesRequested = output<{
    readonly repeatSeriesId: AppointmentId;
    readonly appointmentId: AppointmentId;
  }>();
  readonly clientsBrowsed = output<void>();
  readonly dismissed = output<void>();
  readonly acted = output<RowVerb>();
  readonly uiCanRepeat = input(false);
  readonly repeatRequested = output<VisitEditorCommit>();
  readonly committed = output<VisitEditorCommit>();
  readonly promoCodeEntered = output<string>();
  readonly peerPicked = output<string>();
  readonly photoPicked = output<File>();
  readonly photoRemoved = output<AppointmentPhotoId>();
  readonly photoToGallery = output<VisitEditorGalleryPick>();
  readonly libraryPicked = output<VisitEditorLibraryImage>();
  readonly dayChanged = output<LocalDate>();
  readonly chairChanged = output<BarberId>();
  readonly clientQuery = output<string>();
  readonly rebooked = output<void>();
  readonly blockedInstead = output<void>();

  private readonly frameGrid = viewChild(StaffTimeGrid);
  private readonly frameSection =
    viewChild<ElementRef<HTMLElement>>('frameSection');
  private readonly camera = viewChild<UiCameraCapture>('camera');
  private readonly libraryInput =
    viewChild<ElementRef<HTMLInputElement>>('photoLibrary');
  private readonly rehearsal = inject(DEPOSIT_REHEARSAL, { optional: true });
  protected readonly depositAdmin = computed(
    () =>
      this.uiMayEditWhole() &&
      this.rehearsal &&
      this.uiViewer()?.roles.includes(Role.Admin) &&
      this.uiOwnerUserId() !== this.uiViewer()?.userId,
  );
  protected readonly fullscreen = injectFrameFullscreen({
    surface: () => this.frameSection()?.nativeElement,
    settled: () => this.frameGrid()?.recenter('auto'),
  });
  protected readonly locale = computed(() => {
    this.copyTable();
    return this.transloco.getActiveLang();
  });

  protected readonly intlLocale = computed(() => intlLocaleOf(this.locale()));

  protected readonly currencyUnit = computed(() =>
    formatCurrencyUnit(this.vm().currency, this.intlLocale()),
  );

  private readonly words = computed<VisitEditorWords>(() => {
    const table =
      this.copyTable() ??
      untracked(() =>
        this.transloco.getTranslation(this.transloco.getActiveLang()),
      );
    return untracked(() =>
      visitEditorWordsOf(
        (key) => {
          const raw = (table as Record<string, unknown> | undefined)?.[key];
          return typeof raw === 'string' ? raw : this.transloco.translate(key);
        },
        (key, params) =>
          untracked(() => this.transloco.translate<string>(key, params)),
      ),
    );
  });

  private readonly wording = computed<VisitWording>(
    () => ({
      words: this.words(),
      currency: this.vm().currency,
      intlLocale: this.intlLocale(),
      lang: this.locale(),
    }),
    {
      equal: (a, b) =>
        a.words === b.words &&
        a.currency === b.currency &&
        a.intlLocale === b.intlLocale &&
        a.lang === b.lang,
    },
  );

  protected readonly dayRelatives = computed(() => dayRelatives(this.words()));
  protected readonly snapMinutes = VisitDraftSystem.GRAIN_MINUTES;

  private reseededMark: number | undefined;
  private adoptedMark = 0;

  protected readonly draft = linkedSignal<string, VisitDraft>({
    source: () => `${this.vm().appointmentId ?? ''}|${this.vm().rowId}`,
    computation: (appointmentId, previous) => {
      if (previous !== undefined && previous.source === appointmentId) {
        return previous.value;
      }
      const seeded = seedDraft(untracked(() => this.vm()));
      const dropped = untracked(() => this.uiDropped());
      return dropped === null ? seeded : withFrame(seeded, dropped);
    },
  });

  private readonly seed = computed(() => seedDraft(this.vm()));

  readonly dirty = computed(
    () => !StaffEditPlanSystem.sameSave(this.draft(), this.seed()),
  );

  protected readonly isNew = computed(() => this.vm().appointmentId === null);

  protected readonly settled = computed(() => {
    const status = this.vm().bookingStatus;
    return (
      status !== null && BookingLifecycle.isSettled({ bookingStatus: status })
    );
  });

  protected readonly gone = computed(() => {
    const status = this.vm().bookingStatus;
    return status !== null && AppointmentEditSystem.locksEdits(status);
  });

  protected readonly readOnly = computed(
    () => !this.isNew() && !this.uiMayEdit(),
  );
  protected readonly locked = computed(() => this.gone() || this.readOnly());
  protected readonly wholeLocked = computed(
    () => this.locked() || (!this.isNew() && !this.uiMayEditWhole()),
  );
  private readonly canRemove = computed(
    () => this.isNew() || this.uiMayCancel(),
  );

  protected mayRemoveLeg(seatId: SeatId): boolean {
    return this.pickers.mayRemoveSeats([seatId]);
  }

  private readonly catalogueTotal = computed<PriceCents | null>(() =>
    this.isNew() ? BillingSystem.draftLegsTotal(this.draft().legs) : null,
  );

  protected readonly dayOpen = signal(false);
  protected readonly legMenu = signal<LegMenu | null>(null);
  protected readonly LegMenuFace = LegMenuFace;
  protected readonly noteOpen = signal(false);
  protected readonly query = signal('');

  private readonly page = signal<EditorStackPage | null>(null);
  protected readonly currentPage = computed(() => this.page());
  protected readonly EditorPage = EditorPage;
  protected readonly editorPageWords = editorPageWords;
  protected readonly PlacementVerdict = PlacementVerdict;
  protected readonly placementVerdictWords = placementVerdictWords;
  protected readonly PhotoOrigin = PhotoOrigin;
  protected readonly clientQueryShapeWords = clientQueryShapeWords;

  readonly depth = computed(() => {
    let depth = 0;
    for (let page = this.page(); page !== null; page = page.returnTo) {
      depth += 1;
    }
    return depth;
  });

  readonly pageHasNoLargeTitle = computed(() => {
    const editorPage = this.page()?.editorPage;
    return (
      editorPage === EditorPage.Photo || editorPage === EditorPage.ClientLoyalty
    );
  });

  private readonly storedSeats = computed(() =>
    VisitDraftSystem.storedSeats(!this.isNew(), this.vm().legs),
  );

  private readonly pinnedPerson = computed(() =>
    VisitDraftSystem.pinnedPerson(
      this.draft().clients,
      this.draft().legs,
      this.storedSeats(),
    ),
  );

  protected readonly currentClient = computed(() => {
    const page = this.page();
    if (!page || page.editorPage !== EditorPage.Client) return null;
    return (
      this.draft().clients.find((client) => client.id === page.subjectId) ??
      null
    );
  });

  protected readonly clientOfStack = computed<DraftClient | null>(() => {
    let page = this.page();
    while (page !== null && page.editorPage !== EditorPage.Client) {
      page = page.returnTo;
    }
    if (page === null) return null;
    const id = page.subjectId;
    return this.draft().clients.find((client) => client.id === id) ?? null;
  });

  protected readonly frameChairId = computed<BarberId | null>(() => {
    const draft = this.draft();
    const first = draft.legs[0];
    return first === undefined ? draft.chairId : first.barberId;
  });

  protected readonly barberOptions = computed<readonly EditorChairOption[]>(
    () =>
      chairOptionsOf({
        roster: this.uiBarbers(),
        legs: this.draft().legs,
        chairId: this.vm().chairId,
        chairName: this.vm().chairName,
        chairTone: this.vm().chairTone,
      }),
  );

  protected chairOf(id: BarberId | null): {
    id: BarberId | null;
    name: string;
    tone: number;
  } {
    const vm = this.vm();
    const known = this.barberOptions().find((barber) => barber.id === id);
    return known
      ? { id: known.id, name: known.name, tone: known.tone }
      : { id: vm.chairId, name: vm.chairName, tone: vm.chairTone };
  }

  protected readonly barbers = computed<readonly EditorBarberRow[]>(() => {
    const roster = this.uiBarbers();
    const portrait = (id: BarberId | null) =>
      roster.find((barber) => barber.id === id)?.avatarSrc ?? null;
    const gathered: EditorBarberRow[] = [];
    for (const leg of this.draft().legs) {
      if (gathered.some((barber) => barber.id === leg.barberId)) continue;
      gathered.push({
        id: leg.barberId,
        label: leg.barberName,
        tone: leg.barberTone,
        avatarSrc: portrait(leg.barberId),
      });
    }
    if (gathered.length === 0) {
      const chair = this.chairOf(this.draft().chairId);
      return [
        {
          id: chair.id,
          label: chair.name,
          tone: chair.tone,
          avatarSrc: portrait(chair.id),
        },
      ];
    }
    return gathered;
  });

  protected readonly frameChair = computed(() => {
    const vm = this.vm();
    const chair = this.barbers().find((b) => b.id === this.frameChairId());
    return chair
      ? { name: chair.label, tone: chair.tone }
      : { name: vm.chairName, tone: vm.chairTone };
  });

  protected readonly legRows = computed<readonly LegRowVm[]>(() => {
    const draft = this.draft();
    return legRowsVm({
      legs: draft.legs,
      durationOverride: draft.durationOverride,
      clients: draft.clients,
      services: this.uiServices(),
      chairName: this.vm().chairName,
      storedSeats: this.storedSeats(),
      words: this.words(),
    });
  });

  protected readonly leftOffNotice = computed(() =>
    leftOffNoticeOf(this.vm().leftOffServices ?? [], this.words()),
  );

  protected readonly catalogSum = computed<DurationMinutes | null>(() =>
    VisitDraftSystem.catalogMinutesOf(
      this.draft().legs.map((leg) => {
        const catalog =
          this.catalogTermsOf(leg)?.minutes ?? leg.catalogMinutes ?? null;
        return { catalogMinutes: catalog, bookedMinutes: leg.durationMinutes };
      }),
    ),
  );

  protected readonly catalogDelta = computed<MinuteDelta | null>(() =>
    VisitDraftSystem.minutesDelta(this.durationMinutes(), this.catalogSum()),
  );

  protected readonly visitCatalogNote = computed<string | null>(() => {
    const { catalogMinutes, minutes } = this.words();
    return catalogNoteWords(
      this.catalogSum(),
      this.catalogDelta(),
      catalogMinutes,
      minutes,
    );
  });

  protected readonly frameTag = computed<string | null>(() =>
    catalogTagWords(this.catalogDelta(), this.words().minutes),
  );

  protected readonly durationMinutes = computed(() => {
    const draft = this.draft();
    return VisitDraftSystem.editorSpan(draft.durationOverride, draft.legs);
  });

  protected readonly endMinute = computed(() =>
    TrackMinute.plus(this.draft().startMinute, this.durationMinutes()),
  );

  protected readonly startLabel = computed(() =>
    clockLabel(this.draft().startMinute),
  );
  protected readonly endLabel = computed(() => clockLabel(this.endMinute()));
  protected readonly endValue = this.endLabel;
  protected readonly startValue = this.startLabel;

  protected readonly timingMode = signal<TimingMode>(TimingMode.Duration);
  protected readonly timingMenu = signal(false);
  protected readonly TimingMode = TimingMode;
  protected readonly timingOptions = computed(() =>
    timingOptions(this.words()),
  );

  protected readonly barberMenu = signal<BarberId | null>(null);

  protected readonly frameWindow = computed<GridWindow>(() => ({
    startMinute: TRACK_DAY_START,
    endMinute: TRACK_DAY_END,
  }));

  private readonly vmNowMinute = computed<MinuteOfDay | null>(() => {
    const vm = this.vm();
    return vm.now !== null && vm.now.localDate === vm.dayKey
      ? vm.now.currentMinute
      : null;
  });

  protected readonly frameDay = computed<VisitEditorFrameDay>(() => {
    const supplied = this.uiFrameDay();
    if (supplied !== null) return supplied;
    const vm = this.vm();
    return {
      neighbours: vm.neighbours,
      rosterStartMinute: vm.rosterStartMinute,
      rosterEndMinute: vm.rosterEndMinute,
      nowMinute: this.vmNowMinute(),
    };
  });

  private readonly typedStartBounds = computed(() =>
    VisitDraftSystem.typedStartBounds(shiftOf(this.frameDay())),
  );
  protected readonly startMinAttr = computed(() =>
    clockLabel(this.typedStartBounds().startMinute),
  );
  protected readonly startMaxAttr = computed(() =>
    clockLabel(this.typedStartBounds().endMinute),
  );

  protected readonly frameSummary = computed(() => {
    const day = this.frameDay();
    return frameSummaryOf({
      startLabel: this.startLabel(),
      endLabel: this.endLabel(),
      durationMinutes: this.durationMinutes(),
      chairName: this.frameChair().name,
      rosterStartMinute: day.rosterStartMinute,
      rosterEndMinute: day.rosterEndMinute,
      neighbours: day.neighbours,
      words: this.words(),
    });
  });

  protected readonly frameVerdict = computed<FrameVerdictSlice | null>(() => {
    const day = this.frameDay();
    const shift = readableShiftOf(day);
    const placed = GridLayoutSystem.frameVerdict(
      { startMinute: this.draft().startMinute, endMinute: this.endMinute() },
      day.neighbours,
      shift,
    );
    const clash =
      placed.hit === null ? undefined : day.neighbours[placed.hit.event];
    return frameVerdictVm(placed.placementVerdict, clash, shift);
  });

  protected readonly frameColumns = computed<readonly GridColumn[]>(() => {
    const vm = this.vm();
    const day = this.frameDay();
    const draft = this.draft();
    const chair = this.frameChair();
    const catalogDelta = this.catalogDelta();
    const edited: GridEvent = {
      id: vm.appointmentId ?? '',
      gridEvent: GridEventTag.Visit,
      barberTone: chair.tone,
      tag: this.frameTag(),
      surplusMinutes:
        catalogDelta === null
          ? MinuteCount.ZERO
          : MinuteCount.fromDelta(catalogDelta),
      startMinute: draft.startMinute,
      endMinute: this.endMinute(),
      title: draft.clients[0]?.label ?? vm.clientLabel,
      detail:
        this.legRows()
          .map((leg) => leg.service)
          .join(' + ') || null,
      attribution: null,
      bookingStatus: vm.bookingStatus,
      ...(vm.bookingStatus === null ? { draftNew: true as const } : {}),
      terminal: false,
      past: false,
      accessibleName: this.frameSummary(),
      statusIcon: null,
      partyLabel: null,
    };

    const today = vm.now;
    const dayGone =
      today !== null && LocalDate.compare(draft.dayKey, today.localDate) < 0;
    const now = day.nowMinute === null ? null : today;
    const ended = (endMinute: TrackMinute): boolean => {
      if (dayGone) return true;
      const end = EndMinute.of(endMinute);
      return (
        now !== null &&
        end.ok &&
        VisitStorySystem.hasEnded(
          { localDate: now.localDate, minute: end.value },
          now,
        )
      );
    };
    const neighbours = day.neighbours.map<GridEvent>((neighbour, index) => ({
      id: `neighbour-${index}`,
      gridEvent: GridEventTag.Visit,
      barberTone: neighbour.tone,
      startMinute: neighbour.startMinute,
      endMinute: neighbour.endMinute,
      title: neighbour.name,
      detail: null,
      attribution: null,
      bookingStatus: null,
      terminal: false,
      past: ended(neighbour.endMinute),
      accessibleName: neighbour.name,
      statusIcon: null,
      partyLabel: null,
    }));

    return [
      {
        id: 'chair',
        title: chair.name,
        detail: null,
        dayNumber: null,
        isToday: day.nowMinute !== null,
        avatarSrc: null,
        events: [...neighbours, edited],
        open: [
          shiftOf(day) ?? {
            startMinute: TRACK_DAY_START,
            endMinute: TRACK_DAY_END,
          },
        ],
      },
    ];
  });

  protected readonly resolutionHead = computed(() =>
    resolutionHeadOf(this.vm().resolution),
  );

  private allVerbs(): readonly VisitEditorVerb[] {
    const vm = this.vm();
    const verbs = vm.primaryVerb
      ? [vm.primaryVerb, ...vm.overflowVerbs]
      : vm.overflowVerbs;
    return verbs.filter(({ rowVerb }) =>
      rowVerb === BookingStatus.Cancelled
        ? this.uiMayCancel()
        : this.uiMayEdit() ||
          (rowVerb === BookingStatus.Confirmed &&
            vm.bookingStatus === BookingStatus.Cancelled &&
            this.uiMayCancel()),
    );
  }

  protected readonly requestVerb = computed<VisitEditorVerb | null>(() =>
    AppointmentLifecycleSystem.requestVerb(
      this.vm().bookingStatus,
      this.allVerbs(),
      (verb) => verb.rowVerb,
    ),
  );

  private readonly started = computed(() => {
    const vm = this.vm();
    const now = vm.now;
    if (now === null) return false;
    const start = MinuteOfDay.of(vm.startMinute);
    return start.ok
      ? VisitListSystem.hasStarted(WallTime.of(vm.dayKey, start.value), now)
      : LocalDate.compare(vm.dayKey, now.localDate) < 0;
  });

  protected readonly exits = computed<readonly VisitExit[]>(() => {
    const vm = this.vm();
    const status = vm.bookingStatus;
    if (this.isNew() || status === null) return [];
    return visitExitsVm({
      bookingStatus: status,
      verbs: this.allVerbs(),
      started: this.started(),
      peerCount: vm.peers.length,
      clients: this.draft().clients,
      mayBlock: this.uiMayBlock(),
      words: this.words(),
    });
  });

  protected readonly peerLine = peerLine;

  protected readonly callName = computed(() =>
    callName(this.vm().clientLabel, this.words()),
  );

  protected readonly barberChoices = computed(() =>
    this.barberOptions().map((barber) => ({
      id: barber.key,
      label: barber.name,
      avatarSrc: barber.avatarSrc ?? null,
      testId: `staff-visit-barber-pick-${barber.key}`,
    })),
  );

  private readonly billing = createVisitEditorBilling({
    vm: this.vm,
    draft: this.draft,
    page: this.page,
    isNew: this.isNew,
    gone: this.locked,
    catalogueTotal: this.catalogueTotal,
    words: this.words,
    wording: this.wording,
    intlLocale: this.intlLocale,
    uiShops: this.uiShops,
    uiGrants: this.uiGrants,
    uiPromos: this.uiPromos,
    uiPromoCode: this.uiPromoCode,
    uiMayDiscount: this.uiMayDiscount,
    uiScan: this.uiScan,
    push: (editorPage, subjectId, originTestId, arrival) =>
      this.push(editorPage, subjectId, originTestId, arrival),
    replace: (editorPage, subjectId, originTestId) =>
      this.replace(editorPage, subjectId, originTestId),
    openAtTop: (arrival) => this.openAtTop(arrival),
    focusLater: (selector) => this.focusLater(selector),
    emitPromoCodeEntered: (code) => this.promoCodeEntered.emit(code),
  });

  private readonly pickers = createVisitEditorPickers({
    host: this.host,
    clock: this.clock,
    deployment: this.deployment,
    draft: this.draft,
    page: this.page,
    query: this.query,
    isNew: this.isNew,
    gone: this.locked,
    words: this.words,
    storedSeats: this.storedSeats,
    canRemove: this.canRemove,
    uiMayRemoveSeats: this.uiMayRemoveSeats,
    pinnedPerson: this.pinnedPerson,
    uiServices: this.uiServices,
    uiClients: this.uiClients,
    uiClientSections: this.uiClientSections,
    uiClientBook: this.uiClientBook,
    uiClientSearching: this.uiClientSearching,
    chairOf: (id) => this.chairOf(id),
    push: (editorPage, subjectId, originTestId, arrival) =>
      this.push(editorPage, subjectId, originTestId, arrival),
    replace: (editorPage, subjectId, originTestId) =>
      this.replace(editorPage, subjectId, originTestId),
    pop: () => this.pop(),
    focusLater: (selector) => this.focusLater(selector),
    onQuery: (value) => this.onQuery(value),
  });

  private readonly clientCard = createVisitEditorClientCard({
    host: this.host,
    injector: this.injector,
    profileOn: this.profileOn,
    vm: this.vm,
    draft: this.draft,
    page: this.page,
    words: this.words,
    wording: this.wording,
    intlLocale: this.intlLocale,
    settled: this.settled,
    gone: this.wholeLocked,
    pinnedPerson: this.pinnedPerson,
    mayRemoveClient: this.pickers.mayRemoveClient,
    clientOfStack: this.clientOfStack,
    uiServices: this.uiServices,
    uiBarbers: this.uiBarbers,
    uiShops: this.uiShops,
    uiGrants: this.uiGrants,
    uiViewer: this.uiViewer,
    uiOwnerUserId: this.uiOwnerUserId,
    uiClientCardCatalog: this.uiClientCardCatalog,
    grantChoices: this.billing.grantChoices,
    chairOf: (id) => this.chairOf(id),
    mintSeatId: (option) => this.pickers.mintSeatId(option),
    addServiceLeg: (option, forClientId) =>
      this.pickers.addServiceLeg(option, forClientId),
    removeClient: (clientId) => this.pickers.removeClient(clientId),
    removeDiscount: (key) => this.billing.removeDiscount(key),
    applyOffer: (offer) => this.billing.applyOffer(offer),
    resetDiscountEntry: () => this.billing.resetDiscountEntry(),
    push: (editorPage, subjectId, originTestId, arrival) =>
      this.push(editorPage, subjectId, originTestId, arrival),
    replace: (editorPage, subjectId, originTestId) =>
      this.replace(editorPage, subjectId, originTestId),
    openAtTop: (arrival) => this.openAtTop(arrival),
    popToLadder: (focusKey) => this.popToLadder(focusKey),
    focusLater: (selector) => this.focusLater(selector),
  });

  private readonly photos = createVisitEditorPhotos({
    vm: this.vm,
    page: this.page,
    words: this.words,
    intlLocale: this.intlLocale,
    uiLibrary: this.uiLibrary,
    uiBarbers: this.uiBarbers,
    uiCamera: this.uiCamera,
    pickedClients: this.pickers.pickedClients,
    camera: this.camera,
    libraryInput: this.libraryInput,
    clock: this.clock,
    findPastCut: (photoKey, faceOfPicked) =>
      this.clientCard.pastCut(photoKey, faceOfPicked),
    pastCutBarTitle: (photoKey) => this.clientCard.pastCutBarTitle(photoKey),
    push: (editorPage, subjectId, originTestId, arrival) =>
      this.push(editorPage, subjectId, originTestId, arrival),
    pop: () => this.pop(),
    emitPhotoPicked: (file) => this.photoPicked.emit(file),
    emitPhotoRemoved: (photoKey) => this.photoRemoved.emit(photoKey),
    emitPhotoToGallery: (pick) => this.photoToGallery.emit(pick),
    emitLibraryPicked: (image) => this.libraryPicked.emit(image),
  });

  protected readonly reseedOnMark = effect(() => {
    const mark = this.uiReseedMark();
    // The dashboard outlives this sheet. Its initial value belongs to a
    // previous save or Undo and must never erase the drop that opened us.
    const previous = this.reseededMark;
    this.reseededMark = mark?.n ?? 0;
    if (previous === undefined || !mark || mark.n <= previous) return;
    untracked(() => {
      if (mark.appointmentId === this.vm().appointmentId) this.discard();
    });
  });

  protected readonly adoptStoredSides = effect(() => {
    const vm = this.vm();
    const incoming: VisitSides = { note: vm.teamNote, tipCents: vm.tipCents };
    this.draft.update((draft) =>
      VisitSidesSystem.adopt(draft, incoming, vm.attachmentsClosed),
    );
  });

  protected readonly settleEnter = effect(() =>
    this.pickers.settleEnterEffectBody(),
  );

  protected readonly adoptCode = effect(() =>
    this.billing.adoptCodeEffectBody(),
  );

  protected readonly syncCardOnChange = effect(() =>
    this.clientCard.syncCardEffectBody(),
  );

  constructor() {
    // A revocation while a picker is open must also lock the pushed page.
    effect(() => {
      if (this.readOnly()) untracked(() => this.discard());
    });
    if (this.stage() === 0) climbStages(this.stage, 3, this.injector);
    effect(() => {
      const open = this.page()?.editorPage === EditorPage.Service;
      untracked(() => {
        if (open) this.pickers.listenForPickerKeys();
        else this.pickers.detachPickerKeys();
      });
    });
    this.destroyRef.onDestroy(() => this.pickers.detachPickerKeys());
    this.resolveDragCopy();
    const unlistenPresses = this.clientCard.listenForPresses();
    this.destroyRef.onDestroy(() => {
      unlistenPresses();
      this.clientCard.clearAnnounceTimer();
    });

    effect(() => {
      const mark = this.uiSavedMark();
      const seed = this.seed();
      if (mark === 0 || mark === this.adoptedMark) return;
      const saved = this.savedCommit;
      if (saved === null) return;
      if (
        seed.startMinute !== saved.startMinute ||
        TrackMinute.plus(seed.startMinute, spanOf(seed)) !== saved.endMinute
      ) {
        return;
      }

      this.adoptedMark = mark;
      untracked(() =>
        this.draft.update((draft) => ({
          ...draft,
          dayKey: seed.dayKey,
          dayLabel: seed.dayLabel,
          startMinute: seed.startMinute,
          durationOverride: seed.durationOverride,
          legs: draft.legs.map((leg) => {
            const matched = seed.legs.find(
              (entry) => entry.seatId === leg.seatId,
            );
            return matched === undefined
              ? leg
              : {
                  ...leg,
                  durationMinutes: matched.durationMinutes,
                  barberId: matched.barberId,
                };
          }),
        })),
      );
    });

    effect(() => {
      const dayKey = this.draft().dayKey;
      untracked(() => this.dayChanged.emit(dayKey));
    });

    effect(() => {
      const chair = this.frameChairId();
      if (chair === null) return;
      untracked(() => this.chairChanged.emit(chair));
    });
  }

  readonly pageTitle = computed<string | null>(() => {
    const page = this.page();
    if (page === null) return null;
    const { editorPage } = page;
    const photo =
      editorPage === EditorPage.Photo ? this.photos.currentPhoto() : null;
    return editorPageTitleOf({
      editorPage,
      clientName:
        editorPage === EditorPage.Client
          ? (this.clientCard.cardBarTitle() ??
            this.currentClient()?.label ??
            null)
          : null,
      photoTitle: photo === null ? null : this.photos.photoTitle(photo),
      cardTitle: this.clientCard.cardTitleOf(page),
      words: this.words(),
    });
  });

  readonly sheetTitle = computed<string>(() =>
    sheetTitleOf({
      pageTitle: this.pageTitle(),
      isNew: this.isNew(),
      clients: this.draft().clients,
      words: this.words(),
    }),
  );

  protected push(
    editorPage: EditorPage,
    subjectId: string | null,
    originTestId: string | null,
    arrival: PageArrival = PageArrival.Container,
  ): void {
    const under = this.page();
    if (under !== null && this.depth() >= MAX_PAGE_DEPTH) {
      this.replace(editorPage, subjectId, under.originTestId);
      this.openAtTop(arrival);
      return;
    }
    this.query.set('');
    this.pickers.searchFocused.set(false);
    this.page.set({
      editorPage,
      subjectId,
      originTestId,
      returnTo: under,
      returnScrollTop: this.sheetScroller()?.scrollTop ?? 0,
    });
    if (editorPage === EditorPage.ClientSearch) this.clientsBrowsed.emit();
    this.openAtTop(arrival);
  }

  private openAtTop(arrival: PageArrival = PageArrival.Container): void {
    this.scrollPageToTop();
    afterNextRender(
      () => {
        const container =
          this.host.nativeElement.querySelector<HTMLElement>(
            '.staff-visit__page',
          );
        if (container === null) return;
        const active = container.ownerDocument.activeElement;
        const landed =
          arrival === PageArrival.Section &&
          active !== container &&
          container.contains(active);
        if (!landed) container.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  private replace(
    editorPage: EditorPage,
    subjectId: string | null,
    originTestId: string | null,
  ): void {
    const top = this.page();
    this.page.set({
      editorPage,
      subjectId,
      originTestId,
      returnTo: top?.returnTo ?? null,
      returnScrollTop: top?.returnScrollTop ?? 0,
    });
  }

  private sheetScroller(): HTMLElement | null {
    return this.host.nativeElement.closest<HTMLElement>('.modal-sheet__scroll');
  }

  private land(
    target: EditorStackPage | null,
    scrollTop: number,
    focusTestId: string | null,
  ): void {
    if (target?.editorPage === EditorPage.ClientLoyalty) {
      this.clientCard.loyaltyAnchor.set(null);
    }
    this.page.set(target);
    afterNextRender(
      () => {
        if (this.page() !== target) return;
        const scroller = this.sheetScroller();
        if (scroller !== null) scroller.scrollTop = scrollTop;
        if (focusTestId === null) return;
        const root = this.host.nativeElement;
        const found = root.querySelector<HTMLElement>(
          `[data-testid="${focusTestId}"]`,
        );
        const origin =
          found !== null && canTakeFocus(found)
            ? found
            : target === null
              ? null
              : root.querySelector<HTMLElement>('.staff-visit__page');
        origin?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  private leavePage(page: EditorStackPage): void {
    if (page.editorPage === EditorPage.Service) {
      this.pickers.clearServicePicks();
    }
    if (page.editorPage === EditorPage.Discount) {
      this.billing.resetDiscountEntry();
    }
    if (page.editorPage === EditorPage.Library) {
      this.photos.clearLibrarySelection();
    }
  }

  protected popToLadder(focusTestId?: string): void {
    let page = this.page();
    if (page === null) return;
    let root = page;
    for (; page !== null; page = page.returnTo) {
      this.leavePage(page);
      root = page;
    }
    this.land(null, root.returnScrollTop, focusTestId ?? root.originTestId);
  }

  private scrollPageToTop(): void {
    let node: HTMLElement | null = this.host.nativeElement;
    while (node !== null && node !== node.ownerDocument.body) {
      if (node.scrollTop > 0) node.scrollTop = 0;
      if (node.tagName === 'UI-SHEET' || node.tagName === 'DIALOG') return;
      node = node.parentElement;
    }
  }

  pop(): void {
    const page = this.page();
    if (page === null) return;
    if (page.editorPage === EditorPage.ClientNew) {
      this.replace(EditorPage.ClientSearch, null, 'staff-visit-add-client');
      this.focusLater('[data-testid="staff-visit-client-query"]');
      return;
    }
    if (page.editorPage === EditorPage.Scan) {
      this.billing.returnToDiscountPage(
        '[data-testid="staff-visit-discount-code"]',
      );
      return;
    }
    this.leavePage(page);
    this.land(page.returnTo, page.returnScrollTop, page.originTestId);
  }

  protected confirmPage(): void {
    const leaving = this.page()?.editorPage ?? null;
    if (this.clientOfStack() !== null) {
      this.popToLadder();
      return;
    }
    this.pop();
    if (leaving === EditorPage.ClientSearch) this.pickers.serveNext();
  }

  private focusLater(selector: string): void {
    afterNextRender(
      () => {
        this.host.nativeElement
          .querySelector<HTMLElement>(selector)
          ?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  private rawCopy(key: string): string {
    const table = this.transloco.getTranslation(this.transloco.getActiveLang());
    const raw = (table as Record<string, unknown> | undefined)?.[key];
    return typeof raw === 'string' ? raw : this.transloco.translate(key);
  }

  private resolveDragCopy(): void {
    afterNextRender(
      () => {
        this.dragCopy.set({
          handleStart: this.rawCopy('staff.visit.handleStart'),
          handleEnd: this.rawCopy('staff.visit.handleEnd'),
          blockRole: this.rawCopy('staff.visit.blockRole'),
          minutes: this.rawCopy('staff.visit.minutes'),
          overlap: this.rawCopy('staff.visit.overlapShort'),
          outside: this.rawCopy('staff.visit.outsideShort'),
          tooShort: this.rawCopy('staff.visit.tooShort'),
          backTo: this.rawCopy('staff.visit.backTo'),
        });
      },
      { injector: this.injector },
    );
  }

  protected readonly dragCopy = signal<GridDragCopy>({
    handleStart: '',
    handleEnd: '',
    blockRole: '',
    minutes: '',
    overlap: '',
    outside: '',
    tooShort: '',
    backTo: '',
  });

  // ── Core Ladder Edits & Time Mutators ────────────────────────────────

  protected onFrameDraft(draft: GridDraft): void {
    this.draft.update((current) => withFrame(current, draft));
  }

  protected onFrameCommit(commit: GridCommit): void {
    this.onFrameDraft(commit);
  }

  protected pickDay(dayKey: LocalDate): void {
    this.draft.update((draft) => ({
      ...draft,
      dayKey,
      dayLabel: this.dayLabelFor(dayKey),
    }));
    const wasOpen = this.dayOpen();
    this.dayOpen.set(false);
    if (wasOpen) this.focusLater('[data-testid="staff-visit-day-pill"]');
  }

  private dayLabelFor(dayKey: LocalDate): string {
    return formatDayPill(dayKey, this.transloco.getActiveLang());
  }

  protected stepDay(offset: number): void {
    this.pickDay(LocalDate.addDays(this.draft().dayKey, offset));
  }

  protected goToday(): void {
    const now = this.vm().now;
    if (now !== null) this.pickDay(now.localDate);
  }

  protected onQuery(value: string): void {
    this.query.set(value);
    this.pickers.clearEnterPending();
    if (this.page()?.editorPage === EditorPage.ClientSearch) {
      this.clientQuery.emit(value);
    }
  }

  protected commitStart(value: string): void {
    const minute = MinuteOfDay.parseClock(value);
    if (!minute.ok) return;
    this.draft.update((draft) => ({
      ...draft,
      startMinute: VisitDraftSystem.snap(minute.value),
    }));
  }

  protected setDuration(minutes: DurationMinutes): void {
    this.draft.update((draft) => ({
      ...draft,
      durationOverride: VisitDraftSystem.typedOverrideFor(minutes, draft.legs),
    }));
  }

  protected typeDuration(raw: string): void {
    const typed = Number.parseInt(raw, 10);
    if (!Number.isFinite(typed) || typed < MIN_TYPED_MINUTES) return;
    if (String(typed) !== raw.trim()) return;
    this.setDuration(VisitDraftSystem.typedSpan(typed));
  }

  protected readonly durationFigure = computed(() =>
    String(this.durationMinutes()),
  );

  protected commitDuration(raw: string): void {
    const typed = Number.parseInt(raw, 10);
    if (Number.isFinite(typed)) {
      this.setDuration(VisitDraftSystem.typedSpan(typed));
    }
  }

  protected setTimingMode(mode: string): void {
    if (!Tag.has(TimingMode, mode)) return;
    this.timingMenu.set(false);
    this.timingMode.set(mode);
  }

  protected commitEnd(value: string): void {
    const minute = MinuteOfDay.parseClock(value);
    if (!minute.ok) return;
    const start = MinuteOfDay.ofProven(this.draft().startMinute % DAY_MINUTES);
    this.setDuration(VisitDraftSystem.spanToEnd(start, minute.value));
  }

  protected pickChairBarber(fromId: BarberId | null, key: string): void {
    this.barberMenu.set(null);
    const option = this.barberOptions().find((entry) => entry.key === key);
    if (option === undefined || option.id === fromId) return;
    this.draft.update((draft) => ({
      ...draft,
      chairId: draft.chairId === fromId ? option.id : draft.chairId,
      legs: draft.legs.map((leg) =>
        leg.barberId === fromId
          ? {
              ...leg,
              barberId: option.id,
              barberName: option.name,
              barberTone: option.tone,
            }
          : leg,
      ),
    }));
    // A chair's row is keyed by its barber: the trigger the menu handed the
    // focus back to left with the old row, so the new row's takes it.
    this.focusLater(`[data-testid="staff-visit-barber-${option.id}"]`);
  }

  protected barberToneOf(key: string): number {
    return this.barberOptions().find((barber) => barber.key === key)?.tone ?? 0;
  }

  protected isLegMenu(seatId: SeatId, legMenuFace: LegMenuFace): boolean {
    const open = this.legMenu();
    return (
      open !== null &&
      open.seatId === seatId &&
      open.legMenuFace === legMenuFace
    );
  }

  protected setLegMenu(
    seatId: SeatId,
    legMenuFace: LegMenuFace,
    open: boolean,
  ): void {
    this.legMenu.set(open ? { seatId, legMenuFace } : null);
  }

  private seatsOf(seatId: SeatId): ReadonlySet<SeatId> {
    return new Set([seatId]);
  }

  protected catalogTermsOf(
    leg: DraftLeg,
  ): { minutes: DurationMinutes; priceLabel: string | null } | null {
    const option = this.uiServices().find(
      (entry) =>
        entry.serviceId === leg.serviceId &&
        (entry.variantId ?? null) === (leg.variantId ?? null),
    );
    return option
      ? { minutes: option.minutes, priceLabel: option.priceLabel }
      : null;
  }

  protected pickLegVariant(seatId: SeatId, optionId: string): void {
    this.legMenu.set(null);
    const option = this.uiServices().find((entry) => entry.id === optionId);
    if (!option) return;
    const seats = this.seatsOf(seatId);
    this.draft.update((draft) => ({
      ...draft,
      durationOverride: null,
      legs: draft.legs.map((leg) =>
        seats.has(leg.seatId)
          ? {
              ...leg,
              variantId: option.variantId,
              serviceLabel: option.label,
              durationMinutes: option.minutes,
              priceCents: option.priceCents,
              currency: option.currency,
              priceLabel: option.priceLabel,
            }
          : leg,
      ),
    }));
  }

  protected setLegClient(seatId: SeatId, clientId: string): void {
    this.legMenu.set(null);
    const seats = this.seatsOf(seatId);
    const person = DraftPersonKey.of(clientId);
    this.draft.update((draft) => ({
      ...draft,
      legs: draft.legs.map((leg) =>
        seats.has(leg.seatId) ? { ...leg, clientId: person } : leg,
      ),
    }));
  }

  protected removeLeg(seatId: SeatId): void {
    if (this.locked() || !this.mayRemoveLeg(seatId)) return;
    this.legMenu.set(null);
    this.rowFocus('staff-visit-remove-leg- staff-visit-add-service');
    const seats = this.seatsOf(seatId);
    this.draft.update((draft) => ({
      ...draft,
      legs: draft.legs.filter((leg) => !seats.has(leg.seatId)),
      durationOverride: null,
    }));
  }

  protected runExit(exit: VisitExit): void {
    if (exit.id === VisitExitId.Rebook) {
      this.rebooked.emit();
      return;
    }
    if (exit.id === VisitExitId.CancelBlock) {
      this.blockedInstead.emit();
      return;
    }
    if (exit.act !== null) this.acted.emit(exit.act);
  }

  protected clientLine(client: DraftClient): string {
    return clientLineOf(client, this.words());
  }

  protected removeClientName(client: DraftClient): string {
    return removeClientName(client.label, this.words());
  }

  protected readonly removeActionName = (client: DraftClient): string =>
    removeActionName(client.label, this.words());

  protected openNote(): void {
    this.noteOpen.set(true);
    this.focusLater('[data-testid="staff-visit-note-field"]');
  }

  protected commitNote(value: string): void {
    if (this.wholeLocked()) return;
    // Keep an existing field open through a clear. The save comparison
    // and commit normalise the text, so a space between words survives typing.
    this.noteOpen.set(true);
    this.draft.update((draft) => ({ ...draft, note: value }));
  }

  private savedCommit: VisitEditorCommit | null = null;

  protected readonly saveable = computed(
    () =>
      !this.locked() &&
      this.pickers.mayRemoveSeats([]) &&
      this.pickers.everyoneServed() &&
      this.draft().legs.length > 0 &&
      this.draft().legs.every((leg) => leg.barberId !== null) &&
      (this.isNew() || this.dirty()),
  );

  protected save(repeat = false): void {
    if (!this.saveable() || this.vm().acting) return;
    const draft = this.draft();
    const legs = draftCommitLegsOf(draft);
    if (legs === null) return;
    const commit = commitOf(draft, this.endMinute(), legs);
    if (repeat) return this.repeatRequested.emit(commit);
    this.savedCommit = commit;
    this.committed.emit(commit);
  }

  protected discard(): void {
    this.draft.set(seedDraft(this.vm()));
    this.noteOpen.set(false);
    this.page.set(null);
    this.billing.resetDiscountEntry();
    this.pickers.clearServicePicks();
    this.billing.resetTipAndShop();
  }

  protected readonly serviceOptions = this.pickers.serviceOptions;
  protected readonly serviceRows = this.pickers.serviceRows;
  protected readonly serviceGrids = this.pickers.serviceGrids;
  protected readonly addOnRuns = this.pickers.addOnRunRows;
  protected pickService(option: VisitEditorServiceOption): void {
    this.pickers.pickService(option);
  }
  protected readonly serviceApply = this.pickers.serviceApply;
  protected applyServices(): void {
    this.pickers.applyServices();
  }
  protected openServicePage(forClientId: DraftPersonKey | null = null): void {
    this.pickers.openServicePage(forClientId);
  }
  protected readonly unserved = this.pickers.unserved;
  protected readonly everyoneServed = this.pickers.everyoneServed;
  protected readonly serviceWanted = this.pickers.serviceWanted;
  protected goToServices(): void {
    this.pickers.goToServices();
  }
  protected readonly servicePeople = this.pickers.servicePeople;
  protected serveFor(personId: string): void {
    this.pickers.serveFor(personId);
  }
  protected readonly parsedQuery = this.pickers.parsedQuery;
  protected readonly clientResults = this.pickers.clientResults;
  protected readonly searchActive = this.pickers.searchActive;
  protected readonly searchFocused = this.pickers.searchFocused;
  readonly searchEngaged = this.pickers.searchEngaged;
  protected readonly clientSections = this.pickers.clientSections;
  protected readonly searchGlyph = this.pickers.searchGlyph;
  protected readonly createLines = this.pickers.createLines;
  protected readonly createRowName = this.pickers.createRowName;
  protected readonly exactMatch = this.pickers.exactMatch;
  protected readonly createRowShown = this.pickers.createRowShown;
  protected onSearchEnter(event: Event): void {
    this.pickers.onSearchEnter(event);
  }
  protected focusFirstResult(event: Event | null): void {
    this.pickers.focusFirstResult(event);
  }
  protected leaveSearch(event: KeyboardEvent): void {
    this.pickers.leaveSearch(event);
  }
  protected readonly legClientOptions = this.pickers.legClientOptions;
  protected readonly pickedRows = this.pickers.pickedRows;
  protected toggleClient(option: VisitEditorClientOption): void {
    this.pickers.toggleClient(option);
  }
  protected removeClient(clientId: DraftPersonKey): void {
    this.rowFocus(
      'staff-visit-remove-client- staff-visit-client-row- staff-visit-add-client',
    );
    this.pickers.removeClient(clientId);
  }
  protected readonly clientsRemovable = this.pickers.clientsRemovable;
  protected readonly mayRemoveClient = this.pickers.mayRemoveClient;
  protected readonly newClient = this.pickers.newClient;
  protected readonly newClientCountry = this.pickers.newClientCountry;
  protected readonly newClientMailInvalid = this.pickers.newClientMailInvalid;
  protected readonly newClientMailLeft = this.pickers.newClientMailLeft;
  protected readonly newClientReady = this.pickers.newClientReady;
  protected readonly newClientFallback = this.pickers.newClientFallback;
  protected openNewClient(): void {
    this.pickers.openNewClient();
  }
  protected setNewClientName(name: string): void {
    this.pickers.setNewClientName(name);
  }
  protected setNewClientPhone(phone: string | null): void {
    this.pickers.setNewClientPhone(phone);
  }
  protected setNewClientEmail(email: string): void {
    this.pickers.setNewClientEmail(email);
  }
  protected saveNewClient(): void {
    this.pickers.saveNewClient();
  }

  protected readonly tipRowShown = this.billing.tipRowShown;
  protected readonly moneyShown = this.billing.moneyShown;
  protected readonly tipPresets = this.billing.tipPresets;
  protected readonly tipOpen = this.billing.tipOpen;
  protected readonly tipCents = this.billing.tipCents;
  protected readonly tipTileId = this.billing.tipTileId;
  protected readonly tipTiles = this.billing.tipTiles;
  protected readonly tipTileColumns = this.billing.tipTileColumns;
  protected readonly tipCustomShown = this.billing.tipCustomShown;
  protected readonly tipReadout = this.billing.tipReadout;
  protected toggleTip(): void {
    this.billing.toggleTip();
  }
  protected foldTip(): void {
    this.billing.foldTip();
  }
  protected pickTip(id: string): void {
    this.billing.pickTip(id);
  }
  protected setTip(cents: PriceCents | null): void {
    this.billing.setTip(cents);
  }
  protected readonly tipCustomCents = this.billing.tipCustomCents;
  protected setTipFromEntry(minor: number | null): void {
    this.billing.setTipFromEntry(minor);
  }
  protected readonly shopOpen = this.billing.shopOpen;
  protected readonly shopMapMounted = this.billing.shopMapMounted;
  protected readonly multiShop = this.billing.multiShop;
  protected readonly shop = this.billing.shop;
  protected readonly shopReadout = this.billing.shopReadout;
  protected readonly shopView = this.billing.shopView;
  protected readonly ShopView = ShopView;
  protected readonly shopViews = this.billing.shopViews;
  protected setShopView(id: string): void {
    this.billing.setShopView(id);
  }
  protected readonly mapChromeInset = 52;
  protected readonly shopPins = this.billing.shopPins;
  protected toggleShop(): void {
    this.billing.toggleShop();
  }
  protected pickShop(id: string): void {
    this.billing.pickShop(id);
  }
  protected readonly discountRowShown = computed(
    () => !this.wholeLocked() && this.billing.discountRowShown(),
  );
  protected readonly discountKindMenu = this.billing.discountKindMenu;
  protected readonly scanAvailable = this.billing.scanAvailable;
  protected readonly discountKinds = this.billing.discountKinds;
  protected readonly discountKind = this.billing.discountKind;
  protected readonly DiscountKind = DiscountKind;
  protected readonly discountKindLabel = this.billing.discountKindLabel;
  protected pickDiscountKind(id: string): void {
    this.billing.pickDiscountKind(id);
  }
  protected openDiscountPage(): void {
    this.billing.openDiscountPage();
  }
  protected readonly promoChoices = this.billing.promoChoices;
  protected applyOffer(
    offer: Parameters<typeof this.billing.applyOffer>[0],
  ): void {
    this.billing.applyOffer(offer);
  }
  protected openScanner(): void {
    this.billing.openScanner();
  }
  protected scanned(code: string): void {
    this.billing.scanned(code);
  }
  protected readonly discountCodeFigure = this.billing.discountCodeFigure;
  protected typeCode(raw: string): void {
    this.billing.typeCode(raw);
  }
  protected typeFigure(raw: string): void {
    this.billing.typeFigure(raw);
  }
  protected readonly discountApply = this.billing.discountApply;
  protected applyDiscount(): void {
    this.billing.applyDiscount();
  }
  protected readonly manualFigure = this.billing.manualFigure;
  protected readonly figureField = this.billing.figureField;
  protected readonly percentValue = this.billing.percentValue;
  protected readonly percentSliderValue = this.billing.percentSliderValue;
  protected readonly percentMarks = this.billing.percentMarks;
  protected readonly percentValueText = this.billing.percentValueText;
  protected slidePercent(percent: number): void {
    this.billing.slidePercent(percent);
  }
  protected setPercentFromEntry(percent: number | null): void {
    this.billing.setPercentFromEntry(percent);
  }
  protected setAmountFromEntry(minor: number | null): void {
    this.billing.setAmountFromEntry(minor);
  }
  protected readonly amountCap = this.billing.amountCap;
  protected readonly amountValue = this.billing.amountValue;
  protected readonly amountSliderMax = this.billing.amountSliderMax;
  protected readonly amountSliderStep = this.billing.amountSliderStep;
  protected readonly amountSliderTick = this.billing.amountSliderTick;
  protected readonly amountSliderMajor = this.billing.amountSliderMajor;
  protected readonly amountSliderValue = this.billing.amountSliderValue;
  protected readonly amountMarks = this.billing.amountMarks;
  protected readonly amountValueText = this.billing.amountValueText;
  protected slideAmount(minor: number): void {
    this.billing.slideAmount(minor);
  }
  protected readonly codeState = this.billing.codeState;
  protected readonly codeNote = this.billing.codeNote;
  protected readonly codeRefused = this.billing.codeRefused;
  protected readonly DiscountCodeState = DiscountCodeState;
  protected readonly discountLines = this.billing.discountLines;
  protected readonly linesOpen = this.billing.linesOpen;
  protected readonly voucherLines = this.billing.voucherLines;
  protected readonly grantChoices = this.billing.grantChoices;
  protected readonly discountWhisper = this.billing.discountWhisper;
  protected readonly discountRowValue = this.billing.discountRowValue;
  protected readonly linesRowValue = this.billing.linesRowValue;
  protected readonly discountRowName = this.billing.discountRowName;
  protected readonly dockBillWords = this.billing.dockBillWords;
  protected removeDiscount(key: string): void {
    this.billing.removeDiscount(key);
  }
  protected removeVoucher(
    voucherId: Parameters<typeof this.billing.removeVoucher>[0],
  ): void {
    this.billing.removeVoucher(voucherId);
  }
  protected commitCode(raw: string): void {
    this.billing.commitCode(raw);
  }

  protected readonly currentPhoto = this.photos.currentPhoto;
  protected readonly photoReadOnly = computed(
    () => !this.uiMayEditWhole() || this.photos.photoReadOnly(),
  );
  protected photoTitle(photo: VisitEditorPhoto): string {
    return this.photos.photoTitle(photo);
  }
  protected openPhoto(photoId: AppointmentPhotoId): void {
    this.photos.openPhoto(photoId);
  }
  protected photoChairRow(photo: VisitEditorPhoto) {
    return this.photos.photoChairRow(photo);
  }
  protected readonly photoClientFace = this.photos.photoClientFace;
  protected readonly clientFace = this.photos.faceOfPicked;
  protected readonly photoMenuOpen = this.photos.photoMenuOpen;
  protected readonly photoDoors = this.photos.photoDoors;
  protected readonly PhotoDoor = PhotoDoor;
  protected readonly openPhotoDoor = this.photos.openPhotoDoor;
  protected readonly cameraState = this.photos.cameraState;
  protected readonly shutterBusy = this.photos.shutterBusy;
  protected shoot(): Promise<void> {
    return this.photos.shoot();
  }
  protected shot(picture: Blob): void {
    this.photos.shot(picture);
  }
  protected readonly libraryUrls = this.photos.libraryUrls;
  protected readonly librarySelected = this.photos.librarySelected;
  protected toggleLibraryImage(url: string): void {
    this.photos.toggleLibraryImage(url);
  }
  protected adoptSelected(): void {
    this.photos.adoptSelected();
  }
  protected pickPhotos(event: Event): void {
    this.photos.pickPhotos(event);
  }
  protected removePhoto(): void {
    this.photos.removePhoto();
  }
  protected readonly galleryMenuOpen = this.photos.galleryMenuOpen;
  protected readonly addToGallery = this.photos.addToGallery;
  protected readonly photoWhen = this.photos.photoWhen;
  protected readonly photoDay = this.photos.photoDay;
  protected readonly photoTime = this.photos.photoTime;
  protected readonly photoRatio = this.photos.photoRatio;

  protected readonly loyaltyAnchor = this.clientCard.loyaltyAnchor;
  protected readonly currentScope = this.clientCard.currentScope;
  protected readonly cardCatalog = this.clientCard.cardCatalog;
  protected readonly openClient = this.clientCard.openClient;
  protected readonly openLoyalty = this.clientCard.openLoyalty;
  protected readonly openAchievements = this.clientCard.openAchievements;
  protected readonly openHistory = this.clientCard.openHistory;
  protected readonly openRecords = this.clientCard.openRecords;
  protected readonly openLedger = this.clientCard.openLedger;
  protected readonly openCode = this.clientCard.openCode;
  protected readonly openCategory = this.clientCard.openCategory;
  protected readonly openMedal = this.clientCard.openMedal;
  protected readonly replaceMedal = this.clientCard.replaceMedal;
  protected readonly openScope = this.clientCard.openScope;
  protected readonly openPastCut = this.clientCard.openPastCut;
  protected readonly openReward = this.clientCard.openReward;
  protected readonly removeReward = this.clientCard.removeReward;
  protected readonly detailAction = this.clientCard.detailAction;
  protected readonly addCountedService = this.clientCard.addCountedService;
  protected readonly repeatLast = this.clientCard.repeatLast;
  protected readonly removeFromCard = this.clientCard.removeFromCard;
  protected readonly announcement = this.clientCard.announcement;
}
