import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/controls';
import type { UiSheetPlacement } from '@creativo/ui/layout';
import { UiSheet, UiStack } from '@creativo/ui/layout';
import { UiTextDirective } from '@creativo/ui/modifiers';
import { ScDemo } from '@showcase/shared/demo';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScCaption } from '@showcase/shared/caption';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

/** The three placements plus the wide `.page` set-piece demo. */
type SheetDemoKey = UiSheetPlacement | 'page';

@Component({
  selector: 'cr-sheet-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    TitleCasePipe,
    UiButton,
    UiSheet,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './sheet.page.html',
  styleUrl: './sheet.page.css',
})
export class SheetPage {
  protected readonly placements: UiSheetPlacement[] = [
    'bottom',
    'center',
    'end',
  ];

  /** Which demo sheet is presented — at most one at a time. */
  protected readonly presented = signal<SheetDemoKey | null>(null);
}
