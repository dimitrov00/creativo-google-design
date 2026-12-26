import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  type UiChoiceTile,
  UiChoiceTiles,
} from '@creativo/ui/selection-and-input';
import { UiStack } from '@creativo/ui/layout-and-organization';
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

@Component({
  selector: 'cr-choice-tiles-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiChoiceTiles,
    UiStack,
  ],
  templateUrl: './choice-tiles.page.html',
  styleUrl: './choice-tiles.page.css',
})
export class ChoiceTilesPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-choice-tile__label',
      label: 'Label',
      note: 'The figure or the word the tile is.',
    },
    {
      target: '.ui-choice-tile[data-selected]',
      label: 'Chosen tile',
      note: 'The accent wash and a 2px accent ring.',
      at: 0.85,
    },
    {
      target: '.ui-choice-tile__detail',
      label: 'Detail',
      note: 'A quieter second line.',
      side: 'bottom',
    },
    {
      target: '.ui-choice-tiles__grid',
      label: 'Grid',
      note: 'One radio group, a fixed number of cells across.',
      side: 'bottom',
      at: 0.85,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-choice-tile', axis: 'block' },
  ];

  /** The radio-group model of `radio-group.ts`, on native buttons. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['→', '↓'],
      does: 'Choose the next tile that is not disabled, wrapping past the last.',
    },
    {
      keys: ['←', '↑'],
      does: 'Choose the previous tile that is not disabled, wrapping past the first.',
    },
    {
      keys: ['Home', 'End'],
      does: 'Choose the first or the last tile that is not disabled.',
    },
    { keys: ['Space', 'Return'], does: 'Choose the focused tile.' },
    {
      keys: ['Tab'],
      does: 'Move into the grid, to the chosen tile or the first that can be chosen, and out of it again.',
    },
  ];

  /** The hero and Usage: three tips on a bill of 28,00 €, each with its share. */
  protected readonly shares: readonly UiChoiceTile[] = [
    { id: '5', label: '€1.40', detail: '5%' },
    { id: '10', label: '€2.80', detail: '10%' },
    { id: '15', label: '€4.20', detail: '15%' },
  ];
  protected readonly share = signal<string | null>('10');

  /** Four across: the coins, and their zero closing the row. */
  protected readonly coins: readonly UiChoiceTile[] = [
    { id: '100', label: '€1.00' },
    { id: '200', label: '€2.00' },
    { id: '500', label: '€5.00' },
    { id: 'none', label: 'No tip' },
  ];
  protected readonly coin = signal<string | null>('none');

  /**
   * The bento of a bill of 27,50 €: the round-ups large, the coins and
   * their zero regular, the other amount a row of its own.
   */
  protected readonly bento: readonly UiChoiceTile[] = [
    { id: 'up-50', label: '€0.50', detail: '€28.00 in total', size: 'large' },
    { id: 'up-250', label: '€2.50', detail: '€30.00 in total', size: 'large' },
    { id: '100', label: '€1.00' },
    { id: '200', label: '€2.00' },
    { id: '500', label: '€5.00' },
    { id: 'none', label: 'No tip' },
    { id: 'other', label: 'Other amount', size: 'wide' },
  ];
  protected readonly tip = signal<string | null>('none');

  /** One tile that cannot be chosen, and nothing chosen yet. */
  protected readonly limited: readonly UiChoiceTile[] = [
    { id: '100', label: '€1.00' },
    { id: '200', label: '€2.00' },
    { id: '500', label: '€5.00', disabled: true },
  ];
  protected readonly limitedPick = signal<string | null>(null);
}
