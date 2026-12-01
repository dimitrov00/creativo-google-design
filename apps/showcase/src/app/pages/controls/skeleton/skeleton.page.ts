import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { UiSkeletonAnimation } from '@creativo/ui/controls';
import { UiSkeleton } from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import type { UiRadiusScale } from '@creativo/ui/modifiers';
import { UiFrameDirective } from '@creativo/ui/modifiers';
import { ScDemo } from '@showcase/shared/demo';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';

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
