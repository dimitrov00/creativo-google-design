import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  UiUnitField,
  VALUE_FIELD_LOOKS,
} from '@creativo/ui/selection-and-input';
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
import { ScDoDont } from '@creativo/showcase/shared/do-dont';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

import { ScContextTable } from '@creativo/showcase/shared/context-table';

/** The grain the «What the owner accepts» sample keeps its minutes on. */
const SNAP_MINUTES = 5;

@Component({
  selector: 'cr-unit-field-page',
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
    UiListGroup,
    UiListRow,
    UiStack,
    UiUnitField,
  ],
  templateUrl: './unit-field.page.html',
  styleUrl: './unit-field.page.css',
})
export class UnitFieldPage {
  /** Its context table, as the element resolves with it. */
  protected readonly contextLooks = VALUE_FIELD_LOOKS;

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-unit-field__native',
      label: 'Figure',
      note: 'The value, as the owner formats it. As wide as its digits.',
      at: 0.3,
    },
    {
      target: '.ui-unit-field__unit',
      label: 'Unit',
      note: 'Its own word after the figure, not part of the value: the capsule’s ink, a role quieter when plain.',
    },
    {
      target: '.ui-unit-field__label',
      label: 'Target',
      note: 'The whole field takes the tap, the unit and the padding included.',
      side: 'bottom',
      at: 0.5,
    },
    {
      target: '.ui-value-field',
      label: 'Capsule',
      note: 'The value’s capsule, drawn by the field unasked (bordered, the default). Plain draws none.',
      side: 'bottom',
      at: 0.9,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-unit-field', axis: 'block' },
  ];

  /** A native input: the platform's own keys, and no handler in the element. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab'],
      does: 'Leave the field. What was typed is reported through uiValueChange, and the field shows the owner’s value again.',
    },
    {
      keys: ['Return'],
      does: 'Commit what was typed, the way leaving the field does.',
    },
    {
      keys: ['↑', '↓'],
      does: 'With uiType="number", step the figure by uiStep, not below uiMin.',
    },
  ];

  /** Usage: a service's two terms, each held as the string the field shows. */
  protected readonly price = signal('28,00');
  protected readonly minutes = signal('30');

  /** The owner's answer: whole minutes on a five-minute grain. */
  protected readonly snapped = signal('30');
  protected readonly lastTyped = signal('');

  /** The keypad samples, each with a figure of its own. */
  protected readonly decimal = signal('28,00');
  protected readonly numeric = signal('30');
  protected readonly interval = signal('2');

  /** The two styles, each with a figure of its own. */
  protected readonly bordered = signal('7');
  protected readonly plain = signal('7');

  /**
   * Accepts a whole number of minutes, snapped to the grain; refuses
   * anything else by keeping the figure it had, which the field then shows.
   */
  protected commitMinutes(raw: string): void {
    this.lastTyped.set(raw);
    const typed = raw.trim();
    if (!/^\d+$/.test(typed)) return;
    const snappedTo = Math.max(
      SNAP_MINUTES,
      Math.round(Number(typed) / SNAP_MINUTES) * SNAP_MINUTES,
    );
    this.snapped.set(String(snappedTo));
  }
}
