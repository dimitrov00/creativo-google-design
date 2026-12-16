import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import { UiSearchField } from '@creativo/ui/controls';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { UiSpacer, UiStack } from '@creativo/ui/layout';
import {
  UiMultilineTextAlignmentDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import {
  UiListGroup,
  UiListRow,
  UiPageActionBar,
  UiSheetActionBar,
} from '@creativo/ui/patterns';
import { ScCaption } from '@showcase/shared/caption';
import { ScDemo } from '@showcase/shared/demo';
import { ScDoDont } from '@showcase/shared/do-dont';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { ScGivesProbe, ScGivesTable } from '@showcase/shared/gives-table';

/** A service with its length: a row of the page long enough to scroll. */
interface ServiceRow {
  readonly name: string;
  readonly duration: string;
}

@Component({
  selector: 'cr-page-action-bar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScGivesProbe,
    ScGivesTable,
    ScCaption,
    ScDemo,
    ScDoDont,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMultilineTextAlignmentDirective,
    UiPageActionBar,
    UiSheetActionBar,
    UiSearchField,
    UiSpacer,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './page-action-bar.page.html',
  styleUrl: './page-action-bar.page.css',
})
export class PageActionBarPage {
  /** Usage: a page taller than its frame, and its bar's presses. */
  protected readonly services: readonly ServiceRow[] = [
    { name: 'Haircut', duration: '45 min' },
    { name: 'Fade', duration: '45 min' },
    { name: 'Beard shaping', duration: '30 min' },
    { name: 'Shave', duration: '30 min' },
    { name: 'Color', duration: '90 min' },
    { name: 'Blowout', duration: '30 min' },
    { name: 'Balayage', duration: '2 h' },
    { name: 'Spa day', duration: '3 h' },
  ];
  protected readonly saves = signal(0);

  /** A field between: what the bar's search field holds. */
  protected readonly query = signal('');
}
