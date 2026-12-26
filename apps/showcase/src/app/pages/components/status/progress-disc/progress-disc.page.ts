import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiOtpField } from '@creativo/ui/selection-and-input';
import { UiIcon } from '@creativo/ui/foundations';
import { UiProgressDisc, type UiProgressDiscPhase } from '@creativo/ui/status';
import { UiFlow, UiStack } from '@creativo/ui/layout-and-organization';
import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** The four phases, in the order an errand walks them. */
const PHASES: readonly UiProgressDiscPhase[] = [
  'idle',
  'busy',
  'acknowledged',
  'complete',
];

@Component({
  selector: 'cr-progress-disc-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    TitleCasePipe,
    UiButton,
    UiFlow,
    UiIcon,
    UiOtpField,
    UiProgressDisc,
    UiStack,
  ],
  templateUrl: './progress-disc.page.html',
  styleUrl: './progress-disc.page.css',
})
export class ProgressDiscPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-progress-disc__ring',
      label: 'Ring',
      note: 'Turns while the phase is busy.',
      at: 0.15,
    },
    {
      target: '.ui-progress-disc__glyph',
      label: 'Glyph',
      note: 'The projected icon.',
    },
    {
      target: '.ui-progress-disc__face',
      label: 'Face',
      side: 'bottom',
      at: 0.7,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: 'ui-progress-disc', axis: 'block' },
  ];

  protected readonly phases = PHASES;

  /** The live disc in the sign-in demo — stepped by its button. */
  protected readonly live = signal<UiProgressDiscPhase>('busy');

  protected next(): void {
    const at = PHASES.indexOf(this.live());
    this.live.set(PHASES[(at + 1) % PHASES.length] ?? 'idle');
  }
}
