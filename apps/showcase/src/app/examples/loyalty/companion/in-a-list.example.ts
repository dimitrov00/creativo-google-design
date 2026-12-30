import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';
import { UiCompanion } from '@creativo/ui/loyalty';
import { LOOKS } from './companion.fixture';

@Component({
  selector: 'sc-ex-companion-in-a-list',
  imports: [UiCompanion, UiListGroup, UiListRow],
  template: `
    <ul uiListGroup>
      @for (item of looks; track item.look) {
        <li uiListRow>
          <ui-companion
            uiLeading
            [uiThumbnail]="true"
            [uiLook]="item.look"
            aria-hidden="true"
          />
          {{ item.name }}
        </li>
      }
    </ul>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanionInAListExample {
  protected readonly looks = LOOKS;
}
