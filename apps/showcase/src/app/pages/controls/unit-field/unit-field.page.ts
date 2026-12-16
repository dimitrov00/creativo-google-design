import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiUnitField } from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import { UiForegroundStyleDirective } from '@creativo/ui/modifiers';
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
import { VALUE_FIELD_LOOKS } from '@creativo/ui/controls';
import { ScContextTable } from '@showcase/shared/context-table';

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
    UiForegroundStyleDirective,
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
      note: 'Its own quiet word after the figure, not part of the value.',
    },
    {
      target: '.ui-unit-field__label',
      label: 'Target',
      note: 'The whole field takes the tap, the unit and the padding included.',
      side: 'bottom',
      at: 0.5,
    },
    {
      target: '.unit-field__pill',
      label: 'Owner’s surface',
      note: 'A pill or a row. The field paints no surface of its own.',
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

  /** The two inks of a unit. */
  protected readonly quiet = signal('7');
  protected readonly oneInk = signal('7');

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
