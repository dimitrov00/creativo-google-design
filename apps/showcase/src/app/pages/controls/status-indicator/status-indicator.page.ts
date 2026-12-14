import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiStack } from '@creativo/ui/layout';
import { UiTextDirective } from '@creativo/ui/modifiers';
import {
  UiListGroup,
  UiListRow,
  UiStatusIndicator,
} from '@creativo/ui/patterns';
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
  selector: 'cr-status-indicator-page',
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
    UiListGroup,
    UiListRow,
    UiStack,
    UiStatusIndicator,
    UiTextDirective,
  ],
  templateUrl: './status-indicator.page.html',
  styleUrl: './status-indicator.page.css',
})
export class StatusIndicatorPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-status-indicator__dot',
      label: 'Dot',
      note: 'One size, filled with the tone. Decorative.',
    },
    {
      target: '.status-indicator__label',
      label: 'Label',
      note: 'The state in words, in the tone’s ink.',
    },
    {
      target: '[uiDetail]',
      label: 'Detail',
      note: 'Optional. Secondary ink in every tone.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-status-indicator__dot', axis: 'block' },
  ];
  /** The chosen-row demo's shop: one row of the three wears the tint. */
  protected readonly shop = signal<'center' | 'lozenets' | 'mladost'>('center');
}
