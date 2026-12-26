import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
} from '@angular/core';
import {
  UiAmountField,
  UiSlider,
  type UiSliderMark,
} from '@creativo/ui/selection-and-input';

import { UiStack } from '@creativo/ui/layout-and-organization';
import { UiTextDirective } from '@creativo/ui/foundations';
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

@Component({
  selector: 'cr-slider-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScAnatomy,
    ScDemo,
    ScPage,
    ScPractice,
    ScSection,
    UiAmountField,
    UiSlider,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './slider.page.html',
  styleUrl: './slider.page.css',
})
export class SliderPage {
  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-slider__thumb',
      label: 'Thumb',
      note: 'What is dragged; the native range input sits underneath.',
    },
    {
      target: '.ui-slider__ticks--lit',
      label: 'Lit ticks',
      note: 'The ruler up to the value, in the tint.',
      at: 0.12,
    },
    {
      target: '.ui-slider__ticks',
      label: 'Ruler',
      note: 'A tick every uiTickEvery, a taller one every uiMajorEvery.',
      side: 'bottom',
      at: 0.72,
    },
    {
      target: '.ui-slider__marks',
      label: 'Marks',
      note: 'Worded stops under the ruler.',
      side: 'bottom',
      at: 0.25,
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [];

  protected readonly percent = signal(15);
  protected readonly bill = 2800;
  protected readonly percentMarks: readonly UiSliderMark[] = [
    0, 25, 50, 75, 100,
  ].map((value) => ({ value, label: `${value}%` }));
  protected readonly off = computed(() =>
    ((this.bill * this.percent()) / 100 / 100).toFixed(2).replace('.', ','),
  );
  protected readonly plain = signal(40);

  /** The sum's ruler, in cents: the ends named, one word too close to keep. */
  protected readonly sum = signal(1450);
  protected readonly sumMarks: readonly UiSliderMark[] = [0, 100, 2800].map(
    (value) => ({ value, label: this.euros(value) }),
  );

  protected euros(cents: number): string {
    return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
  }
}
