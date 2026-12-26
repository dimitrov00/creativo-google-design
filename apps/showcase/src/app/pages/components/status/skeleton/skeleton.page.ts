import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { type UiSkeletonAnimation, UiSkeleton } from '@creativo/ui/status';

import { UiStack } from '@creativo/ui/layout-and-organization';
import { type UiRadiusScale, UiFrameDirective } from '@creativo/ui/foundations';

import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

interface SkeletonShapeSample {
  /** What the placeholder stands in for, as a caption says it. */
  readonly name: string;
  readonly width: string;
  readonly height: string;
  readonly radius: UiRadiusScale;
}

@Component({
  selector: 'cr-skeleton-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    TitleCasePipe,
    UiFrameDirective,
    UiSkeleton,
    UiStack,
  ],
  templateUrl: './skeleton.page.html',
  styleUrl: './skeleton.page.css',
})
export class SkeletonPage {
  protected readonly radii: UiRadiusScale[] = [
    'subtle',
    'regular',
    'prominent',
    'hero',
    'capsule',
  ];

  protected readonly animations: UiSkeletonAnimation[] = [
    'shimmer',
    'pulse',
    'none',
  ];

  /** Placeholder geometry for common content roles — sized via uiFrame. */
  protected readonly shapes: SkeletonShapeSample[] = [
    { name: 'Text line', width: '240px', height: '16px', radius: 'subtle' },
    { name: 'Avatar', width: '56px', height: '56px', radius: 'capsule' },
    { name: 'Thumbnail', width: '120px', height: '80px', radius: 'regular' },
    { name: 'Card', width: '220px', height: '120px', radius: 'prominent' },
  ];

  /** The attributes that produce one placeholder shape. */
  protected codeOf(shape: SkeletonShapeSample): string {
    const frame = `uiFrameWidth="${shape.width}" uiFrameHeight="${shape.height}"`;
    return `${frame} uiRadius="${shape.radius}"`;
  }
}
