import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type UiMetricTrend, UiGauge, UiMetric } from '@creativo/ui/status';
import {
  UiCard,
  UiFlow,
  UiGrid,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';

import { UiTextDirective } from '@creativo/ui/foundations';
import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScDoDont } from '@creativo/showcase/shared/do-dont';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** Whole points in the page's locale — the owner formats, never the metric. */
const points = new Intl.NumberFormat('bg-BG', { maximumFractionDigits: 0 });

@Component({
  selector: 'cr-metric-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScDemo,
    ScDoDont,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiCard,
    UiFlow,
    UiGauge,
    UiGrid,
    UiMetric,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './metric.page.html',
  styleUrl: './metric.page.css',
})
export class MetricPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    { target: '.ui-metric__glyph', label: 'Glyph' },
    { target: '.ui-metric__digits', label: 'Figure' },
    { target: '.ui-metric__unit', label: 'Unit' },
    { target: '.ui-metric__caption', label: 'Caption', side: 'bottom' },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  /** The live-change demo: a balance that moves while the page is open. */
  protected readonly balance = signal(308);
  protected readonly delta = signal<string | null>(null);
  protected readonly trend = signal<UiMetricTrend | null>(null);

  protected formatted(value: number): string {
    return points.format(value);
  }

  protected earn(amount: number): void {
    this.balance.update((value) => value + amount);
    this.delta.set(`+${amount}`);
    this.trend.set('up');
  }

  protected spend(amount: number): void {
    this.balance.update((value) => value - amount);
    this.delta.set(`−${amount}`);
    this.trend.set('down');
  }

  /** Each replay keys a fresh metric, so the count-up plays again. */
  protected readonly countUpRun = signal(0);
}
