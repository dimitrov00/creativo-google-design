import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiChip } from '@creativo/ui/controls';
import { UiFlow, UiStack } from '@creativo/ui/layout';
import type { UiAlignment, UiSpacing } from '@creativo/ui/layout';
import { UiFrameDirective } from '@creativo/ui/modifiers';
import { ScDemo } from '@showcase/shared/demo';
import { ScCaption } from '@showcase/shared/caption';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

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
