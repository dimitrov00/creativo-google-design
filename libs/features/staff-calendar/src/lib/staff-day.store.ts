import {
  DestroyRef,
  Injectable,
  Injector,
  type Provider,
  type Signal,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { type Observable, combineLatest, map, of, switchMap } from 'rxjs';
import { settledViewTransition } from './shared/view-transition';
import {
  type AppointmentId,
  BarberId,
  type CouponGrantId,
  type CustomerId,
  LocalDate,
  type LocationId,
  Result,
  type TimeZone,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import type { VoucherRefusal } from '@creativo/domains/loyalty/primitives';
import {
  PipelineError,
  type RepositoryError,
} from '@creativo/domains/contracts/errors';
import type {
  BookingCall,
  VisitEditWrite,
} from '@creativo/domains/booking/components';
import type {
  MinuteRange,
  ShopNow,
} from '@creativo/domains/foundation/components';
import { Principal } from '@creativo/domains/identity/components';
import type { RosterCall } from '@creativo/domains/scheduling/components';
import type {
  BarberDayRead,
  ObserveSchedule,
} from '@creativo/domains/scheduling/ports';
import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import type { Barber } from '@creativo/domains/team/entities';
import type { Coupon, GiftVoucher } from '@creativo/domains/loyalty/entities';
import {
  type BlockSavePlan,
  GridLayoutSystem,
  RosterSystem,
  ShopZoneSystem,
} from '@creativo/domains/scheduling/systems';
import { EmploymentSystem } from '@creativo/domains/team/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { loadLingeringKeys } from '@creativo/domains/governance/pipelines';
import type { SaveVisitEditCommand } from '@creativo/domains/booking/pipelines';
import {
  APPOINTMENT_NOTE_PORTS,
  APPOINTMENT_PHOTO_PORTS,
  APPOINTMENT_READ_PORTS,
  AUTH_SESSION_PORTS,
  BARBER_AHEAD_PORTS,
  CLIENT_ISSUE_PORTS,
  CLOCK_PORTS,
  COUPON_VOUCHER_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  SCHEDULING_READ_PORTS,
} from '@creativo/infrastructure/ports';
import { ShopZoneService } from '@creativo/features/shop-time';
import type {
  VisitEditorGrantOption,
  VisitEditorPromoOption,
} from './visit-editor/staff-visit-editor';
import {
  CatalogContentService,
  TeamCatalogService,
} from '@creativo/features/catalog-browser';
import { injectPageQueryWrite } from '@creativo/features/shell';
import { ScheduleStatusFilter } from './schedule-status-filter';
import { HOURS_DESK } from '@creativo/features/working-hours/desk';
import {
  type BarberDayLane,
  DAY_SPAN,
  type DayGeometryCell,
  NO_GEOMETRY,
  READ_ONCE_PARAMS,
  type SearchLink,
  type StaffDayCell,
  StaffView,
  dayOfRoute,
  laneGeometryOf,
  laneInputsOf,
  matchingLanesOf,
  occupiedOn,
  parseView,
  readStoredView,
  searchLinkOf,
  writeStoredView,
} from './store/staff-day-geometry';
import { createStaffDayPen } from './store/staff-day-pen';
import * as BarberScope from './store/barber-scope';
import { scheduleSpotlight } from './store/schedule-spotlight';
import { createStaffDayRoster } from './store/staff-day-roster';
import { createStaffDaySearch } from './store/staff-day-search';
import { createStaffDayVisitSides } from './store/staff-day-visit-sides';

export {
  invalidCommand,
  laneGeometryOf,
  parseView,
  StaffView,
  type BarberDayLane,
  type LaneGeometry,
  type SearchLink,
  type StaffDayCell,
  type StaffLaneGap,
} from './store/staff-day-geometry';

/** Nobody: one empty list, so a signal that answers it twice has not changed. */
const NO_BARBERS: readonly Barber[] = [];
/** No day a leaver is booked on. */
const NO_KEYS: ReadonlySet<BusyKey> = new Set<BusyKey>();

/**
 * Page-scoped store for `/staff` — the shop's day, one live lane per active
 * barber, and the pen that moves an appointment through its lifecycle.
 *
 * ### One `busyKeys` query per barber, not one shop query
 * The roster is bounded (a barbershop, not a franchise) and the
 * `{barberId}__{localDate}` mirror is single-field-indexed, so N tiny
 * listeners beat inventing a new composite index. The lanes re-subscribe
 * when the day changes.
 *
 * ### Transitions are server writes
 * `gateway.transition` calls the role-checked callable; the live listeners
 * then show the new status on their own — no optimistic local mutation,
 * because the server can refuse (`canTransition` is the law) and a lane
 * that lied for a second teaches staff to distrust it.
 */
@Injectable()
export class StaffDayStore {
  private readonly appointments = inject(APPOINTMENT_READ_PORTS);
  private readonly notes = inject(APPOINTMENT_NOTE_PORTS);
  private readonly photos = inject(APPOINTMENT_PHOTO_PORTS);
  private readonly couponsVouchers = inject(COUPON_VOUCHER_PORTS);
  /** The days a barber who has left is still booked on — see {@link leavers}. */
  private readonly ahead = inject(BARBER_AHEAD_PORTS);
  /** The raw availability streams the lanes' geometry is derived from (F1-10). */
  private readonly scheduling = inject(SCHEDULING_READ_PORTS);
  /** The one typed callable client — every write of the day goes through it. */
  private readonly gateway = inject(GATEWAY_PORTS);
  private readonly clock = inject(CLOCK_PORTS);
  /** Where a capped search window is reported (once per page session, by the reporter's dedupe). */
  private readonly issues = inject(CLIENT_ISSUE_PORTS);
  /** Mints each act's `operationId` (WS-4.1) — see `staffEdit` and `mintFor`. */
  private readonly ids = inject(ID_PORTS);
  private readonly catalog = inject(CatalogContentService);
  private readonly team = inject(TeamCatalogService);
  private readonly shopZones = inject(ShopZoneService);
  /** The default location's zone — the day's clock until the catalogue names a shop (4A-11). */
  private readonly defaultZone = this.shopZones.defaultZone();
  /** That read failed (or found no default location) — see {@link retryZone}. */
  private readonly defaultZoneFailed = this.shopZones.defaultZoneFailed();
  private readonly router = inject(Router);
  /** What the schedule draws — `?free=1` turns free time on for this visit. */
  private readonly statusFilter = inject(ScheduleStatusFilter);
  private readonly injector = inject(Injector);

  /**
   * WHO IS AT THE BOOK — the session the stamps name: who wrote a team note,
   * who took a photo (`notes-photos.port.ts`: the caller fills them from its
   * own clock and session, never the adapter). `null` until the principal
   * is an onboarded one.
   */
  private readonly principal = toSignal(
    inject(AUTH_SESSION_PORTS).observePrincipal(),
    { initialValue: null },
  );

  /** The signed-in account, or `null` — what a stamp's `*ByUserId` names. */
  private currentUserId(): UserId | null {
    const principal = untracked(this.principal);
    return principal !== null && Principal.isActive(principal)
      ? principal.userId
      : null;
  }

  /**
   * The shop's zone — the LOCATION's (`ShopLocation.timeZone`, Law 7.2), read
   * off the catalogue's shops, never the browser's. Every shop of the tenant
   * keeps one clock (blueprint §7.1), so the first shop that names a zone
   * answers; until the catalogue does, the deployment's DEFAULT location's
   * (`ShopZoneService.defaultZone`, F-4) — and `null` until either answers:
   * there is no "today" before there is a zone, and the day waits on
   * {@link ready} (its chrome drawn, its lanes {@link loading}). "Today",
   * "now" on the wall clock and every lane's shop day are read in it.
   */
  readonly zone = computed<TimeZone | null>(() =>
    ShopZoneSystem.zoneOfScope(
      null,
      this.catalog.locations()[0] ?? null,
      this.defaultZone(),
    ),
  );

  /**
   * The day has a clock: the shop's zone is known, so "today" and every
   * lane's wall clock can be read (4A-11, R13). Until then the page draws
   * its chrome and its lanes stay in their loading state ({@link loading})
   * — nothing on it names a day, no new visible state.
   */
  readonly ready = computed(() => this.zone() !== null);

  /**
   * A day with no clock asks again (4A-11, R13). When the catalogue names no
   * shop and the default location's read failed, the page stays as a failed
   * lane read leaves it — no lanes, no sentence about them — and the two
   * moments that already re-read "now" (the minute tick, the tab's return)
   * read the default location again through
   * `ShopZoneService.retryDefaultZone`. A zone the catalogue names needs no
   * retry; a resolved default stays cached.
   */
  private retryZone(): void {
    if (untracked(this.zone) === null && untracked(this.defaultZoneFailed)) {
      this.shopZones.retryDefaultZone();
    }
  }

  /**
   * The day has no clock and none is on its way: the catalogue names no
   * shop and the default location's read failed. The page says so, with
   * its retry ({@link retry}), instead of a blank screen that only the
   * minute tick could ever fill — the client's list does the same
   * (`AppointmentsStore`).
   */
  readonly zoneFailed = computed(
    () => this.zone() === null && this.defaultZoneFailed(),
  );

  /**
   * Read the shop's clock again — the failure notice's «Опитай пак». The
   * read clears the failure while it is under way, so the page shows its
   * loading state, not the failure it is retrying; the lanes follow the
   * moment the zone answers.
   */
  retry(): void {
    this.shopZones.retryDefaultZone();
  }

  /**
   * Now, on the minute tick that re-reads today.
   *
   * The gaps read it: a hole shrinks as the morning passes, and one that has
   * wholly elapsed stops being drawn at all. An INSTANT (`CLOCK_PORTS`,
   * Law 7.3 T2): it needs no zone, so it is read from the first frame.
   */
  private readonly _nowUtcMs = signal<UtcEpochMs>(this.clock.nowUtcMs());
  /**
   * The page's ONE clock.
   *
   * Exposed because the component used to keep a second one seeded from
   * the device's own clock — so the gaps answered to the injected clock while every
   * verb gate and the now-line answered to the machine. Two clocks on one
   * screen will always drift; this is the one that goes through the port.
   */
  readonly nowUtcMs = this._nowUtcMs.asReadonly();

  /**
   * Now as the brand, through the clock port — never the device's clock:
   * what a stamp and an elapsed-time rule read (T2).
   */
  private readNow(): UtcEpochMs {
    return this.clock.nowUtcMs();
  }

  private readonly visitSides = createStaffDayVisitSides({
    notes: this.notes,
    photos: this.photos,
    couponsVouchers: this.couponsVouchers,
    gateway: this.gateway,
    clock: this.clock,
    ids: this.ids,
    zone: this.zone,
    currentUserId: () => this.currentUserId(),
    sessionRevision: () => {
      const principal = untracked(this.principal);
      return principal && Principal.isActive(principal)
        ? principal.sessionRevision
        : null;
    },
    readNow: () => this.readNow(),
  });

  private readonly search = createStaffDaySearch({
    appointments: this.appointments,
    scheduling: this.scheduling,
    issues: this.issues,
    router: this.router,
    injector: this.injector,
    zone: this.zone,
    readNow: () => this.readNow(),
  });

  private readonly roster = createStaffDayRoster({
    scheduling: this.scheduling,
    gateway: this.gateway,
    ids: this.ids,
  });

  private readonly pen = createStaffDayPen({
    gateway: this.gateway,
    ids: this.ids,
    invalidateSearchWindow: () => this.invalidateSearchWindow(),
    sendStaffEdit: (intent) => this.staffEdit(intent),
    saveTeamNote: (appointmentId, text) =>
      this.saveTeamNote(appointmentId, text),
    sendSeatTip: (intent) => this.recordTip(intent),
  });

  /**
   * "Now" as the shop sees it — its day and its minute (`ShopNow`), derived
   * from the one clock in the shop's zone; `null` until the zone is known.
   */
  readonly shopNow = computed<ShopNow | null>(() => {
    const zone = this.zone();
    return zone === null
      ? null
      : ZonedTimeSystem.shopNow(this._nowUtcMs(), zone);
  });

  /**
   * THE ZONE OF A SHOP IN SCOPE (4A-11, Law 7.2): the named shop's own
   * `timeZone` as the catalogue lists it, else the day's ({@link zone}) —
   * `null` only before either is known. A lookup, so a pooled list (the
   * search, «Скорошни») reads each visit's shop without a component
   * re-deriving the rule (`ShopZoneSystem.zoneOr`).
   */
  readonly zoneAt = computed<
    (locationId: LocationId | null) => TimeZone | null
  >(() => {
    const shops = this.catalog.locations();
    const fallback = this.zone();
    return (locationId) =>
      ShopZoneSystem.zoneOr(
        shops.find((shop) => shop.id === locationId) ?? null,
        fallback,
      );
  });

  /**
   * "Now" as a SHOP sees it — the physical chair invariant (Law 7.2): a
   * visit happens on its own shop's wall clock, so a pooled list judges
   * each visit by the `ShopNow` of the zone {@link zoneAt} names for its
   * shop. Derived ONCE per distinct zone per tick, here at the store edge
   * (`ZonedTimeSystem.shopNow` over the one clock), never in a component;
   * `null` when no zone is known for the shop nor for the day.
   */
  readonly shopNowAt = computed<
    (locationId: LocationId | null) => ShopNow | null
  >(() => {
    const nowUtcMs = this._nowUtcMs();
    const zoneAt = this.zoneAt();
    const zones = new Set<TimeZone>();
    for (const shop of this.catalog.locations()) zones.add(shop.timeZone);
    const day = this.zone();
    if (day !== null) zones.add(day);
    const byZone: ReadonlyMap<TimeZone, ShopNow> = new Map(
      [...zones].map((zone) => [zone, ZonedTimeSystem.shopNow(nowUtcMs, zone)]),
    );
    return (locationId) => {
      const zone = zoneAt(locationId);
      return zone === null ? null : (byZone.get(zone) ?? null);
    };
  });

  /**
   * Today on the SHOP's calendar — `null` (no day) until the zone is known;
   * the page renders nothing that names a day before {@link ready}.
   *
   * RE-READ rather than frozen. This used to be resolved once in the
   * constructor, on the assumption that "the store's whole life is one
   * visit". A counter tab is open from open to close and routinely
   * overnight — so at 09:00 the next morning the sheet was still showing
   * yesterday, still calling it today, and hiding the "back to today" button
   * precisely because it believed it was already there. It follows the
   * minute tick now, and only a new DAY reaches its readers.
   */
  readonly todayKey = computed<LocalDate | null>(
    () => this.shopNow()?.localDate ?? null,
  );

  /** The day asked for — `null` until a day is (today, latched once it is known). */
  private readonly _dayKey = signal<LocalDate | null>(untracked(this.todayKey));
  /**
   * The day on screen: the one asked for, or — before any day was, while
   * the shop's zone resolved — today, the moment it is known. `null` only
   * while neither is (no zone yet).
   */
  readonly dayKey = computed<LocalDate | null>(
    () => this._dayKey() ?? this.todayKey(),
  );

  /** Set once today has been read on a known zone — see the constructor. */
  private todayResolved = untracked(this.todayKey) !== null;

  /** Did the user ASK for this day, or are they just on the default? */
  private readonly _chosen = signal(false);

  /**
   * The last values this store wrote into the URL — `?day=`, `?view=`,
   * `?barber=`.
   *
   * The URL is written by the store and read back as component inputs, so
   * without this the echo of our own write looks like an external change and
   * bounces the day straight back to today. Compare against it and only an
   * ACTUAL external change — first load, or the back button — gets applied.
   */
  private readonly _published = signal<{
    readonly day: LocalDate | null | undefined;
    readonly view: StaffView | null | undefined;
    readonly barber: string | null | undefined;
  }>({ day: null, view: undefined, barber: null });
  readonly published = this._published.asReadonly();

  constructor() {
    // The whole team, a staff-only barber included (team onboarding D3).
    this.team.watchTeam();
    // Cheap, and the only two moments the answer can change: the clock
    // crossing midnight while the tab sits open, and the tab coming back
    // after the laptop was shut. A minute's granularity is finer than any
    // decision made off this value.
    const tick = setInterval(() => {
      this._nowUtcMs.set(this.clock.nowUtcMs());
      this.retryZone();
    }, 60_000);
    const onVisible = () => {
      if (!document.hidden) {
        this._nowUtcMs.set(this.clock.nowUtcMs());
        this.retryZone();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
      // A link's one-off free time (`?free=1`) ends with the schedule.
      this.statusFilter.endFreeTimeOnce();
    });

    // THE FIRST TODAY (4A-11, R13): a cold load can construct the page before
    // the catalogue or the default location names the shop's zone. The day
    // then latches to today the moment the zone resolves — and a `?day=`
    // that named today before today was known reads as today, not as a day
    // somebody asked for.
    effect(() => {
      const today = this.todayKey();
      if (today === null || this.todayResolved) return;
      this.todayResolved = true;
      untracked(() => {
        const day = this._dayKey();
        if (day === null) {
          this._dayKey.set(today);
        } else if (day === today && this._chosen()) {
          this._chosen.set(false);
          this.publishQuery({ day: null });
        }
      });
    });

    // The reveal a jump asked for goes out when the asked day's lanes are
    // the ones on hand — see `_pendingReveal`.
    effect(() => {
      if (this._pendingReveal() && this.settled()) {
        this._pendingReveal.set(false);
        this._revealKey.update((key) => key + 1);
      }
    });

    effect(() => {
      const selected = this._selectedBarbers();
      const barbers = this.team.liveBarbers();
      if (selected.length === 0 || !this.team.teamKnown()) return;
      if (this.todayKey() === null || barbers.length === 0) return;
      const known = BarberScope.pruneBarberScope(
        selected,
        barbers,
        this.leavers(),
      );
      if (known.length !== selected.length) {
        untracked(() => this.setSelectedBarbers(known));
      }
    });

    // The days the leavers are still booked on: read when the schedule
    // opens, and again only when WHO has left changes.
    effect(() => {
      const leavers = this.leavers();
      untracked(() => this.readLeaverKeys(leavers));
    });
  }

  readonly isToday = computed(() => this.dayKey() === this.todayKey());

  /**
   * The sheet is showing a day the user never asked for, and it is no longer
   * today — i.e. midnight rolled over under an open tab. Distinct from simply
   * browsing another day, which is deliberate and needs no warning.
   */
  readonly showingStaleToday = computed(
    () => !this._chosen() && !this.isToday(),
  );

  /**
   * The header chevrons — one PERIOD, not one day.
   */
  shiftDay(delta: number): void {
    const day = this.dayKey();
    if (day === null) return;
    this.goToDay(LocalDate.addDays(day, delta * this.daySpan()));
  }

  /**
   * A JUMP, as opposed to a turn (2026-09-23, the grid views' design record
   * §6): «Към днес» and a pick in the month popover are the two moments the
   * calendar re-reveals its working day.
   */
  private readonly _revealKey = signal(0);
  readonly revealKey = this._revealKey.asReadonly();

  /** A jump asked for, not yet revealed. */
  private readonly _pendingReveal = signal(false);

  jumpToToday(): void {
    this._dayKey.set(this.todayKey());
    this._chosen.set(false);
    this.publishQuery({ day: null });
    this._pendingReveal.set(true);
  }

  /** A day the reader ASKED for by name — the month popover's pick. */
  jumpToDay(day: LocalDate | null): void {
    this.goToDay(day);
    this._pendingReveal.set(true);
  }

  /** Show a specific day; `null` falls back to today. */
  goToDay(day: LocalDate | null): void {
    const today = this.todayKey();
    const next = day ?? today;
    this._dayKey.set(next);
    this._chosen.set(next !== today);
    this.publishQuery({ day: next === today ? null : next });
  }

  /**
   * The URL's say on the day — the route's `?day=` read ONCE, here at its
   * edge (`LocalDate.parse`, Law 7.4).
   */
  applyRouteDay(raw: string | null): void {
    const day = dayOfRoute(raw);
    if (raw && day === null) {
      // The bar names no day: forget what the record says it states, so
      // the fall-back below is a write and the bar stops naming it.
      this._published.update((stated) => ({ ...stated, day: undefined }));
    }
    this.goToDay(day);
  }

  /**
   * The day, the view and the chair live in the URL so a reading can be
   * pasted into a staff chat, and so that coming back from a visit returns
   * to what you were looking at.
   */
  private publishQuery(
    patch: Partial<{
      readonly day: LocalDate | null;
      readonly view: StaffView | null;
      readonly barber: string | null;
    }>,
  ): void {
    const current = untracked(this._published);
    const next = { ...current, ...patch };
    this._published.set(next);
    if (
      next.day === current.day &&
      (next.view ?? null) === (current.view ?? null) &&
      next.barber === current.barber
    ) {
      return;
    }
    this.urlWrite.ask();
  }

  /**
   * The published record's write to the address bar, the read-once
   * parameters taken out of it — after a view switch's own transition, and
   * never in the place of a tap that leaves the schedule.
   */
  private readonly urlWrite = injectPageQueryWrite({
    query: () => {
      const stated = this._published();
      return {
        day: stated.day ?? null,
        view: stated.view ?? null,
        barber: stated.barber ?? null,
        ...READ_ONCE_PARAMS,
      };
    },
    ready: settledViewTransition,
  });

  /**
   * `?free=1` — the analytics screen's open-hours card (staff-analytics
   * CUJ 2): free time drawn for this visit of the schedule.
   */
  applyRouteFree(requested: string | null | undefined): void {
    if (requested === null || requested === undefined) return;
    if (requested === '1') this.statusFilter.showFreeTimeOnce();
    this.urlWrite.ask();
  }

  /**
   * `?searchBarber=&searchFrom=`, read once (team onboarding D10, «Виж
   * записите»): the search opens on that barber's live visits from that
   * day to the window's far edge.
   */
  applyRouteSearch(
    barberRaw: string | null | undefined,
    fromRaw: string | null | undefined,
  ): void {
    if (barberRaw == null && fromRaw == null) return;
    this.urlWrite.ask();
    const policy = untracked(this.search.policy);
    const zone = untracked(this.zone);
    const seed = searchLinkOf(barberRaw, fromRaw, zone, this.readNow(), policy);
    if (seed === null) return;
    this.searchSeed = seed;
    // No transition: the page is still drawing its first frame.
    this.search.openImmediate();
  }

  /** `?visit=`, read once (notifications §6): the spotlight takes it. */
  applyRouteVisit(raw: string | null | undefined): void {
    if (raw == null) return;
    this.urlWrite.ask();
    this.spotlight.take(raw);
  }

  /** The search a link asked for, until the sheet takes it. */
  private searchSeed: SearchLink | null = null;

  /** The search a link asked for, handed to the sheet ONCE as it opens. */
  takeSearchSeed(): SearchLink | null {
    const seed = this.searchSeed;
    this.searchSeed = null;
    return seed;
  }

  // ── What the sheet is showing ───────────────────────────────────────

  private readonly _view = signal<StaffView>(readStoredView());
  readonly view = this._view.asReadonly();

  setView(view: StaffView): void {
    // The scope SURVIVES the switch.
    this._view.set(view);
    this.publishQuery({ view: view === StaffView.Agenda ? null : view });
    writeStoredView(view);
  }

  /**
   * The URL's say on the view.
   */
  applyRouteView(requested: string | null | undefined): void {
    const view = parseView(requested);
    if (view !== null) {
      if (view !== this._view()) this.setView(view);
      else this.publishQuery({ view });
      return;
    }
    if (requested) {
      this.setView(StaffView.Agenda);
      return;
    }
    this._published.update((stated) => ({ ...stated, view: undefined }));
    this.publishQuery({
      view: this._view() === StaffView.Agenda ? null : this._view(),
    });
  }

  private readonly _selectedBarbers = signal<readonly BarberId[]>([]);
  readonly selectedBarbers = this._selectedBarbers.asReadonly();
  readonly scope = computed<BarberId | null>(() => {
    const ids = this._selectedBarbers();
    return ids.length === 1 ? (ids[0] ?? null) : null;
  });
  readonly spotlight = scheduleSpotlight(this._dayKey, this.view, this.scope);

  setSelectedBarbers(barberIds: readonly BarberId[]): void {
    const next = BarberScope.normalizeBarberScope(
      barberIds,
      this.team.liveBarbers().map((b) => b.id),
    );
    this._selectedBarbers.set(next);
    this.publishQuery({ barber: next.length === 0 ? null : next.join(',') });
  }

  setScope(barberId: BarberId | null): void {
    this.setSelectedBarbers(barberId === null ? [] : [barberId]);
  }

  applyRouteBarber(requested: string | null | undefined): void {
    const { ids, hadInvalid } = BarberScope.parseRouteBarbers(requested);
    if (hadInvalid && ids.length === 0) {
      this._published.update((stated) => ({ ...stated, barber: undefined }));
    }
    if (!BarberScope.sameBarberScope(ids, this._selectedBarbers()))
      this.setSelectedBarbers(ids);
    else this.publishQuery({ barber: ids.length === 0 ? null : ids.join(',') });
  }

  /** How many days each view spans. */
  readonly daySpan = computed(() => DAY_SPAN[this._view()]);

  /**
   * The days on screen, in clock order.
   */
  readonly visibleDays = computed<readonly LocalDate[]>(() => {
    const anchor = this.dayKey();
    // No day yet (the zone is resolving): nothing on screen, nothing read.
    if (anchor === null) return [];
    const span = this.daySpan();
    const start =
      this._view() === StaffView.Week ? LocalDate.startOfWeek(anchor) : anchor;
    return Array.from({ length: span }, (_, offset) =>
      LocalDate.addDays(start, offset),
    );
  });

  /**
   * THE BARBERS WHO HAVE LEFT AND MAY STILL HOLD VISITS (team onboarding
   * D10, the leftover lane) — `EmploymentSystem.lingerCandidates` over the
   * whole team, against the shop's today.
   */
  private readonly leavers = computed<readonly Barber[]>(
    () => {
      const today = this.todayKey();
      return today === null || !this.team.teamKnown()
        ? NO_BARBERS
        : EmploymentSystem.lingerCandidates(this.team.teamBarbers(), today);
    },
    {
      equal: (a, b) =>
        a.length === b.length &&
        a.every((barber, index) => {
          const other = b[index];
          return (
            other !== undefined &&
            other.id === barber.id &&
            other.barberLastWorkingLocalDate ===
              barber.barberLastWorkingLocalDate
          );
        }),
    },
  );

  /**
   * The days those leavers are still booked on (`loadLingeringKeys`).
   */
  private readonly leaverKeys = signal<ReadonlySet<BusyKey>>(NO_KEYS);
  private leaverRead = 0;

  private readLeaverKeys(leavers: readonly Barber[]): void {
    const read = ++this.leaverRead;
    if (leavers.length === 0) {
      this.leaverKeys.set(NO_KEYS);
      return;
    }
    void loadLingeringKeys(this.ahead)(leavers).then((held) => {
      // A newer set of leavers owns the answer now.
      if (read !== this.leaverRead) return;
      this.leaverKeys.set(held.ok ? held.value : NO_KEYS);
    });
  }

  /**
   * The chairs this view is about — every working one, then each leaver
   * still booked on a day shown; or just the scoped one, working or gone.
   */
  private readonly scopedBarbers = computed<readonly Barber[]>(() => {
    const live = this.team.liveBarbers();
    const leavers = this.leavers();
    const selected = this._selectedBarbers();
    if (selected.length > 0) {
      const picked = BarberScope.resolveScopedBarbers(selected, live, leavers);
      return picked.length === 0 ? NO_BARBERS : picked;
    }
    const lingering = EmploymentSystem.lingeringOn(
      leavers,
      this.leaverKeys(),
      this.visibleDays(),
    );
    return lingering.length === 0 ? live : [...live, ...lingering];
  });

  /* ── The open visit's note, photos, grants and vouchers ─────────── */

  probeNote(appointmentId: AppointmentId | null): void {
    this.visitSides.probeNote(appointmentId);
  }

  /** The note's text, or `null` — while loading, while absent, or with no visit open. */
  readonly teamNote = this.visitSides.teamNote;

  teamNoteOf(appointmentId: AppointmentId): string | null | undefined {
    return this.visitSides.teamNoteOf(appointmentId);
  }

  probePhotos(appointmentId: AppointmentId | null): void {
    this.visitSides.probePhotos(appointmentId);
  }

  readonly visitPhotos = this.visitSides.visitPhotos;
  /** A photo is going up or coming down. */
  readonly photoBusy = this.visitSides.photoBusy;

  attachPhoto(request: {
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly clientCustomerId: CustomerId | null;
    readonly clientLabel: string;
    readonly file: Blob;
  }): Promise<boolean> {
    return this.visitSides.attachPhoto(request);
  }

  adoptPhoto(reference: {
    readonly appointmentId: AppointmentId;
    readonly barberId: BarberId;
    readonly clientCustomerId: CustomerId | null;
    readonly clientLabel: string;
    readonly path: string;
    readonly url: string;
    readonly label: string | null;
  }): Promise<boolean> {
    return this.visitSides.adoptPhoto(reference);
  }

  removePhoto(photo: AppointmentPhoto): Promise<boolean> {
    return this.visitSides.removePhoto(photo);
  }

  probeGrants(
    customerId: CustomerId | null,
    billGrantIds: readonly CouponGrantId[] = [],
  ): void {
    this.visitSides.probeGrants(customerId, billGrantIds);
  }

  /** What the sheet's discount menu offers — empty while loading, on failure, or for nobody. */
  readonly grants: Signal<readonly VisitEditorGrantOption[]> =
    this.visitSides.grants;

  readonly promos: Signal<readonly VisitEditorPromoOption[]> =
    this.visitSides.promos;

  resolveCode(code: string): Promise<Coupon | null> {
    return this.visitSides.resolveCode(code);
  }

  resolveVoucher(
    code: string,
    appointmentId: AppointmentId | null = null,
  ): Promise<{
    readonly voucher: Pick<GiftVoucher, 'id' | 'code' | 'balanceCents'>;
    readonly refusal: VoucherRefusal | null;
  } | null> {
    return this.visitSides.resolveVoucher(code, appointmentId);
  }

  saveTeamNote(
    appointmentId: AppointmentId,
    text: string | null,
  ): Promise<boolean> {
    return this.visitSides.saveTeamNote(appointmentId, text);
  }

  appendTeamNote(appointmentId: AppointmentId, line: string): Promise<boolean> {
    return this.visitSides.appendTeamNote(appointmentId, line);
  }

  /* ── Live lanes & geometry ──────────────────────────────────────── */

  private readonly _probeDay = signal<LocalDate | null>(null);

  /**
   * Keep a day live while nothing on screen shows it — the sheets' frame
   * day, read once here (`LocalDate.parse`, the same edge rule as `?day=`).
   * `null`, or text that names no calendar day, releases it.
   */
  probeDay(raw: string | null): void {
    const day = dayOfRoute(raw);
    if (day === this._probeDay()) return;
    this._probeDay.set(day);
  }

  /** The public list can arrive before the full team. Keep both live
   * streams when the ordered chair and day keys are unchanged, including
   * after a barber's name or avatar changes. The rows still see those
   * details through scopedBarbers. */
  private readonly laneInputs = computed(
    () =>
      laneInputsOf(
        this.visibleDays(),
        this._probeDay(),
        this.scopedBarbers().map((barber) => barber.id),
      ),
    { equal: (a, b) => a.key === b.key },
  );

  /**
   * The appointments of one chair on one shop day — `busyKeys
   * array-contains` — and how many of them could not be read (OR-2).
   */
  private barberDay(
    barberId: BarberId,
    day: LocalDate,
  ): Observable<Result<BarberDayRead, RepositoryError>> {
    return this.appointments.observeBarberDay(BusyKey.of(barberId, day));
  }

  private readonly lanesResult = toSignal(
    toObservable(this.laneInputs).pipe(
      switchMap((inputs) =>
        (inputs.barbers.length === 0 || inputs.days.length === 0
          ? of([])
          : combineLatest(
              inputs.days.flatMap((dayKey) =>
                inputs.barbers.map((barberId) =>
                  this.barberDay(barberId, dayKey),
                ),
              ),
            )
        ).pipe(map((lanes) => ({ inputs, lanes }))),
      ),
    ),
    { initialValue: undefined },
  );

  private readonly geometryResult = toSignal(
    toObservable(this.laneInputs).pipe(
      switchMap((inputs) => {
        const { days, barbers } = inputs;
        if (barbers.length === 0 || days.length === 0) {
          return of({ inputs, schedules: [], days: undefined });
        }
        const schedules = combineLatest(
          barbers.map((barberId) => this.scheduling.observeSchedule(barberId)),
        );
        const perDay = combineLatest(
          days.map((day) =>
            combineLatest(
              barbers.map((barberId) => {
                const busyKey = BusyKey.of(barberId, day);
                return combineLatest([
                  this.scheduling.observeBusyDay(busyKey),
                  this.scheduling.observeExceptions(busyKey),
                ]);
              }),
            ),
          ),
        );
        return combineLatest([schedules, perDay]).pipe(
          map(([schedules, perDayAnswers]) => ({
            inputs,
            schedules,
            days: perDayAnswers,
          })),
        );
      }),
    ),
    { initialValue: undefined },
  );

  readonly rosterFailed = this.team.teamFailed;

  /** A cold listener first emits zero lanes while the team is unknown.
   * A previous day's answer also cannot establish an empty schedule. */
  readonly loading = computed(() => {
    if (
      this.zone() === null ||
      (!this.team.teamKnown() && !this.rosterFailed())
    ) {
      return true;
    }
    const inputs = this.laneInputs();
    return (
      this.lanesResult()?.inputs !== inputs ||
      this.geometryResult()?.inputs !== inputs
    );
  });

  /**
   * Do the lanes and the geometry on hand answer the days and chairs on
   * screen? `false` for the moment between a change of day and the
   * repository's first word on it.
   */
  // The shops' hours clamp every window. A public fallback alone cannot
  // resolve a deep link to an appointment held by a staff-only barber.
  readonly settled = computed(
    () =>
      !this.loading() && !this.rosterFailed() && this.catalog.locationsKnown(),
  );

  /**
   * THE ROW FOLD — every visible day's lanes with their HOLES, and no clock
   * (blueprint hot path #3): it re-runs when the data changes, never on the
   * minute tick. `dayCells` splits the holes at now.
   */
  private readonly dayGeometry = computed<readonly DayGeometryCell[]>(() => {
    const inputs = this.laneInputs();
    const snapshot = this.lanesResult();
    if (!snapshot) return [];
    const previous = snapshot.inputs;
    const { aligned, barbers, days } = matchingLanesOf(
      previous,
      inputs,
      this.visibleDays(),
    );
    if (!aligned && barbers.length === 0) return [];
    // No sellable gaps until both streams describe the visible roster.
    const latest = this.geometryResult();
    const geometry =
      aligned && latest?.inputs.visibleKey === inputs.visibleKey
        ? latest
        : undefined;
    const schedules = geometry?.schedules ?? [];
    const locations = this.catalog.locations();
    // No zone, no wall clock to draw a lane on (the page is still loading).
    if (this.zone() === null) return [];

    return days.map((dayKey, dayIndex) => {
      const answers =
        geometry?.inputs.days[dayIndex] === dayKey
          ? (geometry.days?.[dayIndex] ?? null)
          : null;
      // One chair's read failing is the whole day's geometry failing.
      const dayFailed =
        answers === null ||
        schedules.length !== barbers.length ||
        schedules.some((result) => !result.ok) ||
        answers.some(([busy, exception]) => !busy.ok || !exception.ok);

      const offset =
        (aligned ? dayIndex : previous.days.indexOf(dayKey)) *
        previous.barbers.length;
      const lanes = barbers.map((barberId, barberIndex) => {
        const index = aligned
          ? barberIndex
          : previous.barbers.indexOf(barberId);
        const result = snapshot.lanes[offset + index];
        const appointments = result?.ok ? result.value.appointments : [];
        const failed = result !== undefined && !result.ok;
        const answer = answers?.[barberIndex];
        const schedule = schedules[barberIndex];
        const rosterRead =
          !dayFailed && answer !== undefined && schedule !== undefined;
        const geo = !rosterRead
          ? NO_GEOMETRY
          : laneGeometryOf(
              barberId,
              dayKey,
              schedule.ok ? schedule.value : null,
              answer[0].ok ? answer[0].value : null,
              answer[1].ok ? answer[1].value : null,
              locations,
            );

        const occupied = occupiedOn(dayKey, appointments, barberId, geo.busy);
        return {
          barberId,
          appointments,
          rostered: geo.rostered,
          blocks: geo.blocks,
          breaks: geo.breaks,
          dayBreaks: geo.dayBreaks,
          breaksOwn: geo.breaksOwn,
          holes: failed ? [] : GridLayoutSystem.holes(geo.rostered, occupied),
          occupied,
          turnaround: geo.turnaround,
          failed,
          rosterRead,
          unreadable: result?.ok ? result.value.unreadableCount : 0,
        };
      });

      return { dayKey, lanes };
    });
  });

  /**
   * Every visible day, each with one lane per scoped chair.
   */
  readonly dayCells = computed<readonly StaffDayCell[]>(() => {
    const now = this.shopNow();
    if (now === null) return [];
    return this.dayGeometry().map((cell) => ({
      dayKey: cell.dayKey,
      lanes: cell.lanes.map(({ holes, occupied, turnaround, ...lane }) => ({
        ...lane,
        gaps: GridLayoutSystem.sellableAt(holes, now, cell.dayKey).map(
          (gap) => ({
            ...gap,
            openFromMinutes: GridLayoutSystem.openFrom(gap, now, cell.dayKey),
            bookableFromMinutes: GridLayoutSystem.bookableFrom(
              gap,
              occupied,
              turnaround,
              now,
              cell.dayKey,
            ),
          }),
        ),
      })),
    }));
  });

  /** One subscribed day's cell, anchor or probe — `null` when it is neither. */
  cellFor(dayKey: LocalDate | null): StaffDayCell | null {
    return this.dayCells().find((cell) => cell.dayKey === dayKey) ?? null;
  }

  /** The anchor day's lanes — what the single-day views draw. */
  readonly lanes = computed<readonly BarberDayLane[]>(() => {
    const cells = this.dayCells();
    const anchor = this.dayKey();
    return cells.find((cell) => cell.dayKey === anchor)?.lanes ?? [];
  });

  /** Lanes worth drawing: rostered today, OR holding bookings anyway. */
  readonly workingLanes = computed<readonly BarberDayLane[]>(() =>
    this.lanes().filter((lane) =>
      RosterSystem.worksDay(lane.rostered.length, lane.appointments.length),
    ),
  );

  /** A closed chair can still have visits to resolve. Keep both visible. */
  readonly offToday = computed(() => {
    const gone = new Set(this.leavers().map((barber) => barber.id));
    return this.lanes()
      .filter(
        (lane) => !gone.has(lane.barberId) && RosterSystem.offAllDay(lane),
      )
      .map((lane) => lane.barberId);
  });

  // ── The pen ────────────────────────────────────────────────────────

  readonly pending = this.pen.pending;

  isPending(appointmentId: AppointmentId): boolean {
    return this.pen.isPending(appointmentId);
  }

  errorFor(appointmentId: AppointmentId): PipelineError | null {
    return this.pen.errorFor(appointmentId);
  }

  refuse(appointmentId: AppointmentId, error: PipelineError): void {
    this.pen.refuse(appointmentId, error);
  }

  // ── Search ──────────────────────────────────────────────────────────

  readonly searching = this.search.searching;
  readonly searchLoading = this.search.searchLoading;
  readonly pool = this.search.pool;
  readonly searchCapped = this.search.searchCapped;
  readonly searchStale = this.search.searchStale;
  /** The window as last read — the add-client page's «Скорошни» read it too. */
  readonly window = this.search.window;

  openSearch(): Promise<void> {
    return this.search.openSearch();
  }

  closeSearch(): void {
    this.search.closeSearch();
  }

  ensureWindow(): Promise<void> {
    return this.search.ensureWindow();
  }

  invalidateSearchWindow(): void {
    this.search.invalidateSearchWindow();
  }

  reloadSearchPool(): Promise<void> {
    return this.search.reloadSearchPool();
  }

  // ── The roster pen ──────────────────────────────────────────────────

  readonly absencePending = this.roster.absencePending;
  readonly absenceError = this.roster.absenceError;

  blockTime(
    barberId: BarberId,
    locationId: LocationId,
    ranges: readonly MinuteRange[],
    day: LocalDate,
  ): Promise<boolean> {
    return this.roster.blockTime(barberId, locationId, ranges, day);
  }

  blockSeries(
    barberId: BarberId,
    locationId: LocationId,
    ranges: readonly MinuteRange[],
    days: readonly LocalDate[],
  ): Promise<boolean> {
    return this.roster.blockSeries(barberId, locationId, ranges, days);
  }

  saveBlocks(plan: BlockSavePlan): Promise<boolean> {
    return this.roster.saveBlocks(plan);
  }

  clearBlock(
    barberId: BarberId,
    range: MinuteRange | null,
    day: LocalDate,
  ): Promise<boolean> {
    return this.roster.clearBlock(barberId, range, day);
  }

  setDayBreaks(
    barberId: BarberId,
    locationId: LocationId,
    localDate: LocalDate,
    ranges: readonly MinuteRange[] | null,
  ): Promise<boolean> {
    return this.roster.setDayBreaks(barberId, locationId, localDate, ranges);
  }

  amendBreaks(change: RosterCall.BreaksChange): Promise<boolean> {
    return this.roster.amendBreaks(change);
  }

  rosterOf(barberId: BarberId): ReturnType<ObserveSchedule> {
    return this.roster.rosterOf(barberId);
  }

  setRosterWeek(week: RosterCall.WeekChange): Promise<boolean> {
    return this.roster.setRosterWeek(week);
  }

  /* ── Creating a booking from the desk ─────────────────────────── */

  readonly creating = this.pen.creating;
  readonly createError = this.pen.createError;

  createBooking(
    request: Omit<BookingCall, 'attemptId'>,
    draft: object,
  ): Promise<boolean> {
    return this.pen.createBooking(request, draft);
  }

  markArrived(appointmentId: AppointmentId): Promise<boolean> {
    return this.pen.markArrived(appointmentId);
  }

  clearArrival(appointmentId: AppointmentId): Promise<boolean> {
    return this.pen.clearArrival(appointmentId);
  }

  staffEdit(intent: BookingCall.StaffEditIntent): Promise<boolean> {
    return this.pen.staffEdit(intent);
  }

  recordTip(intent: BookingCall.TipIntent): Promise<boolean> {
    return this.pen.recordTip(intent);
  }

  saveVisit(command: SaveVisitEditCommand): Promise<VisitEditWrite> {
    return this.pen.saveVisit(command);
  }

  transition(intent: BookingCall.TransitionIntent): Promise<boolean> {
    return this.pen.transition(intent);
  }
}

/**
 * The schedule's store with the seams it answers: the weekly hours sheet
 * asks its host for the roster and the week's save (`HOURS_DESK`), and on
 * the schedule that host is this store — its own members, no copy.
 */
export const STAFF_DAY_PROVIDERS: Provider[] = [
  StaffDayStore,
  { provide: HOURS_DESK, useExisting: StaffDayStore },
];
