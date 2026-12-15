import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import { UiModalSheet, UiSheetLeading } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { UiTextDirective } from '@creativo/ui/modifiers';
import { UiListGroup, UiListRow } from '@creativo/ui/patterns';

@Component({
  selector: 'sc-ex-modal-sheet-full-screen',
  imports: [
    UiButton,
    UiIcon,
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
        [uiIconOnly]="true"
        aria-label="Back"
        (click)="fullOpen.set(false)"
      >
        <ui-icon uiName="nav.back" />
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
