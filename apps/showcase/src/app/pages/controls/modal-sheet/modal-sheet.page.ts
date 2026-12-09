import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import {
  UiAvatar,
  UiButton,
  UiModalSheet,
  UiSwitch,
  UiTextField,
} from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack, type UiSheetPresentationSizing } from '@creativo/ui/layout';
import { UiTextDirective } from '@creativo/ui/modifiers';
import {
  UiListGroup,
  UiListRow,
  UiSheetActionBar,
  UiSheetHeader,
} from '@creativo/ui/patterns';
import { ScCaption } from '@showcase/shared/caption';
import { ScDemo } from '@showcase/shared/demo';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { type ScKey, ScKeys } from '@showcase/shared/keys';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

/** The three states of a sheet that plays its exit (`data-state`). */
type SheetPhase = 'closed' | 'open' | 'closing';

@Component({
  selector: 'cr-modal-sheet-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiAvatar,
    UiButton,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSheetActionBar,
    UiSheetHeader,
    UiStack,
    UiSwitch,
    UiTextDirective,
    UiTextField,
  ],
  templateUrl: './modal-sheet.page.html',
  styleUrl: './modal-sheet.page.css',
})
export class ModalSheetPage {
  /** The keys the shared sheet behaviour answers. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab', 'Shift Tab'],
      does: 'Move through the sheet’s controls and wrap at the ends. Focus stays inside the sheet.',
    },
    {
      keys: ['Esc'],
      does: 'Ask to close the sheet, reported through dismissed.',
    },
  ];

  /** Usage: the form sheet. */
  protected readonly addOpen = signal(false);

  /** Presentation sizing: one sheet, opened at either measure. */
  protected readonly sizingOpen = signal(false);
  protected readonly sizing = signal<UiSheetPresentationSizing>('automatic');

  /** Fitted: the filter's three switches, and whether they differ from rest. */
  protected readonly filterOpen = signal(false);
  protected readonly confirmed = signal(true);
  protected readonly pending = signal(true);
  protected readonly cancelled = signal(false);
  protected readonly filterChanged = computed(
    () => !this.confirmed() || !this.pending() || this.cancelled(),
  );

  /** Inline title: the picker and what it picked. */
  protected readonly pickerOpen = signal(false);
  protected readonly barber = signal('none yet');

  protected readonly bareOpen = signal(false);
  protected readonly fullOpen = signal(false);

  /** A close that completes: the owner's three states. */
  protected readonly phase = signal<SheetPhase>('closed');

  /** The stand-in scroller's docked button, counted. */
  protected readonly saves = signal(0);

  protected resetFilter(): void {
    this.confirmed.set(true);
    this.pending.set(true);
    this.cancelled.set(false);
  }
}
