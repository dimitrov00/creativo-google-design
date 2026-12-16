import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import { UiSwitch } from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import { UiTextDirective } from '@creativo/ui/modifiers';
import { UiListGroup, UiListRow } from '@creativo/ui/patterns';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScCaption } from '@showcase/shared/caption';
import { ScDemo } from '@showcase/shared/demo';
import { ScDoDont } from '@showcase/shared/do-dont';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { type ScKey, ScKeys } from '@showcase/shared/keys';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { SWITCH_INSTEAD } from '@creativo/ui/controls';
import { ScContextTable } from '@showcase/shared/context-table';
import { drawnWhere } from '@showcase/catalog/context-looks';

@Component({
  selector: 'cr-switch-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScDoDont,
    ScFigure,
    ScFigures,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiListGroup,
    UiListRow,
    UiStack,
    UiSwitch,
    UiTextDirective,
  ],
  templateUrl: './switch.page.html',
  styleUrl: './switch.page.css',
})
export class SwitchPage {
  /** Its context table, as the element resolves with it. */
  protected readonly contextLooks = drawnWhere(SWITCH_INSTEAD);

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-switch',
      label: 'Track',
      note: 'The control fill when off, the accent when on.',
      at: 0.25,
    },
    {
      target: '.ui-switch__knob',
      label: 'Knob',
      note: 'White in both themes. Its travel is the state change.',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-switch', axis: 'block' },
    { target: '.ui-switch', axis: 'inline' },
  ];

  /** A native button: the platform's own keys, and no handler in the element. */
  protected readonly keys: readonly ScKey[] = [
    { keys: ['Space', 'Return'], does: 'Flip the switch.' },
  ];

  /** The do and the don't, each with a switch of its own. */
  protected readonly applied = signal(true);
  protected readonly unsaved = signal(true);

  /** Usage: two settings of a team member. */
  protected readonly pool = signal(true);
  protected readonly manages = signal(false);

  /** A role's «Active» row, with the line that says what off means. */
  protected readonly active = signal(true);

  /** A setting whose second row exists only while the first is on. */
  protected readonly protections = signal(true);
  protected readonly firstProtection = signal(false);
}
