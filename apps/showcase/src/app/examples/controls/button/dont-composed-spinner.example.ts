import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton, UiProgressView } from '@creativo/ui/controls';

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
