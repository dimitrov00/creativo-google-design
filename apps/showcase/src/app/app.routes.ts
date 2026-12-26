import { Route } from '@angular/router';
import {
  ELEMENT_PAGE_INDEX,
  ELEMENT_PAGE_SLUGS,
} from './catalog/element-pages.index.generated';
import { ELEMENT_PAGE_LOADERS } from './catalog/element-pages.loaders.generated';
import { JOURNEYS, journeyPath } from './screens/journeys';
import { SCREENS, screenPath } from './screens/screens';

/**
 * The pages written from a docs file beside an element (`pnpm ui:docs`):
 * one route each, all drawn by the one shared page. A route resolves its
 * page's words and examples before the page is made, so nobody types a
 * route for a new element and the page renders whole in its first pass.
 */
const elementDocsRoutes: Route[] = ELEMENT_PAGE_SLUGS.map((slug) => ({
  path: ELEMENT_PAGE_INDEX[slug].path.slice(1),
  loadComponent: () =>
    import('./pages/element-docs/element-docs.page').then(
      (m) => m.ElementDocsPage,
    ),
  resolve: { elementPage: ELEMENT_PAGE_LOADERS[slug] },
}));

/**
 * The app's screens (`screens/screens.ts`): one route each, all drawn by the
 * one screen page, which reads its screen from the route's data — so a row
 * in the registry is the whole of adding a screen here.
 */
const screenRoutes: Route[] = SCREENS.map((screen) => ({
  path: screenPath(screen.slug).slice(1),
  data: { screen: screen.slug },
  loadComponent: () =>
    import('./pages/screens/screen.page').then((m) => m.ScreenPage),
}));

/** The app's journeys (`screens/journeys.ts`): one route each, drawn by the one journey page. */
const journeyRoutes: Route[] = JOURNEYS.map((journey) => ({
  path: journeyPath(journey.slug).slice(1),
  data: { journey: journey.slug },
  loadComponent: () =>
    import('./pages/screens/journeys.page').then((m) => m.JourneyPage),
}));

export const appRoutes: Route[] = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./pages/home/home.page').then((m) => m.HomePage),
  },
  {
    path: 'chapter/:id',
    loadComponent: () =>
      import('./pages/chapter/chapter.page').then((m) => m.ChapterPage),
  },
  {
    path: 'whats-new',
    loadComponent: () =>
      import('./pages/whats-new/whats-new.page').then((m) => m.WhatsNewPage),
  },
  {
    path: 'reference',
    loadComponent: () =>
      import('./pages/reference/reference.page').then((m) => m.ReferencePage),
  },
  {
    path: 'reference/:name',
    loadComponent: () =>
      import('./pages/reference/element.page').then((m) => m.ElementPage),
  },
  // The old single tokens page is the Foundations chapter now.
  {
    path: 'tokens',
    redirectTo: 'foundations',
    pathMatch: 'full',
  },
  {
    path: 'foundations',
    loadComponent: () =>
      import('./pages/foundations/foundations.page').then(
        (m) => m.FoundationsPage,
      ),
  },
  {
    path: 'foundations/color',
    loadComponent: () =>
      import('./pages/foundations/foundation.page').then(
        (m) => m.FoundationPage,
      ),
  },
  {
    path: 'foundations/typography',
    loadComponent: () =>
      import('./pages/foundations/foundation.page').then(
        (m) => m.FoundationPage,
      ),
  },
  {
    path: 'foundations/layout',
    loadComponent: () =>
      import('./pages/foundations/foundation.page').then(
        (m) => m.FoundationPage,
      ),
  },
  {
    path: 'foundations/shape',
    loadComponent: () =>
      import('./pages/foundations/foundation.page').then(
        (m) => m.FoundationPage,
      ),
  },
  {
    path: 'foundations/materials',
    loadComponent: () =>
      import('./pages/foundations/foundation.page').then(
        (m) => m.FoundationPage,
      ),
  },
  {
    path: 'foundations/contexts',
    loadComponent: () =>
      import('./pages/foundations/contexts/contexts.page').then(
        (m) => m.ContextsPage,
      ),
  },
  {
    path: 'foundations/motion',
    loadComponent: () =>
      import('./pages/foundations/foundation.page').then(
        (m) => m.FoundationPage,
      ),
  },
  {
    path: 'foundations/icons',
    loadComponent: () =>
      import('./pages/foundations/foundation.page').then(
        (m) => m.FoundationPage,
      ),
  },
  {
    path: 'foundations/modifiers',
    loadComponent: () =>
      import('./pages/foundations/modifiers/modifiers.page').then(
        (m) => m.ModifiersPage,
      ),
  },
  {
    path: 'foundations/accessibility',
    loadComponent: () =>
      import('./pages/foundations/foundation.page').then(
        (m) => m.FoundationPage,
      ),
  },
  {
    path: 'controls',
    loadComponent: () =>
      import('./pages/components/components.page').then((m) => m.ControlsPage),
  },
  ...elementDocsRoutes,
  {
    path: 'controls/text-field',
    loadComponent: () =>
      import('./pages/components/selection-and-input/text-field/text-field.page').then(
        (m) => m.TextFieldPage,
      ),
  },
  {
    path: 'controls/progress-disc',
    loadComponent: () =>
      import('./pages/components/status/progress-disc/progress-disc.page').then(
        (m) => m.ProgressDiscPage,
      ),
  },
  {
    path: 'controls/otp-field',
    loadComponent: () =>
      import('./pages/components/selection-and-input/otp-field/otp-field.page').then(
        (m) => m.OtpFieldPage,
      ),
  },
  {
    path: 'controls/phone-field',
    loadComponent: () =>
      import('./pages/components/selection-and-input/phone-field/phone-field.page').then(
        (m) => m.PhoneFieldPage,
      ),
  },
  {
    path: 'controls/date-field',
    loadComponent: () =>
      import('./pages/components/selection-and-input/date-field/date-field.page').then(
        (m) => m.DateFieldPage,
      ),
  },
  {
    path: 'controls/chip',
    loadComponent: () =>
      import('./pages/components/selection-and-input/chip/chip.page').then(
        (m) => m.ChipPage,
      ),
  },
  {
    path: 'controls/badge',
    loadComponent: () =>
      import('./pages/components/status/badge/badge.page').then(
        (m) => m.BadgePage,
      ),
  },
  {
    path: 'controls/avatar',
    loadComponent: () =>
      import('./pages/components/content/avatar/avatar.page').then(
        (m) => m.AvatarPage,
      ),
  },
  {
    path: 'controls/progress-view',
    loadComponent: () =>
      import('./pages/components/status/progress-view/progress-view.page').then(
        (m) => m.ProgressViewPage,
      ),
  },
  {
    path: 'controls/skeleton',
    loadComponent: () =>
      import('./pages/components/status/skeleton/skeleton.page').then(
        (m) => m.SkeletonPage,
      ),
  },
  {
    path: 'controls/stack',
    loadComponent: () =>
      import('./pages/components/layout-and-organization/stack/stack.page').then(
        (m) => m.StackPage,
      ),
  },
  {
    path: 'controls/toolbar',
    loadComponent: () =>
      import('./pages/components/menus-and-actions/toolbar/toolbar.page').then(
        (m) => m.ToolbarPage,
      ),
  },
  {
    path: 'controls/sheet',
    loadComponent: () =>
      import('./pages/components/presentation/sheet/sheet.page').then(
        (m) => m.SheetPage,
      ),
  },
  {
    path: 'controls/card',
    loadComponent: () =>
      import('./pages/components/layout-and-organization/card/card.page').then(
        (m) => m.CardPage,
      ),
  },
  {
    path: 'controls/grid',
    loadComponent: () =>
      import('./pages/components/layout-and-organization/grid/grid.page').then(
        (m) => m.GridPage,
      ),
  },
  {
    path: 'controls/flow',
    loadComponent: () =>
      import('./pages/components/layout-and-organization/flow/flow.page').then(
        (m) => m.FlowPage,
      ),
  },
  {
    path: 'controls/scroll-row',
    loadComponent: () =>
      import('./pages/components/presentation/scroll-row/scroll-row.page').then(
        (m) => m.ScrollRowPage,
      ),
  },
  {
    path: 'controls/scroll-column',
    loadComponent: () =>
      import('./pages/components/presentation/scroll-column/scroll-column.page').then(
        (m) => m.ScrollColumnPage,
      ),
  },
  {
    path: 'controls/slider',
    loadComponent: () =>
      import('./pages/components/selection-and-input/slider/slider.page').then(
        (m) => m.SliderPage,
      ),
  },
  {
    path: 'controls/segmented-control',
    loadComponent: () =>
      import('./pages/components/selection-and-input/segmented-control/segmented-control.page').then(
        (m) => m.SegmentedControlPage,
      ),
  },
  {
    path: 'controls/divider-and-spacer',
    loadComponent: () =>
      import('./pages/components/layout-and-organization/divider-and-spacer/divider-and-spacer.page').then(
        (m) => m.DividerAndSpacerPage,
      ),
  },
  {
    path: 'controls/icon',
    loadComponent: () =>
      import('./pages/components/foundations/icon/icon.page').then(
        (m) => m.IconPage,
      ),
  },
  {
    path: 'controls/async-image',
    loadComponent: () =>
      import('./pages/components/content/async-image/async-image.page').then(
        (m) => m.AsyncImagePage,
      ),
  },
  {
    path: 'controls/list-row',
    loadComponent: () =>
      import('./pages/components/layout-and-organization/list-row/list-row.page').then(
        (m) => m.ListRowPage,
      ),
  },
  {
    path: 'controls/section-header',
    loadComponent: () =>
      import('./pages/components/layout-and-organization/section-header/section-header.page').then(
        (m) => m.SectionHeaderPage,
      ),
  },
  {
    path: 'controls/stepper',
    loadComponent: () =>
      import('./pages/components/navigation-and-search/stepper/stepper.page').then(
        (m) => m.StepperPage,
      ),
  },
  {
    path: 'controls/sheet-headline',
    loadComponent: () =>
      import('./pages/components/presentation/sheet-headline/sheet-headline.page').then(
        (m) => m.SheetHeadlinePage,
      ),
  },
  {
    path: 'controls/quick-actions',
    loadComponent: () =>
      import('./pages/components/menus-and-actions/quick-actions/quick-actions.page').then(
        (m) => m.QuickActionsPage,
      ),
  },
  {
    path: 'controls/notice',
    loadComponent: () =>
      import('./pages/components/presentation/notice/notice.page').then(
        (m) => m.NoticePage,
      ),
  },
  {
    path: 'controls/metric',
    loadComponent: () =>
      import('./pages/components/status/metric/metric.page').then(
        (m) => m.MetricPage,
      ),
  },
  {
    path: 'controls/mark-scale',
    loadComponent: () =>
      import('./pages/components/status/mark-scale/mark-scale.page').then(
        (m) => m.MarkScalePage,
      ),
  },
  {
    path: 'controls/search-field',
    loadComponent: () =>
      import('./pages/components/navigation-and-search/search-field/search-field.page').then(
        (m) => m.SearchFieldPage,
      ),
  },
  {
    path: 'controls/marked-text',
    loadComponent: () =>
      import('./pages/components/content/marked-text/marked-text.page').then(
        (m) => m.MarkedTextPage,
      ),
  },
  {
    path: 'controls/gauge',
    loadComponent: () =>
      import('./pages/components/status/gauge/gauge.page').then(
        (m) => m.GaugePage,
      ),
  },
  {
    path: 'controls/charts',
    loadComponent: () =>
      import('./pages/components/content/charts/charts.page').then(
        (m) => m.ChartsPage,
      ),
  },
  {
    path: 'controls/streak-track',
    loadComponent: () =>
      import('./pages/components/loyalty/streak-track/streak-track.page').then(
        (m) => m.StreakTrackPage,
      ),
  },
  {
    path: 'controls/medal',
    loadComponent: () =>
      import('./pages/components/loyalty/medal/medal.page').then(
        (m) => m.MedalPage,
      ),
  },
  {
    path: 'controls/date-tile',
    loadComponent: () =>
      import('./pages/components/content/date-tile/date-tile.page').then(
        (m) => m.DateTilePage,
      ),
  },
  {
    path: 'controls/month-picker',
    loadComponent: () =>
      import('./pages/components/selection-and-input/month-picker/month-picker.page').then(
        (m) => m.MonthPickerPage,
      ),
  },
  {
    path: 'controls/coupon-card',
    loadComponent: () =>
      import('./pages/components/loyalty/coupon-card/coupon-card.page').then(
        (m) => m.CouponCardPage,
      ),
  },
  {
    path: 'controls/pass-card',
    loadComponent: () =>
      import('./pages/components/loyalty/pass-card/pass-card.page').then(
        (m) => m.PassCardPage,
      ),
  },
  /* Compositions — DS pieces put together the way a page puts them, for a
     look at real pixels. Listed on the controls index, in its own group. */
  {
    path: 'controls/alert',
    loadComponent: () =>
      import('./pages/components/presentation/alert/alert.page').then(
        (m) => m.AlertPage,
      ),
  },
  {
    path: 'controls/toast',
    loadComponent: () =>
      import('./pages/components/presentation/toast/toast.page').then(
        (m) => m.ToastPage,
      ),
  },
  {
    path: 'controls/empty-state',
    loadComponent: () =>
      import('./pages/components/patterns/empty-state/empty-state.page').then(
        (m) => m.EmptyStatePage,
      ),
  },
  {
    path: 'controls/status-indicator',
    loadComponent: () =>
      import('./pages/components/status/status-indicator/status-indicator.page').then(
        (m) => m.StatusIndicatorPage,
      ),
  },
  {
    path: 'controls/rating',
    loadComponent: () =>
      import('./pages/components/status/rating/rating.page').then(
        (m) => m.RatingPage,
      ),
  },
  {
    path: 'controls/swipe-actions',
    loadComponent: () =>
      import('./pages/components/menus-and-actions/swipe-actions/swipe-actions.page').then(
        (m) => m.SwipeActionsPage,
      ),
  },
  {
    path: 'controls/switch',
    loadComponent: () =>
      import('./pages/components/selection-and-input/switch/switch.page').then(
        (m) => m.SwitchPage,
      ),
  },
  {
    path: 'controls/choice-menu',
    loadComponent: () =>
      import('./pages/components/selection-and-input/choice-menu/choice-menu.page').then(
        (m) => m.ChoiceMenuPage,
      ),
  },
  {
    path: 'controls/choice-tiles',
    loadComponent: () =>
      import('./pages/components/selection-and-input/choice-tiles/choice-tiles.page').then(
        (m) => m.ChoiceTilesPage,
      ),
  },
  {
    path: 'controls/check-list',
    loadComponent: () =>
      import('./pages/components/selection-and-input/check-list/check-list.page').then(
        (m) => m.CheckListPage,
      ),
  },
  {
    path: 'controls/count-stepper',
    loadComponent: () =>
      import('./pages/components/selection-and-input/count-stepper/count-stepper.page').then(
        (m) => m.CountStepperPage,
      ),
  },
  {
    path: 'controls/unit-field',
    loadComponent: () =>
      import('./pages/components/selection-and-input/unit-field/unit-field.page').then(
        (m) => m.UnitFieldPage,
      ),
  },
  {
    path: 'controls/amount-field',
    loadComponent: () =>
      import('./pages/components/selection-and-input/amount-field/amount-field.page').then(
        (m) => m.AmountFieldPage,
      ),
  },
  {
    path: 'controls/time-field',
    loadComponent: () =>
      import('./pages/components/selection-and-input/time-field/time-field.page').then(
        (m) => m.TimeFieldPage,
      ),
  },
  {
    path: 'controls/code-field',
    loadComponent: () =>
      import('./pages/components/selection-and-input/code-field/code-field.page').then(
        (m) => m.CodeFieldPage,
      ),
  },
  {
    path: 'controls/weekday-picker',
    loadComponent: () =>
      import('./pages/components/selection-and-input/weekday-picker/weekday-picker.page').then(
        (m) => m.WeekdayPickerPage,
      ),
  },
  {
    path: 'controls/person-tile',
    loadComponent: () =>
      import('./pages/components/selection-and-input/person-tile/person-tile.page').then(
        (m) => m.PersonTilePage,
      ),
  },
  {
    path: 'controls/calendar-scroller',
    loadComponent: () =>
      import('./pages/components/selection-and-input/calendar-scroller/calendar-scroller.page').then(
        (m) => m.CalendarScrollerPage,
      ),
  },
  {
    path: 'controls/page-control',
    loadComponent: () =>
      import('./pages/components/presentation/page-control/page-control.page').then(
        (m) => m.PageControlPage,
      ),
  },
  {
    path: 'controls/detail-sheet',
    loadComponent: () =>
      import('./pages/components/presentation/detail-sheet/detail-sheet.page').then(
        (m) => m.DetailSheetPage,
      ),
  },
  {
    path: 'controls/detent-sheet',
    loadComponent: () =>
      import('./pages/components/presentation/detent-sheet/detent-sheet.page').then(
        (m) => m.DetentSheetPage,
      ),
  },
  {
    path: 'controls/page-action-bar',
    loadComponent: () =>
      import('./pages/components/menus-and-actions/page-action-bar/page-action-bar.page').then(
        (m) => m.PageActionBarPage,
      ),
  },
  {
    path: 'controls/reward-moment',
    loadComponent: () =>
      import('./pages/components/loyalty/reward-moment/reward-moment.page').then(
        (m) => m.RewardMomentPage,
      ),
  },
  {
    path: 'controls/map',
    loadComponent: () =>
      import('./pages/components/content/map/map.page').then((m) => m.MapPage),
  },
  {
    path: 'controls/media-card',
    loadComponent: () =>
      import('./pages/components/content/media-card/media-card.page').then(
        (m) => m.MediaCardPage,
      ),
  },
  {
    path: 'controls/ambient-video',
    loadComponent: () =>
      import('./pages/components/content/ambient-video/ambient-video.page').then(
        (m) => m.AmbientVideoPage,
      ),
  },
  {
    path: 'controls/progress-ring',
    loadComponent: () =>
      import('./pages/components/status/progress-ring/progress-ring.page').then(
        (m) => m.ProgressRingPage,
      ),
  },
  {
    path: 'controls/camera-capture',
    loadComponent: () =>
      import('./pages/components/inputs/camera-capture/camera-capture.page').then(
        (m) => m.CameraCapturePage,
      ),
  },
  {
    path: 'controls/code-scanner',
    loadComponent: () =>
      import('./pages/components/inputs/code-scanner/code-scanner.page').then(
        (m) => m.CodeScannerPage,
      ),
  },
  {
    path: 'compositions/client-card',
    loadComponent: () =>
      import('./pages/compositions/client-card/client-card.page').then(
        (m) => m.ClientCardCompositionPage,
      ),
  },
  {
    path: 'compositions/team',
    loadComponent: () =>
      import('./pages/compositions/team/team.page').then(
        (m) => m.TeamCompositionPage,
      ),
  },
  {
    path: 'compositions/referral',
    loadComponent: () =>
      import('./pages/compositions/referral/referral.page').then(
        (m) => m.ReferralCompositionPage,
      ),
  },
  {
    path: 'screens',
    loadComponent: () =>
      import('./pages/screens/screens-index.page').then(
        (m) => m.ScreensIndexPage,
      ),
  },
  ...screenRoutes,
  {
    path: 'journeys',
    loadComponent: () =>
      import('./pages/screens/journeys.page').then((m) => m.JourneysPage),
  },
  ...journeyRoutes,
];
