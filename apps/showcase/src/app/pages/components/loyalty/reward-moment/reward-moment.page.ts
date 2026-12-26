import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  type WritableSignal,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiMultilineTextAlignmentDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiStack } from '@creativo/ui/layout-and-organization';

import { UiConfetti } from '@creativo/ui/patterns';
import { UiRewardMoment } from '@creativo/ui/loyalty';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** How much of a sample must be on screen before its moment plays. */
const IN_VIEW = 0.5;

/** A sample's stage, and the flag that mounts what plays on it. */
type Stage = readonly [
  ElementRef<HTMLElement> | undefined,
  WritableSignal<boolean>,
];

@Component({
  selector: 'cr-reward-moment-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScDemo,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiButton,
    UiConfetti,
    UiForegroundStyleDirective,
    UiIcon,
    UiMultilineTextAlignmentDirective,
    UiRewardMoment,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './reward-moment.page.html',
  styleUrl: './reward-moment.page.css',
})
export class RewardMomentPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-progress-disc__face',
      label: 'Disc',
      note: 'ui-progress-disc in its complete phase at the large size: filled in the accent.',
      at: 0.2,
    },
    {
      target: '.ui-progress-disc__check',
      label: 'Check',
      note: 'A stroke that draws itself.',
    },
    {
      target: '.ui-confetti',
      label: 'Confetti',
      note: 'One burst from the disc’s centre, flying out from behind it.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-progress-disc', axis: 'block' },
  ];

  /**
   * Whether each sample's marks are mounted. A moment plays once, on mount,
   * so a sample waits until it is on screen and its button mounts it again.
   */
  protected readonly usage = signal(false);
  protected readonly variants = signal(false);
  protected readonly alone = signal(false);

  private readonly usageStage =
    viewChild<ElementRef<HTMLElement>>('usageStage');
  private readonly variantsStage =
    viewChild<ElementRef<HTMLElement>>('variantsStage');
  private readonly aloneStage =
    viewChild<ElementRef<HTMLElement>>('aloneStage');

  /**
   * What a reader copies. The samples' own markup carries this page's
   * staging (the wait for the screen, the replay), which is not part of
   * using either element.
   */
  protected readonly usageCode = [
    '<ui-reward-moment />',
    '<h1 uiText uiFont="largeTitle">You\'re booked!</h1>',
    '<p uiText uiFont="body" uiForegroundStyle="secondary">',
    "  Your chair is saved. We'll remind you before it's time.",
    '</p>',
  ].join('\n');
  protected readonly variantsCode = [
    '<ui-reward-moment />',
    '<ui-reward-moment uiConfettiCount="40" />',
    '<ui-reward-moment uiConfettiDelay="0" />',
  ].join('\n');
  protected readonly aloneCode = [
    '<!-- The wrapper is position: relative. -->',
    '<span class="reward-badge">',
    '  <ui-icon uiName="checklist.done" uiImageScale="large" />',
    '  <ui-confetti [uiDelay]="260" />',
    '</span>',
  ].join('\n');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      // Where nothing can say a sample is on screen, its button plays it.
      if (typeof IntersectionObserver !== 'function') return;
      const stages: readonly Stage[] = [
        [this.usageStage(), this.usage],
        [this.variantsStage(), this.variants],
        [this.aloneStage(), this.alone],
      ];
      const waiting = new Map<Element, WritableSignal<boolean>>();
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            waiting.get(entry.target)?.set(true);
            observer.unobserve(entry.target);
          }
        },
        { threshold: IN_VIEW },
      );
      for (const [stage, mounted] of stages) {
        if (stage === undefined) continue;
        waiting.set(stage.nativeElement, mounted);
        observer.observe(stage.nativeElement);
      }
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** Takes a sample's marks out and mounts them again: the one way to replay. */
  protected replay(mounted: WritableSignal<boolean>): void {
    mounted.set(false);
    setTimeout(() => mounted.set(true));
  }
}
