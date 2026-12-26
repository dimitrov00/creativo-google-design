import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiLabel } from '@creativo/ui/layout-and-organization';

@Component({
  selector: 'sc-ex-label-do-title',
  imports: [UiButton, UiLabel],
  template: `
    <button uiButton uiButtonStyle="bordered" type="button">
      <ui-label uiIcon="action.filter" uiLabelStyle="iconOnly">Филтри</ui-label>
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LabelDoTitleExample {}
