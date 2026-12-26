import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  UiButton,
  UiToolbar,
  UiPageActionBar,
} from '@creativo/ui/menus-and-actions';
import { UiIcon } from '@creativo/ui/foundations';
import {
  UiLabel,
  UiCard,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiNotice } from '@creativo/ui/presentation';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

/**
 * One piece of markup, `<button uiButton>`, in the containers a button
 * stands in most: each draws the look its context gives it. The notice is
 * no context (SwiftUI has none): it writes its own style once inside
 * itself, the accent's bordered button at the regular size (owner ruling
 * R11), as a custom SwiftUI view writes `.buttonStyle(.bordered)` and
 * `.tint(.accentColor)`. Nothing here names a style or a size.
 *
 * The action bar stands its secondary on glass and its primary filled, at
 * the large rung (≙ iOS 26's `.buttonStyle(.glass)` on a bar that floats
 * over content, `.safeAreaInset(edge: .bottom)`). The section header's
 * icon-only action paints 36 and answers 44 × 44, its target grown on the
 * leading side only, so nothing passes the column's trailing edge.
 */
@Component({
  selector: 'sc-ex-button-in-context',
  imports: [
    ScFigure,
    ScFigures,
    UiButton,
    UiCard,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiNotice,
    UiPageActionBar,
    UiSectionHeader,
    UiToolbar,
  ],
  template: `
    <sc-figures>
      <sc-figure scCaption="Content" scCode="no container">
        <button uiButton type="button">Добави</button>
      </sc-figure>
      <sc-figure scCaption="Top bar" scCode="ui-toolbar">
        <ui-toolbar>
          <button uiButton type="button">Добави</button>
        </ui-toolbar>
      </sc-figure>
      <sc-figure scCaption="Section header" scCode="ui-section-header">
        <ui-section-header uiHeaderProminence="increased">
          <h3 uiTitle>Услуги</h3>
          <button uiButton uiSectionAction type="button">Добави</button>
        </ui-section-header>
      </sc-figure>
      <sc-figure
        scCaption="Section header · icon only"
        scCode="ui-section-header [uiSectionAction]"
      >
        <ui-section-header uiHeaderProminence="increased">
          <h3 uiTitle>Услуги</h3>
          <button uiButton uiSectionAction type="button">
            <ui-label uiLabelStyle="iconOnly"
              ><ui-icon uiLabelIcon uiName="booking.edit" />Промени</ui-label
            >
          </button>
        </ui-section-header>
      </sc-figure>
      <sc-figure scCaption="Action bar" scCode="ui-page-action-bar">
        <ui-page-action-bar>
          <button uiButton type="button">
            <ui-label uiLabelStyle="iconOnly"
              ><ui-icon uiLabelIcon uiName="action.add" />Добави</ui-label
            >
          </button>
          <button uiButton uiPrimaryAction type="button">
            <ui-label uiLabelStyle="iconOnly"
              ><ui-icon uiLabelIcon uiName="list.checkmark" />Запази</ui-label
            >
          </button>
        </ui-page-action-bar>
      </sc-figure>
      <sc-figure scCaption="List row" scCode="ui-list-row [uiTrailing]">
        <ui-list-group>
          <ui-list-row>
            Брада
            <button uiButton uiTrailing type="button">Добави</button>
          </ui-list-row>
        </ui-list-group>
      </sc-figure>
      <sc-figure
        scCaption="Notice · writes its own style"
        scCode="ui-notice [uiNoticeActions]"
      >
        <ui-notice uiLabel="Услуги">
          <p>Още няма услуги.</p>
          <button uiButton uiNoticeActions type="button">Добави</button>
        </ui-notice>
      </sc-figure>
      <sc-figure scCaption="Card" scCode="ui-card">
        <ui-card>
          <button uiButton type="button">Добави</button>
        </ui-card>
      </sc-figure>
    </sc-figures>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonInContextExample {}
