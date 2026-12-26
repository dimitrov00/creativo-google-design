import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import { type UiIconName, UiTextDirective } from '@creativo/ui/foundations';
import {
  UiQuickAction,
  UiQuickActions,
  UiButton,
} from '@creativo/ui/menus-and-actions';
import { UiBadge } from '@creativo/ui/status';
import { UiStack } from '@creativo/ui/layout-and-organization';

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

/** One verb of a demo run. A verb with an `href` hands off; one without acts. */
interface Verb {
  readonly id: string;
  readonly icon: UiIconName;
  readonly label: string;
  /** The accessible name: it begins with the word under the disc. */
  readonly name: string;
  readonly href?: string;
  /** THE promoted verb of its run. */
  readonly promoted?: boolean;
}

const PHONE = '+359881234567';

@Component({
  selector: 'cr-quick-actions-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiBadge,
    UiButton,
    UiQuickAction,
    UiQuickActions,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './quick-actions.page.html',
  styleUrl: './quick-actions.page.css',
})
export class QuickActionsPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-quick-action__disc',
      label: 'Disc',
      note: 'The tap target.',
    },
    {
      target: '.ui-quick-action:nth-child(2) .ui-quick-action__glyph',
      label: 'Glyph',
      note: 'From uiIcon.',
    },
    {
      target: '.ui-quick-action:nth-child(3) .ui-quick-action__label',
      label: 'Label',
      note: 'The projected words.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-quick-action__disc', axis: 'block' },
  ];

  /** The staff client card's run: how to reach a person, and «Повтори». */
  protected readonly contactVerbs: readonly Verb[] = [
    {
      id: 'call',
      icon: 'contact.phone',
      label: 'Обади се',
      name: 'Обади се на Георги Петров, +359 88 123 4567',
      href: `tel:${PHONE}`,
    },
    {
      id: 'sms',
      icon: 'contact.sms',
      label: 'SMS',
      name: 'SMS до Георги Петров',
      href: `sms:${PHONE}`,
    },
    {
      id: 'viber',
      icon: 'contact.viber',
      label: 'Viber',
      name: 'Viber до Георги Петров',
      href: 'viber://chat?number=%2B359881234567',
    },
    {
      id: 'same',
      icon: 'visit.repeat',
      label: 'Повтори',
      name: 'Повтори посещението от 5 септември: фейд, оформяне на брада',
      promoted: true,
    },
  ];

  /** The wallet's run: what a client can do with what they hold. */
  protected readonly walletVerbs: readonly Verb[] = [
    {
      id: 'use',
      icon: 'promo.coupon',
      label: 'Използвай',
      name: 'Използвай награда',
      promoted: true,
    },
    {
      id: 'code',
      icon: 'loyalty.enterCode',
      label: 'Код',
      name: 'Код за отстъпка',
    },
    {
      id: 'catalog',
      icon: 'loyalty.reward',
      label: 'Награди',
      name: 'Награди за точки',
    },
    {
      id: 'history',
      icon: 'loyalty.ledger',
      label: 'История',
      name: 'История на точките',
    },
  ];

  /** A run whose first word is too long for a 330 pt phone's column. */
  protected readonly visitVerbs: readonly Verb[] = [
    {
      id: 'calendar',
      icon: 'visit.calendar',
      label: 'Добави в календара',
      name: 'Добави в календара часа на 12 октомври',
    },
    {
      id: 'move',
      icon: 'visit.reschedule',
      label: 'Премести',
      name: 'Премести часа',
    },
    {
      id: 'directions',
      icon: 'location.directions',
      label: 'Упътвания',
      name: 'Упътвания до салона',
    },
    {
      id: 'shop',
      icon: 'location.call',
      label: 'Обади се',
      name: 'Обади се на салона',
    },
  ];

  /** A client with no Viber: the verb is absent, never dimmed. */
  protected readonly hasViber = signal(false);
  protected readonly presentVerbs = computed(() =>
    this.contactVerbs.filter((verb) => verb.id !== 'viber' || this.hasViber()),
  );

  /** Ready tickets behind «Използвай»: more than one puts a count on the disc. */
  protected readonly tickets = signal(2);

  /** What the last verb did: a disc acts at once, it is never busy. */
  protected readonly lastAct = signal<string | null>(null);

  protected act(label: string, event: Event): void {
    // A demo page hands nothing off: the link is drawn, the dial is not.
    event.preventDefault();
    this.lastAct.set(label);
  }
}
