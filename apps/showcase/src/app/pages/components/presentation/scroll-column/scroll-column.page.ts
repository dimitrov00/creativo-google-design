import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  UiScrollColumn,
  type UiScrollColumnSnap,
} from '@creativo/ui/presentation';
import { UiStack, UiCard } from '@creativo/ui/layout-and-organization';

import { UiTextDirective } from '@creativo/ui/foundations';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

interface ListCard {
  readonly title: string;
  readonly detail: string;
}

@Component({
  selector: 'cr-scroll-column-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiCard,
    UiScrollColumn,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './scroll-column.page.html',
  styleUrl: './scroll-column.page.css',
})
export class ScrollColumnPage {
  protected readonly snaps: UiScrollColumnSnap[] = ['start', 'center', 'none'];
  protected readonly cards: ListCard[] = [
    { title: 'Balayage', detail: '2h 30m' },
    { title: 'Signature cut', detail: '1h' },
    { title: 'Color refresh', detail: '1h 45m' },
    { title: 'Keratin', detail: '3h' },
    { title: 'Blowout', detail: '45m' },
    { title: 'Highlights', detail: '2h' },
    { title: 'Treatment', detail: '30m' },
    { title: 'Updo', detail: '1h 15m' },
  ];
  protected readonly few: ListCard[] = this.cards.slice(0, 2);
}
