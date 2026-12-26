import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiUnitField } from '@creativo/ui/selection-and-input';
import {
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

/**
 * Rows folded under a label: a service's preparation and clean-up under
 * the duration, each a row of its own nested in the group's segment.
 */
@Component({
  selector: 'sc-ex-disclosure-group-rows-inside',
  imports: [UiDisclosureGroup, UiListGroup, UiListRow, UiUnitField],
  template: `
    <ul uiListGroup class="dg-column">
      <li uiListRow uiSize="regular" uiLabelWraps>
        <span>Времетраене</span>
        <ui-unit-field
          uiTrailing
          uiInputMode="numeric"
          uiValue="30"
          uiUnit="мин"
          uiLabel="Времетраене"
        />
      </li>
      <li>
        <ui-disclosure-group
          uiLabel="Подготовка и почистване"
          [(uiExpanded)]="open"
        >
          <span uiTrailing>5 + 10 мин</span>
          <ui-list-row uiSize="regular" uiLabelWraps>
            <span>Подготовка</span>
            <ui-unit-field
              uiTrailing
              uiInputMode="numeric"
              uiValue="5"
              uiUnit="мин"
              uiLabel="Подготовка"
            />
          </ui-list-row>
          <ui-list-row uiSize="regular" uiLabelWraps>
            <span>Почистване</span>
            <ui-unit-field
              uiTrailing
              uiInputMode="numeric"
              uiValue="10"
              uiUnit="мин"
              uiLabel="Почистване"
            />
          </ui-list-row>
        </ui-disclosure-group>
      </li>
    </ul>
  `,
  styles: `
    .dg-column {
      inline-size: 100%;
      max-inline-size: 22rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisclosureGroupRowsInsideExample {
  protected readonly open = signal(true);
}
