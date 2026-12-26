import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiChip } from '@creativo/ui/selection-and-input';
import {
  UiFlow,
  UiStack,
  type UiAlignment,
  type UiSpacing,
} from '@creativo/ui/layout-and-organization';

import { UiFrameDirective } from '@creativo/ui/foundations';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-flow-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiChip,
    UiFlow,
    UiFrameDirective,
    UiStack,
  ],
  templateUrl: './flow.page.html',
  styleUrl: './flow.page.css',
})
export class FlowPage {
  protected readonly tags = [
    'Balayage',
    'Color',
    'Cut',
    'Styling',
    'Keratin',
    'Highlights',
    'Blowout',
    'Treatment',
    'Extensions',
    'Updo',
  ];
  protected readonly spacings: UiSpacing[] = [
    'tight',
    'regular',
    'comfortable',
  ];
  protected readonly aligns: Exclude<UiAlignment, 'stretch'>[] = [
    'leading',
    'center',
    'trailing',
  ];
}
