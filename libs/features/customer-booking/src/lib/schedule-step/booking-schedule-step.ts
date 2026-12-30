import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { bookingVisibleCount } from '../booking-paint';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { map, of, switchMap } from 'rxjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  CLOCK_PORTS,
  SCHEDULING_READ_PORTS,
  WAITLIST_READ_PORTS,
} from '@creativo/infrastructure/ports';
import { ShopZoneService } from '@creativo/features/shop-time';
import {
  type BarberId,
  LocalDate,
  type LocationId,
  type MinuteCount,
  type TimeZone,
} from '@creativo/domains/foundation/primitives';
import {
  BookingCart,
  BookingPolicy,
  type ScheduleSelection,
} from '@creativo/domains/booking/components';
import type { DayWindows } from '@creativo/domains/scheduling/components';
import type { LocalizedText } from '@creativo/domains/catalog/components';
import { Principal } from '@creativo/domains/identity/components';
import { ShopCoverage } from '@creativo/domains/team/components';
import type { ShopNow } from '@creativo/domains/foundation/components';
import {
  AvailabilitySystem,
  LocationClosuresSystem,
  CapacitySystem,
  ShopZoneSystem,
} from '@creativo/domains/scheduling/systems';
import {
  BookingCartSystem,
  type DayQuery,
} from '@creativo/domains/booking/systems';
import { WaitlistSystem } from '@creativo/domains/waitlist/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { AccountStateService } from '@creativo/features/session';
import { formatWeekdayLabels } from '@creativo/ui/foundations/formatting';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { NgTemplateOutlet } from '@angular/common';
import { UiButton, UiPageActions } from '@creativo/ui/menus-and-actions';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiRadiusDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiInteractiveDirective } from '@creativo/ui/inputs';
import {
  UiCalendarGrid,
  UiCalendarScroller,
  UiDateBadge,
} from '@creativo/ui/selection-and-input';
import { BookingFlowStore } from '../booking-flow.store';
import { BookingDayStore } from './booking-day.store';
import { bookingSignInReturnUrl } from '../booking-return-url';
import {
  formatBookingDay,
  formatBookingMonth,
  formatBookingTime,
} from '../booking-wall-clock';
import {
  BookingChromeAccessory,
  BookingStepTitle,
} from '../chrome/booking-chrome.service';
import { BookingStepLayout } from '../step-layout/booking-step-layout';
import { BookingTimeSheet } from './time-sheet/booking-time-sheet';
import {
  type AvailabilityDayCell,
  type AvailabilityMonth,
  type ScheduleDayVm,
  type ScheduleMonthVm,
  buildAvailabilityMonths,
} from './availability-month';

/**
 * Step 3 — when.
 *
 * ### The whole step is one calendar
 * It used to be a paged month grid with a list of times under it, which asked
 * two questions on one screen and answered neither well: the grid was small
 * enough to be an accessory, and paging to next month meant a button press
 * that hid the boundary — the last week of August and the first of September
 * are the same fortnight to someone deciding when to come in.
 *
 * Now the calendar IS the screen: a continuous run of months from today to the
 * booking horizon, its heading scrolling away under the wizard's toolbar and
 * the Mo–Su key pinning beneath it, with cells large enough to be the primary
 * target (`ui-calendar-scroller` + `ui-calendar-grid uiSize="large"`). Times
 * moved into a sheet, reached from the toolbar, which is the same
 * docked-decision shape the services step already uses — one bar, at the
 * bottom, naming the outcome.
 *
 * ### ONE way to answer "when"
 * A day and a time. Tap a day, "Choose time", pick from the sheet.
 *
 * The calendar always selects a single day. The waitlist starts there
 * and lets the client add dates, whole weeks and hours in the sheet.
 *
 * ### The days the projection cannot answer
 * The calendar's grey/live split comes from a coarse per-day capacity
 * projection. It never sees `now`, and it counts a moved visit's own chairs
 * as taken, so today and a move's own day are answered by the real day query
 * instead — see {@link isBookable}.
 *
 * ### A shop that cannot serve the visit says so
 * The grid runs a shop only if it offers every service on the visit, the
 * cart's and the ones a move carries (`shopsServingParty`), because the
 * server refuses a seat at a shop that does not offer its service. The
 * capacity projection knows nothing of services. Left alone, a shop the
 * party cannot be served at would show a calendar of live days whose every
 * sheet says "busy", with a waitlist bell for a shop that will never serve
 * it. So the step asks the same rule first ({@link shopCoverage}): such a shop
 * greys the calendar and SAYS why, with the one tap to a shop that can.
 *
 * ### Everything here is an OFFER
 * The grid is computed in the browser from live geometry. The authority is
 * `commitBooking`, which re-runs the identical engine inside a transaction.
 * A slot that goes while the user is deciding comes back as a bounce on the
 * review step — never a silent success against stale data.
 */
@Component({
  selector: 'lib-booking-schedule-step',
  imports: [
    BookingChromeAccessory,
    BookingStepLayout,
    BookingStepTitle,
    BookingTimeSheet,
    NgTemplateOutlet,
    TranslocoDirective,
    UiButton,
    UiCalendarGrid,
    UiCalendarScroller,
    UiDateBadge,
    UiForegroundStyleDirective,
    UiIcon,
    UiLabel,
    UiInteractiveDirective, // Without this the cells' `uiRadius="capsule"` sits inert in the DOM and
    // the hover ink paints a SQUARE behind a round selected badge — the two
    // states of one control disagreeing about its own shape.
    UiPageActions,
    UiRadiusDirective,
    UiSectionHeader,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './booking-schedule-step.html',
  // The time-pick renders the SHARED select recipe (booking-select.css) — the
  // same pill the services sheet and the bag dock, so the three cannot drift.
  styleUrls: ['./booking-schedule-step.css', '../chrome/booking-select.css'],
  host: { 'data-testid': 'booking-schedule-step' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingScheduleStep {
  private readonly transloco = inject(TranslocoService);
  private readonly clock = inject(CLOCK_PORTS);
  private readonly shopZones = inject(ShopZoneService);
  private readonly scheduling = inject(SCHEDULING_READ_PORTS);
  private readonly days = inject(BookingDayStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly accountState = inject(AccountStateService);

  protected readonly catalog = inject(CatalogContentService);
  protected readonly content = inject(CatalogWording);
  protected readonly store = inject(BookingFlowStore);
  /** The shop-coverage answers, for the template. */
  protected readonly ShopCoverage = ShopCoverage;

  /**
   * Tenant policy, live (`SCHEDULING_READ_PORTS.observePolicy`).
   *
   * The horizon this calendar runs to is a shop's decision, not a constant —
   * and it is the number most visibly on screen here, since it is literally
   * how far the page scrolls. `BookingPolicy.DEFAULT` stands in until it
   * answers and when it cannot be read, as an absent document does, so this
   * reads the same before any admin surface exists.
   */
  protected readonly policy = toSignal(
    this.scheduling
      .observePolicy()
      .pipe(
        map((result) => (result.ok ? result.value : BookingPolicy.DEFAULT)),
      ),
    { initialValue: BookingPolicy.DEFAULT },
  );

  /** The day the client picked — the calendar's selected cell, the sheet's day. */
  protected readonly selectedDay = this.store.selectedLocalDate;

  // An owner can return here from Visits, a notification or a new cart.
  // Only watch the signed-in owner's requests while choosing a new booking.
  private readonly waitlistReads = inject(WAITLIST_READ_PORTS);
  private readonly watchOwner = computed(() => {
    const principal = this.accountState.principal();
    return Principal.isActive(principal) && !this.store.isRescheduling()
      ? principal.userId
      : null;
  });
  private readonly requests = toSignal(
    toObservable(this.watchOwner).pipe(
      switchMap((owner) =>
        owner === null
          ? of(null)
          : this.waitlistReads
              .observeMyWaitlistRequests(owner)
              .pipe(map((result) => ({ owner, result }))),
      ),
    ),
  );
  protected readonly dayWatch = computed(() =>
    this.watchFor(this.selectedDay()),
  );
  protected readonly watchWeeks = computed(() => {
    const day = this.selectedDay(),
      today = this.today(),
      end = this.horizonEnd();
    if (!day || !today || !end) return [];
    return WaitlistSystem.weeks(today, today, end)
      .map((week) =>
        week.filter(
          (date) =>
            BookingCartSystem.servingShopOpenOn(
              this.locations(),
              this.servingShops() ?? [],
              this.store.locationId(),
              date,
            ) && !this.watchFor(date)?.watching,
        ),
      )
      .filter((week) => week.length);
  });
  private watchFor(day: LocalDate | null, dates?: readonly DayWindows[]) {
    const owner = this.watchOwner();
    const cart = this.store.cart();
    const read = this.requests();
    if (owner === null || day === null || cart === null) return null;
    if (read?.owner !== owner) return undefined;
    if (!read.result.ok) return null;
    return WaitlistSystem.dayWatch(
      read.result.value,
      owner,
      cart,
      this.store.locationId(),
      day,
      dates,
    );
  }

  // ── Where ───────────────────────────────────────────────────────────

  protected readonly locations = computed(() => this.catalog.locations());

  private readonly location = computed(() => {
    const chosen = this.store.locationId();
    if (!chosen) return null;
    return (
      this.locations().find((candidate) => candidate.id === chosen) ?? null
    );
  });

  /**
   * The SHOP's zone, never the device's (Law 7.2) — what "now" and "today"
   * are read in. The chosen shop's own; under "any shop", or before the
   * catalogue answers, the first listed shop's; and the deployment's default
   * location's otherwise (`ShopZoneService.defaultZone`). `null` only until
   * that one read has answered.
   *
   * Under "any shop" the shops must agree, and in this tenant they do — a
   * single city. A chain spanning zones would have to render each option in
   * its own shop's clock, which is a different design and a different problem.
   */
  private readonly defaultZone = this.shopZones.defaultZone();

  protected readonly timeZone = computed<TimeZone | null>(() =>
    ShopZoneSystem.zoneOfScope(
      this.location(),
      this.locations().at(0) ?? null,
      this.defaultZone(),
    ),
  );

  /**
   * EVERY active barber — the ROSTER decides who works where, not the barber's
   * editorial `locationIds`.
   */
  private readonly barberIds = computed<readonly BarberId[]>(() =>
    this.catalog.barbers().map((barber) => barber.id),
  );

  /**
   * The chairs the projection is asked about: the barbers the visit's lines
   * accept (`BookingCart.acceptedBarbers`), not every active one.
   *
   * The same reasoning as the shop below, one level down. Asked about every
   * barber, a "same again with Ivan" bag saw every Friday live at Center —
   * Niko and Stefan have room there, Ivan works Mladost that day — and each
   * of those days opened a sheet that could only say "busy" (2026-09-26).
   * A chair no line accepts can never make a day bookable for this visit.
   */
  private readonly capacityBarberIds = computed<readonly BarberId[]>(() => {
    const cart = this.store.cart();
    return cart
      ? BookingCart.acceptedBarbers(cart, this.catalog.barbers())
      : this.barberIds();
  });

  // ── Which shops can serve this visit ────────────────────────────────

  /**
   * The active shops that offer every service on the visit, the cart's and
   * the ones a move carries: `shopsServingParty`, the rule the grid runs a
   * shop by and the server refuses a seat by.
   *
   * `null` until the services and the shops have both answered
   * SUCCESSFULLY (`servicesKnown`, `locationsKnown`): an empty list that is
   * pending or failed is not "no shop serves this".
   *
   * `null` too for an answered list with no active shop in it. The question
   * here is which shops the visit's SERVICES shut out, and with no shop at
   * all no change to the services would open one: «Промени услугите» would
   * send the client round a loop. That is a shop outage, not this notice's.
   */
  private readonly servingShops = computed<readonly LocationId[] | null>(() => {
    const cart = this.store.cart();
    if (
      !cart ||
      !this.catalog.servicesKnown() ||
      !this.catalog.locationsKnown()
    ) {
      return null;
    }
    const shops = this.locations();
    if (shops.length === 0) return null;
    // `BookingCartSystem.shopsServingParty` — the shops, in the order given,
    // that offer every service and have the requested barbers.
    return BookingCartSystem.shopsServingParty(
      BookingCartSystem.partyServicesOf(cart, this.store.availabilityRiders()),
      this.catalog.services(),
      shops.map((shop) => shop.id),
      this.catalog.barbers(),
    );
  });

  /**
   * Can the chosen shop serve this visit, and if not, where can it be?
   *
   * - `SERVED`: the grid answers. Under "any shop" that holds whenever ONE
   *   active shop can, since the grid runs only those.
   * - `ELSEWHERE`: the chosen shop does not offer something on the visit,
   *   and another shop does. The way there is one tap: the shop, when one
   *   alone can serve it, else "any shop", which runs exactly the ones that
   *   can.
   * - `NOWHERE`: no active shop offers everything on the visit together.
   *   Only a change to the services can fix that. A move whose CARRIED seats
   *   no one active shop serves together never gets here: the shell ends it
   *   in the call panel (`MoveSystem.carriedSeatsInReach` asks about all of
   *   them at once), because a change to the client's own services cannot
   *   fix a companion's.
   *
   * A chosen shop that is not on the active list is not this question's to
   * answer (it would read as "does not offer your services", which is not
   * why), so it counts as served.
   */
  protected readonly shopCoverage = computed<ShopCoverageVerdict>(() => {
    // The verdict is `BookingCartSystem.shopCoverage`'s; this names the shops.
    const chosenShop = this.location();
    const answer = BookingCartSystem.shopCoverage(
      this.servingShops(),
      this.store.locationId(),
      chosenShop !== null,
    );
    if (answer.shopCoverage === ShopCoverage.Nowhere) return NOWHERE;
    // `ELSEWHERE` only ever answers a chosen shop that is listed
    // (`chosenListed`), so the shop is in hand past this line.
    if (answer.shopCoverage === ShopCoverage.Served || chosenShop === null) {
      return SERVED;
    }

    const targetId = answer.targetId;
    const target =
      targetId === null
        ? undefined
        : this.locations().find((shop) => shop.id === targetId);
    return {
      shopCoverage: ShopCoverage.Elsewhere,
      shop: this.shopName(chosenShop),
      target: target
        ? { locationId: target.id, name: this.shopName(target) }
        : null,
    };
  });

  /**
   * `shopCoverage` as the calendar needs it: a boolean, so a fresh notice
   * for the same answer (a locale change renames the shops) does not
   * re-derive every cell of the run.
   */
  private readonly shopServed = computed(
    () => this.shopCoverage().shopCoverage === ShopCoverage.Served,
  );

  private shopName(shop: { readonly name: LocalizedText }): string {
    return this.content.text(shop.name);
  }

  /**
   * Take the visit to a shop that can serve it: the one the notice names,
   * or "any shop" (`null`), which runs every shop that can. The day and the
   * time are dropped with the shop, as on the location step.
   */
  protected switchShop(locationId: LocationId | null): void {
    this.store.selectLocation(locationId);
  }

  // ── When ────────────────────────────────────────────────────────────

  /**
   * "Now" on the shop's wall clock (`ShopNow`) — what the day query's lead
   * time floors against and what today is: one clock reading
   * (`CLOCK_PORTS`), read in the shop's zone.
   */
  private readonly shopNow = computed<ShopNow | null>(() => {
    const zone = this.timeZone();
    return zone === null
      ? null
      : ZonedTimeSystem.shopNow(this.clock.nowUtcMs(), zone);
  });

  /** Today's shop day. */
  protected readonly today = computed<LocalDate | null>(
    () => this.shopNow()?.localDate ?? null,
  );

  /** The last bookable day — the policy's own calendar walk, in months. */
  private readonly horizonEnd = computed<LocalDate | null>(() => {
    const today = this.today();
    return today ? BookingPolicy.horizonEndFrom(this.policy(), today) : null;
  });

  private readonly rawMonths = computed<readonly AvailabilityMonth[]>(() => {
    const today = this.today();
    const horizonEnd = this.horizonEnd();
    if (!today || !horizonEnd) return [];
    return buildAvailabilityMonths({
      today,
      horizonEnd,
      capacityByDay: this.capacityByDay(),
    });
  });

  /**
   * The spine, with every per-cell fact already resolved.
   *
   * Selection is deliberately NOT in here. Everything else — the label, the
   * resting state, bookability — depends only on the data, so it is computed
   * once per capacity/locale change instead of once per cell per
   * change-detection cycle. The template used to call `dayState`, `dayAria`,
   * `isBookable` and `hasWindows` per cell, and `dayAria` ran an
   * `Intl.format` AND a translation each time, so a single tap on a day
   * re-derived ~200 aria labels before the new selection could paint. Leaving
   * selection out is what keeps this cheap: a tap changes one signal that the
   * template answers with a string compare, and this whole computed does not
   * re-run at all.
   */
  private readonly visibleMonths = bookingVisibleCount(
    computed(() => this.rawMonths().length),
    1,
  );
  // Keep the labels of each painted month when the next month appears.
  // A capacity or locale change still invalidates the relevant facts.
  private readonly monthPages = computed(() =>
    this.rawMonths().map((month) =>
      computed<ScheduleMonthVm>(() => ({
        ...month,
        weeks: month.weeks.map((week) =>
          week.map((cell) => (cell === null ? null : this.describe(cell))),
        ),
      })),
    ),
  );
  protected readonly months = computed(() =>
    this.monthPages()
      .slice(0, this.visibleMonths())
      .map((page) => page()),
  );

  /** One cell's resting facts — everything except whether it is selected. */
  private describe(cell: AvailabilityDayCell): ScheduleDayVm {
    // A shop that cannot serve the visit has no bookable day, whatever its
    // chairs say: the grid runs nothing there (`shopCoverage`).
    const served =
      this.shopServed() &&
      !LocationClosuresSystem.closedOn(this.location(), cell.localDate);
    const bookable = served && this.isBookable(cell);
    // A watch snapshots a new cart. It cannot retain a move's appointment
    // identity or its carried seats when an alert brings the person back.
    const waitlist =
      !bookable &&
      !this.store.isRescheduling() &&
      served &&
      !cell.outOfRange &&
      this.capacityQuery() !== null &&
      this.capacityEntries()?.ok === true &&
      BookingCartSystem.servingShopOpenOn(
        this.locations(),
        this.servingShops() ?? [],
        this.store.locationId(),
        cell.localDate,
      );
    const date = formatBookingDay(cell.localDate, this.content.locale());
    return {
      localDate: cell.localDate,
      dayOfMonth: cell.dayOfMonth,
      isToday: cell.isToday,
      bookable,
      waitlist,
      state: bookable ? 'plain' : waitlist ? 'outside' : 'unavailable',
      aria: this.transloco.translate(this.dayWord(bookable, waitlist), {
        date,
      }),
    };
  }

  private dayWord(bookable: boolean, waitlist: boolean): string {
    if (bookable) return 'booking.schedule.dayFree';
    return waitlist
      ? 'booking.schedule.dayFull'
      : 'booking.schedule.dayUnavailable';
  }

  /**
   * "Август", "Септември 2027" (`formatBookingMonth`). The year is stated
   * only when it is not this one — "August" needs no qualification in
   * August, and "August 2026" on every heading is noise that the scroll
   * position already answers. Takes the anchor structurally, so the raw
   * month and its VM both fit.
   */
  protected monthLabel(month: { readonly anchor: LocalDate }): string {
    const today = this.today();
    return formatBookingMonth(
      month.anchor,
      today !== null &&
        LocalDate.parts(today).year !== LocalDate.parts(month.anchor).year,
      this.content.locale(),
    );
  }

  /** Mon-first weekday initials, localized — labels are never modeled as data. */
  protected readonly weekdayLabels = computed(() =>
    formatWeekdayLabels(this.content.locale()),
  );

  // ── Live reads ──────────────────────────────────────────────────────

  /**
   * ONE capacity query for the whole run, not one per month.
   *
   * Derived from today and the horizon rather than from `months()` — `months()`
   * is built FROM this query's result, so reading it here would make the query
   * depend on its own output.
   */
  private readonly capacityQuery = computed<CapacityQuery | null>(() => {
    const from = this.today();
    const to = this.horizonEnd();
    const barberIds = this.capacityBarberIds();
    if (!from || !to || barberIds.length === 0) return null;
    // The run is today through the horizon; a horizon before today asks
    // nothing (a day nobody may book can only ever answer "no").
    if (LocalDate.compare(to, from) < 0) return null;
    return { locationId: this.capacityLocationId(), from, to, barberIds };
  });

  /**
   * The shop the projection is asked about: the chosen one or, under "any
   * shop", the ONE active shop that can serve the visit when only one can.
   *
   * The projection knows nothing of services, and the grid runs only the
   * shops that can serve the party. Asked about every shop, it would mark a
   * day live for chairs at a shop the grid never runs for this visit, and
   * that day's sheet could only say "busy". With several serving shops among
   * more, the projection still counts them all: it takes one shop or every
   * shop, and the sheet stays the authority.
   */
  private readonly capacityLocationId = computed<LocationId | null>(() => {
    const chosen = this.store.locationId();
    if (chosen !== null) return chosen;
    const serving = this.servingShops();
    return serving !== null && serving.length === 1
      ? (serving[0] ?? null)
      : null;
  });

  /**
   * The `capacity/{YYYY-MM}` month documents the run reads — two or three,
   * however many barbers the shop has. The listener set depends only on
   * the RANGE: the barbers and the shop are applied in {@link capacityByDay}.
   */
  private readonly capacityMonths = computed(() => {
    const query = this.capacityQuery();
    return query === null
      ? null
      : LocalDate.monthKeysBetween(query.from, query.to);
  });

  /** The months' entries, live — re-subscribed only when the MONTHS change (`BookingDayStore`). */
  private readonly capacityEntries = this.days.capacityEntries(
    this.capacityMonths,
  );
  protected readonly capacityFailed = computed(
    () => this.capacityEntries()?.ok === false,
  );

  /**
   * Per-day free minutes across the run — the calendar's markers
   * (`CapacityEntry.freeMinutesOn` over the month documents): the barbers
   * the bag accepts, at the shop asked about.
   */
  private readonly capacityByDay = computed<
    ReadonlyMap<LocalDate, MinuteCount>
  >(() => {
    const query = this.capacityQuery();
    const entries = this.capacityEntries();
    if (query === null || !entries?.ok) return new Map();
    return CapacitySystem.freeMinutesByDay(
      entries.value,
      query.from,
      query.to,
      query.barberIds,
      query.locationId,
    );
  });

  // ── Bookability ─────────────────────────────────────────────────────

  /**
   * Can this day still be booked?
   *
   * The cheap capacity projection answers every day but the ones it CANNOT
   * answer, which are asked the real day query instead ({@link exactDays}).
   * Until that answer lands, today stays live (so it does not flicker grey
   * and back on every load) and every other day keeps the projection.
   */
  private isBookable(cell: AvailabilityDayCell): boolean {
    return AvailabilitySystem.dayBookable(
      !cell.outOfRange,
      this.exactAnswers()?.get(cell.localDate) ?? null,
      cell.isToday,
      cell.freeMinutes,
    );
  }

  /**
   * The days the projection cannot answer, each asked the REAL day query,
   * the same engine the time sheet runs:
   * - TODAY, the one day the clock matters to. `observeRangeCapacity`
   *   reports a coarse free-minute total per day and never sees `now`, so at
   *   21:00 today still looked as open as it did at 09:00: a tappable day
   *   whose sheet then had nothing in it.
   * - the day the visit being MOVED sits on now. The projection counts the
   *   visit's own chairs as taken, while its own seats never block its own
   *   move, so a day it alone fills may still take it. Only the exact query,
   *   the release included, can say, and it says exactly what the sheet will
   *   show. A projection-free "keep it tappable" would promise a sheet that
   *   is empty whenever the release is not honoured.
   */
  private readonly exactDays = computed<readonly LocalDate[]>(() => {
    const today = this.today();
    if (!today) return [];
    const days: LocalDate[] = [today];
    // The day the moved visit's chairs stand on, when it still has a cell.
    const moving = this.store.moveLocalDate();
    if (
      moving !== null &&
      this.store.moveRelease().length > 0 &&
      LocalDate.compare(moving, today) >= 0 &&
      !days.includes(moving)
    ) {
      days.push(moving);
    }
    return days;
  });

  /**
   * One day query per exact day. Worth it: today is the difference between
   * "grey because the shop is closed" and "tappable at 22:00 and lying about
   * it", and a move's own day is the one it most often lands back on.
   */
  private readonly exactQueries = computed<readonly DayQuery[] | null>(() => {
    const cart = this.store.cart();
    const now = this.shopNow();
    if (!cart || !now) return null;
    return this.exactDays().map((localDate) => ({
      cart,
      services: this.catalog.services(),
      // The PUBLIC barber records: pool and working period ride along (D3).
      barbers: this.catalog.barbers(),
      locationId: this.store.locationId(),
      localDate,
      policy: this.policy(),
      now,
      // Everybody a MOVE carries, pinned to the party's start, for the
      // engine's rider check (`AvailabilityQuery.riders`): a start where one
      // of them cannot sit is not offered, because the server would refuse
      // it (`BOOKING_RESCHEDULE_CARRIED_SEAT_UNPLACEABLE`).
      riders: this.store.availabilityRiders(),
      // …and the visit's own chairs, handed back: its own seats never block
      // its own move, for the cart's lines and the riders alike.
      release: this.store.moveRelease(),
      releaseLocalDate: this.store.moveLocalDate(),
      shops: this.catalog.locations(),
    }));
  });

  /** Each exact day's raw documents, live — re-subscribed only when WHICH documents changes (`BookingDayStore`). */
  private readonly exactDocs = this.days.daysDocs(
    computed(
      () =>
        this.exactQueries()?.map((query) =>
          BookingCartSystem.dayDocsKey(query),
        ) ?? null,
    ),
  );

  /**
   * Each exact day's answer, by day key, once all of them have answered:
   * the day's arrangements, derived from its documents by the systems
   * (`BookingCartSystem.dayOptions`). A day whose read failed offers nothing.
   */
  private readonly exactAnswers = computed<ReadonlyMap<
    LocalDate,
    boolean
  > | null>(() => {
    const queries = this.exactQueries();
    const docs = this.exactDocs();
    if (queries === null || docs === null) return null;
    const answers = new Map<LocalDate, boolean>();
    for (const query of queries) {
      const key = BookingCartSystem.dayDocsKey(query);
      const read = docs.find((entry) =>
        entry.ok
          ? BookingCartSystem.sameDayDocsKey(entry.value.key, key)
          : false,
      );
      const failed = docs.find((entry) => !entry.ok);
      if (read === undefined || !read.ok) {
        // Not answered for THIS question yet — loading, unless a read failed.
        if (failed === undefined) return null;
        answers.set(query.localDate, false);
        continue;
      }
      answers.set(
        query.localDate,
        BookingCartSystem.dayOptions(query, read.value).length > 0,
      );
    }
    return answers;
  });

  // ── Commands ────────────────────────────────────────────────────────

  protected selectDay(cell: ScheduleDayVm): void {
    if (!cell.bookable && !cell.waitlist) return;
    this.store.selectDay(cell.localDate);
    if (cell.waitlist) this.timeOpen.set(true);
  }

  protected async watchSelectedDay(
    dates: readonly DayWindows[],
  ): Promise<void> {
    if (
      this.store.pending() ||
      this.store.isRescheduling() ||
      !dates.length ||
      dates.length > this.policy().maxFlexibleDays
    )
      return;
    const watch = this.watchFor(dates[0]?.localDate ?? null, dates);
    if (watch === undefined || watch?.watching) return;
    this.store.watchDays(dates);

    if (!Principal.isActive(this.accountState.principal())) {
      // The same return the review step builds, sources and all — see
      // `bookingSignInReturnUrl`.
      await this.router.navigate(['/auth'], {
        queryParams: {
          redirect: bookingSignInReturnUrl(this.router, this.router.url),
        },
      });
      return;
    }
    await this.store.submitWaitlist(watch?.priorWithdrawals);
  }

  /**
   * Bring TODAY into view — the way back from a long scroll, and where the
   * step opens.
   *
   * Anchored on today's own cell rather than on its month. The run starts at
   * the 1st because a month grid that begins mid-month is not a month grid,
   * but that means the current month is mostly days nobody can book — on the
   * 31st, an entire screen of grey before anything tappable. Landing on the
   * cell puts the first bookable day where the eye already is; `scroll-margin`
   * in the stylesheet keeps it clear of the pinned weekday row.
   */
  protected scrollToToday(
    behavior: ScrollBehavior = 'smooth',
    block: ScrollLogicalPosition = 'start',
  ): void {
    afterNextRender(
      () => {
        const today = this.today();
        const cell = this.host.nativeElement.querySelector(
          `[data-day-key="${today}"]`,
        );
        // jsdom has no layout and no `scrollIntoView` — this is polish, and
        // polish never throws in an environment that cannot do it.
        if (!cell) return;
        if (
          block === 'nearest' &&
          typeof IntersectionObserver !== 'undefined'
        ) {
          // On entry the cell usually already fits. Check after layout, and
          // leave a day the person selected in the meantime alone.
          const observer = new IntersectionObserver(
            ([entry]) => {
              observer.disconnect();
              if (
                entry &&
                entry.intersectionRatio < 1 &&
                cell.isConnected &&
                !this.selectedDay()
              ) {
                cell.scrollIntoView?.({ block, behavior });
              }
            },
            { threshold: 1 },
          );
          observer.observe(cell);
          this.destroyRef.onDestroy(() => observer.disconnect());
        } else {
          cell.scrollIntoView?.({ block, behavior });
        }
      },
      { injector: this.injector },
    );
  }

  /**
   * Open on today, unless the user already chose a day.
   *
   * `nearest`, NOT `start`: on the 1st, today is already in the first row, and
   * forcing it to the top of the scroll box scrolled the step's own heading
   * away before the user had touched anything — the screen opened with its
   * title already collapsed into the bar and half a row of dates dissolving
   * under it. `nearest` scrolls the minimum, which is nothing at all when
   * today is on screen. The BUTTON still uses `start`, because a deliberate
   * "back to today" from three months out should land today at the top.
   *
   * Coming back from review must land where they left off — the same reason
   * the machine keeps the location across a step back. The jump is
   * unanimated: there is nothing on screen yet for an animation to explain.
   */
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    if (this.selectedDay() === null) this.scrollToToday('auto', 'nearest');

    // A waitlist match landed here through its notification: the freed day
    // is already selected — open its times without another tap, because the
    // notification promised a live search, not homework.
    if (this.store.consumeWaitlistArrival() && this.selectedDay() !== null) {
      this.timeOpen.set(true);
    }

    // A restored draft's days are judged against the shop's TODAY once this
    // step has one — the draft holds no zone (Law 7.2), and this is the
    // screen that reads it. Once per restore; the store keeps the rule. A
    // picked day the settle has just dropped as gone by leaves the step with
    // no day — so it opens on today, as a flow with none picked does above
    // (the scroll decided AFTER the settle, not before it).
    effect(() => {
      const today = this.today();
      if (today === null) return;
      untracked(() => {
        const before = this.selectedDay();
        const saved = this.store.settleLapsedDays(today);
        const first = saved[0];
        if (first && !this.store.isRescheduling()) {
          if (!saved.some((entry) => entry.localDate === this.selectedDay()))
            this.store.selectDay(first.localDate);
          this.restoredDays.set(saved);
          this.timeOpen.set(true);
        } else if (before !== null && this.selectedDay() === null) {
          this.scrollToToday('auto', 'nearest');
        }
      });
    });
  }

  // ── The sheet ───────────────────────────────────────────────────────

  protected readonly timeOpen = signal(false);
  protected readonly restoredDays = signal<readonly DayWindows[]>([]);

  protected closeTimeSheet(): void {
    this.timeOpen.set(false);
    this.restoredDays.set([]);
  }

  /** What the time sheet is about: the chosen day, in the shop's zone. */
  protected readonly sheet = computed<{
    readonly day: LocalDate;
    readonly zone: TimeZone;
  } | null>(() => {
    const day = this.selectedDay();
    const zone = this.timeZone();
    return day === null || zone === null ? null : { day, zone };
  });

  /**
   * Is there anything for the sheet to be ABOUT yet?
   *
   * One day in single mode, at least one declared day in multi-select. The
   * pick is present in both modes and only ever changes its enabled state —
   * a control that vanishes when you toggle a neighbouring one is the bar
   * churn this step was rebuilt to stop.
   *
   * Never at a shop that cannot serve the visit (`shopCoverage`): its sheet
   * could only say "busy" and offer a waitlist for times that shop will
   * never have for this party.
   */
  protected readonly canOpenTimes = computed(
    () => this.sheet() !== null && this.shopServed(),
  );

  // ── The forward move ────────────────────────────────────────────────

  /**
   * The arrangement the time sheet's Confirm handed back — WHERE, WHEN and by
   * whom, ready for the machine.
   *
   * Held here rather than dispatched by the sheet itself because confirming a
   * time is no longer the step's exit: the CTA below is, exactly as on the
   * services step, where the sheet configures and the bar advances. Validity
   * is re-derived against the store's own start (below) so a `slot_unavailable`
   * bounce — which clears the start — cannot leave a stale offer armed.
   */
  private readonly pendingSelection = signal<ScheduleSelection | null>(null);

  /** The pending arrangement, IF it still describes the chosen start. */
  private readonly validSelection = computed<ScheduleSelection | null>(() => {
    const selection = this.pendingSelection();
    const day = this.store.selectedLocalDate();
    const start = this.store.selectedStartMinutes();
    if (!selection || day === null || start === null) return null;
    return selection.localDate === day && selection.startMinutes === start
      ? selection
      : null;
  });

  /**
   * What the time-pick states: the chosen time, or the question. The DAY is
   * already answered by the calendar behind it, so the pill only ever has to
   * carry the hour.
   */
  protected readonly timePickLabel = computed(() => {
    const selection = this.validSelection();
    return selection
      ? formatBookingTime(
          selection.localDate,
          selection.startMinutes,
          this.content.locale(),
        )
      : this.transloco.translate('booking.schedule.chooseTime');
  });

  /**
   * A plain forward move, like every other step — the time question lives in
   * the pick above it.
   */
  protected readonly forwardLabel = computed(() =>
    this.transloco.translate('booking.continue'),
  );

  /**
   * A time, in both modes. Multi-select widens the SEARCH, not what counts as
   * an answer: the machine's `select_schedule` takes one arrangement either
   * way, and "3 days declared" is not something the review step can show.
   */
  protected readonly forwardBlocked = computed(
    () => this.validSelection() === null,
  );

  protected advance(): void {
    const selection = this.validSelection();
    if (selection) this.store.selectSchedule(selection);
  }

  /** The sheet's Confirm: keep the offer, arm the CTA, put the sheet away. */
  protected onTimeConfirmed(selection: ScheduleSelection): void {
    this.pendingSelection.set(selection);
    this.closeTimeSheet();
  }
}

/** What the calendar's capacity markers are asked — see `BookingScheduleStep.capacityQuery`. */
interface CapacityQuery {
  readonly locationId: LocationId | null;
  readonly from: LocalDate;
  readonly to: LocalDate;
  readonly barberIds: readonly BarberId[];
}

/** The answer to `shopCoverage` (the `ShopCoverage` dictionary of
 *  `@creativo/domains/<owner>/components`, decided by `BookingCartSystem.shopCoverage`), with
 *  what the notice names. */
type ShopCoverageVerdict =
  | { readonly shopCoverage: typeof ShopCoverage.Served }
  | {
      readonly shopCoverage: typeof ShopCoverage.Elsewhere;
      /** The chosen shop's name. */
      readonly shop: string;
      /** The one shop that can serve it, or `null` for "any shop". */
      readonly target: {
        readonly locationId: LocationId;
        readonly name: string;
      } | null;
    }
  | { readonly shopCoverage: typeof ShopCoverage.Nowhere };

const SERVED: ShopCoverageVerdict = { shopCoverage: ShopCoverage.Served };
const NOWHERE: ShopCoverageVerdict = { shopCoverage: ShopCoverage.Nowhere };
