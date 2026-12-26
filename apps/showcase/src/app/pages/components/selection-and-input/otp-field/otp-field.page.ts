import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiOtpField } from '@creativo/ui/selection-and-input';
import { UiStack } from '@creativo/ui/layout-and-organization';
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

@Component({
  selector: 'cr-otp-field-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiOtpField,
    UiStack,
  ],
  templateUrl: './otp-field.page.html',
  styleUrl: './otp-field.page.css',
})
export class OtpFieldPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-otp-field__slot',
      label: 'Slot',
      note: 'One digit each; uiLength sets how many.',
    },
    {
      target: 'ui-otp-field',
      label: 'Group',
      note: 'Takes a paste or the keyboard’s code suggestion whole.',
      side: 'bottom',
      at: 0.5,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-otp-field__slot', axis: 'block' },
    { target: '.ui-otp-field__slot', axis: 'inline' },
  ];

  /** Untouched field — every slot idle; focus one to see the active ring. */
  protected readonly defaultValue = signal('');
  /** Complete code — all six slots in the filled state. */
  protected readonly filledValue = signal('492817');
  /** Rejected code — uiInvalid recolors the whole field. */
  protected readonly invalidValue = signal('000000');

  protected readonly shortValue = signal('');
  protected readonly longValue = signal('');
}
