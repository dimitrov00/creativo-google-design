import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiFlow, UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiRating } from '@creativo/ui/patterns';
import { ScAnatomy, type ScAnatomyPart } from '@showcase/shared/anatomy';
import { ScDemo } from '@showcase/shared/demo';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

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
