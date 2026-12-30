import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  inject,
} from '@angular/core';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import {
  UiSparkBars,
  UiAsyncImage,
  UiAvatar,
  UiAvatarGroup,
  UiMediaCard,
  UiDateTile,
  type UiMarkedRun,
  UiMarkedText,
  UiRichText,
} from '@creativo/ui/content';
import {
  UiBadge,
  UiProgressView,
  UiProgressRing,
  UiSkeleton,
  UiGauge,
  type UiMark,
  UiMarkScale,
  UiMetric,
  UiProgressDisc,
  UiRating,
  UiStatusIndicator,
} from '@creativo/ui/status';
import {
  UiButton,
  UiToolbar,
  UiQuickAction,
  UiQuickActions,
  UiSwipeAction,
  UiSwipeActions,
} from '@creativo/ui/menus-and-actions';
import {
  UiAmountField,
  UiChip,
  UiChoiceMenu,
  type UiChoiceOption,
  UiChoiceTiles,
  UiCodeField,
  UiCountStepper,
  UiDateField,
  UiMonthPicker,
  UiOtpField,
  UiPersonTile,
  UiPhoneField,
  type UiSegment,
  UiSelectionMark,
  UiSegmentedControl,
  UiSlider,
  type UiSliderMark,
  UiSwitch,
  UiTextField,
  UiTimeField,
  UiUnitField,
  UiWeekdayPicker,
  UiCalendarGrid,
  UiCalendarScroller,
  UiCheckList,
  UiDateBadge,
  UiForm,
} from '@creativo/ui/selection-and-input';
import {
  UiPageControl,
  UiScrollColumn,
  UiScrollRow,
  UiNotice,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import {
  UiTab,
  UiTabBar,
  UiSearchField,
  UiStepper,
} from '@creativo/ui/navigation-and-search';
import {
  UiIcon,
  UiLogo,
  UiFrameDirective,
  UiRadiusDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiDivider,
  UiFlow,
  UiGrid,
  UiSpacer,
  UiStack,
  UiCard,
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import {
  UiCompanion,
  UiCouponCard,
  UiMedal,
  UiPassBadge,
  UiPassCard,
  type UiStreakPeriod,
  UiStreakTrack,
} from '@creativo/ui/loyalty';
import { UiEmptyState } from '@creativo/ui/patterns';
import { LocalDate, Weekday } from '@creativo/domains/foundation/primitives';
import {
  PhoneSystem,
  RichTextSystem,
} from '@creativo/domains/foundation/systems';
import { UiTextEditor } from '@creativo/ui/selection-and-input/text-editor';
import { TEXT_EDITOR_SAMPLES } from '@creativo/showcase/examples/selection-and-input/text-editor/text-editor.fixture';
import { RICH_TEXT_SAMPLES } from '@creativo/showcase/examples/content/rich-text/rich-text.fixture';

const bulgaria = PhoneSystem.parseCountry('BG');

/** A sample's Markdown, block by block: a blank line ends a block. */
const markdownBlocks = (markdown: string): readonly string[] =>
  markdown.split('\n\n');

/** How a sample is fitted to the plate: its scale and, if it fills a row, its width. */
interface Fit {
  readonly zoom: number;
  readonly width: string | null;
}

const fit = (zoom: number, width: string | null = null): Fit => ({
  zoom,
  width,
});

/**
 * Every page the thumbnail can draw, with how its sample is fitted. A page
 * that is not here falls back to the tile's own tag plate, and the spec
 * beside this file fails when a component page is missing.
 */
const FITS: Readonly<Record<string, Fit>> = {
  stack: fit(1),
  grid: fit(1, '9rem'),
  flow: fit(1, '10rem'),
  'scroll-row': fit(1, '11rem'),
  'scroll-column': fit(1, '8rem'),
  toolbar: fit(0.62, '19rem'),
  sheet: fit(1),
  'divider-and-spacer': fit(1, '9rem'),
  button: fit(1),
  'text-field': fit(0.85, '11rem'),
  'text-editor': fit(0.72, '16rem'),
  form: fit(0.72, '16rem'),
  slider: fit(0.7, '15rem'),
  'segmented-control': fit(0.72, '15rem'),
  chip: fit(0.9),
  badge: fit(1.15),
  avatar: fit(0.9),
  'progress-view': fit(1, '8rem'),
  skeleton: fit(0.9),
  'otp-field': fit(0.62),
  'phone-field': fit(0.62, '18rem'),
  'search-field': fit(0.72, '15rem'),
  'date-field': fit(0.75),
  'month-picker': fit(0.3, '21rem'),
  icon: fit(1.5),
  label: fit(1),
  'async-image': fit(1, '8rem'),
  card: fit(0.78, '12rem'),
  'list-row': fit(0.72, '17rem'),
  'disclosure-group': fit(0.72, '17rem'),
  menu: fit(0.9),
  'section-header': fit(0.5, '22rem'),
  'sheet-headline': fit(0.55, '18rem'),
  stepper: fit(1, '9rem'),
  'quick-actions': fit(0.62, '16rem'),
  notice: fit(0.62, '20rem'),
  'progress-disc': fit(0.6),
  'date-tile': fit(1),
  'coupon-card': fit(0.46, '22rem'),
  'pass-card': fit(0.34, '22rem'),
  metric: fit(0.95),
  gauge: fit(0.95),
  charts: fit(1, '9rem'),
  'mark-scale': fit(0.7, '17rem'),
  'marked-text': fit(1),
  'rich-text': fit(0.6, '22rem'),
  'line-limit': fit(0.9, '8rem'),
  'streak-track': fit(0.5, '22rem'),
  medal: fit(0.7),
  alert: fit(0.7, '15rem'),
  toast: fit(0.85),
  'modal-sheet': fit(0.6, '16rem'),
  'empty-state': fit(0.62, '18rem'),
  'status-indicator': fit(1.05),
  rating: fit(1.2),
  'swipe-actions': fit(0.6, '17rem'),
  switch: fit(1, '15rem'),
  'choice-menu': fit(0.8, '18rem'),
  'choice-tiles': fit(0.7, '20rem'),
  'check-list': fit(0.6, '16rem'),
  'selection-mark': fit(1, '6rem'),
  'count-stepper': fit(1.2),
  'unit-field': fit(1, '15rem'),
  'amount-field': fit(0.7),
  'time-field': fit(1, '15rem'),
  'code-field': fit(0.85, '13rem'),
  'weekday-picker': fit(0.55, '22rem'),
  'person-tile': fit(0.62, '17rem'),
  'calendar-scroller': fit(0.4, '20rem'),
  'page-control': fit(2.4),
  'tab-bar': fit(0.72, '18rem'),
  'camera-capture': fit(0.85),
  'code-scanner': fit(0.85),
  map: fit(1.1),
  'media-card': fit(0.75, '7rem'),
  'ambient-video': fit(1, '9rem'),
  'progress-ring': fit(1),
  'detail-sheet': fit(0.6, '16rem'),
  'detent-sheet': fit(1),
  'reward-moment': fit(0.8),
  companion: fit(1),
  'client-card': fit(0.8),
  team: fit(1),
  referral: fit(1),
};

/** The pages `sc-thumb` draws, by the last segment of their route. */
export const THUMB_SLUGS: ReadonlySet<string> = new Set(Object.keys(FITS));

/** The last segment of a page's route: `/controls/list-row` reads `list-row`. */
export function slugOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/**
 * A page's thumbnail: one small LIVE sample of the element the page is
 * about, fitted to an index tile's plate. It is a picture, not a control:
 * the whole thumbnail is inert and hidden from assistive technology, and
 * the tile's link is what is pressed.
 */
@Component({
  selector: 'sc-thumb',
  imports: [
    UiAmountField,
    UiAsyncImage,
    UiAvatar,
    UiAvatarGroup,
    UiBadge,
    UiButton,
    UiCalendarGrid,
    UiCalendarScroller,
    UiCard,
    UiCheckList,
    UiChip,
    UiChoiceMenu,
    UiChoiceTiles,
    UiCodeField,
    UiCompanion,
    UiCountStepper,
    UiCouponCard,
    UiDateBadge,
    UiDateField,
    UiDateTile,
    UiDisclosureGroup,
    UiDivider,
    UiEmptyState,
    UiFlow,
    UiForm,
    UiFrameDirective,
    UiGauge,
    UiGrid,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiLogo,
    UiMarkScale,
    UiMarkedText,
    UiRichText,
    UiMedal,
    UiMediaCard,
    UiMetric,
    UiMonthPicker,
    UiNotice,
    UiOtpField,
    UiPageControl,
    UiTab,
    UiTabBar,
    UiPassBadge,
    UiPassCard,
    UiPersonTile,
    UiPhoneField,
    UiProgressDisc,
    UiProgressRing,
    UiProgressView,
    UiQuickAction,
    UiQuickActions,
    UiRadiusDirective,
    UiRating,
    UiScrollColumn,
    UiScrollRow,
    UiSearchField,
    UiSectionHeader,
    UiSegmentedControl,
    UiSelectionMark,
    UiSheetHeadline,
    UiSkeleton,
    UiSlider,
    UiSpacer,
    UiSparkBars,
    UiStack,
    UiStatusIndicator,
    UiStepper,
    UiStreakTrack,
    UiSwipeAction,
    UiSwipeActions,
    UiSwitch,
    UiTextDirective,
    UiTextEditor,
    UiTextField,
    UiTimeField,
    UiToolbar,
    UiUnitField,
    UiWeekdayPicker,
  ],
  templateUrl: './thumb.html',
  styleUrl: './thumb.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScThumb {
  /** The samples' language, for what an element formats itself. */
  protected readonly samples = inject(SampleLanguage);
  /** The page to picture, by the last segment of its route. */
  readonly scSlug = input.required<string>();

  protected readonly fit = computed(() => FITS[this.scSlug()] ?? fit(1));

  protected readonly blocks = [1, 2, 3, 4, 5, 6];
  protected readonly tags = ['Fade', 'Beard', 'Shave', 'Color', 'Kids'];

  /**
   * The choice menu's options: as a row's value it draws the chosen one
   * itself, its words and the ⌃⌄ (≙ a menu `Picker` in a `Form` row).
   */
  protected readonly repeats: readonly UiChoiceOption[] = [
    { id: 'never', label: 'Never' },
    { id: 'daily', label: 'Every day' },
    { id: 'weekly', label: 'Every week' },
    { id: 'monthly', label: 'Every month' },
  ];

  protected readonly scopes: readonly UiSegment[] = [
    { id: 'day', label: 'Day' },
    { id: 'week', label: 'Week' },
    { id: 'month', label: 'Month' },
  ];

  protected readonly sliderMarks: readonly UiSliderMark[] = [
    { value: 0, label: '0%' },
    { value: 50, label: '50%' },
    { value: 100, label: '100%' },
  ];

  protected readonly scaleMarks: readonly UiMark[] = [
    { value: 0, label: '0' },
    { value: 14, label: 'half' },
    { value: 28, label: '28' },
  ];

  protected readonly runs: readonly UiMarkedRun[] = [
    { text: 'Clas', hit: true },
    { text: 'sic cut', hit: false },
  ];

  /**
   * The text editor's sample in the samples' language: its words, and the
   * head of the role's description its examples edit, the title and the
   * first paragraph. The editor keeps its text in its own document, so the
   * tile hands it the language that is on instead of letting the word swap
   * rewrite it (`data-sc-verbatim`, as the examples do).
   */
  protected readonly editor = computed(
    () => TEXT_EDITOR_SAMPLES[this.samples.language()],
  );
  protected readonly editorMarkdown = computed(() =>
    markdownBlocks(this.editor().description).slice(0, 2).join('\n\n'),
  );

  /**
   * The rich text examples' description in the samples' language, its head:
   * the heading, the first paragraph and the bulleted list.
   */
  protected readonly richBlocks = computed(() => {
    const [heading, paragraph, , list] = markdownBlocks(
      RICH_TEXT_SAMPLES[this.samples.language()].description,
    );
    return RichTextSystem.parse([heading, paragraph, list].join('\n\n'));
  });

  protected readonly week = [3, 5, 4, 7, 6, 9, 5];

  protected readonly periods: readonly UiStreakPeriod[] = [
    { id: 'may', mark: 'kept', caption: 'May', description: 'May, came' },
    { id: 'jun', mark: 'kept', caption: 'Jun', description: 'June, came' },
    { id: 'jul', mark: 'kept', caption: 'Jul', description: 'July, came' },
    { id: 'aug', mark: 'kept', caption: 'Aug', description: 'August, came' },
    {
      id: 'sep',
      mark: 'current',
      caption: '26.09',
      description: 'September, due by the 26th',
    },
  ];

  /** The phone field's country; without one it draws its empty picker. */
  protected readonly country = bulgaria.ok ? bulgaria.value : null;

  /** The weekday picker's working week. */
  protected readonly workdays: readonly Weekday[] = [
    Weekday.Mon,
    Weekday.Tue,
    Weekday.Wed,
    Weekday.Thu,
    Weekday.Fri,
  ];

  /** Two short months for the calendar scroller: a fortnight of each. */
  protected readonly scrollerMonths: readonly {
    readonly label: string;
    readonly chosen: number | null;
    readonly days: readonly (number | null)[];
  }[] = [
    {
      label: 'October 2026',
      chosen: 14,
      days: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18],
    },
    {
      label: 'November 2026',
      chosen: null,
      days: [null, null, null, null, null, null, 1, 2, 3, 4, 5, 6, 7, 8],
    },
  ];

  protected readonly day = LocalDate.fromEpochDay(
    LocalDate.epochDayOf(2026, 10, 14),
  );
}
