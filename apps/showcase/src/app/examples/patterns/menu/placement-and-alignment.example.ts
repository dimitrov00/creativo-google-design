import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import { UiMenu, UiMenuItem, UiMenuTrigger } from '@creativo/ui/patterns';

@Component({
  selector: 'sc-ex-menu-placement-and-alignment',
  imports: [UiButton, UiMenu, UiMenuItem, UiMenuTrigger, UiStack],
  template: `
    <ui-stack uiAxis="horizontal" uiSpacing="comfortable" uiAlignment="center">
      <ui-menu
        [uiPresented]="alignedOpen()"
        uiAlignment="trailing"
        uiLabel="Sort"
        (uiDismissed)="alignedOpen.set(false)"
      >
        <button
          uiMenuTrigger
          type="button"
          uiButton
          uiButtonStyle="bordered"
          uiControlSize="small"
          (click)="alignedOpen.set(!alignedOpen())"
        >
          Sort by
        </button>
        <button uiMenuItem type="button" (click)="run('Newest')">Newest</button>
        <button uiMenuItem type="button" (click)="run('Oldest')">Oldest</button>
        <button uiMenuItem type="button" disabled>Most visited</button>
      </ui-menu>
    </ui-stack>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuPlacementAndAlignmentExample {
  protected readonly alignedOpen = signal(false);
  /** What was chosen last: the example draws nothing from it. */
  protected readonly lastAction = signal('—');

  protected run(action: string): void {
    this.lastAction.set(action);
  }
}
