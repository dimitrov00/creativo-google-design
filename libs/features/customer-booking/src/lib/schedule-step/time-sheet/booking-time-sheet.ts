import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RouterLink } from '@angular/router';
import { CLOCK_PORTS } from '@creativo/infrastructure/port-tokens';
import { type DaypartWord, daypartWords } from '@creativo/infrastructure/i18n';
import {
  LocalDate,
  type BarberId,
  type CartLineId,
  type LocationId,
  type MinuteOfDay,
  type SeatKeyText,
  type TimeZone,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

import {
  type BookingPolicy,
  type MoveRider,
  ScheduleSelection,
  type SeatAssignment,
} from '@creativo/domains/booking/components';
import type { DayWindows } from '@creativo/domains/scheduling/components';
import { Daypart, type ShopNow } from '@creativo/domains/foundation/components';
import {
  type AvailabilityAssignment,
  AvailabilitySystem,
} from '@creativo/domains/scheduling/systems';
import {
  BookingCartSystem,
  CartAddOnSystem,
  type CartLocatedOption,
  type DayQuery,
  MoveSystem,
} from '@creativo/domains/booking/systems';
import {
  type WaitlistPreference,
  type WaitlistClockFields,
  WaitlistClockIssue,
  WaitlistPreferencesSystem,
  WaitlistPreset,
} from '@creativo/domains/waitlist/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { ClockClosing, formatClock } from '@creativo/ui/foundations/formatting';
import { UiAsyncImage, UiDateTile } from '@creativo/ui/content';
import {
  UiMonthPicker,
  UiChoiceMenu,
  type UiChoiceOption,
  UiTimeField,
} from '@creativo/ui/selection-and-input';
import {
  UiModalSheet,
  UiSheetLeading,
  UiHeadlineMedia,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiInteractiveDirective, UiLinkDirective } from '@creativo/ui/inputs';

import { SessionIdentityService } from '@creativo/features/shell';
import { BookingFlowStore } from '../../booking-flow.store';
import { bookingErrorMessage } from '../../review-step/booking-error-message';
import { BookingDayStore } from '../booking-day.store';
import {
  barberNameOf,
  bookerLabelOf,
  personLabelOf,
} from '../../booking-people.words';
import {
  bookingWatchWeek,
  formatBookingDay,
  formatBookingTime,
} from '../../booking-wall-clock';
import { SEAT_ARRANGEMENT_WORDS } from '../../booking-words';

/** A run of start times sharing a part of the day (`Daypart.of`). */
interface DaypartVm {
  /** Its catalogue key segment (`booking.schedule.daypart.morning`, …) — the one i18n table's word. */
  readonly key: DaypartWord;
  readonly starts: readonly StartVm[];
}

/**
 * One arrangement, at its shop, and the instant its party starts — the
 * `data-start` the e2e suite reads the booked instant from
 * ({@link timedOptionsOf}).
 */
export interface TimedOption {
  readonly located: CartLocatedOption;
  readonly startUtcMs: UtcEpochMs;
}

interface StartVm {
  readonly key: string;
  /** The party's start, a minute of the shop day — what the pick holds. */
  readonly startMinutes: MinuteOfDay;
  /** The same start as an instant — the DOM's `data-start`, nothing else. */
  readonly startUtcMs: UtcEpochMs;
  readonly locationId: LocationId;
  readonly label: string;
  /**
   * Which shop this time is at — rendered only under "any shop", where two
   * shops can offer the same minute and they are different appointments.
   */
  readonly shopName: string | null;
}

/** One line of the "who, and when" explanation under the chosen time. */
interface ArrangementLineVm {
  readonly barberName: string;
  readonly personLabel: string;
  readonly timeLabel: string;
}

/**
 * The times available on ONE chosen day.
 *
 * ### Why a sheet and not the page
 * The calendar is the page now. Times were previously a list under a small
 * grid, which meant the screen asked "which day?" and "which time?" at once
 * and gave neither enough room — and the list pushed the grid off-screen the
 * moment a busy day produced twenty-eight chips. As a sheet the times arrive
 * over the day you tapped, which is also the shape the services step already
 * uses for its own detail decision.
 *
 * The bell opens a review in this sheet. It starts with the selected
 * date. Each extra date can carry its own time windows. Going back
 * keeps the time choices and does not create a request.
 *
 * ### Times are grouped by daypart, never listed flat
 * Twenty-eight starts in one run is a wall. Morning / afternoon / evening is
 * how people actually say it, and it is the grouping iOS uses wherever times
 * are offered in bulk. Each group renders only when it has something, so an
 * evening-only barber does not show two empty headings.
 *
 * ### The arrangement line is not decoration
 * With more than one person the engine may serve the party in parallel or
 * back-to-back, and the user never picks a "mode" (owner ruling 2026-07-29).
 * What they DO need is to know which one they just chose — "both at 14:00" and
 * "you at 14:00, Maria at 14:45" are different afternoons. The line states it
 * plainly rather than making them infer it from a summary later.
 */
@Component({
  selector: 'lib-booking-time-sheet',
  imports: [
    RouterLink,
    TranslocoDirective,
    UiAsyncImage,
    UiHeadlineMedia,
    UiFrameDirective,
    UiButton,
    UiMonthPicker,
    UiSheetLeading,
    UiTimeField,
    UiChoiceMenu,
    UiForegroundStyleDirective,
    UiIcon,
    UiLabel,
    UiInteractiveDirective,
    UiLinkDirective,
    UiDateTile,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSectionHeader,
    UiSheetActionBar,
    UiSheetHeadline,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './booking-time-sheet.html',
  styleUrl: './booking-time-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped for the same reason the bag sheet is: the rows reach DS
  // internals stamped by `UiListRow`'s own template, which never carry this
  // component's `_ngcontent` attribute. Every selector stays `booking-time`-
  // prefixed for it.
  encapsulation: ViewEncapsulation.None,
})
export class BookingTimeSheet {
  private readonly transloco = inject(TranslocoService);
  private readonly identity = inject(SessionIdentityService);
  private readonly clock = inject(CLOCK_PORTS);
  // The policy arrives as an INPUT now: the step already observes it for the
  // horizon its calendar runs to, and a sheet re-subscribing to the same port
  // could render one horizon while the grid behind it renders another. The
  // day's documents come through the flow's shop-day reads.
  private readonly days = inject(BookingDayStore);

  protected readonly catalog = inject(CatalogContentService);
  protected readonly content = inject(CatalogWording);
  protected readonly store = inject(BookingFlowStore);

  /** The shop day this sheet is about. */
  readonly day = input.required<LocalDate>();
  readonly watching = input(false);
  readonly checkingWatch = input(false);
  /** The shop's zone — "now" for the lead time, and the `data-start` instants. */
  readonly zone = input.required<TimeZone>();
  readonly policy = input.required<BookingPolicy>();
  readonly dismissed = output<void>();

  /**
   * The confirmed arrangement. The sheet CONFIGURES and the step ADVANCES —
   * the same split the services step keeps with its detail sheet. Dispatching
   * `select_schedule` from here would make Confirm the step's exit and leave
   * the bar's own CTA with nothing to do.
   */
  readonly confirmed = output<ScheduleSelection>();

  readonly watchWeeks = input<readonly (readonly LocalDate[])[]>([]);
  readonly restoredDays = input<readonly DayWindows[]>([]);
  readonly watch = output<readonly DayWindows[]>();
  protected readonly reviewing = linkedSignal<boolean, boolean>({
    source: () =>
      (this.hasNoTimes() || this.restoredDays().length > 0) &&
      !this.store.isRescheduling() &&
      !this.watching() &&
      !this.checkingWatch(),
    computation: (empty, previous) => empty || previous?.value === true,
  });
  // An entry can become ineligible while the sheet is open in another tab.
  private readonly entries = linkedSignal<
    readonly (readonly LocalDate[])[],
    readonly WaitlistPreference[]
  >({
    source: this.watchWeeks,
    computation: (weeks, previous) => {
      const current = previous?.value ?? this.initialEntries();
      return current.filter((entry) =>
        weeks.some((week) => week.includes(entry.localDate)),
      );
    },
  });
  private initialEntries(): readonly WaitlistPreference[] {
    const saved = this.restoredDays();
    if (!saved.length)
      return WaitlistPreferencesSystem.select([this.day()], []);
    return saved.map((day) => {
      const waitlistPreset = WaitlistPreferencesSystem.presetFor(day);
      return {
        localDate: day.localDate,
        waitlistPreset,
        fields:
          waitlistPreset === WaitlistPreset.Custom
            ? day.windows.map((range) => ({
                from: formatClock(range.startMinutes, ClockClosing.EndOfDay),
                until: formatClock(range.endMinutes, ClockClosing.EndOfDay),
              }))
            : [],
      };
    });
  }
  protected readonly validated = computed(() =>
    WaitlistPreferencesSystem.validate(this.entries()),
  );
  protected readonly preset = WaitlistPreset;
  protected readonly incomplete = WaitlistClockIssue.Incomplete;
  protected readonly rows = computed(() =>
    this.entries().map((entry) => ({
      ...entry,
      label: formatBookingDay(entry.localDate, this.content.locale()),
      tile: LocalDate.parts(entry.localDate),
      issue: this.validated().issues.get(entry.localDate),
    })),
  );
  protected readonly presets = computed<readonly UiChoiceOption[]>(() => {
    this.content.locale();
    const t = (key: string) => this.transloco.translate(key);
    return [
      {
        id: WaitlistPreset.Any,
        testId: 'booking-watch-any',
        label: t('booking.waitlisted.any'),
      },
      ...Daypart.ALL.map((part) => {
        // eslint-disable-next-line security/detect-object-injection -- closed Daypart union.
        const word = daypartWords[part];
        return {
          id: part,
          testId: 'booking-watch-' + word,
          label: t('booking.schedule.daypart.' + word),
        };
      }),
      {
        id: WaitlistPreset.Custom,
        testId: 'booking-watch-custom',
        label: t('booking.waitlisted.custom'),
      },
    ];
  });
  protected readonly editingDates = signal(false);
  protected readonly selectedDates = linkedSignal<
    readonly (readonly LocalDate[])[],
    readonly LocalDate[]
  >({
    source: this.watchWeeks,
    computation: (weeks, previous) =>
      (previous?.value ?? []).filter((date) =>
        weeks.some((week) => week.includes(date)),
      ),
  });
  protected readonly enabledDays = computed(() => this.watchWeeks().flat());
  protected readonly opensOn = signal<LocalDate | null>(null);
  private readonly weekAnchor = signal<LocalDate | null>(null);
  protected readonly shopToday = computed(() => this.now().localDate);
  protected readonly services = computed(() => {
    const catalogue = this.catalog.serviceVms();
    const ids = new Set(
      this.store
        .cart()
        ?.cartSeats.flatMap((seat) => seat.lines.map((line) => line.serviceId)),
    );
    const chosen = catalogue.filter((item) => ids.has(item.id));
    return {
      cover: chosen[0]?.coverSrc,
      label: chosen.map((item) => this.content.text(item.name)).join(' · '),
    };
  });
  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly watchButton = viewChild('watchButton', {
    read: ElementRef<HTMLElement>,
  });
  private readonly prompt = viewChild('prompt', {
    read: ElementRef<HTMLElement>,
  });
  private readonly addDayButton = viewChild('addDayButton', {
    read: ElementRef<HTMLElement>,
  });
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private fromPrompt = false;
  private readonly timeButtons = viewChildren('timeButton', {
    read: ElementRef<HTMLElement>,
  });
  protected showTimes(focusTime?: StartVm): void {
    this.reviewing.set(false);
    this.watchAttempted.set(false);
    this.focusPane(false, focusTime);
  }

  // The pane replaces the active button. Wait for its layout before moving
  // focus, and ignore an obsolete handoff after a fast Back or dismissal.
  private focusPane(reviewing: boolean, focusTime?: StartVm): void {
    afterNextRender(
      () =>
        requestAnimationFrame(() => {
          const heading = this.heading()?.nativeElement;
          if (!heading?.isConnected || this.reviewing() !== reviewing) return;
          const target = reviewing
            ? heading
            : ((focusTime
                ? this.timeButtons().find(
                    (button) =>
                      button.nativeElement.dataset['start'] ===
                        String(focusTime.startUtcMs) &&
                      button.nativeElement.dataset['shop'] ===
                        focusTime.locationId,
                  )
                : this.fromPrompt
                  ? this.prompt()
                  : this.watchButton()
              )?.nativeElement ?? heading);
          // A time can be below the fold at enlarged text sizes. Let the
          // browser bring that row into view, using its scroll margins.
          if (focusTime || (this.fromPrompt && !reviewing)) {
            target.focus({ preventScroll: true });
            target.scrollIntoView?.({ block: 'center' });
          } else {
            heading.scrollIntoView?.({ block: 'start' });
            target.focus({ preventScroll: true });
          }
        }),
      { injector: this.injector },
    );
  }
  protected readonly weekChoice = computed(() => {
    const anchor = this.weekAnchor();
    const week =
      anchor && this.watchWeeks().find((dates) => dates.includes(anchor));
    if (!week || week.length < 2 || week.length > this.policy().maxFlexibleDays)
      return null;
    return {
      range: bookingWatchWeek(week, this.content.locale()),
      selection: WaitlistPreferencesSystem.weekSelection(
        this.selectedDates(),
        week,
      ),
    };
  });

  protected openDates(): void {
    const selected = this.entries().map((row) => row.localDate);
    const anchor = selected.includes(this.day())
      ? this.day()
      : (selected[0] ?? this.enabledDays()[0] ?? this.day());
    this.selectedDates.set(selected);
    this.opensOn.set(anchor);
    this.weekAnchor.set(anchor);
    this.editingDates.set(true);
    this.focusPane(true);
  }
  protected closeDates(save: boolean): void {
    if (save)
      this.entries.set(
        WaitlistPreferencesSystem.select(this.selectedDates(), this.entries()),
      );
    this.editingDates.set(false);
    if (save) this.focusPane(true);
    else this.returnToDaysButton();
  }
  private returnToDaysButton(): void {
    afterNextRender(
      () => {
        if (this.reviewing() && !this.editingDates())
          this.addDayButton()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
  protected toggleDate(date: LocalDate): void {
    this.weekAnchor.set(date);
    this.selectedDates.update((dates) =>
      dates.includes(date)
        ? dates.filter((item) => item !== date)
        : [...dates, date].sort(),
    );
  }
  protected onMonth(month: LocalDate): void {
    const first = this.enabledDays().find((date) => date >= month);
    this.weekAnchor.set(first ?? null);
  }
  protected removeDay(date: LocalDate): void {
    this.entries.update((entries) =>
      entries.filter((entry) => entry.localDate !== date),
    );
    this.returnToDaysButton();
  }
  protected choose(date: LocalDate, id: string): void {
    this.entries.update((entries) =>
      entries.map((entry) =>
        entry.localDate === date
          ? WaitlistPreferencesSystem.choose(entry, id)
          : entry,
      ),
    );
  }
  protected editField(
    date: LocalDate,
    index: number,
    key: keyof WaitlistClockFields,
    value: string,
  ): void {
    this.entries.update((entries) =>
      entries.map((entry) =>
        entry.localDate === date
          ? {
              ...entry,
              fields: entry.fields.map((field, i) =>
                i === index ? { ...field, [key]: value } : field,
              ),
            }
          : entry,
      ),
    );
  }
  protected changeRanges(date: LocalDate, remove: number | null): void {
    this.entries.update((entries) =>
      entries.map((entry) =>
        entry.localDate === date
          ? {
              ...entry,
              fields:
                remove === null
                  ? [...entry.fields, { from: '', until: '' }]
                  : entry.fields.filter((_, index) => index !== remove),
            }
          : entry,
      ),
    );
    afterNextRender(
      () => {
        const inputs =
          this.host.nativeElement.querySelectorAll<HTMLInputElement>(
            '[data-preference="' + date + '"] input[type="time"]',
          );
        const index =
          remove === null ? inputs.length - 2 : Math.max(0, (remove - 1) * 2);
        inputs.item(index)?.focus();
      },
      { injector: this.injector },
    );
  }
  protected confirmWatch(): void {
    const days = this.validated().days;
    if (
      !days.length ||
      days.length > this.policy().maxFlexibleDays ||
      this.store.pending() ||
      this.checkingWatch()
    )
      return;
    this.watchAttempted.set(true);
    this.watch.emit(days);
  }
  protected readonly watchAttempted = signal(false);
  protected readonly watchFailure = computed(() => {
    const error = this.store.error();
    return this.watchAttempted() && !this.store.pending() && error
      ? bookingErrorMessage(this.transloco, error)
      : null;
  });

  protected watchDay(fromPrompt = false): void {
    this.fromPrompt = fromPrompt;
    this.watchAttempted.set(false);
    this.reviewing.set(true);
    this.focusPane(true);
  }

  /** "Now" on the shop's wall clock — the lead time's floor. */
  private readonly now = computed<ShopNow>(() =>
    ZonedTimeSystem.shopNow(this.clock.nowUtcMs(), this.zone()),
  );

  /** The subtitle: the day this sheet is about. */
  protected readonly dayLabel = computed(() =>
    formatBookingDay(this.day(), this.content.locale()),
  );

  // ── Live read ───────────────────────────────────────────────────────

  /** The day's question — the bag, the catalogue, the clock, a move's facts. */
  private readonly dayQuery = computed<DayQuery | null>(() => {
    const cart = this.store.cart();
    if (!cart) return null;
    return {
      cart,
      services: this.catalog.services(),
      // The PUBLIC barber records: pool and working period ride along (D3).
      barbers: this.catalog.barbers(),
      locationId: this.store.locationId(),
      localDate: this.day(),
      policy: this.policy(),
      now: this.now(),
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
    };
  });

  /** The day's raw documents, live — re-subscribed only when WHICH documents changes (`BookingDayStore`). */
  private readonly dayDocs = this.days.dayDocs(
    computed(() => {
      const query = this.dayQuery();
      return query === null ? null : BookingCartSystem.dayDocsKey(query);
    }),
  );

  /**
   * The day's arrangements — derived from its documents by the systems
   * (`BookingCartSystem.dayOptions`), each framed on the shop's clock with
   * the whole party a move carries ({@link timedOptionsOf}, OR-7): one that
   * would seat anybody — a sequential seat or a carried companion too — in
   * a spring-forward gap is not offered, because the commit would refuse it
   * (`DST_GAP_INVALID_TIME`). `null`
   * while the documents for THIS question are on their way; a read that
   * failed offers nothing.
   */
  private readonly timedOptions = computed<readonly TimedOption[] | null>(
    () => {
      const query = this.dayQuery();
      const docs = this.dayDocs();
      if (query === null || docs === null) return null;
      if (!docs.ok) return [];
      if (
        !BookingCartSystem.sameDayDocsKey(
          docs.value.key,
          BookingCartSystem.dayDocsKey(query),
        )
      ) {
        return null;
      }
      return timedOptionsOf(
        BookingCartSystem.dayOptions(query, docs.value),
        this.day(),
        this.zone(),
        this.store.moveRiders(),
      );
    },
  );

  protected readonly readFailed = computed(() => this.dayDocs()?.ok === false);
  protected readonly loading = computed(() => this.timedOptions() === null);

  private readonly options = computed<readonly TimedOption[]>(
    () => this.timedOptions() ?? [],
  );

  protected readonly dayparts = computed<readonly DaypartVm[]>(() => {
    // Named per shop only when the client did NOT pick one. With a shop chosen
    // every chip is at it, and repeating the name on 28 chips is noise.
    const nameShops = this.store.locationId() === null;

    const groups = new Map<Daypart, StartVm[]>(
      Daypart.ALL.map((part) => [part, []]),
    );

    for (const { located, startUtcMs } of this.options()) {
      const { locationId, option } = located;
      // The shop's clock face, not the device's: «сутрин» is the shop's
      // morning — the option's own minute of the shop day.
      groups.get(Daypart.of(option.startMinutes))?.push({
        key: `${locationId}|${startUtcMs}`,
        startMinutes: option.startMinutes,
        startUtcMs,
        locationId,
        label: formatBookingTime(
          this.day(),
          option.startMinutes,
          this.content.locale(),
        ),
        shopName: nameShops ? this.locationName(locationId) : null,
      });
    }

    // A heading with nothing under it is a promise the day cannot keep.
    return (
      [...groups.entries()]
        .filter(([, starts]) => starts.length > 0)
        // eslint-disable-next-line security/detect-object-injection -- closed union.
        .map(([part, starts]) => ({ key: daypartWords[part], starts }))
    );
  });

  // Offer only a start that fits the original date's current preference.
  // This uses the already loaded day and searches for a single option.
  protected readonly available = computed(() => {
    const day = this.validated().days.find(
      (row) => row.localDate === this.day(),
    );
    const query = this.dayQuery(),
      docs = this.dayDocs();
    if (!day || !query || !docs?.ok || this.hasNoTimes() || this.loading())
      return null;
    if (!day.windows.length) return this.dayparts()[0]?.starts[0];
    const first = BookingCartSystem.dayOptions(
      query,
      docs.value,
      AvailabilitySystem.withinOf(day),
      { ...AvailabilitySystem.DEFAULT_BUDGET, maxOptions: 1 },
    )[0];
    if (!first) return null;
    for (const part of this.dayparts()) {
      const match = part.starts.find(
        (start) =>
          start.startMinutes === first.option.startMinutes &&
          start.locationId === first.locationId,
      );
      if (match) return match;
    }
    return null;
  });

  protected readonly hasNoTimes = computed(
    () => !this.readFailed() && !this.loading() && this.dayparts().length === 0,
  );

  /**
   * The arrangement the user is committing to, if they have picked a time.
   *
   * The engine's order is total, so "the first option at this start" is a
   * stable choice rather than whichever branch the search found first.
   */
  private readonly selectedOption = computed<CartLocatedOption | null>(() => {
    const start = this.store.selectedStartMinutes();
    const locationId = this.store.selectedLocationId();
    if (start === null || locationId === null) return null;
    return (
      this.options().find(
        (entry) =>
          entry.located.option.startMinutes === start &&
          entry.located.locationId === locationId,
      )?.located ?? null
    );
  });

  protected readonly canContinue = computed(
    () => this.selectedOption() !== null && !this.store.pending(),
  );

  /**
   * The picked arrangement's seats as the party reads them — each person's
   * services, without the add-ons riding on them
   * (`CartAddOnSystem.addOnLineIds`): an add-on follows its service in the
   * same chair, so it says nothing about who sits when.
   */
  private readonly partySeats = computed<readonly AvailabilityAssignment[]>(
    () => {
      const option = this.selectedOption();
      const cart = this.store.cart();
      if (!option || !cart) return [];
      const addOns = CartAddOnSystem.addOnLineIds(
        cart,
        this.catalog.services(),
      );
      if (addOns.length === 0) return option.option.assignments;
      return option.option.assignments.filter(
        (assignment) => !addOns.includes(assignment.lineId),
      );
    },
  );

  /**
   * Who serves whom, and when — rendered only for a party, since one person
   * being served by one barber at the time they just tapped explains itself.
   */
  protected readonly arrangement = computed<readonly ArrangementLineVm[]>(
    () => {
      const option = this.selectedOption();
      if (!option || this.store.partySize() < 2) return [];

      const cart = this.store.cart();
      if (!cart) return [];

      const seatByLineId = new Map<CartLineId, SeatKeyText>();
      for (const seat of cart.cartSeats) {
        for (const line of seat.lines) {
          seatByLineId.set(line.lineId, seat.seatKey);
        }
      }

      const guests = this.store.guests();
      const booker = bookerLabelOf(
        this.identity.displayName(),
        this.transloco.translate('booking.party.you'),
      );
      return this.partySeats().map((assignment) => {
        const seatKey = seatByLineId.get(assignment.lineId);
        return {
          barberName: this.barberName(assignment.barberId),
          // A line the cart no longer holds names nobody.
          personLabel:
            seatKey === undefined ? '' : personLabelOf(seatKey, guests, booker),
          timeLabel: formatBookingTime(
            this.day(),
            assignment.startMinutes,
            this.content.locale(),
          ),
        };
      });
    },
  );

  /**
   * Are the party's seats all at once, or one after another
   * (`BookingCartSystem.arrangementOf`)? Drives which sentence heads the
   * arrangement — the engine returns both kinds and the user is told which
   * one they picked. The catalogue key's word, from the one table
   * (`SEAT_ARRANGEMENT_WORDS`).
   */
  protected readonly arrangementKind = computed(
    () =>
      SEAT_ARRANGEMENT_WORDS[
        BookingCartSystem.arrangementOf(this.partySeats())
      ],
  );

  // ── Commands ────────────────────────────────────────────────────────

  protected isSelectedStart(start: StartVm): boolean {
    return (
      this.store.selectedStartMinutes() === start.startMinutes &&
      this.store.selectedLocationId() === start.locationId
    );
  }

  protected selectStart(start: StartVm): void {
    this.store.selectStart(start.startMinutes, start.locationId);
  }

  /**
   * Emit the whole arrangement — envelope and per-seat placement — through
   * {@link toScheduleSelection}, the one mapping from an offer to the
   * machine's selection: a second copy of it would be a second answer to
   * "what exactly did the user agree to".
   */
  protected confirm(): void {
    const located = this.selectedOption();
    if (!located) return;
    const selection = toScheduleSelection(located, this.day(), (lineId) =>
      this.store.cartLineId(lineId),
    );
    if (!selection) return;
    this.confirmed.emit(selection);
  }

  // ── Formatting ──────────────────────────────────────────────────────

  protected locationName(locationId: LocationId): string {
    const location = this.catalog
      .locations()
      .find((candidate) => candidate.id === locationId);
    return location ? this.content.text(location.name) : locationId;
  }

  /** A barber as the steps name them (`barberNameOf`, the one copy). */
  private barberName(barberId: BarberId): string {
    return barberNameOf(this.catalog.barbers(), barberId, (name) =>
      this.content.text(name),
    );
  }
}

/**
 * The day's arrangements on the shop's clock (OR-7, the ingestion
 * boundary's rule restated for the offer): each option's WHOLE party — its
 * seats' own starts, then every rider a move carries at its kept distance
 * (`MoveSystem.partyStarts`) — framed on `zone` by
 * `ZonedTimeSystem.frameShopDay`, the frame the reschedule and the commit
 * place a request by. A start the zone erases (a spring-forward gap minute)
 * for the envelope, a sequential seat or a carried companion frames nothing,
 * so the option is not offered: the server would refuse it
 * `DST_GAP_INVALID_TIME`. The instant is the party's EARLIEST start
 * (DEP-F6) — on a companion-first move the companion's, the `utcEpochMs`
 * the server stores — and only the DOM's `data-start` reads it; the
 * selection stays wall clock ({@link toScheduleSelection}).
 *
 * Pure. The frames are memoised for the one call, keyed on the starts they
 * place: a lone client's options are framed once per minute, and a party's
 * arrangements that share their seats' minutes (the same start on other
 * barbers) once between them.
 */
export function timedOptionsOf(
  options: readonly CartLocatedOption[],
  day: LocalDate,
  zone: TimeZone,
  riders: readonly MoveRider[],
): readonly TimedOption[] {
  const frames = new Map<string, UtcEpochMs | null>();
  const timed: TimedOption[] = [];
  for (const located of options) {
    const starts = MoveSystem.partyStarts(located.option.assignments, riders);
    const key = starts.join(',');
    let startUtcMs = frames.get(key);
    if (startUtcMs === undefined) {
      const framed = ZonedTimeSystem.frameShopDay(day, starts, zone);
      startUtcMs = framed.ok ? framed.value : null;
      frames.set(key, startUtcMs);
    }
    if (startUtcMs !== null) timed.push({ located, startUtcMs });
  }
  return timed;
}

/**
 * A located option → the event the machine takes.
 *
 * Free function rather than a method because every sheet that offers an
 * arrangement must hand the machine byte-identical selections, or the
 * server's re-check can disagree with whichever one the user happened to
 * use. The option and the selection are both the shop day's wall clock
 * (Law 7.3): the commit's pipeline places them on the absolute timeline
 * once, with the location's zone.
 *
 * Returns `null` when an assignment names a line the cart no longer holds —
 * refusing here beats sending a request the server rejects for a reason the
 * user cannot act on.
 */
export function toScheduleSelection(
  located: CartLocatedOption,
  localDate: LocalDate,
  resolveLineId: (lineId: CartLineId) => CartLineId | null,
): ScheduleSelection | null {
  const assignments: SeatAssignment[] = [];
  for (const assignment of located.option.assignments) {
    const lineId = resolveLineId(assignment.lineId);
    if (!lineId) return null;
    assignments.push({
      lineId,
      barberId: assignment.barberId,
      startMinutes: assignment.startMinutes,
      endMinutes: assignment.endMinutes,
    });
  }
  // The shop comes from the OPTION, not from the picker: with "any shop"
  // they differ, and the appointment happens where the barbers are.
  return ScheduleSelection.of(located.locationId, localDate, assignments);
}
