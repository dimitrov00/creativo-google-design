import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiAsyncImage } from '@creativo/ui/content';
import {
  UiIcon,
  UiFrameDirective,
  UiRadiusDirective,
} from '@creativo/ui/foundations';
import { UiStack } from '@creativo/ui/layout-and-organization';

import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

@Component({
  selector: 'cr-async-image-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiAsyncImage,
    UiFrameDirective,
    UiIcon,
    UiRadiusDirective,
    UiStack,
  ],
  templateUrl: './async-image.page.html',
  styleUrl: './async-image.page.css',
})
export class AsyncImagePage {
  protected readonly loadedSrc =
    'https://images.unsplash.com/photo-1560066984-138dadb4c035?w=640&h=480&fit=crop';
  /** Guaranteed 404 — the error state keeps the placeholder up. */
  protected readonly brokenSrc = '/missing/salon-interior.jpg';
}
