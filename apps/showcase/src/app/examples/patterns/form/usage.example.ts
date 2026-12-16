import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiTextField, UiTimeField, UiUnitField } from '@creativo/ui/controls';
import { UiForm } from '@creativo/ui/patterns';
import { ScFigure, ScFigures } from '@showcase/shared/figure';

/**
 * The same three fields in a form and out of one: in the form they read
 * `form` and take its look. Nothing here names a style or a size.
 */
@Component({
  selector: 'sc-ex-form-usage',
  imports: [ScFigure, ScFigures, UiForm, UiTextField, UiTimeField, UiUnitField],
  template: `
    <sc-figures>
      <sc-figure scCaption="In a form" scCode="form[uiForm]">
        <form uiForm class="form-usage" (submit)="$event.preventDefault()">
          <input uiTextField placeholder="Име" aria-label="Име" />
          <ui-unit-field uiValue="30" uiUnit="мин" uiLabel="Времетраене" />
          <ui-time-field uiValue="09:30" uiLabel="Начало" />
        </form>
      </sc-figure>
      <sc-figure scCaption="Content" scCode="no container">
        <div class="form-usage">
          <input uiTextField placeholder="Име" aria-label="Име" />
          <ui-unit-field uiValue="30" uiUnit="мин" uiLabel="Времетраене" />
          <ui-time-field uiValue="09:30" uiLabel="Начало" />
        </div>
      </sc-figure>
    </sc-figures>
  `,
  styles: `
    .form-usage {
      display: grid;
      justify-items: start;
      gap: var(--sys-space-compact);
    }

    /* The text field takes the column; a value field's capsule hugs its
       value, as a compact DatePicker's does. */
    .form-usage > input {
      justify-self: stretch;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormUsageExample {}
