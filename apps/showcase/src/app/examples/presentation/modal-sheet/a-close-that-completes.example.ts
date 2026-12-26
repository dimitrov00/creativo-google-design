import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiModalSheet, UiSheetActionBar } from '@creativo/ui/presentation';
import {
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';
import { UiTextDirective } from '@creativo/ui/foundations';

import { ScCaption } from '@creativo/showcase/shared/caption';

/** The three states of a sheet that plays its exit (`data-state`). */
type SheetPhase = 'closed' | 'open' | 'closing';

@Component({
  selector: 'sc-ex-modal-sheet-a-close-that-completes',
  imports: [
    ScCaption,
    UiButton,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSheetActionBar,
    UiStack,
    UiTextDirective,
  ],
  template: `
    <ui-stack uiSpacing="comfortable" uiAlignment="leading">
      <button
        type="button"
        uiButton
        uiButtonStyle="bordered"
        uiTint="neutral"
        (click)="phase.set('open')"
      >
        Working period
      </button>
      <p scCaption scLive>data-state: {{ phase() }}</p>
    </ui-stack>
    <ui-modal-sheet
      sheetId="sc-modal-sheet-period"
      labelledBy="sc-modal-sheet-period-title"
      closeLabel="Close"
      uiPresentationSizing="automatic"
      [fitted]="true"
      [open]="phase() === 'open'"
      [closing]="phase() === 'closing'"
      (dismissed)="phase.set('closing')"
      (closeFinished)="phase.set('closed')"
    >
      <span sheet-title>Working period</span>
      <div class="modal-sheet-page__body">
        <h2
          id="sc-modal-sheet-period-title"
          uiSheetLargeTitle
          uiText
          uiFont="largeTitle"
        >
          Working period
        </h2>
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
            Last day
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >None</span
            >
          </li>
        </ul>
      </div>
      <ui-sheet-action-bar sheet-overlay [uiVisible]="true">
        <button
          type="button"
          uiButton
          uiPrimaryAction
          (click)="phase.set('closing')"
        >
          Save
        </button>
      </ui-sheet-action-bar>
    </ui-modal-sheet>
  `,
  styleUrl: './modal-sheet.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetACloseThatCompletesExample {
  /** A close that completes: the owner's three states. */
  protected readonly phase = signal<SheetPhase>('closed');
}
