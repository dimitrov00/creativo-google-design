import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { CalendarGridSystem } from '@creativo/domains/foundation/systems';
import { UiButton, UiPageActionBar } from '@creativo/ui/menus-and-actions';
import {
  UiIcon,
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
import {
  formatWallClock,
  formatWeekdayLabels,
} from '@creativo/ui/foundations/formatting';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import {
  ScAnatomy,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** One day of a month section, as the template prints it. */
interface DayCell {
  readonly key: LocalDate;
  readonly day: number;
  /** The day in full, for assistive technology: «сряда, 14 октомври». */
  readonly name: string;
  /** Before today: stated, and not offered. */
  readonly past: boolean;
}

/** One month of the run: its label and its weeks, padded with `null`. */
interface MonthSection {
  readonly key: LocalDate;
  readonly label: string;
  readonly weeks: readonly (readonly (DayCell | null)[])[];
}

/** A real day by construction: civil arithmetic, nothing to refuse. */
const dayOf = (year: number, month: number, day: number): LocalDate =>
  LocalDate.fromEpochDay(LocalDate.epochDayOf(year, month, day));

/** A fixed today, so the page draws the same run on every visit. */
const TODAY = dayOf(2026, 10, 6);

/** The run's months, each named by its first day. */
const FIRST_DAYS: readonly LocalDate[] = [
  dayOf(2026, 10, 1),
  dayOf(2026, 11, 1),
  dayOf(2026, 12, 1),
];

@Component({
  selector: 'cr-calendar-scroller-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiCalendarGrid,
    UiCalendarScroller,
    UiDateBadge,
    UiIcon,
    UiLabel,
    UiInteractiveDirective,
    UiPageActionBar,
    UiRadiusDirective,
    UiSectionHeader,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './calendar-scroller.page.html',
  styleUrl: './calendar-scroller.page.css',
})
export class CalendarScrollerPage {
  /** The samples' language: the months and the weekdays are named in it. */
  private readonly samples = inject(SampleLanguage);

  /** The Usage sample's scroll box, for the button that scrolls it home. */
  private readonly run = viewChild.required<string, ElementRef<HTMLElement>>(
    'run',
    { read: ElementRef },
  );

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '[uicalendarlede]',
      label: 'Lede',
      note: 'The screen’s heading and its weekday key. It scrolls away at the top.',
      at: 0.25,
    },
    {
      target: '[uicalendarmonth]',
      label: 'Month',
      note: 'One section per month, in order, with its own label inside it.',
      at: 0.75,
    },
    {
      target: '[uicalendarmonth]:last-of-type .ui-calendar-grid',
      label: 'Grid',
      note: 'The month’s cells are a ui-calendar-grid. The scroller knows no dates.',
      side: 'bottom',
      at: 0.25,
    },
    {
      target: '.ui-calendar-scroller__months',
      label: 'Run',
      note: 'The months, a loose gap apart, over a floor that clears a docked bar.',
      side: 'bottom',
      at: 0.75,
    },
  ];

  protected readonly today = TODAY;

  /** The chosen day, held by the page. */
  protected readonly day = signal<LocalDate | null>(null);

  /** The weekday key, Monday first, in the samples' language. */
  protected readonly weekdays = computed(() =>
    formatWeekdayLabels(this.samples.locale()),
  );

  /**
   * The run, worded once per language: every label and every day's name is
   * made here, so the template prints and never formats.
   */
  protected readonly months = computed<readonly MonthSection[]>(() => {
    const locale = this.samples.locale();
    return FIRST_DAYS.map((first) => {
      const label = formatWallClock(first, null, locale, {
        month: 'long',
        year: 'numeric',
      });
      return {
        key: first,
        label: label.charAt(0).toLocaleUpperCase(locale) + label.slice(1),
        weeks: CalendarGridSystem.monthGrid(first, []).map((week) =>
          week.map((cell): DayCell | null =>
            cell.inMonth
              ? {
                  key: cell.localDate,
                  day: cell.dayOfMonth,
                  name: formatWallClock(cell.localDate, null, locale, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  }),
                  past: LocalDate.compare(cell.localDate, TODAY) < 0,
                }
              : null,
          ),
        ),
      };
    });
  });

  /** The anatomy draws two months: enough to show the gap between them. */
  protected readonly heroMonths = computed(() => this.months().slice(0, 2));

  /** The keys of the grids inside the run; the scroller adds none. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab', 'Shift Tab'],
      does: 'Move to the next or the previous month. Each month is one stop.',
    },
    {
      keys: ['←', '→'],
      does: 'Move one day within the month, stepping over the days that do not answer.',
    },
    {
      keys: ['↑', '↓'],
      does: 'Move one week within the month.',
    },
    {
      keys: ['Home', 'End'],
      does: 'Go to the first or the last day of the week that answers.',
    },
    {
      keys: ['Space', 'Return'],
      does: 'Choose the focused day.',
    },
  ];

  /** Scrolls the run back to its top: the heading, over today's month. */
  protected backToToday(): void {
    this.run().nativeElement.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
