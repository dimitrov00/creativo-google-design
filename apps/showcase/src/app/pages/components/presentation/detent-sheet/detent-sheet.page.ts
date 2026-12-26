import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { UiButton, UiPageActionBar } from '@creativo/ui/menus-and-actions';
import { UiChip } from '@creativo/ui/selection-and-input';
import {
  UiIcon,
  type UiIconName,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiFlow,
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import {
  UI_DETENT_FRACTION,
  type UiDetent,
  UiDetentSheet,
} from '@creativo/ui/presentation';
import {
  ScAnatomy,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** A shop, as a chip behind the sheet and as a row in it. */
interface Place {
  readonly id: string;
  readonly name: string;
}

/** One row of the sheet's list: a shop, or the row that stands for any. */
interface PlaceRow extends Place {
  readonly detail: string | null;
  readonly icon: UiIconName;
}

/** A service with its length, for the list long enough to scroll. */
interface ServiceRow {
  readonly name: string;
  readonly duration: string;
}

const PLACES: readonly Place[] = [
  { id: 'center', name: 'Center' },
  { id: 'mladost', name: 'Mladost' },
  { id: 'old-town', name: 'Old Town' },
];

/** A share of the pane as a whole percentage. */
const PERCENT = 100;

@Component({
  selector: 'cr-detent-sheet-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiChip,
    UiDetentSheet,
    UiFlow,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiPageActionBar,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './detent-sheet.page.html',
  styleUrl: './detent-sheet.page.css',
})
export class DetentSheetPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-detent-sheet__handle',
      label: 'Handle',
      note: 'A real button across the top edge: the target is its whole box. A press steps up one detent.',
      at: 0.12,
    },
    {
      target: '.ui-detent-sheet__grip',
      label: 'Grip',
      note: 'The drag indicator: 36 by 5, 5 from the top edge, the same as the grabber of ui-sheet-header.',
    },
    {
      target: '.ui-detent-sheet__grabber > p',
      label: 'Header',
      note: 'Content marked uiHeader. It drags the sheet, as the handle does.',
      at: 0.3,
    },
    {
      target: '.ui-detent-sheet__content',
      label: 'Content',
      note: 'Everything else. It scrolls once the sheet is at its tallest detent.',
      at: 0.85,
    },
  ];

  /** The handle is a native button with its own arrow keys. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab'],
      does: 'Reach the handle. Focus is not trapped in the sheet.',
    },
    {
      keys: ['Space', 'Return'],
      does: 'Step up one detent. From the tallest one, go back to the lowest.',
    },
    { keys: ['↑'], does: 'Go to the next taller detent.' },
    { keys: ['↓'], does: 'Go to the next lower detent.' },
  ];

  /** The shops behind the sheet, and the same shops as its rows. */
  protected readonly places = PLACES;
  protected readonly rows: readonly PlaceRow[] = [
    {
      id: 'any',
      name: 'Any shop',
      detail: 'Wherever is soonest',
      icon: 'location.any',
    },
    ...PLACES.map((place): PlaceRow => ({
      ...place,
      detail: null,
      icon: 'location.pin',
    })),
  ];

  /** Usage: the sheet's height and the shop both sides pick. */
  protected readonly detent = signal<UiDetent>('medium');
  protected readonly shop = signal('any');
  /** How much of the pane the sheet covers, from the exported table. */
  protected readonly covered = computed(() =>
    Math.round(UI_DETENT_FRACTION[this.detent()] * PERCENT),
  );

  /** Detents: a sheet that only peeks or stands fully up. */
  protected readonly peek = signal<UiDetent>('small');

  /** A bar over the sheet: a list long enough to scroll at the top. */
  protected readonly docked = signal<UiDetent>('medium');
  protected readonly picked = signal<string | null>(null);
  protected readonly continued = signal(0);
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
}
