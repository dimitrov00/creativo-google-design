import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiLabel } from '@creativo/ui/layout-and-organization';

/** A label with its title left out, the name laid over the button from the
 *  outside: the name and the glyph drift apart, and where the place would
 *  show the title there is none to show. */
@Component({
  selector: 'sc-ex-label-dont-aria-label',
  imports: [UiButton, UiLabel],
  template: `
    <button uiButton uiButtonStyle="bordered" type="button" aria-label="Филтри">
      <ui-label uiIcon="action.filter" uiLabelStyle="iconOnly" />
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LabelDontAriaLabelExample {}
