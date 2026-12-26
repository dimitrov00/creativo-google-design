import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { UiAmountField } from '@creativo/ui/selection-and-input';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-amount-field-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiAmountField,
    UiStack,
  ],
  templateUrl: './amount-field.page.html',
  styleUrl: './amount-field.page.css',
})
export class AmountFieldPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-amount-field__step:first-child',
      label: 'Minus',
      note: 'Takes one uiStep off. Disabled at uiMin.',
    },
    {
      target: '.ui-amount-field__native',
      label: 'Figure',
      note: 'The sum, at the large-title size. A tap opens the keypad.',
    },
    {
      target: '.ui-amount-field__line .ui-amount-field__unit',
      label: 'Unit',
      note: 'A role quieter, on the figure’s baseline.',
    },
    {
      target: '.ui-amount-field__step:last-child',
      label: 'Plus',
      note: 'Adds one uiStep. Disabled at uiMax.',
    },
    {
      target: '.ui-amount-field__figure',
      label: 'Figure cell',
      note: 'As wide as its digits, or as uiReserve, so the pair stays put.',
      side: 'bottom',
      at: 0.5,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-amount-field__step:first-child', axis: 'block' },
  ];

  /** Native buttons and a native input; Return on the figure is the element's. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab', 'Shift Tab'],
      does: 'Move between the minus, the figure and the plus. A disabled step is skipped. Leaving the figure commits what was typed.',
    },
    {
      keys: ['Space', 'Return'],
      does: 'On a step, move the sum by uiStep, never past uiMin or uiMax.',
    },
    {
      keys: ['Return'],
      does: 'On the figure, report uiSubmit. The engine commits the figure a beat later.',
    },
  ];

  /**
   * The steps' names. The product says «Увеличи» where the samples' table
   * already holds «More» for another word, so the two are said here and not
   * swapped on the page.
   */
  private readonly samples = inject(SampleLanguage);
  protected readonly less = computed(() => this.samples.say('Намали', 'Less'));
  protected readonly more = computed(() => this.samples.say('Увеличи', 'More'));

  /** Usage: a tip, in minor units. */
  protected readonly tip = signal<number | null>(550);

  /** A discount that cannot pass a bill of 28,00. */
  protected readonly discount = signal<number | null>(1000);

  /** A whole count: a percent. */
  protected readonly percent = signal<number | null>(15);

  /** The empty samples. */
  protected readonly empty = signal<number | null>(null);
  protected readonly suggested = signal<number | null>(null);

  /** The same sum in each decimal mark. */
  protected readonly comma = signal<number | null>(550);
  protected readonly point = signal<number | null>(550);
}
