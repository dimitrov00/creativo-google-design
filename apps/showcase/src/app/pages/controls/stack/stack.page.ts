import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { UiAlignment, UiSpacing, UiStackAxis } from '@creativo/ui/layout';
import { UiStack } from '@creativo/ui/layout';
import { ScDemo } from '@showcase/shared/demo';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

@Component({
  selector: 'cr-stack-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    TitleCasePipe,
    UiStack,
  ],
  templateUrl: './stack.page.html',
  styleUrl: './stack.page.css',
})
export class StackPage {
  protected readonly axes: UiStackAxis[] = ['horizontal', 'vertical', 'z'];
  protected readonly gaps: UiSpacing[] = [
    'none',
    'tight',
    'compact',
    'regular',
    'comfortable',
    'loose',
    'spacious',
  ];
  protected readonly aligns: UiAlignment[] = [
    'leading',
    'center',
    'trailing',
    'stretch',
  ];
}
