import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  signal,
  viewChild,
} from '@angular/core';
import { UiBadge, UiButton } from '@creativo/ui/button';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiInteractiveDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiCouponCard, UiOccasionBand } from '@creativo/ui/patterns';
import { ScDemo } from '@showcase/shared/demo';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@showcase/shared/anatomy';
import { ScCaption } from '@showcase/shared/caption';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import { UiBackdropDirective } from '@creativo/ui/environment';

/**
 * THE TICKET AND THE BAND (client card, revision 3 §3.4). Every sample
 * stands on a stand-in for the sheet it lives on, a 390 pt phone wide, so
 * the ticket is seen at the width it is used at (the column is 356); the
 * narrow ones are the 330 pt phone's (296).
 */
@Component({
  selector: 'cr-coupon-card-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiBackdropDirective,
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiBadge,
    UiButton,
    UiCouponCard,
    UiIcon,
    UiInteractiveDirective,
    UiOccasionBand,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './coupon-card.page.html',
  styleUrl: './coupon-card.page.css',
})
export class CouponCardPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-coupon-card__glyph',
      label: 'Glyph',
      note: 'The offer’s glyph on an accent-wash disc.',
    },
    {
      target: '.ui-coupon-card__value',
      label: 'Value',
      note: 'The one orange figure.',
      at: 0.5,
    },
    { target: '.ui-coupon-card__title', label: 'Title', at: 0.3 },
    { target: '.ui-coupon-card__code', label: 'Code', at: 0.7 },
    {
      target: '.ui-coupon-card__detail',
      label: 'Detail',
      note: 'The conditions.',
      side: 'bottom',
      at: 0.3,
    },
    {
      target: '.ui-coupon-card__foot .ui-button',
      label: 'Action',
      note: 'A dressed span: the whole ticket is the control.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  /** What the last press did, said under the sample it belongs to. */
  protected readonly last = signal<string | null>(null);

  /** The gift on the draft bill: the moment's applied form. */
  protected readonly giftApplied = signal(false);

  /** The stamped ticket ‹ lands on: an article, focused by script. */
  private readonly landing = viewChild<ElementRef<HTMLElement>>('landing');

  protected act(what: string): void {
    this.last.set(what);
  }

  protected useGift(): void {
    this.giftApplied.set(true);
    this.last.set('Подаръкът е приложен');
  }

  protected removeGift(): void {
    this.giftApplied.set(false);
    this.last.set('Подаръкът е премахнат');
  }

  /** What ‹ does on the discount page: the focus goes to the ticket it came from. */
  protected land(): void {
    this.landing()?.nativeElement.focus({ preventScroll: true });
  }
}
