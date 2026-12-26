import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import { UiLabel, UiStack } from '@creativo/ui/layout-and-organization';

import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

/**
 * `uiRole="close"` and `uiRole="confirm"` with nothing inside: the role
 * draws its own label, the glyph and the app's word for it, in the label
 * style the place gives. A caller who names the action keeps the name, and
 * the role still brings the glyph.
 */
@Component({
  selector: 'sc-ex-button-close-and-confirm',
  imports: [ScFigure, ScFigures, UiButton, UiLabel, UiStack, UiToolbar],
  template: `
    <sc-figures class="button__role-figures">
      <sc-figure scCaption="Top bar" scCode='uiRole="close" · uiRole="confirm"'>
        <ui-toolbar>
          <button uiButton uiRole="close" type="button"></button>
          <button uiButton uiRole="confirm" type="button"></button>
        </ui-toolbar>
      </sc-figure>
      <sc-figure scCaption="Content" scCode='uiRole="close" · uiRole="confirm"'>
        <ui-stack uiAxis="horizontal" uiSpacing="comfortable">
          <button uiButton uiRole="close" type="button"></button>
          <button uiButton uiRole="confirm" type="button"></button>
        </ui-stack>
      </sc-figure>
      <sc-figure
        scCaption="Its own name"
        scCode='uiRole="confirm" · &lt;ui-label&gt;Приложи&lt;/ui-label&gt;'
      >
        <ui-toolbar>
          <button uiButton uiRole="confirm" type="button">
            <ui-label>Приложи</ui-label>
          </button>
        </ui-toolbar>
      </sc-figure>
    </sc-figures>
  `,
  styleUrl: './close-and-confirm.example.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonCloseAndConfirmExample {}
