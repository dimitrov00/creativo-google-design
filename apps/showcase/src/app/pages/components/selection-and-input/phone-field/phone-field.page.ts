import {
  ChangeDetectionStrategy,
  Component,
  WritableSignal,
  signal,
  inject,
} from '@angular/core';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import type { CountryIso2 } from '@creativo/domains/foundation/components';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import {
  UiControlSizeDirective,
  type UiControlSize,
} from '@creativo/ui/foundations';
import { UiPhoneField } from '@creativo/ui/selection-and-input';
import { UiFlow, UiStack } from '@creativo/ui/layout-and-organization';
import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

const BG = unwrapCountry('BG');

/** The demo's fixed country — an unsupported code is a programmer defect. */
function unwrapCountry(raw: string): CountryIso2 {
  const result = PhoneSystem.parseCountry(raw);
  if (!result.ok) throw new Error(`Unsupported demo country: ${raw}`);
  return result.value;
}

interface LadderEntry {
  readonly size: UiControlSize;
  readonly country: WritableSignal<CountryIso2 | null>;
  readonly value: WritableSignal<string | null>;
}

@Component({
  selector: 'cr-phone-field-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiControlSizeDirective,
    UiFlow,
    UiPhoneField,
    UiStack,
  ],
  templateUrl: './phone-field.page.html',
  styleUrl: './phone-field.page.css',
})
export class PhoneFieldPage {
  /** The samples' language: the picker names its countries in it. */
  protected readonly samples = inject(SampleLanguage);
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    { target: '.ui-phone-field__label', label: 'Label', at: 0.1 },
    {
      target: '.ui-phone-field__trigger',
      label: 'Country',
      note: 'Opens the country picker; shows the flag and dial code.',
      side: 'bottom',
    },
    {
      target: '.ui-phone-field__input',
      label: 'Number',
      note: 'Formats as it is typed; the value is E.164.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-phone-field__frame', axis: 'block' },
  ];

  protected readonly defaultCountry = BG;

  /** Sizes ladder — each tier keeps its own live models. */
  protected readonly ladder: LadderEntry[] = (
    ['small', 'regular', 'large'] as const
  ).map((size) => ({
    size,
    country: signal<CountryIso2 | null>(null),
    value: signal<string | null>(null),
  }));

  /** Invalid — the consumer decides: `error` is an input. */
  protected readonly invalidCountry = signal<CountryIso2 | null>(null);
  protected readonly invalidValue = signal<string | null>(null);

  /** Disabled — the whole frame dims, trigger and input both inert. */
  protected readonly disabledCountry = signal<CountryIso2 | null>(null);
  protected readonly disabledValue = signal<string | null>(null);

  /** Prefilled +E.164 — an external model write acts like autofill: the
   *  country re-detects and the text formats. */
  protected readonly prefilledCountry = signal<CountryIso2 | null>(null);
  protected readonly prefilledValue = signal<string | null>('+359888123456');

  /** Picker demo — watch the two-way models react to a selection. */
  protected readonly pickerCountry = signal<CountryIso2 | null>(null);
  protected readonly pickerValue = signal<string | null>(null);

  /** A form sized large — the field large, its picker regular. */
  protected readonly formCountry = signal<CountryIso2 | null>(null);
  protected readonly formValue = signal<string | null>(null);

  /** Normalized-display demo — messy pastes snap to canonical grouping. */
  protected readonly normalizedCountry = signal<CountryIso2 | null>(null);
  protected readonly normalizedValue = signal<string | null>(null);
}
