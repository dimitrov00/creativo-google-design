import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiGrid, UiStack } from '@creativo/ui/layout-and-organization';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-grid-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ScCaption, ScDemo, ScPage, ScPractice, ScSection, UiGrid, UiStack],
  templateUrl: './grid.page.html',
  styleUrl: './grid.page.css',
})
export class GridPage {
  protected readonly columnCounts = [2, 3, 4];
  /** 12 cells divide evenly into 2 / 3 / 4 tracks — every sample ends on a full row. */
  protected readonly cells = Array.from({ length: 12 }, (_, i) => i);
  protected readonly adaptiveCells = Array.from({ length: 8 }, (_, i) => i);
}
