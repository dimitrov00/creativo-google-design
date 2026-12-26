import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiProgressRing } from '@creativo/ui/status';
import {
  UiIcon,
  UiFrameDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiStack, UiCard } from '@creativo/ui/layout-and-organization';

import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-progress-ring-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiCard,
    UiFrameDirective,
    UiIcon,
    UiProgressRing,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './progress-ring.page.html',
  styleUrl: './progress-ring.page.css',
})
export class ProgressRingPage {
  /**
   * The element's pieces, found on the live element by selector. The ring is
   * a quarter full, so the arc is met at 12 o'clock, where it starts, and
   * the bare track at 6.
   */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-progress-ring__value',
      label: 'Value arc',
      note: 'The accent, with rounded caps. It starts at 12 o’clock and runs clockwise.',
      at: 0.58,
    },
    {
      target: '.ui-progress-ring__label > span',
      label: 'Centre',
      note: 'Projected content. The ring gives it no type of its own.',
      at: 0.15,
    },
    {
      target: '.ui-progress-ring__track',
      label: 'Track',
      note: 'The whole, as a quiet circle in the separator colour.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-progress-ring', axis: 'inline' },
  ];

  /** The stepped sample: how many of four steps are done. */
  protected readonly done = signal(1);
}
