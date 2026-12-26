import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type UiStreakPeriod, UiStreakTrack } from '@creativo/ui/loyalty';
import { UiCard, UiGrid, UiStack } from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';

import { UiTextDirective } from '@creativo/ui/foundations';
import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

const MONTHS = ['май', 'юни', 'юли', 'авг', 'сеп'] as const;

/** Five kept months and the open one, due by a date — never a countdown. */
const KEPT_RUN: readonly UiStreakPeriod[] = [
  ...MONTHS.map((month) => ({
    id: month,
    mark: 'kept' as const,
    caption: month,
    description: `${month} · дойде`,
  })),
  {
    id: 'окт',
    mark: 'current',
    caption: 'до 26.10',
    description: 'октомври · следващото посещение до 26 октомври',
  },
];

@Component({
  selector: 'cr-streak-track-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiCard,
    UiGrid,
    UiStack,
    UiStreakTrack,
    UiTextDirective,
  ],
  templateUrl: './streak-track.page.html',
  styleUrl: './streak-track.page.css',
})
export class StreakTrackPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-streak-track__figure ui-metric',
      label: 'Count',
      note: 'The run so far, as a metric.',
      at: 0.3,
    },
    {
      target: '.ui-streak-track__period:nth-child(3) .ui-streak-track__mark',
      label: 'Period mark',
      note: 'Kept, missed, protected or still open.',
    },
    {
      target: '.ui-streak-track__period:last-child .ui-streak-track__caption',
      label: 'Caption',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  protected readonly keptRun = KEPT_RUN;

  /** Every kind of period on one track. */
  protected readonly everyKind: readonly UiStreakPeriod[] = [
    { id: 'apr', mark: 'kept', caption: 'апр', description: 'април · дойде' },
    {
      id: 'may',
      mark: 'protected',
      caption: 'май',
      description: 'май · защита: салонът беше затворен',
    },
    { id: 'jun', mark: 'kept', caption: 'юни', description: 'юни · дойде' },
    {
      id: 'jul',
      mark: 'missed',
      caption: 'юли',
      description: 'юли · пропуснат',
    },
    {
      id: 'aug',
      mark: 'repaired',
      caption: 'авг',
      description: 'август · поправен',
    },
    {
      id: 'sep',
      mark: 'kept',
      caption: 'сеп',
      description: 'септември · дойде',
    },
    {
      id: 'oct',
      mark: 'current',
      caption: 'до 12.10',
      description: 'октомври · следващото посещение до 12 октомври',
    },
  ];

  /** The glance tile's button form was tapped. */
  protected readonly tileOpened = signal(false);

  /** The live demo: the open period is kept, and a new one opens. */
  protected readonly liveRun = signal<readonly UiStreakPeriod[]>(KEPT_RUN);
  protected readonly liveCount = signal(24);

  protected keepPeriod(): void {
    const periods = this.liveRun();
    const open = periods[periods.length - 1];
    if (!open) return;
    const next = `p${periods.length + this.liveCount()}`;
    this.liveRun.set([
      ...periods.slice(1, -1),
      {
        ...open,
        mark: 'kept',
        caption: open.id,
        description: `${open.id} · дойде`,
      },
      {
        id: next,
        mark: 'current',
        caption: 'до 23.11',
        description: 'следващото посещение до 23 ноември',
      },
    ]);
    this.liveCount.update((count) => count + 1);
  }

  protected reset(): void {
    this.liveRun.set(KEPT_RUN);
    this.liveCount.set(24);
  }
}
