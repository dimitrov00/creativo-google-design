import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton, UiPageActionBar } from '@creativo/ui/menus-and-actions';
import { UiSearchField } from '@creativo/ui/navigation-and-search';
import {
  UiIcon,
  UiMultilineTextAlignmentDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiSpacer,
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { UiSheetActionBar } from '@creativo/ui/presentation';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScDoDont } from '@creativo/showcase/shared/do-dont';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';
import {
  ScGivesProbe,
  ScGivesTable,
} from '@creativo/showcase/shared/gives-table';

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
