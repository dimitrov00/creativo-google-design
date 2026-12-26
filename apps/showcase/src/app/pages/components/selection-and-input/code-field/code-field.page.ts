import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiCodeField } from '@creativo/ui/selection-and-input';
import {
  type UiControlSize,
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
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
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** The one code the «A refused code» sample lets through. */
const VALID_CODE = 'GIFT2025';

@Component({
  selector: 'cr-code-field-page',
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
    TitleCasePipe,
    UiButton,
    UiCodeField,
    UiForegroundStyleDirective,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './code-field.page.html',
  styleUrl: './code-field.page.css',
})
export class CodeFieldPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-code-field__frame',
      label: 'Frame',
      note: 'The text field’s border, fill and corner. The focus glow rides it.',
      at: 0.12,
    },
    {
      target: '.ui-code-field__native',
      label: 'Code',
      note: 'Drawn in capitals, in tabular figures.',
      side: 'bottom',
      at: 0.3,
    },
    {
      target: '.ui-code-field__accessory',
      label: 'Accessory',
      note: 'One projected control, inside the frame at the trailing edge.',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-code-field__frame', axis: 'block' },
  ];

  /** A native text input; Return is the one key the element handles. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Return'],
      does: 'Report uiSubmit. The engine reports uiValueChange a beat later.',
    },
    {
      keys: ['Tab'],
      does: 'Leave the field. uiValueChange reports what was typed, and the field shows the owner’s value again.',
    },
  ];

  protected readonly sizes: readonly UiControlSize[] = [
    'small',
    'regular',
    'large',
  ];

  /** Usage: the code as it is typed, and the code Return last asked. */
  protected readonly code = signal('');
  protected readonly asked = signal<string | null>(null);

  /** A code the page asked and refused. */
  protected readonly tried = signal('SUMMER25');
  protected readonly refused = signal(true);

  /** The clear glyph's field, the plain field and the short one. */
  protected readonly cleared = signal('FIRST10');
  protected readonly promo = signal('FIRST10');
  protected readonly short = signal('');

  /** New typing takes the refusal away: it was about the code before. */
  protected retype(typed: string): void {
    this.tried.set(typed);
    this.refused.set(false);
  }

  /** Return asks the code, as written or in capitals. */
  protected ask(): void {
    const code = this.tried().trim().toUpperCase();
    if (code === '') return;
    this.refused.set(code !== VALID_CODE);
  }
}
