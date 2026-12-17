import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { UiSpacer, UiStack } from '@creativo/ui/layout';
import { UiSheetActionBar } from '@creativo/ui/patterns';

@Component({
  selector: 'sc-ex-modal-sheet-a-primary-short-of-room',
  imports: [UiButton, UiIcon, UiLabel, UiSheetActionBar, UiSpacer, UiStack],
  template: `
    <ui-stack uiSpacing="regular" uiAlignment="leading">
      @for (width of widths; track width) {
        <div class="modal-sheet-page__narrow" [style.inline-size.px]="width">
          <ui-sheet-action-bar uiAnchor="scroll" [uiVisible]="true">
            <button type="button" uiButton>
              <ui-label uiIcon="contact.phone" uiLabelStyle="iconOnly"
                >Call</ui-label
              >
            </button>
            <button
              type="button"
              uiButton
              uiPrimaryAction
              uiButtonStyle="borderedProminent"
              [uiBadgeCount]="2"
            >
              <ui-label uiIcon="calendar.today">Book an appointment</ui-label>
            </button>
          </ui-sheet-action-bar>
        </div>
        <!-- The same words written straight in the button: no box of their
             own to cut, so the primary keeps their floor and wraps them. -->
        <div class="modal-sheet-page__narrow" [style.inline-size.px]="width">
          <ui-sheet-action-bar uiAnchor="scroll" [uiVisible]="true">
            <button type="button" uiButton>
              <ui-label uiIcon="contact.phone" uiLabelStyle="iconOnly"
                >Call</ui-label
              >
            </button>
            <button
              type="button"
              uiButton
              uiPrimaryAction
              uiButtonStyle="borderedProminent"
            >
              Book an appointment
            </button>
          </ui-sheet-action-bar>
        </div>
        <!-- An icon-only primary has no words to cut: it keeps its square
             beside a long verb, and the verb, which may give way, wraps. -->
        <div class="modal-sheet-page__narrow" [style.inline-size.px]="width">
          <ui-sheet-action-bar uiAnchor="scroll" [uiVisible]="true">
            <ui-spacer />
            <button
              type="button"
              uiButton
              uiButtonStyle="bordered"
              [uiMultiline]="true"
              class="modal-sheet-page__verb"
            >
              <ui-icon uiName="action.add" />
              Add beard shaping
            </button>
            <button type="button" uiButton uiRole="confirm">
              <ui-label uiLabelStyle="iconOnly">Done</ui-label>
            </button>
          </ui-sheet-action-bar>
        </div>
      }
    </ui-stack>
  `,
  styleUrl: './modal-sheet.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetAPrimaryShortOfRoomExample {
  /**
   * A roomy row, a phone's, and a narrow one: only the last cuts, and only
   * the words in a label; the same words written bare wrap instead, and an
   * icon-only ✓ keeps its square at every width.
   */
  protected readonly widths = [360, 300, 240] as const;
}
