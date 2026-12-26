import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiBadge } from '@creativo/ui/status';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAsyncImage } from '@creativo/ui/content';
import { UiDetailSheet, UiDetailSheetActions } from '@creativo/ui/presentation';
import { UiIcon, UiTextDirective } from '@creativo/ui/foundations';
import {
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** One service as the last sample's sheet reads it. */
interface SampleService {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly duration: string;
  readonly price: string;
  /** The services a bundle is made of; none for a single service. */
  readonly includes: readonly SampleService[];
}

const CLASSIC_CUT: SampleService = {
  id: 'classic-cut',
  name: 'Classic cut',
  description:
    'A precise clipper-and-scissor cut shaped to your head, finished with a wash and styling.',
  duration: '45 min',
  price: 'from €15.00',
  includes: [],
};

const BEARD_SHAPING: SampleService = {
  id: 'beard-shaping',
  name: 'Beard shaping',
  description:
    'Beard contouring and shaping with a hot towel and skincare underneath.',
  duration: '30 min',
  price: 'from €10.00',
  includes: [],
};

const FULL_CARE: SampleService = {
  id: 'full-care',
  name: 'Full care',
  description:
    'A cut and a beard shape in one sitting — the whole look, finished at once.',
  duration: '1 h 10 min',
  price: 'from €23.00',
  includes: [CLASSIC_CUT, BEARD_SHAPING],
};

@Component({
  selector: 'cr-detail-sheet-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiAsyncImage,
    UiBadge,
    UiButton,
    UiDetailSheet,
    UiDetailSheetActions,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './detail-sheet.page.html',
  styleUrl: './detail-sheet.page.css',
})
export class DetailSheetPage {
  /** The keys of the modal sheet this one is built on. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab', 'Shift Tab'],
      does: 'Move through the sheet’s controls and wrap at the ends. Focus stays inside the sheet.',
    },
    {
      keys: ['Esc'],
      does: 'Begin the exit. uiClosed fires when it has finished.',
    },
  ];

  /** Usage: the sheet is mounted while this is true. */
  protected readonly usageOpen = signal(false);
  /** What the usage sheet last reported, read out under its button. */
  protected readonly last = signal('none yet');

  /** Every slot: the bundle's sheet, and its cover. */
  protected readonly slotsOpen = signal(false);
  protected readonly cover =
    'https://images.unsplash.com/photo-1560066984-138dadb4c035?w=640&h=480&fit=crop';

  /** A new subject: the service the one sheet is about, or none. */
  protected readonly bundle = FULL_CARE;
  protected readonly subject = signal<SampleService | null>(null);
}
