import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { UiControlSize } from '@creativo/ui/environment';
import { UiButton } from '@creativo/ui/button';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import { UiFrameDirective } from '@creativo/ui/modifiers';
import { ScFigure, ScFigures } from '@showcase/shared/figure';

@Component({
  selector: 'sc-ex-button-icon-only-and-full-width',
  imports: [
    ScFigure,
    ScFigures,
    UiButton,
    UiFrameDirective,
    UiIcon,
    UiLabel,
    UiStack,
  ],
  template: `
    <ui-stack uiSpacing="loose">
      <sc-figures>
        @for (size of sizes; track size) {
          <sc-figure
            [scCaption]="'Icon only, ' + size"
            [scCode]="
              'uiLabelStyle=&quot;iconOnly&quot; uiControlSize=&quot;' +
              size +
              '&quot;'
            "
          >
            <button
              uiButton
              uiButtonStyle="bordered"
              [uiControlSize]="size"
              type="button"
            >
              <ui-label uiIcon="sheet.close" uiLabelStyle="iconOnly"
                >Close</ui-label
              >
            </button>
          </sc-figure>
        }
      </sc-figures>
      <sc-figure
        scCaption="Full width"
        scCode='uiFrame uiFrameMaxWidth="infinity"'
      >
        <div class="button__rail">
          <button
            uiButton
            uiButtonStyle="borderedProminent"
            uiControlSize="large"
            uiFrame
            uiFrameMaxWidth="infinity"
            type="button"
          >
            <ui-icon uiName="appointment.book" />
            <span>Book appointment</span>
          </button>
        </div>
      </sc-figure>
    </ui-stack>
  `,
  styleUrl: './icon-only-and-full-width.example.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonIconOnlyAndFullWidthExample {
  protected readonly sizes: UiControlSize[] = ['small', 'regular', 'large'];
}
