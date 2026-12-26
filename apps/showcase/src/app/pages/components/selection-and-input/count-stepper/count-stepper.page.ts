import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiCountStepper } from '@creativo/ui/selection-and-input';
import {
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/**
 * Both faces of the element, found by selector: the square it is at zero
 * and the capsule it opens into.
 */
const ANATOMY_PARTS: readonly ScAnatomyPart[] = [
  {
    target: '.ui-count-stepper__add',
    label: 'Square',
    note: 'The whole control at zero: one button that adds the thing.',
  },
  {
    target: '.ui-count-stepper__step:first-child',
    label: 'Minus',
    note: 'One fewer. At one it folds the control back into the square.',
  },
  {
    target: '.ui-count-stepper__count',
    label: 'Count',
    note: 'The owner’s number, said politely when it changes.',
  },
  {
    target: '.ui-count-stepper__step:last-child',
    label: 'Plus',
    note: 'One more. Disabled at uiMax.',
  },
  {
    target: '.ui-count-stepper__group',
    label: 'Capsule',
    note: 'The group above zero, named by uiLabel.',
    side: 'bottom',
    at: 0.5,
  },
];

@Component({
  selector: 'cr-count-stepper-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiCountStepper,
    UiListGroup,
    UiListRow,
    UiStack,
  ],
  templateUrl: './count-stepper.page.html',
  styleUrl: './count-stepper.page.css',
})
export class CountStepperPage {
  /** A signal, so the parts can be handed over again (see `unfolded`). */
  protected readonly anatomyParts = signal(ANATOMY_PARTS);
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-count-stepper__add', axis: 'block' },
  ];

  /** Usage: the reserve, from zero. */
  protected readonly reserve = signal(0);
  /** The ceiling sample: one under its `uiMax`. */
  protected readonly capped = signal(4);
  /** The naming sample. */
  protected readonly named = signal(2);

  /** Every part is a native button: the keys are a button's. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab'],
      does: 'Move to the square at zero. Above zero, move to the minus and then the plus; a plus at its ceiling is skipped.',
    },
    {
      keys: ['Space', 'Return'],
      does: 'Press the focused button: one more, or one fewer.',
    },
  ];

  /**
   * The capsule unfolds out of the square when it is first drawn, and the
   * anatomy finds its parts while the minus and the count are still on
   * their way. Once the unfold has ended the parts are handed over again,
   * which is what makes the anatomy measure them where they came to rest.
   */
  protected unfolded(): void {
    this.anatomyParts.set([...ANATOMY_PARTS]);
  }
}
