import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiIcon } from '@creativo/ui/foundations';

@Component({
  selector: 'sc-ex-button-usage',
  imports: [UiButton, UiIcon],
  template: `
    <button uiButton uiButtonStyle="borderedProminent" type="button">
      <ui-icon uiName="appointment.book" />
      <span>Book now</span>
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonUsageExample {}
