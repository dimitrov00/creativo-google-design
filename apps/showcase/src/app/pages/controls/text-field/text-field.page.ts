import { TitleCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import type { UiControlSize } from '@creativo/ui/environment';
import { UiTextField } from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { SampleLanguage } from '@showcase/catalog/sample-language.service';
import type { SampleLanguageCode } from '@showcase/catalog/sample-words';
import { ScDemo } from '@showcase/shared/demo';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { TEXT_FIELD_LOOKS } from '@creativo/ui/controls';
import { ScContextTable } from '@showcase/shared/context-table';

@Component({
  selector: 'cr-input-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    TitleCasePipe,
    UiForegroundStyleDirective,
    UiStack,
    UiTextDirective,
    UiTextField,
  ],
  templateUrl: './text-field.page.html',
  styleUrl: './text-field.page.css',
})
export class TextFieldPage {
  /** Its context table, as the element resolves with it. */
  protected readonly contextLooks = TEXT_FIELD_LOOKS;

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: 'input',
      label: 'Field',
      note: 'A native input or textarea wearing the look: the control fill and the size ladder.',
      side: 'bottom',
      at: 0.8,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: 'input', axis: 'block' },
  ];

  protected readonly sizes: UiControlSize[] = ['small', 'regular', 'large'];

  private readonly samples = inject(SampleLanguage);
  /** A note long enough to grow the field past its two rows. */
  protected readonly grownNote = computed(
    () => GROWN_NOTE[this.samples.language()],
  );
}

/**
 * The grown field's words in each of the samples' languages: a field's
 * value is no text the site's word swap reaches.
 */
const GROWN_NOTE: Readonly<Record<SampleLanguageCode, string>> = {
  bg: 'Късо отстрани и по-дълго отгоре, без граница помежду им. Остави брадата и оформи врата, както миналия път.',
  en: 'Short at the sides and longer on top, with no line between them. Keep the beard and trim the neck, the same as last time.',
};
