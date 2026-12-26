import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  UiDateField,
  UiDateFieldParts,
} from '@creativo/ui/selection-and-input';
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

@Component({
  selector: 'cr-date-field-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiDateField,
    UiFlow,
    UiStack,
  ],
  templateUrl: './date-field.page.html',
  styleUrl: './date-field.page.css',
})
export class DateFieldPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    { target: '.ui-date-field__legend', label: 'Label', at: 0.2 },
    {
      target: '.ui-date-field__slot',
      label: 'Slot',
      note: 'Day, month and year as three number boxes, in uiOrder.',
      side: 'bottom',
    },
    { target: '.ui-date-field__hint', label: 'Hint', side: 'bottom', at: 0.6 },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  /** Untouched group — type into it; completing a segment advances focus. */
  protected readonly defaultValue = signal<UiDateFieldParts | null>(null);
  /** Prefilled — external writes repopulate the segments zero-padded. */
  protected readonly filledValue = signal<UiDateFieldParts | null>({
    day: 3,
    month: 7,
    year: 1990,
  });
  /** Consumer-decided error — the destructive color carries the state. */
  protected readonly invalidValue = signal<UiDateFieldParts | null>({
    day: 30,
    month: 2,
    year: 1990,
  });
  /** Bulgarian chrome — order and labels are inputs, nothing hardcoded. */
  protected readonly bgValue = signal<UiDateFieldParts | null>(null);

  protected format(parts: UiDateFieldParts | null): string {
    if (!parts) return 'null';
    return `{ day: ${parts.day}, month: ${parts.month}, year: ${parts.year} }`;
  }
}
