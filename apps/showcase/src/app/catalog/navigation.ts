import type { UiIconName } from '@creativo/ui/foundations';
import { JOURNEYS, journeyPath } from '../screens/journeys';
import { SCREEN_AREAS, SCREENS, screenPath } from '../screens/screens';
import {
  ELEMENT_PAGE_INDEX,
  type ElementPageSlug,
} from './element-pages.index.generated';

/**
 * The showcase's table of contents: every page it has, in reading order.
 * The sidebar, the search, the index tiles, a page's breadcrumb and its
 * previous / next links all read this one list. `elements` names the
 * `libs/ui` elements a page documents (the names of
 * `ui-elements.generated.ts`), which is how a page gets its header facts
 * and its API table without writing them.
 */
export interface CatalogEntry {
  readonly name: string;
  /** The page's own mark, beside its name in the navigation. */
  readonly icon?: UiIconName;
  /** The route, with its leading slash. */
  readonly path: string;
  readonly elements: readonly string[];
  /** One line for an entry no element describes. */
  readonly summary?: string;
  /**
   * Words people search by that are in neither the name nor an element's
   * aliases («color» for Colour, «glass» and «shadow» for Materials).
   */
  readonly keywords?: readonly string[];
}

export interface CatalogGroup {
  readonly id: string;
  /** The chapter's mark in the navigation; a chapter of one page has none. */
  readonly icon?: UiIconName;
  readonly title: string;
  readonly eyebrow: string;
  readonly lede: string;
  /** Whether the components index lists the group. */
  readonly components: boolean;
  readonly entries: readonly CatalogEntry[];
}

/**
 * Each component page's mark, by the last segment of its route. Written out
 * key by key so the compiler holds every name to the icon vocabulary.
 */
const PAGE_ICONS: Readonly<Record<string, UiIconName>> = {
  stack: 'docs.page.stack',
  grid: 'docs.page.grid',
  flow: 'docs.page.flow',
  'scroll-row': 'docs.page.scrollRow',
  'scroll-column': 'docs.page.scrollColumn',
  toolbar: 'docs.page.toolbar',
  sheet: 'docs.page.sheet',
  'divider-and-spacer': 'docs.page.dividerAndSpacer',
  button: 'docs.page.button',
  'text-field': 'docs.page.textField',
  slider: 'docs.page.slider',
  'segmented-control': 'docs.page.segmentedControl',
  chip: 'docs.page.chip',
  badge: 'docs.page.badge',
  avatar: 'docs.page.avatar',
  'progress-view': 'docs.page.progressView',
  skeleton: 'docs.page.skeleton',
  'otp-field': 'docs.page.otpField',
  'phone-field': 'docs.page.phoneField',
  'search-field': 'docs.page.searchField',
  'date-field': 'docs.page.dateField',
  'month-picker': 'docs.page.monthPicker',
  icon: 'docs.page.icon',
  label: 'docs.page.icon',
  'async-image': 'docs.page.asyncImage',
  card: 'docs.page.card',
  'list-row': 'docs.page.listRow',
  menu: 'docs.page.menu',
  'tab-bar': 'docs.page.tabBar',
  'section-header': 'docs.page.sectionHeader',
  'sheet-headline': 'docs.page.sheetHeadline',
  stepper: 'docs.page.stepper',
  'quick-actions': 'docs.page.quickActions',
  notice: 'docs.page.notice',
  'progress-disc': 'docs.page.progressDisc',
  'date-tile': 'docs.page.dateTile',
  'coupon-card': 'docs.page.couponCard',
  'pass-card': 'docs.page.passCard',
  alert: 'docs.page.alert',
  toast: 'docs.page.toast',
  'modal-sheet': 'docs.page.modalSheet',
  'empty-state': 'docs.page.emptyState',
  'status-indicator': 'docs.page.statusIndicator',
  rating: 'docs.page.rating',
  'swipe-actions': 'docs.page.swipeActions',
  switch: 'docs.page.switch',
  'choice-menu': 'docs.page.choiceMenu',
  'choice-tiles': 'docs.page.choiceTiles',
  'check-list': 'docs.page.checkList',
  'selection-mark': 'docs.page.checkList',
  'count-stepper': 'docs.page.countStepper',
  metric: 'docs.page.metric',
  gauge: 'docs.page.gauge',
  charts: 'docs.page.charts',
  'mark-scale': 'docs.page.markScale',
  'marked-text': 'docs.page.markedText',
  'streak-track': 'docs.page.streakTrack',
  medal: 'docs.page.medal',
  /* The pages of 2026-12-01. A mark's key ships in the product (the icon
     vocabulary), so only the five pages no earlier mark fits have a key of
     their own; each of the others draws the mark of the page it is a
     sibling of. */
  map: 'docs.page.map',
  'camera-capture': 'docs.page.camera',
  'code-scanner': 'docs.page.camera',
  'ambient-video': 'docs.page.ambientVideo',
  'reward-moment': 'docs.page.rewardMoment',
  'unit-field': 'docs.page.metric',
  'amount-field': 'docs.page.metric',
  'code-field': 'docs.page.otpField',
  'time-field': 'docs.page.dateField',
  'calendar-scroller': 'docs.page.monthPicker',
  'weekday-picker': 'docs.page.monthPicker',
  'person-tile': 'docs.page.avatar',
  'page-control': 'docs.page.stepper',
  'detail-sheet': 'docs.page.modalSheet',
  'detent-sheet': 'docs.page.sheet',
  'page-action-bar': 'docs.page.toolbar',
  'media-card': 'docs.page.asyncImage',
  'progress-ring': 'docs.page.progressView',
  form: 'docs.page.textField',
  'text-editor': 'docs.page.textEditor',
  'rich-text': 'docs.page.richText',
  'line-limit': 'docs.page.richText',
  'disclosure-group': 'docs.page.listRow',
};

const control = (
  slug: string,
  name: string,
  ...elements: string[]
): CatalogEntry => ({
  name,
  icon: PAGE_ICONS[slug],
  path: `/controls/${slug}`,
  elements,
});

/**
 * A page written from a docs file beside its element (`pnpm ui:docs`): its
 * name, path and elements are the docs file's, so the row says only where
 * in the reading order the page stands.
 */
const docs = (slug: ElementPageSlug): CatalogEntry => ({
  name: ELEMENT_PAGE_INDEX[slug].title,
  icon: PAGE_ICONS[slug],
  path: ELEMENT_PAGE_INDEX[slug].path,
  elements: ELEMENT_PAGE_INDEX[slug].elements,
});

export const CATALOG: readonly CatalogGroup[] = [
  {
    id: 'start',
    title: 'Get started',
    eyebrow: 'Start here',
    lede: 'What the system is and how its pages read.',
    components: false,
    entries: [
      {
        name: 'Overview',
        path: '/',
        elements: [],
        summary: 'What the design system is and where everything lives.',
      },
      {
        name: 'What’s new',
        path: '/whats-new',
        elements: [],
        keywords: ['changelog', 'changes', 'release notes', 'history', 'new'],
        summary:
          'Every change to the design system, newest first, with the elements it touched.',
      },
      {
        name: 'Foundations',
        path: '/foundations',
        elements: [],
        summary: 'The values and the rules every element is drawn with.',
      },
      {
        name: 'Components',
        path: '/controls',
        elements: [],
        summary: 'Every documented element, grouped by the job it does.',
      },
    ],
  },
  {
    id: 'foundations',
    title: 'Foundations',
    eyebrow: 'Colour · Type · Space',
    lede: 'The values and the rules every element is drawn with.',
    components: false,
    entries: [
      {
        name: 'Colour',
        icon: 'docs.page.color',
        path: '/foundations/color',
        elements: [],
        keywords: [
          'color',
          'colours',
          'palette',
          'accent',
          'dark mode',
          'theme',
          'contrast',
          'token',
        ],
        summary:
          'Semantic colour roles for both themes: one orange, and ink for every word.',
      },
      {
        name: 'Typography',
        icon: 'docs.page.typography',
        path: '/foundations/typography',
        elements: [],
        keywords: ['font', 'type', 'text', 'typeface', 'text style', 'token'],
        summary:
          'Text roles named as SwiftUI names them, each a weight, a size, a line height and a family in one token.',
      },
      {
        name: 'Layout and spacing',
        icon: 'docs.page.layoutAndSpacing',
        path: '/foundations/layout',
        elements: [],
        keywords: [
          'space',
          'spacing',
          'density',
          'container',
          'width',
          'z-index',
          'layer',
          'safe area',
          'token',
        ],
        summary:
          'Spacing on one density-aware scale, the widths a column takes and the order surfaces stack in.',
      },
      {
        name: 'Shape',
        icon: 'docs.page.shape',
        path: '/foundations/shape',
        elements: [],
        keywords: [
          'radius',
          'corner',
          'rounded',
          'stroke',
          'border',
          'control size',
          'token',
        ],
        summary: 'Control sizes, corner radii and stroke weights.',
      },
      {
        name: 'Materials and elevation',
        icon: 'docs.page.materials',
        path: '/foundations/materials',
        elements: [],
        keywords: [
          'glass',
          'blur',
          'shadow',
          'elevation',
          'material',
          'translucent',
          'token',
        ],
        summary: 'Glass for chrome, and the shadows that lift a surface.',
      },
      {
        name: 'Contexts',
        // The design system's icon vocabulary has no mark of this page's own
        // yet; it draws the mark of its sibling, the page of the modifiers a
        // container's environment is set with.
        icon: 'docs.page.modifiers',
        path: '/foundations/contexts',
        elements: [],
        keywords: [
          'context',
          'environment',
          'container',
          'contextual styling',
          'automatic',
          'toolbar',
          'menu',
        ],
        summary: 'How an element takes its look from where it stands.',
      },
      {
        name: 'Motion',
        icon: 'docs.page.motion',
        path: '/foundations/motion',
        elements: [],
        keywords: [
          'animation',
          'duration',
          'easing',
          'spring',
          'transition',
          'reduced motion',
          'token',
        ],
        summary: 'Durations, easings and springs for everything that moves.',
      },
      {
        name: 'Icons',
        icon: 'docs.page.icons',
        path: '/foundations/icons',
        elements: [],
        keywords: ['glyph', 'symbol', 'icon', 'pictogram'],
        summary: 'One registry of glyphs, each named for what it means.',
      },
      {
        name: 'Modifiers',
        icon: 'docs.page.modifiers',
        path: '/foundations/modifiers',
        elements: [
          'uiText',
          'uiFont',
          'uiWeight',
          'uiForegroundStyle',
          'uiMultilineTextAlignment',
          'uiFrame',
          'uiPadding',
          'uiRadius',
          'uiMaterial',
          'uiOverlay',
          'uiInteractive',
          'uiLink',
          'uiReveal',
          'uiReorderList',
          'uiVisuallyHidden',
        ],
        keywords: [
          'modifier',
          'directive',
          'view modifier',
          'data attribute',
          'text style',
          'padding',
          'radius',
          'glass',
          'hover',
          'link',
          'reorder',
          'drag',
          'entrance',
          'sr-only',
        ],
        summary:
          'One attribute sets one thing on any element: its text style, its ink, its space, its shape, its surface, its feedback or its motion.',
      },
      {
        name: 'Accessibility',
        icon: 'docs.page.accessibility',
        path: '/foundations/accessibility',
        elements: [],
        keywords: [
          'a11y',
          'aria',
          'focus',
          'keyboard',
          'screen reader',
          'voiceover',
          'contrast',
          'hit target',
        ],
        summary:
          'What is styled, what is said, and what every control owes the person using it.',
      },
    ],
  },
  {
    id: 'content',
    icon: 'docs.content',
    title: 'Content',
    eyebrow: 'Images · Text · Charts',
    lede: 'What a screen shows: faces, glyphs, pictures, marked words and the charts that draw data.',
    components: true,
    entries: [
      control(
        'avatar',
        'Avatar',
        'ui-avatar',
        'ui-avatar-group',
        'ui-avatar-orbit',
      ),
      control('icon', 'Icon', 'ui-icon', 'ui-logo'),
      docs('label'),
      control('async-image', 'Async image', 'ui-async-image'),
      control('media-card', 'Media card', 'ui-media-card'),
      control('ambient-video', 'Ambient video', 'ui-ambient-video'),
      control('map', 'Map', 'ui-map'),
      control('marked-text', 'Marked text', 'ui-marked-text'),
      docs('rich-text'),
      docs('line-limit'),
      control('date-tile', 'Date tile', 'ui-date-tile'),
      control(
        'charts',
        'Charts',
        'ui-bar-chart',
        'ui-line-chart',
        'ui-ring-chart',
        'ui-heatmap',
        'ui-radar',
        'ui-spark-bars',
        'ui-spark-line',
      ),
      control('empty-state', 'Empty state', 'ui-empty-state'),
    ],
  },
  {
    id: 'layout',
    icon: 'docs.layout',
    title: 'Layout and organization',
    eyebrow: 'Stacks · Rows · Cards',
    lede: 'How content is arranged and grouped: stacks and grids, the rows of a list, the card that holds them.',
    components: true,
    entries: [
      control('stack', 'Stack', 'ui-stack'),
      control('grid', 'Grid', 'ui-grid'),
      control('flow', 'Flow', 'ui-flow'),
      control('scroll-row', 'Scroll row', 'ui-scroll-row'),
      control('scroll-column', 'Scroll column', 'ui-scroll-column'),
      control(
        'divider-and-spacer',
        'Divider and spacer',
        'ui-divider',
        'ui-spacer',
      ),
      control('card', 'Card', 'ui-card'),
      control('list-row', 'List row', 'ui-list-row', 'ui-list-group'),
      docs('disclosure-group'),
      control('section-header', 'Section header', 'ui-section-header'),
    ],
  },
  {
    id: 'menus',
    icon: 'docs.menus',
    title: 'Menus and actions',
    eyebrow: 'Buttons · Menus · Bars',
    lede: 'Everything that is pressed to do something, and the bars and menus that hold it.',
    components: true,
    entries: [
      docs('button'),
      docs('menu'),
      control('quick-actions', 'Quick actions', 'ui-quick-actions'),
      control('toolbar', 'Toolbar', 'ui-toolbar'),
      control('page-action-bar', 'Page action bar', 'ui-page-action-bar'),
      control('swipe-actions', 'Swipe actions', 'ui-swipe-actions'),
    ],
  },
  {
    id: 'navigation',
    icon: 'docs.navigation',
    title: 'Navigation and search',
    eyebrow: 'Tabs · Search · Titles · Steps',
    lede: 'Finding a thing, and knowing where one is: the tab bar, the search field, a sheet’s collapsing title, the steps of a flow.',
    components: true,
    entries: [
      docs('tab-bar'),
      control('search-field', 'Search field', 'ui-search-field'),
      control('sheet-headline', 'Sheet headline', 'ui-sheet-headline'),
      control('stepper', 'Stepper', 'ui-stepper'),
      control('page-control', 'Page control', 'ui-page-control'),
    ],
  },
  {
    id: 'presentation',
    icon: 'docs.presentation',
    title: 'Presentation',
    eyebrow: 'Sheets · Notices',
    lede: 'What comes to the reader over the page or inside it: sheets and the notices that tell them something.',
    components: true,
    entries: [
      control('sheet', 'Sheet', 'ui-sheet', 'uiSheetBehavior'),
      control('notice', 'Notice', 'ui-notice'),
      control('alert', 'Alert', 'ui-alert'),
      control('toast', 'Toast', 'ui-toast', 'ui-reference'),
      docs('modal-sheet'),
      control('detail-sheet', 'Detail sheet', 'ui-detail-sheet'),
      control('detent-sheet', 'Detent sheet', 'ui-detent-sheet'),
    ],
  },
  {
    id: 'selection',
    icon: 'docs.selection',
    title: 'Selection and input',
    eyebrow: 'Fields · Pickers · Choices',
    lede: 'Everything typed into or chosen from: fields, sliders, segmented controls, chips and the calendar.',
    components: true,
    entries: [
      control('text-field', 'Text field', 'uiTextField'),
      docs('text-editor'),
      docs('form'),
      control('unit-field', 'Unit field', 'ui-unit-field'),
      control('amount-field', 'Amount field', 'ui-amount-field'),
      control('code-field', 'Code field', 'ui-code-field'),
      control('otp-field', 'OTP field', 'ui-otp-field'),
      control('phone-field', 'Phone field', 'ui-phone-field'),
      control('date-field', 'Date field', 'ui-date-field'),
      control('time-field', 'Time field', 'ui-time-field'),
      control(
        'month-picker',
        'Month picker',
        'ui-month-picker',
        'ui-calendar-grid',
        'ui-date-badge',
        'ui-date-row',
        'ui-date-pill',
      ),
      control('calendar-scroller', 'Calendar scroller', 'ui-calendar-scroller'),
      control('weekday-picker', 'Weekday picker', 'ui-weekday-picker'),
      control('slider', 'Slider', 'ui-slider'),
      control('segmented-control', 'Segmented control', 'ui-segmented-control'),
      control('chip', 'Chip', 'uiChip'),
      control('switch', 'Switch', 'uiSwitch'),
      control('choice-menu', 'Choice menu', 'ui-choice-menu'),
      control('choice-tiles', 'Choice tiles', 'ui-choice-tiles'),
      control('check-list', 'Check list', 'ui-check-list'),
      docs('selection-mark'),
      control('count-stepper', 'Count stepper', 'ui-count-stepper'),
      control('person-tile', 'Person tile', 'uiPersonTile'),
      control('camera-capture', 'Camera capture', 'ui-camera-capture'),
      control('code-scanner', 'Code scanner', 'ui-code-scanner'),
    ],
  },
  {
    id: 'status',
    icon: 'docs.status',
    title: 'Status',
    eyebrow: 'Progress · Gauges · Marks',
    lede: 'How far along something is and how it stands, read at a glance and said in words.',
    components: true,
    entries: [
      control('badge', 'Badge', 'uiBadge'),
      control('progress-view', 'Progress view', 'ui-progress-view'),
      control('progress-disc', 'Progress disc', 'ui-progress-disc'),
      control('progress-ring', 'Progress ring', 'ui-progress-ring'),
      control('skeleton', 'Skeleton', 'ui-skeleton'),
      control('gauge', 'Gauge', 'ui-gauge'),
      control('metric', 'Metric', 'ui-metric'),
      control('mark-scale', 'Mark scale', 'ui-mark-scale'),
      control('streak-track', 'Streak track', 'ui-streak-track'),
      control('status-indicator', 'Status indicator', 'ui-status-indicator'),
      control('rating', 'Rating', 'ui-rating'),
      control(
        'reward-moment',
        'Reward moment',
        'ui-reward-moment',
        'ui-confetti',
      ),
    ],
  },
  {
    id: 'loyalty',
    icon: 'docs.loyalty',
    title: 'Loyalty',
    eyebrow: 'Passes · Coupons · Medals',
    lede: 'This product’s own cards: the pass a client carries, the coupons on it and the medals they earn.',
    components: true,
    entries: [
      control('pass-card', 'Pass card', 'ui-pass-card'),
      control('coupon-card', 'Coupon card', 'uiCouponCard', 'ui-occasion-band'),
      control('medal', 'Medal', 'ui-medal'),
    ],
  },
  {
    id: 'compositions',
    icon: 'docs.compositions',
    title: 'Compositions',
    eyebrow: 'Pieces · Put together',
    lede: 'The primitives composed the way a page composes them: real pixels to judge a design by.',
    components: true,
    entries: [
      {
        name: 'Client card',
        icon: 'docs.page.clientCard',
        path: '/compositions/client-card',
        elements: [],
        summary: 'A client’s profile, wallet and records as one page.',
      },
      {
        name: 'Team',
        icon: 'docs.page.team',
        path: '/compositions/team',
        elements: [],
        summary: 'The admin’s team list, a barber’s card and its states.',
      },
      {
        name: 'Refer a friend',
        icon: 'docs.page.referral',
        path: '/compositions/referral',
        elements: [],
        summary: 'The invite card, the friends on their way and their steps.',
      },
    ],
  },
  {
    id: 'screens',
    title: 'Screens',
    eyebrow: 'The app · Live in a phone',
    lede: 'Every page of the app, running over a shop held in memory, as any of its people would see it.',
    components: false,
    entries: [
      {
        name: 'All screens',
        path: '/screens',
        elements: [],
        summary:
          'Every page of the app at a glance, live in a phone, as any of its people.',
        keywords: ['pages', 'app', 'phone', 'iphone', 'mobile', 'gallery'],
      },
      ...SCREENS.map((screen): CatalogEntry => ({
        name: screen.name,
        path: screenPath(screen.slug),
        elements: [],
        summary: screen.summary,
        keywords: [
          'screen',
          screen.url,
          SCREEN_AREAS.find((area) => area.area === screen.area)?.title ??
            screen.area,
        ],
      })),
      {
        name: 'Journeys',
        path: '/journeys',
        elements: [],
        summary:
          'What people do across the app, step by step, a phone a step, the shop changing as they save.',
        keywords: ['flow', 'journey', 'walkthrough', 'steps', 'save', 'book'],
      },
      ...JOURNEYS.map((journey): CatalogEntry => ({
        name: journey.name,
        path: journeyPath(journey.slug),
        elements: [],
        summary: journey.summary,
        keywords: ['journey', 'flow'],
      })),
    ],
  },
  {
    id: 'reference',
    title: 'Reference',
    eyebrow: 'Every export',
    lede: 'The whole surface of the library.',
    components: false,
    entries: [
      {
        name: 'All elements',
        path: '/reference',
        elements: [],
        summary:
          'Every element libs/ui exports, with its purpose, SwiftUI counterpart and API.',
      },
    ],
  },
];

export const CATALOG_ENTRIES: readonly CatalogEntry[] = CATALOG.flatMap(
  (group) => group.entries,
);

/** The chapters of components: the groups the components index lists. */
export const CHAPTERS: readonly CatalogGroup[] = CATALOG.filter(
  (group) => group.components,
);

/** The landing page of one chapter. */
export function chapterPath(id: string): string {
  return `/chapter/${id}`;
}

/** The route of the page that documents an element, when one does. */
export function pageOfElement(name: string): CatalogEntry | null {
  return CATALOG_ENTRIES.find((entry) => entry.elements.includes(name)) ?? null;
}

/** Where an element is read about: its page, or its reference entry. */
export function pathOfElement(name: string): string {
  return pageOfElement(name)?.path ?? `/reference/${name}`;
}

export interface CatalogPlace {
  readonly entry: CatalogEntry;
  readonly group: CatalogGroup;
  readonly previous: CatalogEntry | null;
  readonly next: CatalogEntry | null;
}

/** An entry with its group and its neighbours in reading order. */
export function placeOf(path: string): CatalogPlace | null {
  const index = CATALOG_ENTRIES.findIndex((entry) => entry.path === path);
  if (index < 0) return null;
  const entry = CATALOG_ENTRIES.at(index);
  if (entry === undefined) return null;
  const group = CATALOG.find((candidate) => candidate.entries.includes(entry));
  if (group === undefined) return null;
  // Within the chapter only: «next» after a chapter's last page is not the
  // first page of whatever chapter happens to follow it in the table.
  const at = group.entries.indexOf(entry);
  return {
    entry,
    group,
    previous: at > 0 ? (group.entries.at(at - 1) ?? null) : null,
    next: group.entries.at(at + 1) ?? null,
  };
}
