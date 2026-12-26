import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiIcon, UiTextDirective } from '@creativo/ui/foundations';
import { UiStack, UiCard } from '@creativo/ui/layout-and-organization';

import { UiEmptyState } from '@creativo/ui/patterns';
import {
  ScAnatomy,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScDoDont } from '@creativo/showcase/shared/do-dont';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-empty-state-page',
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
    UiEmptyState,
    UiIcon,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './empty-state.page.html',
  styleUrl: './empty-state.page.css',
})
export class EmptyStatePage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-empty-state__title',
      label: 'Title',
      note: 'Optional, from uiTitle. Empty draws no line.',
      at: 0.2,
    },
    {
      target: '.empty-state__body',
      label: 'Copy',
      note: 'The projected line, in the ink the screen gives it.',
      // Past the end of the title's words in both languages, so its
      // leader crosses none.
      at: 0.92,
    },
    {
      target: '[uiActions]',
      label: 'Action',
      note: 'The screen’s own button, a step away from the copy.',
      side: 'bottom',
    },
  ];

  /** The «Announced» demo: an empty state that lands while the page is open. */
  protected readonly searched = signal(false);
}
