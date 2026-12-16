import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { UiCardPadding, UiCardTone } from '@creativo/ui/patterns';
import { UiCard } from '@creativo/ui/patterns';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import { UiTextDirective } from '@creativo/ui/modifiers';
import { ScDemo } from '@showcase/shared/demo';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { ScGivesProbe, ScGivesTable } from '@showcase/shared/gives-table';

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
