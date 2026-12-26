import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

@Component({
  selector: 'sc-ex-button-states-and-shape',
  imports: [ScFigure, ScFigures, UiButton],
  template: `
    <sc-figures>
      <sc-figure scCaption="Loading" scCode='[uiLoading]="true"'>
        <button
          uiButton
          uiButtonStyle="borderedProminent"
          [uiLoading]="true"
          type="button"
        >
          Booking…
        </button>
      </sc-figure>
      <sc-figure scCaption="Disabled" scCode="disabled">
        <button uiButton uiButtonStyle="borderedProminent" disabled>
          Book now
        </button>
      </sc-figure>
      <sc-figure
        scCaption="Rounded rectangle"
        scCode='uiButtonBorderShape="roundedRectangle"'
      >
        <button
          uiButton
          uiButtonStyle="borderedProminent"
          uiButtonBorderShape="roundedRectangle"
          type="button"
        >
          Book now
        </button>
      </sc-figure>
      <sc-figure scCaption="Stroked" scCode='uiButtonStyle="strokedBorder"'>
        <button uiButton uiButtonStyle="strokedBorder" type="button">
          Book now
        </button>
      </sc-figure>
    </sc-figures>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonStatesAndShapeExample {}
