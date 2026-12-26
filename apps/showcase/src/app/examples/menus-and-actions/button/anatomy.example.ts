import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiIcon } from '@creativo/ui/foundations';

/** The button the anatomy diagram numbers: a glyph, a label, the capsule. */
@Component({
  selector: 'sc-ex-button-anatomy',
  imports: [UiButton, UiIcon],
  template: `
    <button uiButton uiButtonStyle="borderedProminent" type="button">
      <ui-icon uiName="appointment.book" />
      <span class="button__label">Book now</span>
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonAnatomyExample {}
