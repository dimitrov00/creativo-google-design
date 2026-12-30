import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiCompanion } from '@creativo/ui/loyalty';

/** The drawing the anatomy diagram numbers: hair, face, hands. */
@Component({
  selector: 'sc-ex-companion-anatomy',
  imports: [UiCompanion],
  template: `<ui-companion uiLook="dapper" aria-hidden="true" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanionAnatomyExample {}
