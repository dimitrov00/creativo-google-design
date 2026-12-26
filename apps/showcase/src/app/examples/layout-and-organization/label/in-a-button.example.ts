import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiIcon } from '@creativo/ui/foundations';
import { UiLabel } from '@creativo/ui/layout-and-organization';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

@Component({
  selector: 'sc-ex-label-in-a-button',
  imports: [ScFigure, ScFigures, UiButton, UiIcon, UiLabel],
  template: `
    <sc-figures>
      <sc-figure scCaption="Title and icon" scCode="ui-label">
        <button uiButton uiButtonStyle="bordered" type="button">
          <ui-label uiIcon="action.filter">Филтри</ui-label>
        </button>
      </sc-figure>
      <sc-figure scCaption="Icon only" scCode='uiLabelStyle="iconOnly"'>
        <button uiButton uiButtonStyle="bordered" type="button">
          <ui-label uiIcon="action.filter" uiLabelStyle="iconOnly"
            >Филтри</ui-label
          >
        </button>
      </sc-figure>
      <sc-figure scCaption="A projected glyph" scCode="uiLabelIcon">
        <button
          uiButton
          uiButtonStyle="bordered"
          uiControlSize="large"
          type="button"
        >
          <ui-label uiLabelStyle="iconOnly">
            <ui-icon uiLabelIcon uiName="action.add" uiImageScale="medium" />
            Добави
          </ui-label>
        </button>
      </sc-figure>
    </sc-figures>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LabelInAButtonExample {}
