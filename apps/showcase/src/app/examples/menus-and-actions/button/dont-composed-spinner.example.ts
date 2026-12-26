import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiProgressView } from '@creativo/ui/status';

@Component({
  selector: 'sc-ex-button-dont-composed-spinner',
  imports: [UiButton, UiProgressView],
  template: `
    <button uiButton uiButtonStyle="borderedProminent" type="button">
      <ui-progress-view uiControlSize="small" />
      <span>Booking…</span>
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonDontComposedSpinnerExample {}
