import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiTabBar } from '@creativo/ui/navigation-and-search';
import {
  ScGivesProbe,
  ScGivesTable,
} from '@creativo/showcase/shared/gives-table';

/**
 * What a tab bar gives its tabs, read from DI inside a real tab bar: the
 * `tabBar` context on the bar's material, with every style set around it
 * reset, and each element's look there from its own table.
 */
@Component({
  selector: 'sc-ex-tab-bar-what-it-gives',
  imports: [ScGivesProbe, ScGivesTable, UiTabBar],
  template: `
    <sc-gives-table scLabel="Tab bar gives">
      <nav uiTabBar aria-label="Main navigation">
        <span scGivesProbe></span>
      </nav>
    </sc-gives-table>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabBarWhatItGivesExample {}
