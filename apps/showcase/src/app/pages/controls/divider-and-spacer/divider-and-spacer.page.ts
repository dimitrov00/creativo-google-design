import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton, UiIcon } from '@creativo/ui/controls';
import { UiDivider, UiSpacer, UiStack, UiToolbar } from '@creativo/ui/layout';
import { UiCard } from '@creativo/ui/patterns';
import { UiFrameDirective, UiTextDirective } from '@creativo/ui/modifiers';
import { ScDemo } from '@showcase/shared/demo';
import { ScCaption } from '@showcase/shared/caption';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

@Component({
  selector: 'cr-divider-and-spacer-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiCard,
    UiDivider,
    UiFrameDirective,
    UiIcon,
    UiSpacer,
    UiStack,
    UiTextDirective,
    UiToolbar,
  ],
  templateUrl: './divider-and-spacer.page.html',
  styleUrl: './divider-and-spacer.page.css',
})
export class DividerAndSpacerPage {}
