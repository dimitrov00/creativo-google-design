import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  UiButton,
  UiSwipeAction,
  UiSwipeActions,
} from '@creativo/ui/menus-and-actions';
import {
  UiModalSheet,
  UiAlert,
  type UiAlertAction,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { UiIcon, UiTextDirective } from '@creativo/ui/foundations';
import {
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-swipe-actions-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiSheetHeadline,
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiAlert,
    UiButton,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiStack,
    UiSwipeAction,
    UiSwipeActions,
    UiTextDirective,
  ],
  templateUrl: './swipe-actions.page.html',
  styleUrl: './swipe-actions.page.css',
})
export class SwipeActionsPage {
  /** What was last run, and on which row of its sample. */
  protected readonly last = signal('nothing yet');

  /** The destructive sample: the row the alert asks about, and the rows gone. */
  protected readonly asking = signal<number | null>(null);
  protected readonly removed = signal<readonly number[]>([]);
  /** The sheet sample: an open row takes Escape before the sheet does. */
  protected readonly sheetOpen = signal(false);
  protected readonly deleteAnswers: readonly UiAlertAction[] = [
    { id: 'delete', label: 'Delete', role: 'destructive' },
    { id: 'cancel', label: 'Cancel', role: 'cancel' },
  ];

  /** The actions are native buttons: no gesture is needed to reach them. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab'],
      does: 'Move through a row’s leading actions, the row and its trailing actions. Focus on an action opens its edge.',
    },
    {
      keys: ['Space', 'Return'],
      does: 'Run the focused action. The row closes behind it.',
    },
    {
      keys: ['Esc'],
      does: 'Close the open row, wherever focus is. The row takes the key: a sheet or a popover it stands in stays open until the next Esc.',
    },
  ];

  protected ran(action: string, row: number): void {
    this.last.set(`${action} · row ${row}`);
  }

  /** The alert's answer: only «Delete» removes the row it asked about. */
  protected answer(id: string): void {
    const row = this.asking();
    this.asking.set(null);
    if (id !== 'delete' || row === null) return;
    this.removed.update((rows) => [...rows, row]);
    this.ran('Delete', row);
  }
}
