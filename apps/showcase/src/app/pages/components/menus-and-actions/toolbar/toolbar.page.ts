import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  UiButton,
  UiToolbar,
  UiPageActions,
  UiToolbarItemGroup,
  UiMenuTrigger,
} from '@creativo/ui/menus-and-actions';
import {
  UiChoiceMenu,
  type UiChoiceOption,
} from '@creativo/ui/selection-and-input';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSpacer,
} from '@creativo/ui/layout-and-organization';

import { UiSheetHeadline } from '@creativo/ui/presentation';
import { ScDoDont } from '@creativo/showcase/shared/do-dont';
import { UiSearchField } from '@creativo/ui/navigation-and-search';
import {
  UiTextDirective,
  UiIcon,
  UiMultilineTextAlignmentDirective,
} from '@creativo/ui/foundations';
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
import {
  ScGivesProbe,
  ScGivesTable,
} from '@creativo/showcase/shared/gives-table';

interface ServiceRow {
  readonly name: string;
  readonly duration: string;
}

@Component({
  selector: 'cr-toolbar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiSheetHeadline,
    ScGivesProbe,
    ScGivesTable,
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiChoiceMenu,
    UiLabel,
    UiMenuTrigger,
    UiStack,
    UiToolbar,
    UiPageActions,
    UiToolbarItemGroup,
    UiTextDirective,
    UiSearchField,
    UiIcon,
    UiMultilineTextAlignmentDirective,
    UiListGroup,
    UiListRow,
    UiSpacer,
    ScDoDont,
  ],
  templateUrl: './toolbar.page.html',
  styleUrl: './toolbar.page.css',
})
export class ToolbarPage {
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

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    { target: '.toolbar__title', label: 'Title', note: 'Leading content.' },
    {
      target: '.toolbar__actions',
      label: 'Actions',
      note: 'Trailing content.',
    },
    {
      target: 'ui-toolbar',
      label: 'Bar',
      note: 'A material band; uiSticky pins it.',
      side: 'bottom',
      at: 0.5,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: 'ui-toolbar', axis: 'block' },
  ];

  protected readonly scrollLines = Array.from({ length: 10 }, (_, i) => i + 1);

  /**
   * «Today»: brings a line to the top of the framed box, under the bar, as
   * `scrollIntoView({ block: 'start' })` would — its `scroll-margin` keeps
   * it clear of the bar and its fade — without scrolling the page around
   * the frame.
   */
  protected jumpTo(scroller: HTMLElement, line: number): void {
    const target = scroller.querySelector<HTMLElement>(`[data-line="${line}"]`);
    if (target === null) return;
    const margin = parseFloat(getComputedStyle(target).scrollMarginBlockStart);
    scroller.scrollTo({
      top:
        target.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top +
        scroller.scrollTop -
        margin,
      behavior: 'smooth',
    });
  }

  /** The item group's view menu: the reading, and whether its menu is open. */
  protected readonly view = signal('day');
  protected readonly viewMenuOpen = signal(false);
  protected readonly views: readonly UiChoiceOption[] = [
    { id: 'day', label: 'Day', icon: 'calendar.viewDay' },
    { id: 'week', label: 'Week', icon: 'calendar.viewWeek' },
    { id: 'list', label: 'List', icon: 'calendar.viewAgenda' },
  ];
}
