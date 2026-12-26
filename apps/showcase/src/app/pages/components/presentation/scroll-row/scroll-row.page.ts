import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiBadge } from '@creativo/ui/status';
import { UiMediaCard } from '@creativo/ui/content';
import { UiScrollRow, type UiScrollRowSnap } from '@creativo/ui/presentation';
import { UiStack, UiCard } from '@creativo/ui/layout-and-organization';

import { UiFrameDirective, UiTextDirective } from '@creativo/ui/foundations';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

interface StripCard {
  readonly title: string;
  readonly detail: string;
}

/** A photo-rail tile: the short date it wears, the name it is read by, the photo. */
interface RailPhoto {
  readonly date: string;
  readonly label: string;
  readonly src: string;
}

@Component({
  selector: 'cr-scroll-row-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiBadge,
    UiCard,
    UiFrameDirective,
    UiInteractiveDirective,
    UiMediaCard,
    UiScrollRow,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './scroll-row.page.html',
  styleUrl: './scroll-row.page.css',
})
export class ScrollRowPage {
  protected readonly snaps: UiScrollRowSnap[] = ['start', 'center', 'none'];
  protected readonly cards: StripCard[] = [
    { title: 'Balayage', detail: '2h 30m' },
    { title: 'Signature cut', detail: '1h' },
    { title: 'Color refresh', detail: '1h 45m' },
    { title: 'Keratin', detail: '3h' },
    { title: 'Blowout', detail: '45m' },
    { title: 'Highlights', detail: '2h' },
    { title: 'Treatment', detail: '30m' },
    { title: 'Updo', detail: '1h 15m' },
  ];
  /** Six tiles, the rail's cap: three and a half show, the rest scroll. */
  protected readonly photos: readonly RailPhoto[] = [
    {
      date: '12.08',
      label: '12.08, снимка от 12 август',
      src: '/work/fade-styling.jpg',
    },
    {
      date: '15.07',
      label: '15.07, снимка от 15 юли',
      src: '/work/modern-cut.jpg',
    },
    {
      date: '20.06',
      label: '20.06, снимка от 20 юни',
      src: '/work/beard-shave.jpg',
    },
    {
      date: '3.06',
      label: '3.06, снимка от 3 юни',
      src: '/work/scissors-trim.jpg',
    },
    {
      date: '8.05',
      label: '8.05, снимка от 8 май',
      src: '/work/classic-clippers.jpg',
    },
    {
      date: '10.04',
      label: '10.04, снимка от 10 април',
      src: '/work/finishing-touch.jpg',
    },
  ];
}
