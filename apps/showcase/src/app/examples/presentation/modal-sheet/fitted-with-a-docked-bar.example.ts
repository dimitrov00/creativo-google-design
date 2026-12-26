import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiModalSheet, UiSheetActionBar } from '@creativo/ui/presentation';
import { UiSwitch } from '@creativo/ui/selection-and-input';
import { UiIcon, UiTextDirective } from '@creativo/ui/foundations';

import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';

@Component({
  selector: 'sc-ex-modal-sheet-fitted-with-a-docked-bar',
  imports: [
    UiButton,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSheetActionBar,
    UiSwitch,
    UiTextDirective,
  ],
  template: `
    <button
      type="button"
      uiButton
      uiButtonStyle="bordered"
      uiTint="neutral"
      (click)="filterOpen.set(true)"
    >
      <ui-icon uiName="action.filter" />
      Filter
    </button>
    <ui-modal-sheet
      sheetId="sc-modal-sheet-filter"
      labelledBy="sc-modal-sheet-filter-title"
      closeLabel="Close"
      uiPresentationSizing="automatic"
      [fitted]="true"
      [open]="filterOpen()"
      (dismissed)="filterOpen.set(false)"
    >
      <span sheet-title>Which visits to show</span>
      <div class="modal-sheet-page__body">
        <h2
          id="sc-modal-sheet-filter-title"
          uiSheetLargeTitle
          uiText
          uiFont="largeTitle"
        >
          Which visits to show
        </h2>
        <ul uiListGroup>
          <li uiListRow uiSize="large">
            Confirmed
            <button
              uiSwitch
              uiTrailing
              aria-label="Confirmed"
              [(uiOn)]="confirmed"
            ></button>
          </li>
          <li uiListRow uiSize="large">
            Pending
            <button
              uiSwitch
              uiTrailing
              aria-label="Pending"
              [(uiOn)]="pending"
            ></button>
          </li>
          <li uiListRow uiSize="large">
            Cancelled
            <button
              uiSwitch
              uiTrailing
              aria-label="Cancelled"
              [(uiOn)]="cancelled"
            ></button>
          </li>
        </ul>
      </div>
      <ui-sheet-action-bar sheet-overlay [uiVisible]="filterChanged()">
        <button type="button" uiButton (click)="resetFilter()">Reset</button>
        <button
          type="button"
          uiButton
          uiPrimaryAction
          (click)="filterOpen.set(false)"
        >
          Apply
        </button>
      </ui-sheet-action-bar>
    </ui-modal-sheet>
  `,
  styleUrl: './modal-sheet.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetFittedWithADockedBarExample {
  /** Fitted: the filter's three switches, and whether they differ from rest. */
  protected readonly filterOpen = signal(false);
  protected readonly confirmed = signal(true);
  protected readonly pending = signal(true);
  protected readonly cancelled = signal(false);
  protected readonly filterChanged = computed(
    () => !this.confirmed() || !this.pending() || this.cancelled(),
  );

  protected resetFilter(): void {
    this.confirmed.set(true);
    this.pending.set(true);
    this.cancelled.set(false);
  }
}
