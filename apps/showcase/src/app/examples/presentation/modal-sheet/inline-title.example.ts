import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAvatar } from '@creativo/ui/content';
import { UiModalSheet, UiSheetGrabber } from '@creativo/ui/presentation';
import { UiIcon } from '@creativo/ui/foundations';
import {
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { ScCaption } from '@creativo/showcase/shared/caption';

@Component({
  selector: 'sc-ex-modal-sheet-inline-title',
  imports: [
    ScCaption,
    UiAvatar,
    UiButton,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSheetGrabber,
    UiStack,
  ],
  template: `
    <ui-stack uiSpacing="comfortable" uiAlignment="leading">
      <button
        type="button"
        uiButton
        uiButtonStyle="bordered"
        uiTint="neutral"
        (click)="pickerOpen.set(true)"
      >
        Barber
        <ui-icon uiName="field.popUp" />
      </button>
      <p scCaption scLive>picked: {{ barber() }}</p>
    </ui-stack>
    <ui-modal-sheet
      sheetId="sc-modal-sheet-picker"
      labelledBy="sc-modal-sheet-picker-title"
      closeLabel="Close"
      [titleAlwaysVisible]="true"
      [open]="pickerOpen()"
      (dismissed)="pickerOpen.set(false)"
    >
      <ui-sheet-grabber uiLabel="Resize sheet" />
      <span sheet-title id="sc-modal-sheet-picker-title">Barber</span>
      <div class="modal-sheet-page__body modal-sheet-page__body--plain">
        <ui-list-group>
          <button
            type="button"
            uiListRow
            uiSize="large"
            [uiInteractive]="true"
            (click)="barber.set('Ivan Petrov'); pickerOpen.set(false)"
          >
            <ui-avatar uiLeading uiName="Ivan Petrov" />
            Ivan Petrov
          </button>
          <button
            type="button"
            uiListRow
            uiSize="large"
            [uiInteractive]="true"
            (click)="barber.set('Georgi Petrov'); pickerOpen.set(false)"
          >
            <ui-avatar uiLeading uiName="Georgi Petrov" />
            Georgi Petrov
          </button>
          <button
            type="button"
            uiListRow
            uiSize="large"
            [uiInteractive]="true"
            (click)="barber.set('Martin Iliev'); pickerOpen.set(false)"
          >
            <ui-avatar uiLeading uiName="Martin Iliev" />
            Martin Iliev
          </button>
        </ui-list-group>
      </div>
    </ui-modal-sheet>
  `,
  styleUrl: './modal-sheet.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetInlineTitleExample {
  /** Inline title: the picker and what it picked. */
  protected readonly pickerOpen = signal(false);
  protected readonly barber = signal('none yet');
}
