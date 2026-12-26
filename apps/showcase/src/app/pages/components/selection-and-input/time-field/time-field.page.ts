import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  UiTimeField,
  VALUE_FIELD_LOOKS,
} from '@creativo/ui/selection-and-input';
import {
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
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

import { ScContextTable } from '@creativo/showcase/shared/context-table';

@Component({
  selector: 'cr-time-field-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScContextTable,
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiListGroup,
    UiListRow,
    UiStack,
    UiTimeField,
  ],
  templateUrl: './time-field.page.html',
  styleUrl: './time-field.page.css',
})
export class TimeFieldPage {
  /** Its context table, as the element resolves with it. */
  protected readonly contextLooks = VALUE_FIELD_LOOKS;

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-time-field__value',
      label: 'Value',
      note: 'HH:mm in tabular figures. Empty, it draws ––:––.',
    },
    {
      target: '.ui-time-field__glyph',
      label: 'Clock glyph',
      note: 'A unit on the figure, quieter by a role.',
    },
    {
      target: '.ui-time-field__native',
      label: 'Native control',
      note: 'Transparent over the face. It takes the tap and opens the platform’s picker.',
      side: 'bottom',
      at: 0.5,
    },
    {
      target: '.ui-value-field',
      label: 'Capsule',
      note: 'The time’s capsule, drawn by the field unasked (bordered, the default). Plain draws none.',
      side: 'bottom',
      at: 0.92,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-time-field', axis: 'block' },
  ];

  /** Usage: the two ends of a block. */
  protected readonly from = signal('12:00');
  protected readonly to = signal('13:00');

  /** A day's working hours, in one row. */
  protected readonly opens = signal('09:00');
  protected readonly closes = signal('18:00');

  /** The empty face, and a time. */
  protected readonly unset = signal('');
  protected readonly picked = signal('14:30');

  /** A start on a quarter-hour grain, inside the shop's day. */
  protected readonly bounded = signal('10:30');

  /** The two styles, each with a time of its own. */
  protected readonly bordered = signal('09:30');
  protected readonly plain = signal('09:30');
}
