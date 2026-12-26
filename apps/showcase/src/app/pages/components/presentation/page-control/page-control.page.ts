import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiPageControl, UiScrollRow } from '@creativo/ui/presentation';
import { UiStack, UiCard } from '@creativo/ui/layout-and-organization';
import { UiTextDirective } from '@creativo/ui/foundations';

import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** One page of the sample carousel: a period and its takings. */
interface PeriodPage {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
}

/** One figure of the counts row. */
interface CountSample {
  readonly caption: string;
  readonly count: number;
  readonly index: number;
}

@Component({
  selector: 'cr-page-control-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiCard,
    UiPageControl,
    UiScrollRow,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './page-control.page.html',
  styleUrl: './page-control.page.css',
})
export class PageControlPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-page-control__dot[data-edge]',
      label: 'Edge dot',
      note: 'Smaller: more pages lie beyond this end of the window.',
    },
    {
      target: '.ui-page-control__dot[data-current]',
      label: 'Current page',
      note: 'Solid, in the host’s ink.',
    },
    {
      target: '.ui-page-control__dot:not([data-current]):not([data-edge])',
      label: 'Other page',
      note: 'A faint film of the same ink.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-page-control__dot[data-current]', axis: 'inline' },
  ];

  /** Usage: four periods, one card each. */
  protected readonly pages: readonly PeriodPage[] = [
    { id: 'day', title: 'Day', detail: 'Takings · €240' },
    { id: 'week', title: 'Week', detail: 'Takings · €1,760' },
    { id: 'month', title: 'Month', detail: 'Takings · €6,200' },
    { id: 'year', title: 'Year', detail: 'Takings · €74,400' },
  ];

  /** The page on screen, followed from the strip's scroll. */
  protected readonly index = signal(0);

  /** A long run: the page of twelve the two buttons step. */
  protected readonly month = signal(5);

  /** What a count and an index draw. */
  protected readonly counts: readonly CountSample[] = [
    { caption: 'One page', count: 1, index: 0 },
    { caption: 'Two pages', count: 2, index: 0 },
    { caption: 'Seven pages', count: 7, index: 3 },
    { caption: 'Twelve, at the start', count: 12, index: 0 },
    { caption: 'Twelve, in the middle', count: 12, index: 6 },
    { caption: 'Twelve, at the end', count: 12, index: 11 },
  ];

  /**
   * The page the strip stands on: how far it has scrolled, as a share of
   * the whole travel, over the steps between the first page and the last.
   */
  protected follow(event: Event): void {
    const strip = event.currentTarget;
    if (!(strip instanceof HTMLElement)) return;
    const travel = strip.scrollWidth - strip.clientWidth;
    if (travel <= 0) return;
    const last = this.pages.length - 1;
    this.index.set(Math.round((strip.scrollLeft / travel) * last));
  }
}
