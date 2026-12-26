import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiFlow, UiStack } from '@creativo/ui/layout-and-organization';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiRating } from '@creativo/ui/status';
import {
  ScAnatomy,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-rating-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiFlow,
    UiForegroundStyleDirective,
    UiRating,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './rating.page.html',
  styleUrl: './rating.page.css',
})
export class RatingPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-icon',
      label: 'Star',
      note: 'Decorative. It rides the caption’s size.',
    },
    {
      target: '.ui-rating__value',
      label: 'Value',
      note: 'The number, in figures of one width.',
    },
    {
      target: '.rating__detail',
      label: 'Detail',
      note: 'Optional projected content, such as the review count.',
      side: 'bottom',
    },
  ];
}
