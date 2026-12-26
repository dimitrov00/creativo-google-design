import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAmbientVideo } from '@creativo/ui/content';
import {
  UiSpacer,
  UiStack,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';
import {
  UiOverlayDirective,
  UiPaddingDirective,
  UiRadiusDirective,
  UiBackdropDirective,
} from '@creativo/ui/foundations';

import {
  ScAnatomy,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/**
 * The film and its poster are the product's own (`apps/web/public/hero.mp4`
 * and `work/landing-poster.jpg`), served by this site at the same paths the
 * landing asks for them at.
 */
@Component({
  selector: 'cr-ambient-video-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiBackdropDirective,
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiAmbientVideo,
    UiButton,
    UiOverlayDirective,
    UiPaddingDirective,
    UiRadiusDirective,
    UiSectionHeader,
    UiSpacer,
    UiStack,
  ],
  templateUrl: './ambient-video.page.html',
  styleUrl: './ambient-video.page.css',
})
export class AmbientVideoPage {
  /**
   * The element's two layers, found on the live element by selector. They
   * cover the same box, so each is met at its own end of it. With reduced
   * motion the element renders no film, and the second number is not drawn.
   */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-ambient-video__poster',
      label: 'Poster',
      note: 'The still that shows first. It is all there is with reduced motion, with data saving on, or when autoplay is refused.',
      at: 0.25,
    },
    {
      target: '.ui-ambient-video__video',
      label: 'Film',
      note: 'Muted, looping and inline, over the poster. It fades in once its first frame can be drawn.',
      side: 'bottom',
      at: 0.75,
    },
  ];

  /** Usage: the owner's pause control binds this to `uiPaused`. */
  protected readonly paused = signal(false);
}
