import {
  DestroyRef,
  Injectable,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  type AnalyticsCall,
  AnalyticsGoal,
  AnalyticsPeriod,
  AnalyticsRangePreset,
  type AnalyticsReport,
  AnalyticsComparison,
  AnalyticsSpan,
  BookingLinkCall,
  type SetAnalyticsGoalCall,
} from '@creativo/domains/analytics/components';
import {
  AccessError,
  AccessErrorCode,
} from '@creativo/domains/identity/errors';
import { Principal, Role, Roles } from '@creativo/domains/identity/components';
import { AnalyticsErrorCode } from '@creativo/domains/analytics/errors';
import {
  HttpsStatus,
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import type { AnalyticsCacheKey } from '@creativo/domains/analytics/ports';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import {
  BarberId,
  LocalDate,
  LocationId,
  type Result,
  type UserId,
  Tag,
} from '@creativo/domains/foundation/primitives';
import type { UiDateFieldParts } from '@creativo/ui/selection-and-input';
import {
  type AnalyticsCarouselSpan,
  AnalyticsCarouselSystem,
  type AnalyticsScopeMenu,
  StaffAnalyticsSystem,
} from '@creativo/domains/analytics/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  ANALYTICS_CACHE_PORTS,
  ANALYTICS_CALL_PORTS,
  CLOCK_PORTS,
} from '@creativo/infrastructure/ports';
import { ShopZoneService } from '@creativo/features/shop-time';
import { StaffAccessService } from '@creativo/features/session';
import {
  SessionIdentityService,
  injectPageQueryWrite,
} from '@creativo/features/shell';
import {
  CatalogContentService,
  TeamCatalogService,
} from '@creativo/features/catalog-browser';
import { partsToLocalDate } from './analytics.presenter';
import {
  type AnalyticsGoalCheck,
  AnalyticsGoalRefusal,
  AnalyticsGoalSave,
  AnalyticsLoad,
  type AnalyticsRangeCheck,
  AnalyticsRangeRefusal,
} from './analytics.vm';

/** The request the screen stands on: who asks, what is sent, and where its report is cached. */
type AnalyticsRequest = {
  readonly userId: UserId;
  readonly call: AnalyticsCall;
  /** `null` while a barber's own record is not known yet: nothing to paint from. */
  readonly cacheKey: AnalyticsCacheKey | null;
};

// The unfiltered shop and a barber's own report have identical wire scopes.
// The active reader must therefore be checked independently of sameCall().
type ReportReader = {
  readonly userId: UserId | null;
  readonly scope: AccessScope;
  readonly linked: BarberId | null;
  readonly owner: boolean;
  readonly settled: boolean;
};

function sameCall(a: AnalyticsRequest, b: AnalyticsRequest): boolean {
  return (
    a.userId === b.userId &&
    a.call.scopeBarberIds.join() === b.call.scopeBarberIds.join() &&
    a.call.scopeLocationIds.join() === b.call.scopeLocationIds.join() &&
    a.call.analyticsSpan === b.call.analyticsSpan &&
    a.call.fromLocalDate === b.call.fromLocalDate &&
    a.call.toLocalDate === b.call.toLocalDate &&
    a.call.analyticsComparison === b.call.analyticsComparison
  );
}

/** Where a sign-in sends a signed-out caller back to. */
const SELF_URL = '/staff/analytics';

/** How often "now" is re-read while the screen is attached — the freshness line's tick. */
const NOW_TICK_MS = 60_000;

/**
 * The screen's address: its five parameters as the URL spells them, the
 * lists comma-joined, an absent one `null`.
 */
export type AnalyticsAddress = {
  readonly span: string | null;
  readonly from: string | null;
  readonly to: string | null;
  readonly barber: string | null;
  readonly location: string | null;
};

/** Two addresses that read the same, parameter by parameter. */
function sameAddress(a: AnalyticsAddress, b: AnalyticsAddress): boolean {
  return (
    a.span === b.span &&
    a.from === b.from &&
    a.to === b.to &&
    a.barber === b.barber &&
    a.location === b.location
  );
}

/**
 * The period the URL asked for, each parameter parsed ONCE at the store's
 * edge: a span this PR accepts, and the day whose week or month the period
 * is. `null` is silence (absent, empty, or a value that names nothing).
 */
type RouteRequest = {
  readonly span: AnalyticsSpan | null;
  readonly from: LocalDate | null;
  /** `?to=` — read on `CUSTOM` only; absent on every other span. */
  readonly to: LocalDate | null;
};

/**
 * The period of `span` (this month's when none) that holds `from` (today
 * when none); a `CUSTOM` is `from`–`to` as the component admits it. A
 * period the switcher could never reach — past the reach, ahead of today,
 * a custom range the component refuses — lands on this month, as
 * `periodInSpan` does.
 */
function routedPeriodOf(
  span: AnalyticsSpan | null,
  from: LocalDate | null,
  to: LocalDate | null,
  today: LocalDate,
): AnalyticsPeriod {
  const fallback = AnalyticsPeriod.monthOf(today);
  if (span === AnalyticsSpan.Custom) {
    if (from === null || to === null) return fallback;
    const custom = AnalyticsPeriod.of(AnalyticsSpan.Custom, from, to);
    return custom.ok && AnalyticsPeriod.isWithinRange(custom.value, today)
      ? custom.value
      : fallback;
  }
  const landed = AnalyticsPeriod.holding(
    span ?? AnalyticsSpan.Month,
    from ?? today,
  );
  return AnalyticsPeriod.isWithinRange(landed, today) ? landed : fallback;
}

/** `?to=` — the custom range's last day; absent on every other span. */
function toParamOf(period: AnalyticsPeriod): LocalDate | null {
  return period.analyticsSpan === AnalyticsSpan.Custom
    ? period.toLocalDate
    : null;
}

/** The sheet's two days in order — a `from` typed after `to` is the same range, the other way round. */
function orderedRange(
  a: LocalDate,
  b: LocalDate,
): { readonly from: LocalDate; readonly to: LocalDate } {
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/**
 * THE «АНАЛИЗИ» SCREEN'S STORE (`docs/designs/staff-analytics.md`, The
 * screen): the scope, the period, the report and where its request stands.
 *
 * - **Scope.** A barber's is their own record — the call sends `null`, the
 *   callable reads the link off the stored user; the session's
 *   `linkedBarberId` names the record for the cache key and the schedule
 *   link. An admin opens on the shop and picks a barber in the picker.
 * - **Cache first, then the answer.** Every request paints the report the
 *   device cached for (account, scope, period) at once, then asks the
 *   callable (every open asks: comparing stored instants to skip a call is
 *   no rule of Law 7's) and replaces it; the answer is cached again, its
 *   seat rows dropped by the adapter.
 * - **Refusals.** A staff-access refusal (`ACCESS_NOT_STAFF`,
 *   `ACCESS_DENIED`, `ACCESS_OWN_ONLY` — who may read the numbers is the
 *   server's to say, staff permissions P6) and `ANALYTICS_BARBER_NOT_LINKED`
 *   delete the
 *   account's cached reports and show the refusal; `…_SCOPE_UNKNOWN` falls
 *   back to the shop and says so; `…_UNAUTHENTICATED` (and the platform's
 *   own) is the sign-in; `…_PERIOD_OUT_OF_RANGE` goes back to the current
 *   period (the switcher never offers one). Anything else keeps a cached
 *   report on screen with «Опитай пак».
 *
 * - **The URL** (`docs/designs/staff-analytics-v2.md`, State and URL) is
 *   an input and this store's output: `?span&from&to&barber&location` are
 *   read once, together, at the edge (`applyRoute`, the page's
 *   `route-inputs.ts`), and each pick replaces the URL (`replaceUrl`) so
 *   Back returns to the schedule, not through the picks. `published()` is
 *   the address the screen last read or wrote, so the echo of a write is
 *   not read as a request (the schedule store's guard) and an address the
 *   person comes back to is.
 *
 * Every decision the screen shows is a system's (`StaffAnalyticsSystem`);
 * this holds state and calls ports.
 */
@Injectable()
export class StaffAnalyticsStore {
  private readonly calls = inject(ANALYTICS_CALL_PORTS);
  private readonly cache = inject(ANALYTICS_CACHE_PORTS);
  private readonly identity = inject(SessionIdentityService);
  private readonly access = inject(StaffAccessService);
  private readonly clock = inject(CLOCK_PORTS);
  private readonly router = inject(Router);
  private readonly catalog = inject(CatalogContentService);
  private readonly team = inject(TeamCatalogService);

  private readonly shopZones = inject(ShopZoneService);

  /** The default shop's zone — "today", and the report's time, are read on it (as the callable does). */
  readonly zone = this.shopZones.defaultZone();

  /**
   * That zone could not be read: there is no "today" to ask the figures
   * for, so the screen says so with its retry ({@link retryZone}) rather
   * than holding its skeleton for good.
   */
  readonly zoneFailed = this.shopZones.defaultZoneFailed();

  /** «Опитай пак» for a clock that did not load: the screen loads again while it is read. */
  retryZone(): void {
    this.shopZones.retryDefaultZone();
  }

  /** The instant the screen opened (or was last retried) — "today" is read once from it. */
  private readonly openedAtUtcMs = signal(this.clock.nowUtcMs());

  /**
   * The clock the freshness line is read against — re-read every minute
   * while the screen is attached, so «Обновено преди 5 мин» ticks. "Today"
   * does NOT follow it (`openedAtUtcMs`): moving the period under someone
   * at midnight is its own trust failure.
   */
  private readonly _nowUtcMs = signal(this.clock.nowUtcMs());
  readonly now = this._nowUtcMs.asReadonly();

  /** The shop's today; `null` until its zone is known. */
  readonly today = computed(() => {
    const zone = this.zone();
    return zone === null
      ? null
      : ZonedTimeSystem.shopNow(this.openedAtUtcMs(), zone).localDate;
  });

  /**
   * The shop's reader — the `ANALYTICS` capability at "everyone" (staff
   * permissions P8): the admin, and any level the owner has given it. The
   * scope picker and the shop scope; the callable judges the stored account
   * and the cells again.
   */
  readonly readsShop = computed(() => this.reader().scope === AccessScope.All);

  /** The account's linked barber record (the session's user document). */
  readonly linkedBarberId = this.identity.linkedBarberId;

  private readonly reader = computed<ReportReader>(
    () => {
      const scope = this.access.scopeOf(StaffCapability.Analytics);
      const roles = this.access.storedRoles();
      return {
        userId: this.identity.userId(),
        scope,
        linked: scope === AccessScope.Own ? this.linkedBarberId() : null,
        owner: roles.includes(Role.Admin) && !roles.includes(Role.Sysadmin),
        settled: this.access.settled(),
      };
    },
    {
      equal: (a, b) =>
        a.userId === b.userId &&
        a.scope === b.scope &&
        a.linked === b.linked &&
        a.owner === b.owner &&
        a.settled === b.settled,
    },
  );
  private readonly activeReader = signal<ReportReader | null>(null);
  /** Synchronously hide old figures, including exports, before the next effect runs. */
  private readonly visible = computed(() => {
    const reader = this.reader();
    return (
      reader === this.activeReader() &&
      reader.scope !== AccessScope.None &&
      reader.userId !== null &&
      reader.settled
    );
  });

  private readonly pickedPeriod = signal<AnalyticsPeriod | null>(null);

  /**
   * The URL's say on the period — until a pick, which outranks it. `null`
   * is "not read yet": no request stands before the page's binder speaks,
   * so the first call asks for the period the link names, not for this
   * month and then the link's.
   */
  private readonly routed = signal<RouteRequest | null>(null);

  /**
   * The period on screen — the URL's, or this month, until the switcher
   * moves it; `null` until the shop's zone and the URL have spoken
   * (`applyRoute`, the page's `route-inputs.ts`).
   */
  readonly period = computed<AnalyticsPeriod | null>(() => {
    const picked = this.pickedPeriod();
    if (picked !== null) return picked;
    const today = this.today();
    const routed = this.routed();
    if (today === null || routed === null) return null;
    return routedPeriodOf(routed.span, routed.from, routed.to, today);
  });

  /**
   * THE ADDRESS THE SCREEN STANDS ON — the last one read (`applyRoute`) or
   * written (`stateReading`), whichever came later: the echo guard. A
   * record of the writes alone went stale when the «Анализи» tab, whose
   * link says nothing, was tapped again: Back to the last pick compared
   * equal and was taken for an echo. `null` is "none yet": the page's
   * first look at a silent URL still reaches the store.
   */
  private readonly _published = signal<AnalyticsAddress | null>(null);
  readonly published = this._published.asReadonly();

  /**
   * The admin's barber records (owner review 2026-11-09: the scope as
   * sets); none is the whole team. A barber's is always their own.
   */
  private readonly pickedScope = signal<readonly BarberId[]>([]);
  readonly scopeBarberIds = this.pickedScope.asReadonly();
  /** The one barber picked — their own report — or `null` for the team or a part of it. */
  readonly scopeBarberId = computed(() =>
    StaffAnalyticsSystem.soleBarberOf(this.pickedScope()),
  );
  /**
   * The admin's locations (ADR 2026-11-09; sets since 2026-11-09); none is
   * every location. They may sit beside barbers: those barbers' work there.
   */
  private readonly pickedLocation = signal<readonly LocationId[]>([]);
  readonly scopeLocationIds = this.pickedLocation.asReadonly();

  /** The admin's scope menu: the locations and the barbers to tick; `null` for a barber. */
  readonly scopeMenu = computed<AnalyticsScopeMenu | null>(() =>
    this.readsShop()
      ? StaffAnalyticsSystem.scopeMenuOf(
          // Everyone who has worked — a draft never has figures.
          this.team.workedBarbers().map((barber) => barber.id),
          this.linkedBarberId(),
          this.catalog.locations().map((location) => location.id),
        )
      : null,
  );

  /** The barber the open-hours card opens the schedule on: the one picked, or the barber's own record. */
  readonly scheduleBarberId = computed<BarberId | null>(() =>
    this.readsShop() ? this.scopeBarberId() : this.linkedBarberId(),
  );

  private readonly _report = signal<AnalyticsReport | null>(null);
  readonly report = computed(() => (this.visible() ? this._report() : null));
  /**
   * The last report painted under the scope on screen — kept while the
   * carousel swipes to pages still loading, so their bones take the shape
   * this scope's pages have (a team card's rows, the salons'). Another
   * scope's report never shapes them: a scope change drops it.
   */
  private readonly _shape = signal<{
    readonly scope: string;
    readonly report: AnalyticsReport;
  } | null>(null);
  readonly shapeReport = computed<AnalyticsReport | null>(() => {
    const shape = this._shape();
    return this.visible() && shape !== null && shape.scope === this.scopeKey()
      ? shape.report
      : null;
  });
  /** The scope picked, as one key: the barbers, then the locations. */
  private readonly scopeKey = computed(
    () => `${this.pickedScope().join(',')}|${this.pickedLocation().join(',')}`,
  );
  /** The report on screen is the callable's own answer — its seat rows held (a cached one keeps none). */
  private readonly _seatRowsHeld = signal(false);
  readonly seatRowsHeld = computed(
    () => this.visible() && this._seatRowsHeld(),
  );
  private readonly _load = signal<AnalyticsLoad>(AnalyticsLoad.Loading);
  readonly analyticsLoad = this._load.asReadonly();

  /** Recreate private views on account switches, independent of report dates. */
  readonly feedbackAdmin = computed(() => {
    const p = this.identity.principal();
    return this.reader().owner &&
      Principal.isActive(p) &&
      p.roles.includes(Role.Admin) &&
      Roles.readsClientWords(p.roles) &&
      this.readsShop()
      ? [p.userId]
      : [];
  });
  /** Whole-shop tools have their own time windows. Keep them independent of the
   * carousel and reset on an account change, a filter or a cached report. */
  readonly shopReportAdmin = computed(() => {
    const p = this.identity.principal();
    return this.visible() &&
      this.reader().owner &&
      Principal.isActive(p) &&
      p.roles.includes(Role.Admin) &&
      !p.roles.includes(Role.Sysadmin) &&
      this.readsShop() &&
      !this.scopeLocationIds().length &&
      !this.scopeBarberIds().length &&
      this.analyticsLoad() === AnalyticsLoad.Ready
      ? [p.userId]
      : [];
  });
  /** Public links have no shop or chair scope. Never mix them into a
   * filtered, delegated or cached report. The server verifies admin again. */
  readonly linkPeriod = computed(() => {
    const principal = this.identity.principal();
    const period = this.period();
    const today = this.today();
    if (
      !this.visible() ||
      !this.reader().owner ||
      !Principal.isActive(principal) ||
      !principal.roles.includes(Role.Admin) ||
      !this.readsShop() ||
      this.scopeLocationIds().length ||
      this.scopeBarberIds().length ||
      !today ||
      !period ||
      this.analyticsLoad() !== AnalyticsLoad.Ready
    )
      return null;
    return BookingLinkCall.period(
      { startDate: period.fromLocalDate, endDate: period.toLocalDate },
      today,
    );
  });
  /** The refusal the screen words (`errors.<code>`); `null` without one. */
  private readonly _refusal = signal<PipelineError | null>(null);
  readonly refusal = this._refusal.asReadonly();
  /** The barber asked for no longer exists; the shop is shown instead. */
  private readonly _scopeGone = signal(false);
  readonly scopeGone = this._scopeGone.asReadonly();

  /** What the screen asks for now — `null` until the account and the period are known. */
  private readonly request = computed<AnalyticsRequest | null>(() => {
    const period = this.period();
    return period === null ? null : this.requestFor(period);
  });

  /** The request for `period` on this account and scope — `null` before the account is known. */
  private requestFor(period: AnalyticsPeriod): AnalyticsRequest | null {
    const { userId, scope, settled } = this.reader();
    if (!settled || userId === null || scope === AccessScope.None) return null;
    const shop = this.readsShop();
    const call: AnalyticsCall = {
      // A barber sends none: the callable reads their record off the stored user.
      scopeBarberIds: shop ? this.pickedScope() : [],
      scopeLocationIds: shop ? this.pickedLocation() : [],
      fromLocalDate: period.fromLocalDate,
      // Named on `CUSTOM` alone (the callable's rule).
      toLocalDate:
        period.analyticsSpan === AnalyticsSpan.Custom
          ? period.toLocalDate
          : null,
      analyticsSpan: period.analyticsSpan,
      // The constant until a second value is enabled (v2, State and URL).
      analyticsComparison: AnalyticsComparison.Previous,
    };
    const linked = this.linkedBarberId();
    return {
      userId,
      call,
      cacheKey: shop
        ? { ...call, userId }
        : linked === null
          ? null
          : { ...call, scopeBarberIds: [linked], userId },
    };
  }

  // ── The home carousel (staff-analytics-v3) ─────────────────────────────

  /** Bumped when an answer is cached, so a neighbour page re-reads the device. */
  private readonly cacheVersion = signal(0);

  /**
   * The carousel's pages: every period of the grain within reach, oldest
   * first (`AnalyticsCarouselSystem.pagesOf`); a `CUSTOM` range is a page
   * of its own.
   */
  readonly pages = computed<readonly AnalyticsPeriod[]>(() => {
    const period = this.period();
    const today = this.today();
    if (period === null || today === null) return [];
    return period.analyticsSpan === AnalyticsSpan.Custom
      ? [period]
      : AnalyticsCarouselSystem.pagesOf(period.analyticsSpan, today);
  });

  /** The page on screen — the period's. */
  readonly pageIndex = computed(() => {
    const period = this.period();
    if (period === null) return 0;
    return Math.max(
      0,
      AnalyticsCarouselSystem.pageIndexOf(this.pages(), period),
    );
  });

  /**
   * Each page's report: the one on screen is the store's; its two
   * neighbours are what the device cached for them (a swipe shows figures
   * at once when it can); every other page is `null` and draws nothing.
   */
  readonly pageReports = computed<readonly (AnalyticsReport | null)[]>(() => {
    const pages = this.pages();
    const index = this.pageIndex();
    if (!this.visible() || this.analyticsLoad() === AnalyticsLoad.Refused)
      return pages.map(() => null);
    const current = this.report();
    this.cacheVersion();
    return pages.map((page, i) => {
      if (i === index) return current;
      return Math.abs(i - index) === 1
        ? untracked(() => this.cachedReportOf(page))
        : null;
    });
  });

  private cachedReportOf(period: AnalyticsPeriod): AnalyticsReport | null {
    const request = this.requestFor(period);
    if (request === null || request.cacheKey === null) return null;
    const cached = this.cache.readCachedReport(request.cacheKey);
    return cached.ok ? cached.value : null;
  }

  /**
   * The home's grain menu: the carousel of `span`, opened on its current
   * page — «Тази седмица», «Този месец» — whatever page was on screen.
   */
  pickGrain(span: AnalyticsCarouselSpan): void {
    const today = untracked(this.today);
    if (today === null) return;
    this.pickPeriod(AnalyticsPeriod.holding(span, today));
  }

  /** A card screen's range chip: its period on today (`AnalyticsCarouselSystem.rangeOf`). */
  pickRangePreset(preset: AnalyticsRangePreset): void {
    const today = untracked(this.today);
    if (today === null) return;
    this.pickPeriod(AnalyticsCarouselSystem.rangeOf(preset, today));
  }

  /** A swipe settled on page `index`: it becomes the period (the URL replaced). */
  pickPage(index: number): void {
    const page = untracked(this.pages).at(index);
    const period = untracked(this.period);
    if (page === undefined || period === null) return;
    if (
      page.analyticsSpan === period.analyticsSpan &&
      page.fromLocalDate === period.fromLocalDate
    ) {
      return;
    }
    this.pickPeriod(page);
  }

  /** The request last sent; a change of the cache key alone does not send it again. */
  private sent: AnalyticsRequest | null = null;
  /** Bumped by every send: an answer to an older one is dropped. */
  private ticket = 0;
  private destroyed = false;
  /** The published record's write to the address bar. */
  private readonly urlWrite = injectPageQueryWrite({
    query: () => ({ ...this._published() }),
  });
  /** The first request has been stated in the URL (the one write-back that is not a pick). */
  private stated = false;

  constructor() {
    // The whole team: a staff-only barber and a leaver have figures too.
    this.team.watchTeam();
    const tick = setInterval(() => {
      this._nowUtcMs.set(this.clock.nowUtcMs());
    }, NOW_TICK_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tick);
      this.destroyed = true;
    });
    effect(() => {
      const reader = this.reader();
      const request = this.request();
      untracked(() => {
        this.changeReader(reader);
        this.open(request);
        if (request === null || this.stated) return;
        this.stated = true;
        this.stateReading();
      });
    });
  }

  // ── Acts ──────────────────────────────────────────────────────────────

  /** Week | Month — the same data in another span (`StaffAnalyticsSystem.periodInSpan`). */
  pickSpan(span: AnalyticsSpan): void {
    const period = this.period();
    const today = this.today();
    if (period === null || today === null) return;
    this.pickPeriod(StaffAnalyticsSystem.periodInSpan(period, span, today));
  }

  /** ‹ › — the period before or after, only where the switcher offers one. */
  step(direction: 'previous' | 'next'): void {
    const period = this.period();
    const today = this.today();
    if (period === null || today === null) return;
    const steps = StaffAnalyticsSystem.stepsOf(period, today);
    const target = direction === 'previous' ? steps.previous : steps.next;
    if (target !== null) this.pickPeriod(target);
  }

  private pickPeriod(period: AnalyticsPeriod): void {
    this.pickedPeriod.set(period);
    this.stateReading();
  }

  // ── The custom range («…», the sheet) ──────────────────────────────────

  private readonly _rangeOpen = signal(false);
  /** The custom-range sheet is up. */
  readonly rangeOpen = this._rangeOpen.asReadonly();
  /** The sheet's two fields, as typed; `null` while empty or half-typed. */
  readonly rangeFrom = signal<UiDateFieldParts | null>(null);
  readonly rangeTo = signal<UiDateFieldParts | null>(null);

  /**
   * The component's verdict on the two fields, read by the sheet: the
   * range the switcher would ask for, or why not — a field half-typed,
   * a start before the reach, an end after today, more than
   * `CUSTOM_MAX_DAYS`. A `from` typed after `to` is the same range the
   * other way round (`orderedRange`). Nothing here decides: `of` and
   * `isWithinRange` are `AnalyticsPeriod`'s.
   */
  readonly rangeCheck = computed<AnalyticsRangeCheck>(() => {
    const today = this.today();
    const from = partsToLocalDate(this.rangeFrom());
    const to = partsToLocalDate(this.rangeTo());
    if (today === null || from === null || to === null) {
      return {
        rangeRefusal: AnalyticsRangeRefusal.Incomplete,
        fromLocalDate: from,
        toLocalDate: to,
      };
    }
    const ordered = orderedRange(from, to);
    const refused = (rangeRefusal: Exclude<AnalyticsRangeRefusal, null>) => ({
      rangeRefusal,
      fromLocalDate: ordered.from,
      toLocalDate: ordered.to,
    });
    if (ordered.to > today) return refused(AnalyticsRangeRefusal.AfterToday);
    const period = AnalyticsPeriod.of(
      AnalyticsSpan.Custom,
      ordered.from,
      ordered.to,
    );
    if (!period.ok) return refused(AnalyticsRangeRefusal.TooLong);
    if (!AnalyticsPeriod.isWithinRange(period.value, today)) {
      return refused(AnalyticsRangeRefusal.BeforeReach);
    }
    return {
      rangeRefusal: null,
      fromLocalDate: ordered.from,
      toLocalDate: ordered.to,
    };
  });

  /** The «…» pill: the sheet opens on the period on screen. */
  openRange(): void {
    const period = untracked(this.period);
    if (period !== null) {
      this.rangeFrom.set(LocalDate.parts(period.fromLocalDate));
      this.rangeTo.set(LocalDate.parts(period.toLocalDate));
    }
    this._rangeOpen.set(true);
  }

  closeRange(): void {
    this._rangeOpen.set(false);
  }

  /** «Приложи»: the range the check admits becomes the period; a refused one is ignored. */
  applyRange(): void {
    const check = untracked(this.rangeCheck);
    if (check.rangeRefusal !== null) return;
    const period = AnalyticsPeriod.of(
      AnalyticsSpan.Custom,
      check.fromLocalDate,
      check.toLocalDate,
    );
    if (!period.ok) return;
    // The sheet closes itself (its exit animates), then `closeRange`.
    this.pickPeriod(period.value);
  }

  // ── The month's goal («Задай цел», the sheet) ───────────────────────────

  private readonly _goalOpen = signal(false);
  /** The goal sheet is up. */
  readonly goalOpen = this._goalOpen.asReadonly();
  /** The sheet's two sums, in cents, as typed; `null` while empty. */
  readonly goalLow = signal<number | null>(null);
  readonly goalHigh = signal<number | null>(null);
  private readonly _goalSave = signal<AnalyticsGoalSave>(
    AnalyticsGoalSave.Idle,
  );
  /** Where the goal's write stands. */
  readonly goalSave = this._goalSave.asReadonly();

  /**
   * The sheet's two sums as the range the callable would store, or why
   * not — a sum empty, or the range `AnalyticsGoal.rangeOf` refuses (the
   * pipeline's own rule: both above zero, the low end up to the high).
   * Nothing here decides.
   */
  readonly goalCheck = computed<AnalyticsGoalCheck>(() => {
    const low = this.goalLow();
    const high = this.goalHigh();
    const refused = (goalRefusal: Exclude<AnalyticsGoalRefusal, null>) => ({
      goalRefusal,
      goalLowCents: null,
      goalHighCents: null,
    });
    if (low === null || high === null) {
      return refused(AnalyticsGoalRefusal.Incomplete);
    }
    const range = AnalyticsGoal.rangeOf(low, high);
    return range.ok
      ? { goalRefusal: null, ...range.value }
      : refused(AnalyticsGoalRefusal.InvalidRange);
  });

  /** «Задай цел» / «Промени целта»: the sheet opens on the stored goal, if any. */
  openGoal(): void {
    const report = untracked(this.report);
    this.goalLow.set(report?.reportGoalLowCents ?? null);
    this.goalHigh.set(report?.reportGoalHighCents ?? null);
    this._goalSave.set(AnalyticsGoalSave.Idle);
    this._goalOpen.set(true);
  }

  closeGoal(): void {
    this._goalOpen.set(false);
  }

  /**
   * «Запази»: the range the check admits goes to `setAnalyticsGoal` for the
   * period's month and the request's scope; on its answer the sheet
   * closes and the report is asked for again, so the ring shows the goal.
   * A refusal or a failure keeps the sheet up and says so.
   */
  saveGoal(): void {
    const reader = this.reader();
    const check = untracked(this.goalCheck);
    const period = untracked(this.period);
    const request = untracked(this.request);
    if (
      check.goalRefusal !== null ||
      period === null ||
      request === null ||
      !this.visible() ||
      untracked(this._goalSave) === AnalyticsGoalSave.Saving
    ) {
      return;
    }
    this._goalSave.set(AnalyticsGoalSave.Saving);
    const call: SetAnalyticsGoalCall = {
      // A goal is the shop's or one barber's: the screen offers none to a
      // part of the team (`scopeHasGoal`).
      scopeBarberId: StaffAnalyticsSystem.soleBarberOf(
        request.call.scopeBarberIds,
      ),
      goalMonth: LocalDate.monthKey(period.fromLocalDate),
      goalLowCents: check.goalLowCents,
      goalHighCents: check.goalHighCents,
    };
    void this.calls.setAnalyticsGoal(call).then((answer) => {
      if (this.destroyed || reader !== this.reader()) return;
      if (!answer.ok) {
        this._goalSave.set(AnalyticsGoalSave.Failed);
        return;
      }
      this._goalSave.set(AnalyticsGoalSave.Idle);
      this._goalOpen.set(false);
      this.refresh();
    });
  }

  /**
   * «Премахни целта» — the month's goal removed (a call with no range);
   * like a save, the sheet closes and the report is asked for again, so
   * the goal card goes back to its prompt. A failure keeps the sheet up.
   */
  removeGoal(): void {
    const reader = this.reader();
    const period = untracked(this.period);
    const request = untracked(this.request);
    if (
      period === null ||
      request === null ||
      !this.visible() ||
      untracked(this._goalSave) === AnalyticsGoalSave.Saving
    ) {
      return;
    }
    this._goalSave.set(AnalyticsGoalSave.Saving);
    const call: SetAnalyticsGoalCall = {
      // A goal is the shop's or one barber's: the screen offers none to a
      // part of the team (`scopeHasGoal`).
      scopeBarberId: StaffAnalyticsSystem.soleBarberOf(
        request.call.scopeBarberIds,
      ),
      goalMonth: LocalDate.monthKey(period.fromLocalDate),
      goalLowCents: null,
      goalHighCents: null,
    };
    void this.calls.setAnalyticsGoal(call).then((answer) => {
      if (this.destroyed || reader !== this.reader()) return;
      if (!answer.ok) {
        this._goalSave.set(AnalyticsGoalSave.Failed);
        return;
      }
      this._goalSave.set(AnalyticsGoalSave.Idle);
      this._goalOpen.set(false);
      this.refresh();
    });
  }

  /** The same request again, the report kept on screen while it is out. */
  private refresh(): void {
    const request = untracked(this.request);
    if (request === null) return;
    this.sent = request;
    this.send(request);
  }

  /** A month of a year's day rows opens that month (v2, «The callable v2 contract»). */
  pickMonth(localDate: LocalDate): void {
    this.pickPeriod(AnalyticsPeriod.monthOf(localDate));
  }

  /**
   * The admin's scope menu (owner review 2026-11-09): «Целият екип» names
   * no barber; a barber's box toggles them (`scopeToggled` — from the whole
   * team it names that one alone; the last off, or every box on, is the
   * whole team again).
   */
  pickAllBarbers(): void {
    this.pickBarbers([]);
  }

  toggleBarber(barberId: BarberId): void {
    const all = untracked(this.scopeMenu)?.barbers.map((b) => b.barberId);
    if (all === undefined) return;
    this.pickBarbers(
      StaffAnalyticsSystem.scopeToggled(
        untracked(this.pickedScope),
        barberId,
        all,
      ),
    );
  }

  /** «Всички салони» names no location; a location's box toggles it, as a barber's does. */
  pickAllLocations(): void {
    this.pickLocations([]);
  }

  toggleLocation(locationId: LocationId): void {
    const all = untracked(this.scopeMenu)?.locationIds;
    if (all === undefined || all.length === 0) return;
    this.pickLocations(
      StaffAnalyticsSystem.scopeToggled(
        untracked(this.pickedLocation),
        locationId,
        all,
      ),
    );
  }

  /** One barber record alone — a row of the team's list opens it. */
  pickBarber(barberId: BarberId): void {
    this.pickBarbers([barberId]);
  }

  private pickBarbers(barberIds: readonly BarberId[]): void {
    if (!untracked(this.readsShop)) return;
    this._scopeGone.set(false);
    this.pickedScope.set(barberIds);
    this.stateReading();
  }

  private pickLocations(locationIds: readonly LocationId[]): void {
    if (!untracked(this.readsShop)) return;
    this._scopeGone.set(false);
    this.pickedLocation.set(locationIds);
    this.stateReading();
  }

  // ── The URL ───────────────────────────────────────────────────────────

  /**
   * THE URL'S ASK, read ONCE at its edge and AS ONE: an address names a
   * whole reading, so a parameter it leaves out is an answer too. Read one
   * by one, Back from a week to another week found the span unchanged,
   * applied the day alone, and opened its month. The echo of the store's own
   * write is no ask, and leaves the pick standing; any other address
   * outranks an earlier pick: the URL is the newer ask. It is recorded and
   * not written back — the store never rewrites a URL it did not pick.
   *
   * - `?span=` (`Tag.has`): an `AnalyticsSpan` applies; anything else —
   *   absent, empty, a typo — reads as a month.
   * - `?from=` (`LocalDate.parse`, Law 7.4): any calendar day applies — the
   *   period is the week or month that holds it (the schedule sends the day
   *   it was on). Absence, or anything that names no day, is today's.
   * - `?to=`: the custom range's last day; on any other span it is ignored
   *   by `routedPeriodOf`.
   * - `?barber=` and `?location=` (each id of a comma list parsed): the
   *   admin's scope — the whole team, every location, when absent or naming
   *   no id. A barber's own are IGNORED: only the shop's reader picks a
   *   scope. One the shop no longer has is answered by the callable
   *   (`SCOPE_UNKNOWN`, `LOCATION_UNKNOWN`).
   */
  applyRoute(address: AnalyticsAddress): void {
    const published = untracked(this._published);
    if (published !== null && sameAddress(published, address)) return;
    this._published.set(address);
    this.routed.set({
      span: Tag.has(AnalyticsSpan, address.span) ? address.span : null,
      from: dayOfParam(address.from),
      to: dayOfParam(address.to),
    });
    this.pickedPeriod.set(null);
    if (!untracked(this.readsShop)) return;
    this._scopeGone.set(false);
    this.pickedScope.set(idsOfParam(address.barber, BarberId.parse));
    this.pickedLocation.set(idsOfParam(address.location, LocationId.parse));
  }

  /**
   * THE READING ON SCREEN, IN THE URL — the span, the period's first day
   * and the admin's scope, so it can be pasted and reopened: after each
   * pick, and once after the first request, the one write that is not a
   * pick (the schedule sends `from=<its day>`; the address bar then says
   * the period's first day). Always the WHOLE reading: a pick may follow an
   * address that left the rest unsaid. `replaceUrl`: Back leaves the screen
   * for the schedule, it does not walk back through the morning's picks.
   * `to` is written on `CUSTOM` and cleared on every other span.
   *
   * Everything is read UNTRACKED: a caller inside an effect must not come
   * to depend on the record this writes, or it re-runs on its own write.
   */
  private stateReading(): void {
    const period = untracked(this.period);
    if (period === null) return;
    const readsShop = untracked(this.readsShop);
    const reading: AnalyticsAddress = {
      span: period.analyticsSpan,
      from: period.fromLocalDate,
      to: toParamOf(period),
      barber: readsShop ? paramOf(untracked(this.pickedScope)) : null,
      location: readsShop ? paramOf(untracked(this.pickedLocation)) : null,
    };
    // NOTHING TO SAY, NO NAVIGATION: the address already reads so.
    const published = untracked(this._published);
    if (published !== null && sameAddress(published, reading)) return;
    this._published.set(reading);
    // After the current task, coalesced, and never in the place of a tap
    // that leaves the page (`injectPageQueryWrite`).
    this.urlWrite.ask();
  }

  /** «Опитай пак» — the same request again. */
  retry(): void {
    this.sent = null;
    this.open(untracked(this.request));
  }

  // ── The request ───────────────────────────────────────────────────────

  private changeReader(reader: ReportReader): void {
    const previous = this.activeReader();
    if (previous === reader) return;
    this.activeReader.set(reader);
    if (reader.userId && reader.settled && reader.scope === AccessScope.None) {
      this.denied(
        PipelineError.fromWire(
          HttpsStatus.PermissionDenied,
          AccessError.denied(StaffCapability.Analytics),
        ),
      );
      return;
    }
    if (!previous || previous.scope === AccessScope.None) return;
    // The first resolution of an existing own-chair link can reuse the same
    // request. Losing or replacing a known link must forget the prior chair.
    if (
      previous.userId === reader.userId &&
      previous.owner === reader.owner &&
      previous.scope === AccessScope.Own &&
      reader.scope === AccessScope.Own &&
      previous.linked === null &&
      reader.linked !== null &&
      (!this._report() || this._report()?.reportScopeBarberId === reader.linked)
    )
      return;
    this.forgetReports();
    this._refusal.set(null);
    this._load.set(AnalyticsLoad.Loading);
  }

  private forgetReports(): void {
    ++this.ticket;
    this.sent = null;
    this.cache.clearCachedReports();
    this.cacheVersion.update((version) => version + 1);
    this._report.set(null);
    this._shape.set(null);
    this._seatRowsHeld.set(false);
    this._goalOpen.set(false);
    this.goalLow.set(null);
    this.goalHigh.set(null);
    this._goalSave.set(AnalyticsGoalSave.Idle);
  }

  private open(request: AnalyticsRequest | null): void {
    if (request === null || !this.visible()) return;
    const sent = this.sent;
    if (sent !== null && sameCall(sent, request)) {
      if (this._load() === AnalyticsLoad.Refused) return;
      // The same call — only the cache key may have arrived (a barber's
      // link): paint from it if nothing is on screen yet.
      if (this._report() === null) this.paint(request);
      this.sent = request;
      return;
    }
    this.sent = request;
    this._report.set(null);
    this._seatRowsHeld.set(false);
    this._refusal.set(null);
    this.paint(request);
    this.send(request);
  }

  /** The cached report for the request, at once — a failed read or none paints nothing. */
  private paint(request: AnalyticsRequest): void {
    if (request.cacheKey === null) return;
    const cached = this.cache.readCachedReport(request.cacheKey);
    if (!cached.ok || cached.value === null) return;
    this._report.set(cached.value);
    this._shape.set({ scope: this.scopeKey(), report: cached.value });
    this._seatRowsHeld.set(false);
    if (this._load() === AnalyticsLoad.Loading) {
      this._load.set(AnalyticsLoad.Refreshing);
    }
  }

  private send(request: AnalyticsRequest): void {
    const ticket = ++this.ticket;
    this._load.set(
      this._report() === null
        ? AnalyticsLoad.Loading
        : AnalyticsLoad.Refreshing,
    );
    void this.calls.requestReport(request.call).then((answer) => {
      if (this.destroyed || ticket !== this.ticket) return;
      // The session may have changed before the effect ran. Reconcile it now
      // so a first chair link can still consume its one outstanding request.
      const reader = this.reader();
      this.changeReader(reader);
      if (ticket !== this.ticket || !this.visible()) return;
      if (answer.ok) {
        if (
          reader.scope === AccessScope.Own &&
          (answer.value.reportScopeBarberId === null ||
            (reader.linked !== null &&
              answer.value.reportScopeBarberId !== reader.linked))
        ) {
          this.denied(
            PipelineError.fromWire(
              HttpsStatus.PermissionDenied,
              AccessError.denied(StaffCapability.Analytics),
            ),
          );
          return;
        }
        this.answered(request, answer.value);
      } else {
        this.refused(answer.error);
      }
    });
  }

  private answered(request: AnalyticsRequest, report: AnalyticsReport): void {
    this._report.set(report);
    this._shape.set({ scope: this.scopeKey(), report });
    this._seatRowsHeld.set(true);
    this._load.set(AnalyticsLoad.Ready);
    // The report's own scope keys it: a barber's names their record even
    // before the session's link has loaded. A full storage is ignored.
    this.cache.writeCachedReport(
      {
        ...request.call,
        scopeBarberIds: report.reportScopeBarberIds,
        scopeLocationIds: report.reportScopeLocationIds,
        userId: request.userId,
      },
      report,
    );
    this.cacheVersion.update((version) => version + 1);
  }

  /**
   * This account may not see these figures: none of its cached reports
   * stays on the device, and the screen shows the refusal.
   */
  private denied(error: PipelineError): void {
    // When the link arrives alongside a refusal, a pending route effect
    // must not issue the same request or repaint a cache. A new reader,
    // a new period or an explicit retry can request a fresh report.
    const refused = this.visible() ? this.sent : null;
    this.forgetReports();
    this.sent = refused;
    this._refusal.set(error);
    this._load.set(AnalyticsLoad.Refused);
  }

  private refused(error: PipelineError): void {
    const code = error.serverErrorCode;
    if (
      error.errorCode === PipelineErrorCode.Unauthenticated ||
      code === AnalyticsErrorCode.Unauthenticated
    ) {
      this.denied(error);
      void this.router.navigate(['/auth'], {
        queryParams: { redirect: SELF_URL },
      });
      return;
    }
    // Who may read the numbers is the server's to say (staff permissions
    // P6): no staff member, nobody on the level, or their own only.
    if (Tag.has(AccessErrorCode, code)) {
      this.denied(error);
      return;
    }
    if (!Tag.has(AnalyticsErrorCode, code)) {
      this._load.set(AnalyticsLoad.Failed);
      return;
    }
    switch (code) {
      case AnalyticsErrorCode.BarberNotLinked:
        this.denied(error);
        return;
      case AnalyticsErrorCode.ScopeUnknown:
        if (untracked(this.pickedScope).length === 0) break;
        // Back to the whole team, which the effect then asks for.
        this._scopeGone.set(true);
        this.pickedScope.set([]);
        return;
      case AnalyticsErrorCode.LocationUnknown:
        if (untracked(this.pickedLocation).length === 0) break;
        // Back to every location, as a barber gone is.
        this._scopeGone.set(true);
        this.pickedLocation.set([]);
        return;
      case AnalyticsErrorCode.PeriodOutOfRange: {
        const routed = untracked(this.routed);
        if (
          untracked(this.pickedPeriod) === null &&
          (routed === null || (routed.span === null && routed.from === null))
        ) {
          break;
        }
        // The day turned while the screen was open: back to this month —
        // the URL's ask included, or the same period would be asked again.
        this.routed.set({ span: null, from: null, to: null });
        this.pickedPeriod.set(null);
        return;
      }
      case AnalyticsErrorCode.Unauthenticated:
      case AnalyticsErrorCode.InvalidInput:
        break;
    }
    this._load.set(AnalyticsLoad.Failed);
  }
}

/** A calendar day from the URL (`LocalDate.parse`); `null` when it names none. */
function dayOfParam(raw: string | null): LocalDate | null {
  const parsed = raw ? LocalDate.parse(raw) : null;
  return parsed !== null && parsed.ok ? parsed.value : null;
}

/** A comma list of ids from the URL, each through its parse — the unreadable ones dropped, sorted, each once. */
function idsOfParam<T extends string>(
  raw: string | null,
  parse: (value: string) => Result<T, unknown>,
): readonly T[] {
  if (!raw) return [];
  const out = new Set<T>();
  for (const part of raw.split(',')) {
    const parsed = parse(part.trim());
    if (parsed.ok) out.add(parsed.value);
  }
  return [...out].sort();
}

/** A list of ids as its URL parameter: comma-joined, absent when none. */
function paramOf(ids: readonly string[]): string | null {
  return ids.length === 0 ? null : ids.join(',');
}
