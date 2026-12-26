import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type UiIconName, UiTextDirective } from '@creativo/ui/foundations';
import { type UiNoticeTone, UiNotice } from '@creativo/ui/presentation';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiStack } from '@creativo/ui/layout-and-organization';

import { ScDemo } from '@creativo/showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScDoDont } from '@creativo/showcase/shared/do-dont';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';
import {
  ScGivesProbe,
  ScGivesTable,
} from '@creativo/showcase/shared/gives-table';

interface ToneSample {
  readonly tone: UiNoticeTone;
  readonly icon: UiIconName;
  readonly title: string;
  readonly facts: readonly string[];
  readonly use: string;
}

@Component({
  selector: 'cr-notice-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScGivesProbe,
    ScGivesTable,
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScDoDont,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiNotice,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './notice.page.html',
  styleUrl: './notice.page.css',
})
export class NoticePage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-notice__glyph',
      label: 'Glyph',
      note: 'A bare glyph in the tone’s colour.',
    },
    { target: '[uiNoticeTitle]', label: 'Title', at: 0.4 },
    {
      target: '.ui-notice__facts',
      label: 'Body',
      note: 'The projected lines.',
      side: 'bottom',
      at: 0.4,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  /** Every tone, each with the fact it exists for. */
  protected readonly tones: readonly ToneSample[] = [
    {
      tone: 'neutral',
      icon: 'calendar.watching',
      title: '3 неявявания за 60 дни · Спри онлайн записването?',
      facts: ['Предложение — нищо не е спряно още.'],
      use: 'a suggestion: nothing has happened yet',
    },
    {
      tone: 'accent',
      icon: 'visit.pending',
      title: 'Чака одобрение',
      facts: ['Корекция +50 т. · изпратена от Иван · 12.09'],
      use: 'something in progress',
    },
    {
      tone: 'warning',
      icon: 'loyalty.freeze',
      title: 'Онлайн записването е спряно',
      facts: ['до 12.10 · 3 неявявания за 60 дни', 'Спряно от Иван · 12.09'],
      use: 'a restriction in force',
    },
    {
      tone: 'destructive',
      icon: 'booking.blocked',
      title: 'Не можеш да коригираш собствения си профил',
      facts: ['Помоли друг управител.'],
      use: 'a refusal',
    },
  ];

  /** The module-failure demo: a retry that fails once, then loads. */
  protected readonly loyaltyLoaded = signal(false);
  protected readonly retries = signal(0);

  protected retry(): void {
    this.retries.update((count) => count + 1);
    if (this.retries() > 1) this.loyaltyLoaded.set(true);
  }

  protected resetRetry(): void {
    this.retries.set(0);
    this.loyaltyLoaded.set(false);
  }

  /** A notice that lands while the page is open, announced politely. */
  protected readonly liveStatus = signal(false);

  /** The dismissible demo: the invitation, and how often its ✕ spoke. */
  protected readonly invitationShown = signal(true);
  protected readonly dismissals = signal(0);

  /** The caller's answer to `uiDismiss`: it takes the notice out. */
  protected dismissInvitation(): void {
    this.dismissals.update((count) => count + 1);
    this.invitationShown.set(false);
  }
}
