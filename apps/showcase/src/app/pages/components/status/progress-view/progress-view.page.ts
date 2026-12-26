import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { UiControlSize } from '@creativo/ui/foundations';
import { PROGRESS_VIEW_LOOKS, UiProgressView } from '@creativo/ui/status';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import {
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { ScContextTable } from '@creativo/showcase/shared/context-table';
import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-progress-view-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    UiListGroup,
    UiListRow,
    UiToolbar,
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    TitleCasePipe,
    UiButton,
    UiProgressView,
    UiStack,
  ],
  templateUrl: './progress-view.page.html',
  styleUrl: './progress-view.page.css',
})
export class ProgressViewPage {
  /** The «In context» table: the element's own, read as it resolves. */
  protected readonly looks = PROGRESS_VIEW_LOOKS;

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-progress-view__fill',
      label: 'Fill',
      note: 'A bound uiValue (0 to 1) turns the spinner into this bar.',
      at: 0.3,
    },
    { target: 'ui-progress-view', label: 'Track', side: 'bottom', at: 0.85 },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  protected readonly sizes: UiControlSize[] = ['small', 'regular', 'large'];
}
