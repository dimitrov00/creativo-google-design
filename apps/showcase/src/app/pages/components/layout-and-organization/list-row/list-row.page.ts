import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiBadge } from '@creativo/ui/status';
import { UiAvatar } from '@creativo/ui/content';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiStack,
  type UiListRowAlignment,
  type UiListRowSize,
  LIST_ROW_LOOKS,
  UiCard,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiForm } from '@creativo/ui/selection-and-input';

import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScDoDont } from '@creativo/showcase/shared/do-dont';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScContextTable } from '@creativo/showcase/shared/context-table';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';
import {
  ScGivesProbe,
  ScGivesTable,
} from '@creativo/showcase/shared/gives-table';

@Component({
  selector: 'cr-list-row-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScGivesProbe,
    ScGivesTable,
    ScCaption,
    ScAnatomy,
    ScContextTable,
    ScFigure,
    ScFigures,
    RouterLink,
    ScDemo,
    ScDoDont,
    ScPage,
    ScPractice,
    ScSection,
    UiAvatar,
    UiCard,
    UiForm,
    UiFrameDirective,
    UiIcon,
    UiForegroundStyleDirective,
    UiBadge,
    UiListGroup,
    UiListRow,
    UiSectionFooter,
    UiSectionHeader,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './list-row.page.html',
  styleUrl: './list-row.page.css',
})
export class ListRowPage {
  /** The row's context table, for «In context». */
  protected readonly looks = LIST_ROW_LOOKS;

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '[uiLeading]',
      label: 'Leading',
      note: 'A glyph or an avatar, in the uiLeading slot.',
    },
    { target: '.ui-list-row__label', label: 'Label', at: 0.2 },
    {
      target: '[uiTrailing]',
      label: 'Trailing',
      note: 'A detail, in the uiTrailing slot.',
    },
    {
      target: '.ui-list-row',
      label: 'Row',
      note: 'A link, a button or a static row; uiInteractive adds the one hover grammar.',
      side: 'bottom',
      at: 0.5,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-list-row', axis: 'block' },
  ];

  /** Both cross-axis placements, shown on a row whose label stacks. */
  protected readonly alignments: readonly UiListRowAlignment[] = [
    'center',
    'leading',
  ];
  /** Both rungs on a stacked label — the picker row and the settings row. */
  protected readonly sizes: readonly UiListRowSize[] = ['regular', 'large'];
  /** The destructive demo's second row, armed as its own confirm. */
  protected readonly armed = signal(false);
}
