import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { type UiControlSize, UiIcon } from '@creativo/ui/foundations';
import { UiChip, CHIP_LOOKS } from '@creativo/ui/selection-and-input';
import { UiFlow, UiStack } from '@creativo/ui/layout-and-organization';
import { UiAvatar } from '@creativo/ui/content';

import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

import { ScContextTable } from '@creativo/showcase/shared/context-table';

/** One chip of the live filter row: the id the code keeps, the word it says. */
interface ChipFilter {
  readonly id: string;
  readonly label: string;
}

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

  /**
   * Live filter row — one selection Set of ids, toggled per chip. A chip
   * says its label, a demo word the sample language turns; the readout
   * under the row is the Set itself, in code, so it says the ids.
   */
  protected readonly filters: readonly ChipFilter[] = [
    { id: 'balayage', label: 'Balayage' },
    { id: 'blowout', label: 'Blowout' },
    { id: 'color', label: 'Color' },
    { id: 'spa-day', label: 'Spa day' },
  ];
  protected readonly selection = signal<ReadonlySet<string>>(
    new Set(['color']),
  );
  /** `selected = ['color']`: the Set's ids in the row's order. */
  protected readonly readout = computed(() => {
    const ids = this.filters
      .filter((filter) => this.selection().has(filter.id))
      .map((filter) => `'${filter.id}'`);
    return `selected = [${ids.join(', ')}]`;
  });

  protected isSelected(id: string): boolean {
    return this.selection().has(id);
  }

  protected toggle(id: string): void {
    this.selection.update((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }
}
