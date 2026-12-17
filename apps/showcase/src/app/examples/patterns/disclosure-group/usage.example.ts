import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/patterns';
import { ScCaption } from '@showcase/shared/caption';

/**
 * A group between two plain rows of a list: the label, the value it comes
 * to and the chevron; the content unfolds inside the row's segment.
 */
@Component({
  selector: 'sc-ex-disclosure-group-usage',
  imports: [
    ScCaption,
    UiDisclosureGroup,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiStack,
  ],
  template: `
    <ui-stack uiSpacing="tight" uiAlignment="stretch" class="dg-column">
      <ui-list-group>
        <ui-list-row>
          Подстригване
          <span uiTrailing>25,00 €</span>
        </ui-list-row>
        <ui-disclosure-group uiLabel="Отстъпки" [(uiExpanded)]="open">
          <ui-icon uiLeading uiName="promo.percent" />
          <span uiTrailing>2 приложени</span>
          <ui-stack uiSpacing="compact" uiAlignment="stretch">
            <ui-stack uiAxis="horizontal" uiSpacing="compact">
              <span class="dg-line">Рожден ден</span>
              <span>−2,50 €</span>
            </ui-stack>
            <ui-stack uiAxis="horizontal" uiSpacing="compact">
              <span class="dg-line">Десето посещение</span>
              <span>−5,00 €</span>
            </ui-stack>
          </ui-stack>
        </ui-disclosure-group>
        <ui-list-row>
          Общо
          <span uiTrailing>17,50 €</span>
        </ui-list-row>
      </ui-list-group>
      <p scCaption scLive>uiExpanded={{ open() }}</p>
    </ui-stack>
  `,
  styles: `
    .dg-column {
      inline-size: 100%;
      max-inline-size: 22rem;
    }
    .dg-line {
      flex: 1;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisclosureGroupUsageExample {
  protected readonly open = signal(false);
}
