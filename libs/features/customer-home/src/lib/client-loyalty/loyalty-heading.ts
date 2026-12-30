import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { UiIcon } from '@creativo/ui/foundations';
import { UiSectionHeader } from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';

/** One target for the topic and its info symbol. The guide title describes the action. */
@Component({
  selector: 'lib-loyalty-heading',
  imports: [UiButton, UiIcon, UiSectionHeader],
  template: `
    <ui-section-header uiHeaderProminence="increased">
      <h2 uiTitle>
        <button
          uiButton
          class="loyalty-heading__action"
          [class.loyalty-heading__action--compact]="compact()"
          uiControlSize="regular"
          uiSharedBackgroundVisibility="hidden"
          type="button"
          aria-haspopup="dialog"
          [attr.aria-description]="help()"
          [attr.data-testid]="testId()"
          (click)="showHelp.emit()"
        >
          <span class="loyalty-heading__label">
            <span>{{ title() }}</span><span class="loyalty-heading__symbol">
              <ui-icon uiName="notice.info" />
            </span>
          </span>
        </button>
      </h2>
    </ui-section-header>
  `,
  styleUrl: './loyalty-heading.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoyaltyHeading {
  readonly compact = input(false);
  readonly title = input.required<string>();
  readonly help = input.required<string>();
  readonly testId = input.required<string>();
  readonly showHelp = output<void>();
}
