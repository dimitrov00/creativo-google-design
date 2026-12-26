import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import {
  UiDivider,
  UiSpacer,
  UiStack,
  UiCard,
} from '@creativo/ui/layout-and-organization';

import { UiFrameDirective, UiTextDirective } from '@creativo/ui/foundations';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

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
    UiSpacer,
    UiStack,
    UiTextDirective,
    UiToolbar,
  ],
  templateUrl: './divider-and-spacer.page.html',
  styleUrl: './divider-and-spacer.page.css',
})
export class DividerAndSpacerPage {}
