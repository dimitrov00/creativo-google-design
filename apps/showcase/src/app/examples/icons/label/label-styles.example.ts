import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiLabelStyleDirective } from '@creativo/ui/environment';
import { UiLabel } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import { ScFigure, ScFigures } from '@showcase/shared/figure';

@Component({
  selector: 'sc-ex-label-label-styles',
  imports: [ScFigure, ScFigures, UiLabel, UiLabelStyleDirective, UiStack],
  template: `
    <sc-figures>
      <sc-figure
        scCaption="Title and icon"
        scCode='uiLabelStyle="titleAndIcon"'
      >
        <ui-label uiIcon="location.call" uiLabelStyle="titleAndIcon"
          >Обади се</ui-label
        >
      </sc-figure>
      <sc-figure scCaption="Icon only" scCode='uiLabelStyle="iconOnly"'>
        <ui-label uiIcon="location.call" uiLabelStyle="iconOnly"
          >Обади се</ui-label
        >
      </sc-figure>
      <sc-figure scCaption="Title only" scCode='uiLabelStyle="titleOnly"'>
        <ui-label uiIcon="location.call" uiLabelStyle="titleOnly"
          >Обади се</ui-label
        >
      </sc-figure>
      <sc-figure scCaption="Set around them" scCode="[uiLabelStyle] around">
        <ui-stack uiSpacing="compact" uiLabelStyle="iconOnly">
          <ui-label uiIcon="location.call">Обади се</ui-label>
          <ui-label uiIcon="action.filter">Филтри</ui-label>
          <ui-label uiIcon="action.more">Още</ui-label>
        </ui-stack>
      </sc-figure>
    </sc-figures>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LabelLabelStylesExample {}
