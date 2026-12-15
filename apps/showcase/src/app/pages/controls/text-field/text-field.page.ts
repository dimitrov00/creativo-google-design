import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { UiControlSize } from '@creativo/ui/environment';
import { UiTextField } from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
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

@Component({
  selector: 'cr-input-page',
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
    UiForegroundStyleDirective,
    UiStack,
    UiTextDirective,
    UiTextField,
  ],
  templateUrl: './text-field.page.html',
  styleUrl: './text-field.page.css',
})
export class TextFieldPage {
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
}
