import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiStack } from '@creativo/ui/layout';
import { UiDisclosureGroup, UiListGroup } from '@creativo/ui/patterns';
import { ScFigure, ScFigures } from '@showcase/shared/figure';

/**
 * Open from the start, disabled with nothing to unfold, and outside a
 * list, where the group paints no segment.
 */
@Component({
  selector: 'sc-ex-disclosure-group-states',
  imports: [ScFigure, ScFigures, UiDisclosureGroup, UiListGroup, UiStack],
  template: `
    <sc-figures>
      <sc-figure scCaption="Open" scCode='[uiExpanded]="true"'>
        <ui-list-group class="dg-column">
          <ui-disclosure-group uiLabel="Бележка" [uiExpanded]="true">
            <span uiTrailing>1</span>
            <p class="dg-note">Без машинка отстрани, само ножица.</p>
          </ui-disclosure-group>
        </ui-list-group>
      </sc-figure>
      <sc-figure scCaption="Disabled" scCode="uiDisabled">
        <ui-list-group class="dg-column">
          <ui-disclosure-group uiLabel="Отстъпки" uiDisabled>
            <span uiTrailing>Няма</span>
          </ui-disclosure-group>
        </ui-list-group>
      </sc-figure>
      <sc-figure scCaption="Outside a list" scCode="no container">
        <ui-stack class="dg-column">
          <ui-disclosure-group uiLabel="Бележка" [uiExpanded]="true">
            <p class="dg-note">Без машинка отстрани, само ножица.</p>
          </ui-disclosure-group>
        </ui-stack>
      </sc-figure>
    </sc-figures>
  `,
  styles: `
    .dg-column {
      inline-size: 100%;
      max-inline-size: 20rem;
    }
    .dg-note {
      margin: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisclosureGroupStatesExample {}
