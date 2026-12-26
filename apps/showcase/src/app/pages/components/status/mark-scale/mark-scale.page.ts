import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import {
  type UiMark,
  UiGauge,
  UiMarkScale,
  visibleMarks,
} from '@creativo/ui/status';
import { UiSlider } from '@creativo/ui/selection-and-input';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-mark-scale-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiGauge,
    UiMarkScale,
    UiSlider,
    UiStack,
  ],
  templateUrl: './mark-scale.page.html',
  styleUrl: './mark-scale.page.css',
})
export class MarkScalePage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-mark-scale__mark:nth-child(2) .ui-mark-scale__label',
      label: 'Label',
      note: 'Placed at its value between uiMin and uiMax.',
    },
    { target: 'ui-mark-scale', label: 'Scale', side: 'bottom', at: 0.9 },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  /** The rewards catalogue: what the points buy, at what cost. */
  protected readonly catalogue: readonly UiMark[] = [
    { value: 120, label: '120 т.', detail: ['Брада'] },
    { value: 250, label: '250 т.', detail: ['Подстригване'] },
    { value: 400, label: '400 т.', detail: ['Продукт'] },
  ];

  /** Words at both ends and the middle: each centres on its point, and
   *  the ends stop at the scale's edge. */
  protected readonly ends: readonly UiMark[] = [
    { value: 0, label: '0,00 €' },
    { value: 14, label: 'половината' },
    { value: 28, label: '28,00 €' },
  ];

  /** A crowded scale: thresholds too close to all be written. */
  protected readonly crowded: readonly UiMark[] = [
    0, 5, 10, 20, 35, 40, 60, 90, 100,
  ].map((value) => ({ value, label: `${value}` }));

  /** The gap in hundredths, driven by the slider. */
  protected readonly gapPercent = signal(12);
  protected readonly gap = computed(() => this.gapPercent() / 100);
  protected readonly shownCount = computed(
    () => visibleMarks(this.crowded, 0, 100, this.gap()).length,
  );
}
