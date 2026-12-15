import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { UiControlSize } from '@creativo/ui/environment';
import { UiButton } from '@creativo/ui/button';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import { UiFrameDirective } from '@creativo/ui/modifiers';
import { ScFigure, ScFigures } from '@showcase/shared/figure';

@Component({
  selector: 'sc-ex-button-icon-only-and-spread',
  imports: [ScFigure, ScFigures, UiButton, UiFrameDirective, UiIcon, UiStack],
  template: `
    <ui-stack uiSpacing="loose">
      <sc-figures>
        @for (size of sizes; track size) {
          <sc-figure
            [scCaption]="'Icon only, ' + size"
            [scCode]="
              '[uiIconOnly]=&quot;true&quot; uiControlSize=&quot;' +
              size +
              '&quot;'
            "
          >
            <button
              uiButton
              uiButtonStyle="bordered"
              [uiIconOnly]="true"
              [uiControlSize]="size"
              type="button"
              aria-label="Close"
            >
              <ui-icon uiName="sheet.close" />
            </button>
          </sc-figure>
        }
      </sc-figures>
      <sc-figure
        scCaption="Spread"
        scCode='[uiSpread]="true" uiFrameMaxWidth="infinity"'
      >
        <div class="button__rail">
          <button
            uiButton
            uiButtonStyle="borderedProminent"
            uiControlSize="large"
            [uiSpread]="true"
            uiFrame
            uiFrameMaxWidth="infinity"
            type="button"
          >
            <ui-icon uiName="appointment.book" />
            <span>Book appointment</span>
            <ui-icon uiName="appointment.launch" />
          </button>
        </div>
      </sc-figure>
    </ui-stack>
  `,
  styleUrl: './icon-only-and-spread.example.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonIconOnlyAndSpreadExample {
  protected readonly sizes: UiControlSize[] = ['small', 'regular', 'large'];
}
