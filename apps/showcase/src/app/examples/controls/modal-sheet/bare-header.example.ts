import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import { UiModalSheet } from '@creativo/ui/controls';
import { UiLabel } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import { UiTextDirective } from '@creativo/ui/modifiers';
import { UiListGroup, UiListRow } from '@creativo/ui/patterns';

@Component({
  selector: 'sc-ex-modal-sheet-bare-header',
  imports: [
    UiButton,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiStack,
    UiTextDirective,
  ],
  template: `
    <button
      type="button"
      uiButton
      uiButtonStyle="bordered"
      uiTint="neutral"
      (click)="bareOpen.set(true)"
    >
      Open the visit
    </button>
    <ui-modal-sheet
      sheetId="sc-modal-sheet-bare"
      labelledBy="sc-modal-sheet-bare-title"
      closeLabel="Close"
      uiPresentationSizing="automatic"
      [fitted]="true"
      [bareHeader]="true"
      [open]="bareOpen()"
      (dismissed)="bareOpen.set(false)"
    >
      <div sheet-accessory class="modal-sheet-page__first-row">
        <ui-stack uiSpacing="none">
          <h2 id="sc-modal-sheet-bare-title" uiText uiFont="headline">
            Martin Iliev
          </h2>
          <p uiText uiFont="subheadline" uiForegroundStyle="secondary">
            Today, 10:30 · Haircut
          </p>
        </ui-stack>
        <button
          type="button"
          uiButton
          uiButtonStyle="bordered"
          uiTint="neutral"
          uiControlSize="regular"
          (click)="bareOpen.set(false)"
        >
          <ui-label uiIcon="sheet.close" uiLabelStyle="iconOnly"
            >Close</ui-label
          >
        </button>
      </div>
      <div class="modal-sheet-page__body modal-sheet-page__body--plain">
        <ul uiListGroup>
          <li uiListRow uiSize="regular">
            Barber
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >Ivan Petrov</span
            >
          </li>
          <li uiListRow uiSize="regular">
            Duration
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >45 min</span
            >
          </li>
          <li uiListRow uiSize="regular">
            Price
            <span
              uiTrailing
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
              >€28.00</span
            >
          </li>
        </ul>
      </div>
    </ui-modal-sheet>
  `,
  styleUrl: './modal-sheet.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetBareHeaderExample {
  protected readonly bareOpen = signal(false);
}
