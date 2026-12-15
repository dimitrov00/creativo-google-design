import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { UiControlSize } from '@creativo/ui/environment';
import { UiButton, UiProgressView } from '@creativo/ui/button';
import { UiStack } from '@creativo/ui/layout';
import { ScDemo } from '@showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

@Component({
  selector: 'cr-progress-view-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    TitleCasePipe,
    UiButton,
    UiProgressView,
    UiStack,
  ],
  templateUrl: './progress-view.page.html',
  styleUrl: './progress-view.page.css',
})
export class ProgressViewPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-progress-view__fill',
      label: 'Fill',
      note: 'A bound uiValue (0 to 1) turns the spinner into this bar.',
      at: 0.3,
    },
    { target: 'ui-progress-view', label: 'Track', side: 'bottom', at: 0.85 },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  protected readonly sizes: UiControlSize[] = ['small', 'regular', 'large'];
}
