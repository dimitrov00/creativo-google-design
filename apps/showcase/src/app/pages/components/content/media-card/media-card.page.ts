import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiBadge } from '@creativo/ui/status';
import { UiMediaCard } from '@creativo/ui/content';
import {
  UiIcon,
  UiFrameDirective,
  UiRadiusDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiGrid, UiStack } from '@creativo/ui/layout-and-organization';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import {
  ScAnatomy,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-media-card-page',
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
    UiBadge,
    UiFrameDirective,
    UiGrid,
    UiIcon,
    UiInteractiveDirective,
    UiMediaCard,
    UiRadiusDirective,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './media-card.page.html',
  styleUrl: './media-card.page.css',
})
export class MediaCardPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-media-card > .ui-badge',
      label: 'Corner accessory',
      note: 'Projected into a top corner slot. The card places it.',
    },
    {
      target: '.ui-media-card__media',
      label: 'Picture',
      note: 'ui-async-image at the card’s ratio, under an inset hairline. Its placeholder stays until the picture arrives.',
      at: 0.72,
    },
    {
      target: '.ui-media-card__caption',
      label: 'Caption',
      note: 'Projected lines in the on-media ink, anchored to the bottom edge.',
      side: 'bottom',
      at: 0.3,
    },
    {
      target: '[data-overlay="scrim-media"]',
      label: 'Scrim',
      note: 'The legibility grade under the caption. uiScrim turns it off.',
      side: 'bottom',
      at: 0.85,
    },
  ];

  /**
   * The covers, as the product serves its sample pictures: the files of
   * `apps/web/public/work`, which this site's build copies to `/work`.
   */
  protected readonly covers = {
    fade: '/work/fade-styling.jpg',
    bundle: '/work/beard-shave.jpg',
    cut: '/work/modern-cut.jpg',
  } as const;

  /** `uiRatio` takes any CSS aspect-ratio; these three are the product's. */
  protected readonly ratios = ['4 / 5', '3 / 4', '1 / 1'] as const;

  /** The photo tile: how many times its button was pressed. */
  protected readonly opened = signal(0);
}
