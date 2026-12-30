import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { UiStack } from '@creativo/ui/layout-and-organization';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiCheckList,
  type UiCheckOption,
} from '@creativo/ui/selection-and-input';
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

/** How many shops the samples offer. */
const SHOP_COUNT = 3;

@Component({
  selector: 'cr-check-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiCheckList,
    UiForegroundStyleDirective,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './check-list.page.html',
  styleUrl: './check-list.page.css',
})
export class CheckListPage {
  protected readonly assigned = signal<readonly string[]>(['center']);
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-check-list__head .ui-check-list__mark',
      label: 'Head mark',
      note: 'A check when everything is chosen, a dash when some is, an empty ring when none is.',
    },
    {
      target: '.ui-check-list__head .ui-check-list__label',
      label: 'Head label',
      note: 'uiAllLabel: the row that stands for every option.',
      at: 0.3,
    },
    {
      target: '.ui-check-list__head .ui-check-list__detail',
      label: 'Summary',
      note: 'uiSummary: a quiet fact on the trailing edge.',
    },
    {
      target: '.ui-check-list__item:last-child .ui-check-list__mark',
      label: 'Mark',
      note: 'A ring at rest; chosen, an accent disc with a check.',
      side: 'bottom',
    },
    {
      target: '.ui-check-list__item:last-child .ui-check-list__label',
      label: 'Option',
      note: 'One checkbox row per option, hung from the head by the trace.',
      side: 'bottom',
      at: 0.3,
    },
    {
      target: '.ui-check-list__surface',
      label: 'Surface',
      note: 'One card. Nothing divides the rows.',
      side: 'bottom',
      at: 0.85,
    },
  ];

  /** The role's shops, as the anatomy and the state samples offer them. */
  protected readonly shops: readonly UiCheckOption[] = [
    { id: 'center', label: 'Center' },
    { id: 'mladost', label: 'Mladost' },
    { id: 'old-town', label: 'Old Town' },
  ];

  /** Usage: the chosen ids, held by the page. */
  protected readonly picked = signal<readonly string[]>(['center']);

  /** The summary sample: «2 of 3» while only some shops are chosen. */
  protected readonly people = signal<readonly string[]>([]);
  protected readonly staffed = signal<readonly string[]>(['center', 'mladost']);
  protected readonly staffedSummary = computed((): string | null => {
    const count = this.staffed().length;
    return count === 0 || count === SHOP_COUNT
      ? null
      : `${count} of ${SHOP_COUNT}`;
  });

  /** The invalid sample: nothing chosen where something must be. */
  protected readonly required = signal<readonly string[]>([]);

  /** Each row is a native button: the keys are a button's. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab'],
      does: 'Move to the next row. The head row comes first.',
    },
    {
      keys: ['Space', 'Return'],
      does: 'Check or clear the focused row. On the head row, choose everything, or clear everything when everything is chosen.',
    },
  ];
}
