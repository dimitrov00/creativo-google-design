import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiLabel } from '@creativo/ui/layout-and-organization';

@Component({
  selector: 'sc-ex-label-usage',
  imports: [UiLabel],
  template: `<ui-label uiIcon="appointment.book">Запази час</ui-label>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LabelUsageExample {}
