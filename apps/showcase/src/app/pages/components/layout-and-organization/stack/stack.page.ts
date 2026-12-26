import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  type UiAlignment,
  type UiSpacing,
  type UiStackAxis,
  UiStack,
} from '@creativo/ui/layout-and-organization';

import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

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
