import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { CalendarGridSystem } from '@creativo/domains/foundation/systems';
import { UiStack, UiLabel } from '@creativo/ui/layout-and-organization';
import {
  formatWallClock,
  formatWeekdayLabels,
} from '@creativo/ui/foundations/formatting';
import {
  UiFontDirective,
  UiForegroundStyleDirective,
  UiRadiusDirective,
  UiTextDirective,
  UiWeightDirective,
  UiIcon,
} from '@creativo/ui/foundations';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import {
  UiCalendarGrid,
  type UiCalendarGridEdge,
  type UiCalendarGridSize,
} from '../calendar-grid/calendar-grid';
import { UiDateBadge } from '../date-badge/date-badge';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiChip } from '../../chips/chip';

/** One relative shortcut offered above the grid. */
export interface UiMonthPickerRelative {
  /** `0` is today, `1` tomorrow. Resolved against `uiToday`. */
  readonly offset: number;
  readonly label: string;
}

/** One day of the month on screen, as the template prints it. */
interface UiMonthPickerCell {
  readonly day: number;
  readonly dayKey: LocalDate;
  /** The day's name for assistive technology: «петък, 16 октомври». */
  readonly name: string;
  readonly marked: boolean;
}

/**
 * A month of days, paged, with the selected day and today marked — the whole
 * calendar half of a date picker, minus the trigger that opens it.
 *
 * ### Why this exists
 * This app had TWO month pickers, hand-assembled: the staff day's date
 * pull-down and the visit sheet's frame. They had drifted in every dimension
 * a thing can drift in — `plain` step buttons against `bordered`, a weekday
 * row built from `weekday: 'long'` through a bespoke abbreviator against one
 * taking `Intl`'s own `short`, one grid sized and one not, relative chips on
 * one and not the other. **The same bug had already been fixed twice**: both
 * rendered bare numerals instead of `ui-date-badge`, so neither highlighted
 * the selected day OR today, and somebody found that, fixed it, and found it
 * again in the other file. That is the duplication charging rent, and it is
 * what this component exists to stop.
 *
 * ### What it owns, and what it does not
 * It owns the month header and its paging, ONE weekday algorithm, the grid,
 * and which cell reads as selected and which as today. It owns NO trigger:
 * a page title and a field value are legitimately different controls, and
 * folding them together is how a component ends up with a `variant` input
 * that means "which of my two consumers am I".
 *
 * ### Browsing is not choosing
 * Paging moves the month on screen and never the selection — the same
 * separation both hand-rolled versions had, and the reason the browsed month
 * is a `linkedSignal` on the selection rather than derived from it: opening
 * the picker again lands on the selected day's month, but paging away from
 * it survives until then.
 *
 * ### What a reader hears, and what the keyboard does
 * A day's only words on screen are its number, so each day is NAMED in
 * full — weekday, day and month in `uiLocale` («петък, 16 октомври»), and
 * what its dot means when it wears one (`uiMarkedLabel`). The chosen day
 * is `aria-pressed`, today is `aria-current="date"`: two facts, two
 * attributes, as the badge keeps them two looks. The month's title is a
 * polite live region, so paging says where it landed.
 *
 * The month is ONE tab stop and the arrows walk it: that is
 * `ui-calendar-grid`'s keyboard model, which stays inside the days on
 * screen and asks this picker for anything beyond them. The picker answers
 * with the calendar — a day or a week across the month's edge, PageUp and
 * PageDown a month (Shift a year), the same day number where the month has
 * one — pages, and hands the keyboard to the day it worked out. Never to a
 * day before `uiMin`, and never touching the selection: Return and Space
 * choose, the arrows only look.
 *
 * ```html
 * <ui-month-picker
 *   [uiSelected]="dayKey()"
 *   [uiToday]="todayKey()"
 *   [uiLocale]="locale()"
 *   (uiPicked)="goToDay($event)"
 * />
 * ```
 *
 * @uiPurpose A month of days to page through and pick one from, with the
 *   chosen day and today marked; it has no trigger of its own.
 * @uiSwiftUI `DatePicker` with `.datePickerStyle(.graphical)`
 * @uiAliases calendar, month view, date picker, day grid, datepicker
 * @uiNotThis A date somebody opens from a capsule is `ui-date-pill`, in a form
 *   `ui-date-row`; a typed birthday is `ui-date-field`.
 */
@Component({
  selector: 'ui-month-picker',
  imports: [
    UiButton,
    UiCalendarGrid,
    UiChip,
    UiDateBadge,
    UiFontDirective,
    UiForegroundStyleDirective,
    UiIcon,
    UiLabel,
    UiInteractiveDirective,
    UiRadiusDirective,
    UiStack,
    UiTextDirective,
    UiWeightDirective,
  ],
  templateUrl: './month-picker.html',
  styleUrl: './month-picker.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*` selectors never match a component's own host under
  // emulated encapsulation, and the global `.ui-*` cascade is the contract.
  encapsulation: ViewEncapsulation.None,
  host: { class: 'ui-month-picker', '[attr.data-size]': 'uiSize()' },
})
export class UiMonthPicker {
  /**
   * The chosen day. Opening lands on its month. `null` while there is no
   * day to choose from yet — the grid then draws no month (the head reads
   * empty and the steps page nothing) until one arrives.
   */
  readonly uiSelected = input.required<LocalDate | null>();
  /** Passing a collection enables independent day toggles. The caller
   * retains the selection across months and owns the response to a pick. */
  readonly uiSelectedDays = input<readonly LocalDate[] | null>(null);
  readonly uiSelectionLimit = input<number | null>(null);
  /** Optional finite calendar. Only these dates can answer a tap or key. */
  readonly uiEnabledDays = input<readonly LocalDate[] | null>(null);
  readonly uiMonthChanged = output<LocalDate>();
  private readonly allowed = computed(() => {
    const days = this.uiEnabledDays();
    return days === null ? null : new Set(days);
  });
  protected readonly selected = computed(() => {
    const single = this.uiSelected();
    return new Set(this.uiSelectedDays() ?? (single ? [single] : []));
  });
  protected readonly multiple = computed(() => this.uiSelectedDays() !== null);
  /**
   * The month to draw while NO day is chosen — an optional date opens on
   * the month it would most likely be picked in (a period's last day on
   * its start's). No day of it reads as chosen, and it is ignored once
   * there is a selection. `null` keeps the empty grid.
   */
  readonly uiOpensOn = input<LocalDate | null>(null);
  /** Today, so a selected today still says it is today. */
  readonly uiToday = input<LocalDate | null>(null);
  /**
   * The locale the month name and weekday row are written in.
   *
   * Passed rather than injected: this lib has no opinion about where a
   * locale comes from, and a component that reaches for one cannot be
   * rendered from a spec with a literal.
   */
  readonly uiLocale = input<string>('en');
  readonly uiSize = input<UiCalendarGridSize>('regular');
  /**
   * Shortcuts above the grid — Reminders' `Today` / `Tomorrow`.
   *
   * Empty by default: most date changes on a browsing surface are a month
   * away, and a picker that offers "today" beside a `Днес` button in the bar
   * above it is saying the same thing twice.
   */
  readonly uiRelatives = input<readonly UiMonthPickerRelative[]>([]);
  /**
   * Days that have something ON them — the badge's event dot. A series'
   * own days, drawn on the calendar that picks where the series ends
   * (2026-09-24), so the end is chosen against the days it will cut.
   */
  readonly uiMarked = input<readonly LocalDate[]>([]);
  /**
   * What a marked day's dot MEANS («Дни със записи»), said after the day's
   * own name to assistive technology — the dot is a drawing a reader never
   * sees. Left out, a marked day is named like every other.
   */
  readonly uiMarkedLabel = input<string | null>(null);
  /**
   * The earliest day that may be picked; the ones before it read as
   * unavailable and do not answer. An end cannot come before its start.
   */
  readonly uiMin = input<LocalDate | null>(null);

  readonly uiPreviousLabel = input<string>('Previous month');
  readonly uiNextLabel = input<string>('Next month');

  /**
   * The day picked — a shop day, the `LocalDate` brand itself (`YYYY-MM-DD`),
   * the one shape every date on this surface travels as. The picker hands
   * back only days it built (a cell's own `LocalDate`, or a relative day
   * walked from `uiToday`), so a consumer never re-parses what it is handed.
   */
  readonly uiPicked = output<LocalDate>();

  /**
   * The month on screen, as its 1st — `null` while there is no selection
   * and no month to open on.
   *
   * ⚠ `linkedSignal`, and it carries `previous` forward. Re-deriving on every
   * recompute rather than on a genuine change of source is how a paged month
   * snaps back to the selection under the reader — the same trap the visit
   * editor's draft fell into.
   */
  protected readonly shownMonth = linkedSignal<
    LocalDate | null,
    LocalDate | null
  >({
    source: () => {
      const anchor = this.uiSelected() ?? this.uiOpensOn();
      return anchor === null ? null : LocalDate.startOfMonth(anchor);
    },
    computation: (month, previous) =>
      previous !== undefined && previous.source === month
        ? previous.value
        : month,
  });

  /**
   * «Октомври 2026 г.» — a TITLE, so it starts with a capital. `Intl`
   * writes the month as it sits mid-sentence («октомври»), which is right
   * inside a sentence and wrong as a heading; CLDR's own context rule for
   * a stand-alone month is title case, and Apple's picker follows it.
   */
  protected readonly monthLabel = computed(() => {
    const first = this.shownMonth();
    if (first === null) return '';
    const locale = this.uiLocale();
    // The shared wall-clock face of `@creativo/ui/foundations/formatting` (cached per
    // locale, read on the civil axis) — never a formatter of this picker's.
    const label = formatWallClock(first, null, locale, {
      month: 'long',
      year: 'numeric',
    });
    return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
  });

  /**
   * The seven column heads, Monday first.
   *
   * ONE algorithm — `Intl`'s own `short`, unmassaged. The two versions this
   * replaces disagreed here: one asked for `long` and cut it down with a
   * bespoke abbreviator, which is a second answer to a question the platform
   * has already answered per locale.
   */
  protected readonly weekdays = computed(() =>
    // The shared Monday-first `short` row of `@creativo/ui/foundations/formatting`,
    // cached per locale — never a formatter of this picker's own.
    formatWeekdayLabels(this.uiLocale()),
  );

  /** A set, read once per month drawn rather than scanned per cell. */
  protected readonly marked = computed(() => new Set(this.uiMarked()));

  /**
   * The month as weeks of cells, `null` padding either end.
   *
   * Each cell carries its own NAME. A day's only words on screen are its
   * number, and «16» names nothing to somebody who cannot see which column
   * it stands in — so the day is said in full, weekday first, in the
   * picker's locale, and a marked day says what its dot means after it.
   * Worded here, once per month drawn, never by a call in the template.
   */
  protected readonly weeks = computed(() => {
    // Monday-first, padded to whole weeks (`CalendarGridSystem.monthGrid`);
    // a weekday is civil arithmetic on the `LocalDate`, so no zone is read.
    const first = this.shownMonth();
    if (first === null) return [];
    const locale = this.uiLocale();
    const marked = this.marked();
    const markedLabel = this.uiMarkedLabel();
    return CalendarGridSystem.monthGrid(first, []).map((week) =>
      week.map((cell): UiMonthPickerCell | null => {
        if (!cell.inMonth) return null;
        // The shared wall-clock face, cached per locale, as the title's is.
        const name = formatWallClock(cell.localDate, null, locale, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        });
        const isMarked = marked.has(cell.localDate);
        return {
          day: cell.dayOfMonth,
          dayKey: cell.localDate,
          name: isMarked && markedLabel ? `${name}, ${markedLabel}` : name,
          marked: isMarked,
        };
      }),
    );
  });

  private readonly grid = viewChild.required(UiCalendarGrid);

  protected unavailable(dayKey: LocalDate | null): boolean {
    if (!dayKey) return true;
    const min = this.uiMin();
    const allowed = this.allowed();
    if ((min && dayKey < min) || (allowed && !allowed.has(dayKey))) return true;
    const limit = this.uiSelectionLimit();
    return (
      this.multiple() &&
      limit !== null &&
      this.selected().size >= limit &&
      !this.selected().has(dayKey)
    );
  }

  /** Paging leaves the current selection alone and skips empty months. */
  private adjacentMonth(direction: -1 | 1): LocalDate | null {
    const first = this.shownMonth();
    if (first === null) return null;
    const allowed = this.allowed();
    if (!allowed) return LocalDate.addMonths(first, direction);
    const edge = direction < 0 ? first : LocalDate.addMonths(first, 1);
    let nearest: LocalDate | null = null;
    for (const date of allowed) {
      if (
        direction < 0
          ? date < edge && (!nearest || date > nearest)
          : date >= edge && (!nearest || date < nearest)
      )
        nearest = date;
    }
    return nearest ? LocalDate.startOfMonth(nearest) : null;
  }
  protected readonly previous = computed(() => this.adjacentMonth(-1));
  protected readonly next = computed(() => this.adjacentMonth(1));

  /**
   * Resolved against `uiToday`, so a relative shortcut cannot drift from
   * the shop's own today. Without a `uiToday` there is nothing to
   * resolve against and the shortcut is inert (`null`) — this lib never
   * reads a device clock (Law 7; ui-residue-cleanup DEP-3).
   */
  protected relativeDay(offset: number): LocalDate | null {
    const today = this.uiToday();
    return today === null ? null : LocalDate.addDays(today, offset);
  }

  /** A 1st plus whole months is a 1st (`addMonths` clamps the day to 1). */
  protected page(delta: -1 | 1): void {
    const month = delta === -1 ? this.previous() : this.next();
    if (!month) return;
    this.shownMonth.set(month);
    this.uiMonthChanged.emit(month);
  }

  /** An inert shortcut (`null`) picks nothing. */
  protected pick(dayKey: LocalDate | null): void {
    if (dayKey === null || this.unavailable(dayKey)) return;
    this.uiPicked.emit(dayKey);
  }

  /**
   * The keyboard asked for a day the grid cannot reach: one past either
   * end of the month, a week across its edge, or a page away. The grid
   * knows cells; the picker knows the calendar, so the answer is worked
   * out here on the `LocalDate` — a day, seven days, a month or twelve,
   * the day number kept where the month has it (`addMonths` clamps the
   * 31st into a shorter month).
   *
   * Never before the floor: a step that would land there lands ON it,
   * which is also what brings the keyboard to the first day that answers
   * when only days before `uiMin` stood in the way.
   *
   * Browsing is not choosing — this pages the month and moves the
   * keyboard, and the selection is exactly where it was.
   */
  protected onEdge(edge: UiCalendarGridEdge): void {
    const from = this.dayOf(edge.key);
    if (from === null) return;
    const stepped =
      edge.move === 'day'
        ? LocalDate.addDays(from, edge.direction)
        : edge.move === 'week'
          ? LocalDate.addDays(from, 7 * edge.direction)
          : LocalDate.addMonths(
              from,
              (edge.move === 'year' ? 12 : 1) * edge.direction,
            );
    const min = this.uiMin();
    let target = min === null ? stepped : LocalDate.later(stepped, min);
    const allowed = this.allowed();
    if (allowed && this.unavailable(target)) {
      let nearest: LocalDate | null = null;
      for (const date of allowed) {
        if (this.unavailable(date)) continue;
        if (
          edge.direction < 0
            ? date <= target && (!nearest || date > nearest)
            : date >= target && (!nearest || date < nearest)
        )
          nearest = date;
      }
      if (!nearest) return;
      target = nearest;
    }
    if (target === from) return;

    const month = LocalDate.startOfMonth(target);
    if (month !== this.shownMonth()) {
      this.shownMonth.set(month);
      this.uiMonthChanged.emit(month);
    }
    // The day is drawn by the render this starts; the grid waits for it.
    this.grid().focusDay(target);
  }

  /**
   * The day a grid key names, as the `LocalDate` this picker built it
   * from — found among the cells on screen, so a key read back off the
   * DOM is never parsed or cast into a day.
   */
  private dayOf(key: string | null): LocalDate | null {
    for (const week of this.weeks()) {
      for (const cell of week) {
        if (cell !== null && cell.dayKey === key) return cell.dayKey;
      }
    }
    return null;
  }
}
