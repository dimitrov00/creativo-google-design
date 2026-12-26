import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { UiStepper } from '@creativo/ui/navigation-and-search';
import { UiFrameDirective } from '@creativo/ui/foundations';
import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-stepper-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiFrameDirective,
    UiStack,
    UiStepper,
  ],
  templateUrl: './stepper.page.html',
  styleUrl: './stepper.page.css',
})
export class StepperPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-stepper__segment',
      label: 'Segment',
      note: 'One per step; the steps reached are lit.',
    },
    { target: '.ui-stepper__track', label: 'Track', side: 'bottom', at: 0.85 },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  /** Live demo — step through the journey and watch the segments glide. */
  protected readonly current = signal(1);

  protected advance(): void {
    this.current.update((step) => (step >= 3 ? 1 : step + 1));
  }
}
