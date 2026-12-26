import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { type UiSheetPlacement, UiSheet } from '@creativo/ui/presentation';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { UiTextDirective } from '@creativo/ui/foundations';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** The three placements, the wide `.page` set-piece and the fitted card. */
type SheetDemoKey = UiSheetPlacement | 'page' | 'fitted';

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
