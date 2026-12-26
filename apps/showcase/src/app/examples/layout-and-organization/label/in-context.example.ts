import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import {
  UiLabel,
  UiCard,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

/**
 * One piece of markup, a button whose label is `ui-label`, in the places a
 * label stands most: a bar shows its glyph alone, every other place both.
 * Nothing here names a style.
 */
@Component({
  selector: 'sc-ex-label-in-context',
  imports: [
    ScFigure,
    ScFigures,
    UiButton,
    UiCard,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiSectionHeader,
    UiToolbar,
  ],
  template: `
    <sc-figures>
      <sc-figure scCaption="Content" scCode="no container">
        <button uiButton type="button">
          <ui-label uiIcon="action.add">Добави</ui-label>
        </button>
      </sc-figure>
      <sc-figure scCaption="Top bar" scCode="ui-toolbar">
        <ui-toolbar>
          <button uiButton type="button">
            <ui-label uiIcon="action.add">Добави</ui-label>
          </button>
        </ui-toolbar>
      </sc-figure>
      <sc-figure
        scCaption="Bottom bar"
        scCode='ui-toolbar uiPlacement="bottom" uiToolbarBackground="solid"'
      >
        <ui-toolbar uiPlacement="bottom" uiToolbarBackground="solid">
          <button uiButton type="button">
            <ui-label uiIcon="action.add">Добави</ui-label>
          </button>
        </ui-toolbar>
      </sc-figure>
      <sc-figure scCaption="Section header" scCode="ui-section-header">
        <ui-section-header uiHeaderProminence="increased">
          <h3 uiTitle>Услуги</h3>
          <button uiButton uiSectionAction type="button">
            <ui-label uiIcon="action.add">Добави</ui-label>
          </button>
        </ui-section-header>
      </sc-figure>
      <sc-figure scCaption="List row" scCode="ui-list-row [uiTrailing]">
        <ui-list-group>
          <ui-list-row>
            Брада
            <button uiButton uiTrailing type="button">
              <ui-label uiIcon="action.add">Добави</ui-label>
            </button>
          </ui-list-row>
        </ui-list-group>
      </sc-figure>
      <sc-figure scCaption="Card" scCode="ui-card">
        <ui-card>
          <button uiButton type="button">
            <ui-label uiIcon="action.add">Добави</ui-label>
          </button>
        </ui-card>
      </sc-figure>
    </sc-figures>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LabelInContextExample {}
