import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import { UiProgressRing } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import { UiFrameDirective, UiTextDirective } from '@creativo/ui/modifiers';
import { UiCard } from '@creativo/ui/patterns';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScCaption } from '@showcase/shared/caption';
import { ScDemo } from '@showcase/shared/demo';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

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
