import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import {
  ActivatedRoute,
  type ParamMap,
  type Params,
  RouterLink,
} from '@angular/router';
import {
  type AnalyticsBarPart,
  AnalyticsFigure,
  AnalyticsRangePreset,
} from '@creativo/domains/analytics/components';
import {
  type BarberId,
  type LocalDate,
  type LocationId,
  Tag,
} from '@creativo/domains/foundation/primitives';
import {
  UiAvatar,
  UiBarChart,
  UiHeatmap,
  UiLineChart,
  UiRadar,
  UiRingChart,
} from '@creativo/ui/content';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiChip, UiSegmentedControl } from '@creativo/ui/selection-and-input';
import { UiSkeleton } from '@creativo/ui/status';
import {
  UiHeaderProminenceDirective,
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
  UiWeightDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiCard,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiInteractiveDirective } from '@creativo/ui/inputs';
import {
  UiSheetHeader,
  type UiAlertAction,
  UiAlert,
  UiNotice,
} from '@creativo/ui/presentation';
import { AnalyticsRows } from '../analytics-rows-page/analytics-rows';
import { AnalyticsRowsPage } from '../analytics-rows-page/analytics-rows-page';
import { analyticsCardVm, cardTopicOf } from '../analytics-card.presenter';
import { AnalyticsChartView } from '../analytics-card.vm';
import { AnalyticsCard } from '../analytics-home.vm';
import {
  analyticsDrillVm,
  analyticsInfoVm,
  rangeOf,
} from '../analytics.presenter';
import { type AnalyticsDrill, AnalyticsTrendGlyph } from '../analytics.vm';
import { StaffAnalyticsStore } from '../staff-analytics.store';
import { AnalyticsRangeSheet } from './analytics-range-sheet';
import { injectAnalyticsScreen } from './analytics-screen-context';
import { bindAnalyticsRouteInputs } from './route-inputs';

/** The ⓘ alert's one answer. */
const INFO_CLOSE = 'close';

/** The home's own query: its period and its scope. */
const HOME_QUERY_KEYS = ['span', 'from', 'to', 'barber', 'location'] as const;

/**
 * The query the back link carries: each of the home's five keys that the
 * card was opened with, and nothing else. Read once, before the store's
 * first write: the store rewrites the card's URL on every pick, and the
 * home must open as it was left, not on the card's latest reading.
 */
function homeQueryOf(params: ParamMap): Params {
  return Object.fromEntries(
    HOME_QUERY_KEYS.flatMap((key) => {
      const value = params.get(key);
      return value === null ? [] : [[key, value] as const];
    }),
  );
}

/**
 * A CARD'S OWN SCREEN (`/staff/analytics/:card`,
 * `docs/designs/staff-analytics-v3-revolut.md`) — Revolut's «Spent» screen
 * for one of the home's cards: the figure; one chart that the switch draws
 * as a smooth line, bars or a ring of the figure's breakdown; the range row
 * (1С 1М 6М 1Г МАКС and «…» for the custom period sheet); and the v2
 * sections that break the figure down, each opening its rows. Its own
 * store on its own URL (`?span&from&to&barber&location`), opened on the home page's
 * period and scope.
 */
@Component({
  selector: 'lib-analytics-card-page',
  imports: [
    AnalyticsRangeSheet,
    AnalyticsRows,
    AnalyticsRowsPage,
    RouterLink,
    UiAlert,
    UiAvatar,
    UiBarChart,
    UiButton,
    UiCard,
    UiSheetHeader,
    UiChip,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiHeaderProminenceDirective,
    UiHeatmap,
    UiIcon,
    UiLabel,
    UiInteractiveDirective,
    UiLineChart,
    UiListGroup,
    UiListRow,
    UiNotice,
    UiPaddingDirective,
    UiRadar,
    UiRingChart,
    UiSectionHeader,
    UiSegmentedControl,
    UiSkeleton,
    UiStack,
    UiTextDirective,
    UiWeightDirective,
  ],
  providers: [StaffAnalyticsStore],
  templateUrl: './analytics-card.page.html',
  styleUrl: './analytics-card.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalyticsCardPage {
  protected readonly store = inject(StaffAnalyticsStore);
  private readonly screen = injectAnalyticsScreen(this.store);
  /**
   * The back link's query: the home as the card was opened on it. A field
   * initializer, so it runs before `route-inputs.ts` lets the store write
   * the card's URL (that write waits for the next task) and before any pick.
   */
  protected readonly homeQuery = homeQueryOf(
    inject(ActivatedRoute).snapshot.queryParamMap,
  );

  /** `:card` — which card's screen; an unknown one reads as «Оборот». */
  readonly card = input<string | undefined>();
  /** `?span&from&to&barber&location`, as the home binds them (`route-inputs.ts`). */
  readonly span = input<string | undefined>();
  readonly from = input<string | undefined>();
  readonly to = input<string | undefined>();
  readonly barber = input<string | undefined>();
  readonly location = input<string | undefined>();

  private readonly cardTag = computed<AnalyticsCard>(() => {
    const raw = this.card();
    return raw !== undefined && Tag.has(AnalyticsCard, raw)
      ? raw
      : AnalyticsCard.Takings;
  });

  protected readonly ChartView = AnalyticsChartView;
  protected readonly TrendGlyph = AnalyticsTrendGlyph;

  /**
   * The bar has landed (its large figure under it): the chart switch fades
   * out of it, its chart scrolled away (≙ a `ToolbarItem` the view
   * removes; `ui-sheet-header`'s `uiLandedChange`).
   */
  protected readonly landed = signal(false);

  /** The switch's pick; `null` is the card's first view. */
  private readonly view = signal<AnalyticsChartView | null>(null);

  /** The locations whose line the toggles turned off; at least one stays on. */
  private readonly hiddenLocations = signal<readonly LocationId[]>([]);

  /** The «Време» row tapped: the chart draws that part alone; `null` stacks them all. */
  private readonly focusedPart = signal<AnalyticsBarPart | null>(null);

  /**
   * The shop's clock did not load, so there is no card to word: the
   * failure and its retry, in the screen's own words (as on the home).
   */
  protected readonly zoneFailure = computed(() => {
    const words = this.screen.words();
    return words !== null && this.store.zoneFailed()
      ? {
          text: words.freshness.failedNoCache,
          retry: words.freshness.retry,
        }
      : null;
  });

  protected readonly vm = computed(() => {
    const screen = this.screen.input();
    if (screen === null) return null;
    return analyticsCardVm({
      ...screen,
      card: this.cardTag(),
      view: this.view(),
      hiddenLocationIds: this.hiddenLocations(),
      focusedPart: this.focusedPart(),
    });
  });

  /** Attach each chart to its existing account link, independent of sort order. */
  protected readonly teamRadars = computed(
    () =>
      new Map(
        this.vm()?.radars?.radars.map((radar) => [radar.barberId, radar]),
      ),
  );

  /**
   * A «Време» row: the chart above draws that part alone — at its own
   * scale, so the worked hours a stack of free time dwarfed read — and the
   * same row again stacks every part back (Apple Health's category rows).
   */
  protected focusPart(part: AnalyticsBarPart): void {
    this.focusedPart.update((focused) => (focused === part ? null : part));
    // A scrub point belongs to the chart that was drawn.
    this.scrubbed.set(null);
  }

  /** A location's toggle: its line on or off — never the last line off. */
  protected toggleLocation(locationId: LocationId): void {
    const picks = this.vm()?.locationPicks ?? [];
    const shown = picks.filter((pick) => pick.selected).length;
    this.hiddenLocations.update((hidden) => {
      if (hidden.includes(locationId)) {
        return hidden.filter((id) => id !== locationId);
      }
      return shown > 1 ? [...hidden, locationId] : hidden;
    });
  }

  /** The point a finger (or the pointer) rests on in the line; `null` at rest. */
  protected readonly scrubbed = signal<number | null>(null);

  /**
   * The figure and the line under it: while a finger rests on the chart
   * (Revolut, Apple Health) they read what is under it — a point of the
   * line or a bar (its figure and its day, or its barber's name), a share
   * of the ring (its figure and its word) — else the period's own. A point
   * with no figure of its own (past today on a running total) keeps the
   * period's figure.
   */
  protected readonly header = computed(() => {
    const vm = this.vm();
    if (vm === null) return null;
    const at = this.scrubbed();
    const chart = vm.chart;
    const rest = { value: vm.value, subline: vm.subline, scrubbing: false };
    if (at === null || chart === null) return rest;
    switch (chart.chartView) {
      case AnalyticsChartView.Line:
      case AnalyticsChartView.Bars:
        return {
          value: chart.valueText.at(at) || vm.value,
          subline: chart.readouts.at(at) ?? vm.subline,
          scrubbing: true,
        };
      case AnalyticsChartView.Ring: {
        const segment = chart.segments.at(at);
        return segment === undefined
          ? rest
          : {
              value: segment.valueText,
              subline: segment.label,
              scrubbing: true,
            };
      }
    }
  });

  /** A scrubbed name is paired with the same portrait as the chart row. */
  protected readonly scrubbedAvatar = computed(() => {
    const at = this.scrubbed();
    const chart = this.vm()?.chart;
    if (at === null || !chart) return undefined;
    switch (chart.chartView) {
      case AnalyticsChartView.Line:
        return undefined;
      case AnalyticsChartView.Bars:
        return chart.bars.at(at)?.avatarSrc;
      case AnalyticsChartView.Ring:
        return chart.segments.at(at)?.avatarSrc;
    }
  });

  /** The custom period sheet's words and verdict. */
  protected readonly rangeVm = computed(() => {
    const screen = this.screen.input();
    return screen === null ? null : rangeOf(screen);
  });

  constructor() {
    inject(Title).setTitle('Analytics · Creativo');
    bindAnalyticsRouteInputs(this, this.store);
  }

  protected pickView(id: string): void {
    if (!Tag.has(AnalyticsChartView, id)) return;
    this.view.set(id);
    // A reading belongs to the chart it was read off.
    this.scrubbed.set(null);
  }

  protected pickRange(id: string): void {
    if (Tag.has(AnalyticsRangePreset, id)) this.store.pickRangePreset(id);
  }

  // ── The drill-down and the ⓘ ──────────────────────────────────────────

  protected readonly drill = signal<AnalyticsDrill | null>(null);

  protected readonly drillVm = computed(() => {
    const drill = this.drill();
    const words = this.screen.words();
    const report = this.store.report();
    const today = this.store.today();
    if (drill === null || words === null || report === null || today === null) {
      return null;
    }
    return analyticsDrillVm({
      words,
      today,
      report,
      drill,
      seatRowsHeld: this.store.seatRowsHeld(),
      names: this.screen.names,
    });
  });

  /**
   * THE ROWS UNDER THE CHART — the figure's own drill-down laid out in the
   * screen, on the money cards (Revolut's transactions under its graph):
   * a barber's visits by day, the shop's days or its barbers.
   */
  protected readonly rows = computed(() => {
    const vm = this.vm();
    const card = this.cardTag();
    const words = this.screen.words();
    const report = this.store.report();
    const today = this.store.today();
    if (
      vm?.drill == null ||
      (card !== AnalyticsCard.Takings && card !== AnalyticsCard.Tips) ||
      words === null ||
      report === null ||
      today === null
    ) {
      return null;
    }
    const rowsVm = analyticsDrillVm({
      words,
      today,
      report,
      drill: vm.drill,
      seatRowsHeld: this.store.seatRowsHeld(),
      names: this.screen.names,
    });
    return { title: words.card.rows[rowsVm.drillRows], vm: rowsVm };
  });

  /** «По дни»: the working time's days. */
  protected openDays(): void {
    this.drill.set({ analyticsFigure: AnalyticsFigure.Time, serviceId: null });
  }

  protected openDrillOf(drill: AnalyticsDrill | null): void {
    if (drill !== null) this.drill.set(drill);
  }

  protected closeDrill(): void {
    this.drill.set(null);
  }

  /** A barber's row of a shop drill-down: that barber's figures. */
  protected openBarber(barberId: BarberId): void {
    this.drill.set(null);
    this.store.pickBarber(barberId);
  }

  /** A month of a year's day rows opens that month. */
  protected openMonth(localDate: LocalDate): void {
    this.drill.set(null);
    this.store.pickMonth(localDate);
  }

  private readonly info = signal(false);

  protected readonly infoVm = computed(() => {
    const words = this.screen.words();
    if (words === null || !this.info()) return null;
    return analyticsInfoVm(words, cardTopicOf(this.cardTag()));
  });

  protected readonly infoActions = computed<readonly UiAlertAction[]>(() => [
    {
      id: INFO_CLOSE,
      label: this.infoVm()?.closeLabel ?? '',
      role: 'cancel',
      defaultAction: true,
      testId: 'analytics-info-close',
    },
  ]);

  protected openInfo(): void {
    this.info.set(true);
  }

  protected closeInfo(): void {
    this.info.set(false);
  }
}
