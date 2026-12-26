import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  UiButton,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
} from '@creativo/ui/menus-and-actions';
import { UiStack } from '@creativo/ui/layout-and-organization';

import { ScCaption } from '@creativo/showcase/shared/caption';

@Component({
  selector: 'sc-ex-menu-trigger-and-items',
  imports: [ScCaption, UiButton, UiMenu, UiMenuItem, UiMenuTrigger, UiStack],
  template: `
    <ui-stack uiSpacing="comfortable" uiAlignment="center">
      <ui-menu
        [uiPresented]="plainOpen()"
        uiLabel="Document actions"
        (uiDismissed)="plainOpen.set(false)"
      >
        <button
          uiMenuTrigger
          type="button"
          uiButton
          uiButtonStyle="bordered"
          (click)="plainOpen.set(!plainOpen())"
        >
          Actions
        </button>
        <button uiMenuItem type="button" (click)="run('Duplicate')">
          Duplicate
        </button>
        <button uiMenuItem type="button" (click)="run('Rename')">Rename</button>
        <button uiMenuItem type="button" (click)="run('Export')">Export</button>
      </ui-menu>
      <p scCaption scLive>last: {{ lastAction() }}</p>
    </ui-stack>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuTriggerAndItemsExample {
  protected readonly plainOpen = signal(false);
  protected readonly lastAction = signal('—');

  protected run(action: string): void {
    this.lastAction.set(action);
  }
}
