import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import type { UiControlSize } from '@creativo/ui/environment';
import { UiChip } from '@creativo/ui/controls';
import { UiFlow, UiStack } from '@creativo/ui/layout';
import { UiAvatar } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { ScDemo } from '@showcase/shared/demo';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScCaption } from '@showcase/shared/caption';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { CHIP_LOOKS } from '@creativo/ui/controls';
import { ScContextTable } from '@showcase/shared/context-table';

@Component({
  selector: 'cr-chip-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiAvatar,
    UiChip,
    UiFlow,
    UiIcon,
    UiStack,
  ],
  templateUrl: './chip.page.html',
  styleUrl: './chip.page.css',
})
export class ChipPage {
  /** Its context table, as the element resolves with it. */
  protected readonly contextLooks = CHIP_LOOKS;

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    { target: '.chip__label', label: 'Label' },
    {
      target: 'button',
      label: 'Container',
      note: 'A native button; uiSelected fills it and announces through aria-pressed.',
      side: 'bottom',
      at: 0.8,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: 'button', axis: 'block' },
  ];

  protected readonly sizes: UiControlSize[] = ['small', 'regular', 'large'];
  protected readonly selectedStates = [false, true];

  /** Live filter row — one selection Set, toggled per chip. */
  protected readonly filters = ['Balayage', 'Blowout', 'Color', 'Spa day'];
  protected readonly selection = signal<ReadonlySet<string>>(
    new Set(['Color']),
  );

  protected isSelected(filter: string): boolean {
    return this.selection().has(filter);
  }

  protected toggle(filter: string): void {
    this.selection.update((previous) => {
      const next = new Set(previous);
      if (next.has(filter)) {
        next.delete(filter);
      } else {
        next.add(filter);
      }
      return next;
    });
  }
}
