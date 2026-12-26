import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiModalSheet, UiSheetLeading } from '@creativo/ui/presentation';
import {
  ScGivesProbe,
  ScGivesTable,
} from '@creativo/showcase/shared/gives-table';

/**
 * What a modal sheet gives, read from DI inside a real sheet that stays
 * closed: its body is plain content on the sheet's surface, its section
 * headers at the standard prominence; its header's slots stand in the top
 * bar.
 */
@Component({
  selector: 'sc-ex-modal-sheet-what-it-gives',
  imports: [ScGivesProbe, ScGivesTable, UiModalSheet, UiSheetLeading],
  template: `
    <sc-gives-table scLabel="Its body gets">
      <ui-modal-sheet
        sheetId="sc-modal-sheet-gives-body"
        labelledBy="sc-modal-sheet-gives-body-title"
        closeLabel="Close"
        [open]="false"
      >
        <span scGivesProbe></span>
      </ui-modal-sheet>
    </sc-gives-table>
    <sc-gives-table scLabel="Its header’s slots get">
      <ui-modal-sheet
        sheetId="sc-modal-sheet-gives-header"
        labelledBy="sc-modal-sheet-gives-header-title"
        closeLabel="Close"
        [open]="false"
      >
        <span sheet-leading><span scGivesProbe></span></span>
      </ui-modal-sheet>
    </sc-gives-table>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--sys-space-comfortable);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetWhatItGivesExample {}
