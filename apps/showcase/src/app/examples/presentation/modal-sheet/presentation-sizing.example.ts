import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiModalSheet,
  type UiSheetPresentationSizing,
} from '@creativo/ui/presentation';

import { UiTextDirective } from '@creativo/ui/foundations';
import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

@Component({
  selector: 'sc-ex-modal-sheet-presentation-sizing',
  imports: [
    ScFigure,
    ScFigures,
    UiButton,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiTextDirective,
  ],
  template: `
    <sc-figures>
      <sc-figure
        scCaption="Automatic"
        scCode='uiPresentationSizing="automatic"'
      >
        <button
          type="button"
          uiButton
          uiButtonStyle="bordered"
          uiTint="neutral"
          (click)="sizing.set('automatic'); sizingOpen.set(true)"
        >
          Open the sheet
        </button>
      </sc-figure>
      <sc-figure scCaption="Page" scCode='uiPresentationSizing="page"'>
        <button
          type="button"
          uiButton
          uiButtonStyle="bordered"
          uiTint="neutral"
          (click)="sizing.set('page'); sizingOpen.set(true)"
        >
          Open the sheet
        </button>
      </sc-figure>
    </sc-figures>
    <ui-modal-sheet
      sheetId="sc-modal-sheet-sizing"
      labelledBy="sc-modal-sheet-sizing-title"
      closeLabel="Close"
      [uiPresentationSizing]="sizing()"
      [open]="sizingOpen()"
      (dismissed)="sizingOpen.set(false)"
    >
      <span sheet-title>Main Street Studio</span>
      <div class="modal-sheet-page__body modal-sheet-page__body--plain">
        <h2
          id="sc-modal-sheet-sizing-title"
          uiSheetLargeTitle
          uiText
          uiFont="largeTitle"
        >
          Main Street Studio
        </h2>
        <ul uiListGroup>
          <li uiListRow uiSize="regular">
            Working hours
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >09:00 – 19:00</span
            >
          </li>
          <li uiListRow uiSize="regular">
            Phone
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >+359 2 555 0142</span
            >
          </li>
        </ul>
      </div>
    </ui-modal-sheet>
  `,
  styleUrl: './modal-sheet.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetPresentationSizingExample {
  /** Presentation sizing: one sheet, opened at either measure. */
  protected readonly sizingOpen = signal(false);
  protected readonly sizing =
    signal<Exclude<UiSheetPresentationSizing, 'fitted'>>('automatic');
}
