import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  type UiCardPadding,
  type UiCardTone,
  UiCard,
  UiStack,
} from '@creativo/ui/layout-and-organization';

import { UiIcon, UiTextDirective } from '@creativo/ui/foundations';

import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';
import {
  ScGivesProbe,
  ScGivesTable,
} from '@creativo/showcase/shared/gives-table';

@Component({
  selector: 'cr-card-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScGivesProbe,
    ScGivesTable,
    UiIcon,
    RouterLink,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    TitleCasePipe,
    UiCard,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './card.page.html',
  styleUrl: './card.page.css',
})
export class CardPage {
  /** `elevated` demos separately — it needs a muted container to read. */
  protected readonly tones: UiCardTone[] = ['plain', 'accent', 'muted'];

  protected readonly paddings: UiCardPadding[] = [
    'none',
    'tight',
    'compact',
    'regular',
    'comfortable',
    'loose',
    'spacious',
  ];
}
