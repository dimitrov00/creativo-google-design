import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiBadge } from '@creativo/ui/status';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiLogo } from '@creativo/ui/foundations';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { UiPassBadge, UiPassCard } from '@creativo/ui/loyalty';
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

/** One pass of the states demo: what the card prints, and how it is named. */
interface PassSample {
  readonly id: string;
  /** What the sample shows, for the page's reader. */
  readonly caption: string;
  readonly figure: string;
  readonly unit: string;
  readonly holder: string | null;
  readonly tier: string | null;
  readonly since: string | null;
  readonly state: string | null;
  /** The ONE accessible name. */
  readonly name: string;
}

@Component({
  selector: 'cr-pass-card-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiPassBadge,
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiBadge,
    UiButton,
    UiLogo,
    UiPassCard,
    UiStack,
  ],
  templateUrl: './pass-card.page.html',
  styleUrl: './pass-card.page.css',
})
export class PassCardPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-pass-card__mark',
      label: 'Mark',
      note: 'The uiPassMark slot.',
      at: 0.1,
    },
    { target: '.ui-pass-card__figure', label: 'Figure', at: 0.7 },
    { target: '.ui-pass-card__unit', label: 'Unit', at: 0.8 },
    {
      target: '.ui-pass-card__badge',
      label: 'Badge',
      note: 'The uiPassBadge slot.',
    },
    {
      target: '.ui-pass-card__holder',
      label: 'Holder',
      side: 'bottom',
      at: 0.1,
    },
    {
      target: '.ui-pass-card__detail-line',
      label: 'Detail',
      side: 'bottom',
      at: 0.35,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  /** A paused client: the field desaturates, the state line says so. */
  protected readonly frozen = signal(true);

  /** What a flag takes off the card, and what a new client has not got yet. */
  protected readonly quieter: readonly PassSample[] = [
    {
      id: 'no-tiers',
      caption: 'loyalty.tiers off: no plate',
      figure: '371',
      unit: 'точки',
      holder: 'Георги Петров',
      tier: null,
      since: 'Клиент от март 2025 г.',
      state: null,
      name: 'Карта за лоялност: Георги Петров, 371 точки за размяна, клиент от март 2025 г.',
    },
    {
      id: 'no-points',
      caption: 'loyalty.points off: the tier’s count is the figure',
      figure: '13',
      unit: 'посещения',
      holder: 'Георги Петров',
      tier: 'Злато',
      since: 'Клиент от март 2025 г.',
      state: null,
      name: 'Карта за лоялност: Георги Петров, Злато, 13 посещения, клиент от март 2025 г.',
    },
    {
      id: 'new',
      caption: 'before the first worked visit: no quiet line',
      figure: '0',
      unit: 'точки',
      holder: 'Мартин Илиев',
      tier: 'Бронз',
      since: null,
      state: null,
      name: 'Карта за лоялност: Мартин Илиев, Бронз, 0 точки за размяна',
    },
  ];
}
