import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import {
  type UiMonthPickerRelative,
  UiDatePill,
  UiDateRow,
  UiMonthPicker,
  type UiDateBadgeState,
  UiCalendarGrid,
  UiDateBadge,
  DATE_PILL_INSTEAD,
  DATE_PILL_LOOKS,
  DATE_ROW_INSTEAD,
} from '@creativo/ui/selection-and-input';

import {
  UiStack,
  UiCard,
  UiListGroup,
} from '@creativo/ui/layout-and-organization';
import { UiTextDirective } from '@creativo/ui/foundations';

import { formatDayPillRange } from '@creativo/ui/foundations/formatting';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

import { ScContextTable } from '@creativo/showcase/shared/context-table';
import {
  drawnWhere,
  looksOrInstead,
} from '@creativo/showcase/catalog/context-looks';

interface BadgeSample {
  /** The state as a caption says it. */
  readonly label: string;
  readonly day: number;
  readonly state: UiDateBadgeState;
  readonly today: boolean;
  readonly marker: boolean;
}

/**
 * A day of October 2026 — a real day by construction (civil arithmetic,
 * nothing to refuse), as the menu page builds its own.
 */
const october = (day: number): LocalDate =>
  LocalDate.fromEpochDay(LocalDate.epochDayOf(2026, 10, day));

/** A fixed today, so the page draws the same month on every visit. */
const TODAY = october(6);

@Component({
  selector: 'cr-month-picker-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiCalendarGrid,
    UiCard,
    UiDateBadge,
    UiDatePill,
    UiDateRow,
    UiListGroup,
    UiMonthPicker,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './month-picker.page.html',
  styleUrl: './month-picker.page.css',
})
export class MonthPickerPage {
  /** The capsule's and the row's context tables, as each resolves with its own. */
  protected readonly pillLooks = looksOrInstead(
    DATE_PILL_LOOKS,
    DATE_PILL_INSTEAD,
  );
  protected readonly rowLooks = drawnWhere(DATE_ROW_INSTEAD);

  /** The samples' language: the month names follow it. */
  protected readonly samples = inject(SampleLanguage);
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    { target: '.ui-month-picker__title', label: 'Month', at: 0.3 },
    {
      target: 'ui-stack .ui-button',
      label: 'Paging',
      note: 'Previous and next month.',
    },
    {
      target: '.ui-month-picker__relatives',
      label: 'Shortcuts',
      note: 'Optional relative days, from uiRelatives.',
      at: 0.8,
    },
    {
      target: '.ui-month-picker__weekday',
      label: 'Weekday',
      side: 'bottom',
      at: 0.5,
    },
    {
      target: 'ui-calendar-grid button:last-of-type',
      label: 'Day',
      note: 'A date badge; the chosen day is a solid disc.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  protected readonly today = TODAY;
  protected readonly selected = signal(october(14));
  protected readonly min = october(1);
  protected readonly largeSelected = signal(TODAY);

  /** The date rows' period: a start, and a last day not chosen yet. */
  protected readonly periodStart = signal<LocalDate | null>(october(1));
  protected readonly periodLast = signal<LocalDate | null>(null);
  protected readonly relatives: readonly UiMonthPickerRelative[] = [
    { offset: 0, label: 'Днес' },
    { offset: 1, label: 'Утре' },
  ];

  /** A series' days: the dots the picker draws under them. */
  protected readonly marked: readonly LocalDate[] = [
    october(7),
    october(14),
    october(21),
    october(28),
  ];

  /** The badge's states, one each, with the day they stand for. */
  protected readonly badges: readonly BadgeSample[] = [
    { label: 'Plain', day: 5, state: 'plain', today: false, marker: false },
    { label: 'Today', day: 6, state: 'plain', today: true, marker: false },
    {
      label: 'Selected',
      day: 14,
      state: 'selected',
      today: false,
      marker: false,
    },
    {
      label: 'Selected, today',
      day: 6,
      state: 'selected',
      today: true,
      marker: false,
    },
    { label: 'Marker', day: 21, state: 'plain', today: false, marker: true },
    {
      label: 'Selected, marker',
      day: 21,
      state: 'selected',
      today: false,
      marker: true,
    },
    {
      label: 'Outside',
      day: 31,
      state: 'outside',
      today: false,
      marker: false,
    },
    {
      label: 'Unavailable',
      day: 2,
      state: 'unavailable',
      today: false,
      marker: false,
    },
  ];

  /** The attributes that produce one badge of the marks row. */
  protected codeOf(sample: BadgeSample): string {
    const today = sample.today ? ' [uiToday]="true"' : '';
    const marker = sample.marker ? ' [uiMarker]="true"' : '';
    return `uiState="${sample.state}"${today}${marker}`;
  }

  /** Monday-first, as every month in the app is laid out. */
  protected readonly weekdays: readonly string[] = [
    'пн',
    'вт',
    'ср',
    'чт',
    'пт',
    'сб',
    'нд',
  ];

  /** October 2026 as the review step draws it: a stated month, one day marked. */
  protected readonly reviewWeeks: readonly (number | null)[][] = [
    [null, null, null, 1, 2, 3, 4],
    [5, 6, 7, 8, 9, 10, 11],
    [12, 13, 14, 15, 16, 17, 18],
    [19, 20, 21, 22, 23, 24, 25],
    [26, 27, 28, 29, 30, 31, null],
  ];
  protected readonly reviewDay = 14;

  /** The capsule on its own: the day it names, held by the page. */
  protected readonly pillDay = signal(october(14));
  /** A capsule with no day yet: it prints its placeholder until one is picked. */
  protected readonly pillEmpty = signal<LocalDate | null>(null);
  /** The disabled capsule's day. */
  protected readonly fixedDay = october(14);

  /** A week's range as the schedule's toolbar words it, in the samples' language. */
  protected readonly weekLabel = computed(() =>
    formatDayPillRange(october(5), october(11), this.samples.locale()),
  );

  /**
   * The grid's own keys, and what the picker adds at the month's edge
   * (`UiCalendarGrid.onKeydown`, `UiMonthPicker.onEdge`).
   */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab', 'Shift Tab'],
      does: 'Move between the two steps, the shortcuts and the month. The month is one stop: the day the keyboard is on, else the chosen day, else today, else the first day that answers.',
    },
    {
      keys: ['←', '→'],
      does: 'Move one day. Past the month’s edge the picker pages and moves on.',
    },
    {
      keys: ['↑', '↓'],
      does: 'Move one week, across the month’s edge too.',
    },
    {
      keys: ['Home', 'End'],
      does: 'Go to the first or the last day of the week on screen that answers.',
    },
    {
      keys: ['Page Up', 'Page Down'],
      does: 'Move one month back or forward, to the same day number where the month has one.',
    },
    {
      keys: ['Shift Page Up', 'Shift Page Down'],
      does: 'Move one year back or forward.',
    },
    {
      keys: ['Space', 'Return'],
      does: 'Choose the focused day.',
    },
    {
      keys: ['Esc'],
      does: 'In a date pill or a date row, close the month and return focus to the capsule.',
    },
  ];
}
