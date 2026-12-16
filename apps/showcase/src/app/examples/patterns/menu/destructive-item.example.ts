import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import { UiMenu, UiMenuItem, UiMenuTrigger } from '@creativo/ui/patterns';
import { ScCaption } from '@showcase/shared/caption';

@Component({
  selector: 'sc-ex-menu-destructive-item',
  imports: [
    ScCaption,
    UiButton,
    UiIcon,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiStack,
  ],
  template: `
    <ui-stack uiSpacing="comfortable" uiAlignment="center">
      <ui-menu
        [uiPresented]="destructiveOpen()"
        uiAlignment="center"
        uiLabel="Photo actions"
        (uiDismissed)="destructiveOpen.set(false)"
      >
        <button
          uiMenuTrigger
          type="button"
          uiButton
          uiButtonStyle="plain"
          uiControlSize="small"
          (click)="destructiveOpen.set(!destructiveOpen())"
        >
          Change photo
        </button>
        <button uiMenuItem type="button" (click)="run('Choose photo')">
          <ui-icon uiName="account.photo" uiImageScale="small" />
          Choose photo
        </button>
        <button
          uiMenuItem
          uiMenuItemRole="destructive"
          type="button"
          (click)="run('Remove photo')"
        >
          <ui-icon uiName="account.photoRemove" uiImageScale="small" />
          Remove photo
        </button>
      </ui-menu>
      <p scCaption scLive>last: {{ lastAction() }}</p>
    </ui-stack>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuDestructiveItemExample {
  protected readonly destructiveOpen = signal(false);
  protected readonly lastAction = signal('—');

  protected run(action: string): void {
    this.lastAction.set(action);
  }
}
