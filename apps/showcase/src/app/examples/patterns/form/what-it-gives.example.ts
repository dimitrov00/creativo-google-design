import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiForm } from '@creativo/ui/patterns';
import { ScGivesProbe, ScGivesTable } from '@showcase/shared/gives-table';

/**
 * What a form gives what it holds, read from DI inside a real form: the
 * `form` context, and each element's look there from its own table.
 */
@Component({
  selector: 'sc-ex-form-what-it-gives',
  imports: [ScGivesProbe, ScGivesTable, UiForm],
  template: `
    <sc-gives-table scLabel="Form gives">
      <form uiForm><span scGivesProbe></span></form>
    </sc-gives-table>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormWhatItGivesExample {}
