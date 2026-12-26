import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';

@Component({
  selector: 'sc-ex-button-do-loading',
  imports: [UiButton],
  template: `
    <button
      uiButton
      uiButtonStyle="borderedProminent"
      [uiLoading]="true"
      type="button"
    >
      Booking…
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonDoLoadingExample {}
