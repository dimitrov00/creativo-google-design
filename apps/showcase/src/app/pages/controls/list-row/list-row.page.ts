import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiBadge } from '@creativo/ui/button';
import { UiAvatar } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import type { UiListRowAlignment, UiListRowSize } from '@creativo/ui/patterns';
import {
  LIST_ROW_LOOKS,
  UiCard,
  UiForm,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/patterns';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { ScDemo } from '@showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScDoDont } from '@showcase/shared/do-dont';
import { ScCaption } from '@showcase/shared/caption';
import { ScContextTable } from '@showcase/shared/context-table';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { ScGivesProbe, ScGivesTable } from '@showcase/shared/gives-table';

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
