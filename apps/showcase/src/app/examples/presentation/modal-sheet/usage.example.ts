import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiModalSheet, UiSheetActionBar } from '@creativo/ui/presentation';
import { UiTextField } from '@creativo/ui/selection-and-input';
import { UiTextDirective } from '@creativo/ui/foundations';
import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';

@Component({
  selector: 'sc-ex-modal-sheet-usage',
  imports: [
    UiButton,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSheetActionBar,
    UiTextDirective,
    UiTextField,
  ],
  template: `
    <button
      type="button"
      uiButton
      uiButtonStyle="bordered"
      uiTint="neutral"
      (click)="addOpen.set(true)"
    >
      Add someone to the team
    </button>
    <ui-modal-sheet
      sheetId="sc-modal-sheet-add"
      labelledBy="sc-modal-sheet-add-title"
      closeLabel="Close"
      uiPresentationSizing="automatic"
      [open]="addOpen()"
      (dismissed)="addOpen.set(false)"
    >
      <span sheet-title>New on the team</span>
      <div class="modal-sheet-page__body">
        <h2
          id="sc-modal-sheet-add-title"
          uiSheetLargeTitle
          uiText
          uiFont="largeTitle"
        >
          New on the team
        </h2>
        <label class="modal-sheet-page__field">
          <span uiText uiFont="footnote" uiForegroundStyle="secondary"
            >Name</span
          >
          <input
            type="text"
            uiTextField
            uiControlSize="large"
            autocomplete="off"
            placeholder="First and last name"
          />
        </label>
        <ul uiListGroup>
          <li uiListRow uiSize="regular">
            First day
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >Today</span
            >
          </li>
          <li uiListRow uiSize="regular">
            Copy prices from
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >Nobody</span
            >
          </li>
        </ul>
      </div>
      <ui-sheet-action-bar sheet-overlay [uiVisible]="true">
        <button
          type="button"
          uiButton
          uiPrimaryAction
          (click)="addOpen.set(false)"
        >
          Add
        </button>
      </ui-sheet-action-bar>
    </ui-modal-sheet>
  `,
  styleUrl: './modal-sheet.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetUsageExample {
  /** Usage: the form sheet. */
  protected readonly addOpen = signal(false);
}
