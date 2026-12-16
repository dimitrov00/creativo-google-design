import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/button';
import { UiChoiceMenu, type UiChoiceOption } from '@creativo/ui/controls';
import { UiLabel } from '@creativo/ui/icons';
import { UiStack, UiToolbar, UiToolbarItemGroup } from '@creativo/ui/layout';
import { UiMenuTrigger } from '@creativo/ui/patterns';
import { UiTextDirective } from '@creativo/ui/modifiers';
import { ScDemo } from '@showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScCaption } from '@showcase/shared/caption';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { ScGivesProbe, ScGivesTable } from '@showcase/shared/gives-table';

@Component({
  selector: 'cr-toolbar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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
    UiToolbarItemGroup,
    UiTextDirective,
  ],
  templateUrl: './toolbar.page.html',
  styleUrl: './toolbar.page.css',
})
export class ToolbarPage {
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

  /** The item group's view menu: the reading, and whether its menu is open. */
  protected readonly view = signal('day');
  protected readonly viewMenuOpen = signal(false);
  protected readonly views: readonly UiChoiceOption[] = [
    { id: 'day', label: 'Day', icon: 'calendar.viewDay' },
    { id: 'week', label: 'Week', icon: 'calendar.viewWeek' },
    { id: 'list', label: 'List', icon: 'calendar.viewAgenda' },
  ];
}
