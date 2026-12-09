import { ChangeDetectionStrategy, Component } from '@angular/core';
import type {
  UiButtonRole,
  UiButtonStyle,
  UiControlSize,
} from '@creativo/ui/controls';
import { UiButton, UiProgressView } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiFrameDirective,
  UiMaterialDirective,
  UiPaddingDirective,
  UiRadiusDirective,
} from '@creativo/ui/modifiers';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScDemo } from '@showcase/shared/demo';
import { ScDoDont } from '@showcase/shared/do-dont';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

interface ButtonStyleRow {
  /** The style as a caption says it. */
  readonly name: string;
  readonly style: UiButtonStyle;
  readonly role?: UiButtonRole;
}

@Component({
  selector: 'cr-button-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScDemo,
    ScDoDont,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiFrameDirective,
    UiIcon,
    UiMaterialDirective,
    UiPaddingDirective,
    UiProgressView,
    UiRadiusDirective,
    UiStack,
  ],
  templateUrl: './button.page.html',
  styleUrl: './button.page.css',
})
export class ButtonPage {
  /** One row per uiButtonStyle; glass lives on the media canvas instead. */
  protected readonly styleRows: ButtonStyleRow[] = [
    { name: 'Prominent', style: 'borderedProminent' },
    { name: 'Bordered', style: 'bordered' },
    { name: 'Stroked', style: 'strokedBorder' },
    { name: 'Plain', style: 'plain' },
    { name: 'Destructive', style: 'borderedProminent', role: 'destructive' },
  ];
  protected readonly sizes: UiControlSize[] = ['small', 'regular', 'large'];

  /** The attributes that produce one cell of the style-by-size table. */
  protected codeOf(row: ButtonStyleRow, size: UiControlSize): string {
    const role = row.role ? ` uiRole="${row.role}"` : '';
    return `uiButtonStyle="${row.style}"${role} uiControlSize="${size}"`;
  }

  /** The pieces of a button, found on the live element by selector. */
  protected readonly parts: readonly ScAnatomyPart[] = [
    {
      target: 'ui-icon',
      label: 'Glyph',
      note: 'Optional. A ui-icon takes the label’s size and ink.',
    },
    {
      target: '.button__label',
      label: 'Label',
      note: 'A short verb phrase. With uiSpread it clusters at the leading edge.',
    },
    {
      target: 'button',
      label: 'Container',
      note: 'The capsule: the fill, the tap target and the state layer.',
      side: 'bottom',
      at: 0.85,
    },
  ];

  protected readonly measures: readonly ScAnatomyMeasure[] = [
    { target: 'button', axis: 'block' },
  ];
}
