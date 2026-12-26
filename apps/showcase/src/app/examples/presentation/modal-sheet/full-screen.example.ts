import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiModalSheet, UiSheetLeading } from '@creativo/ui/presentation';
import {
  UiLabel,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';
import { UiTextDirective } from '@creativo/ui/foundations';

@Component({
  selector: 'sc-ex-modal-sheet-full-screen',
  imports: [
    UiButton,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSheetLeading,
    UiTextDirective,
  ],
  template: `
    <button
      type="button"
      uiButton
      uiButtonStyle="bordered"
      uiTint="neutral"
      (click)="fullOpen.set(true)"
    >
      Working hours
    </button>
    <ui-modal-sheet
      sheetId="sc-modal-sheet-full"
      labelledBy="sc-modal-sheet-full-title"
      closeLabel="Close"
      [fullScreen]="true"
      [closeControl]="false"
      [titleAlwaysVisible]="true"
      [open]="fullOpen()"
      (dismissed)="fullOpen.set(false)"
    >
      <button
        sheet-leading
        type="button"
        uiButton
        uiButtonStyle="bordered"
        uiTint="neutral"
        uiControlSize="regular"
        (click)="fullOpen.set(false)"
      >
        <ui-label uiIcon="nav.back">Back</ui-label>
      </button>
      <span sheet-title id="sc-modal-sheet-full-title">Working hours</span>
      <div class="modal-sheet-page__body modal-sheet-page__body--plain">
        <p uiText uiFont="subheadline" uiForegroundStyle="secondary">
          The barber's weekly hours and breaks.
        </p>
        <ul uiListGroup>
          <li uiListRow uiSize="regular">
            Monday
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >09:00 – 18:00</span
            >
          </li>
          <li uiListRow uiSize="regular">
            Tuesday
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >09:00 – 18:00</span
            >
          </li>
          <li uiListRow uiSize="regular">
            Wednesday
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >09:00 – 18:00</span
            >
          </li>
          <li uiListRow uiSize="regular">
            Thursday
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >09:00 – 18:00</span
            >
          </li>
          <li uiListRow uiSize="regular">
            Friday
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >09:00 – 18:00</span
            >
          </li>
          <li uiListRow uiSize="regular">
            Saturday
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >10:00 – 15:00</span
            >
          </li>
          <li uiListRow uiSize="regular">
            Sunday
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >Day off</span
            >
          </li>
        </ul>
      </div>
    </ui-modal-sheet>
  `,
  styleUrl: './modal-sheet.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetFullScreenExample {
  protected readonly fullOpen = signal(false);
}
