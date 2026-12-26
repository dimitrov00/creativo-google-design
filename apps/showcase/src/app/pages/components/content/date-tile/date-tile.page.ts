import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  type UiDateTileControlSize,
  type UiDateTileTone,
  UiDateTile,
} from '@creativo/ui/content';
import {
  UiCard,
  UiListGroup,
  UiListRow,
  UiFlow,
  UiStack,
} from '@creativo/ui/layout-and-organization';

import { UiTextDirective } from '@creativo/ui/foundations';
import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

interface VisitSample {
  readonly caption: string;
  readonly day: number;
  readonly tone: UiDateTileTone;
  readonly title: string;
  readonly facts: string;
}

@Component({
  selector: 'cr-date-tile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    ScFigure,
    ScFigures,
    UiCard,
    UiDateTile,
    UiFlow,
    UiListGroup,
    UiListRow,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './date-tile.page.html',
  styleUrl: './date-tile.page.css',
})
export class DateTilePage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-date-tile__caption',
      label: 'Caption',
      note: 'The month, or a weekday.',
    },
    { target: '.ui-date-tile__day', label: 'Day', side: 'bottom' },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: 'ui-date-tile', axis: 'block' },
  ];

  protected readonly tones: readonly {
    readonly tone: UiDateTileTone;
    readonly note: string;
  }[] = [
    { tone: 'upcoming', note: 'still ahead: the accent wash, the day in ink' },
    { tone: 'past', note: 'a memory: the control fill, the day in ink' },
    { tone: 'hollow', note: 'did not happen: a hairline ring' },
  ];

  protected readonly sizes: readonly UiDateTileControlSize[] = [
    'regular',
    'large',
  ];

  /** A year section of the staff history: the tile says the month. */
  protected readonly visits: readonly VisitSample[] = [
    {
      caption: 'окт.',
      day: 2,
      tone: 'upcoming',
      title: 'Фейд',
      facts: 'пт, 10:00 · Иван',
    },
    {
      caption: 'септ.',
      day: 4,
      tone: 'past',
      title: 'Фейд',
      facts: 'Иван · Център',
    },
    {
      caption: 'авг.',
      day: 12,
      tone: 'hollow',
      title: 'Брада',
      facts: 'Не дойде',
    },
  ];
}
