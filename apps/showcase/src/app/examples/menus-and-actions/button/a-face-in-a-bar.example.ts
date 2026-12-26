import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import { UiAvatar } from '@creativo/ui/content';
import { UiLabel } from '@creativo/ui/layout-and-organization';

import { UiTextDirective } from '@creativo/ui/foundations';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

@Component({
  selector: 'sc-ex-button-a-face-in-a-bar',
  imports: [
    ScFigure,
    ScFigures,
    UiAvatar,
    UiButton,
    UiLabel,
    UiTextDirective,
    UiToolbar,
  ],
  template: `
    <sc-figures>
      @for (visibility of visibilities; track visibility) {
        <sc-figure
          [scCaption]="visibility"
          [scCode]="
            'uiSharedBackgroundVisibility=&quot;' + visibility + '&quot;'
          "
        >
          <ui-toolbar>
            <span uiText uiFont="headline">Profile</span>
            <button
              type="button"
              uiButton
              [uiSharedBackgroundVisibility]="visibility"
            >
              <ui-label>
                <ui-avatar
                  uiLabelIcon
                  aria-hidden="true"
                  uiName="Martin Iliev"
                />
                Martin Iliev
              </ui-label>
            </button>
          </ui-toolbar>
        </sc-figure>
      }
    </sc-figures>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonAFaceInABarExample {
  /** The bar's chrome round the face, and none: the face is the button. */
  protected readonly visibilities = ['automatic', 'hidden'] as const;
}
