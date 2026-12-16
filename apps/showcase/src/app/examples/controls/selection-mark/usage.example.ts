import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiMediaCard, UiSelectionMark } from '@creativo/ui/controls';
import { ScFigure, ScFigures } from '@showcase/shared/figure';

@Component({
  selector: 'sc-ex-selection-mark-usage',
  imports: [ScFigure, ScFigures, UiMediaCard, UiSelectionMark],
  styleUrl: './selection-mark.examples.css',
  template: `
    <sc-figures>
      <sc-figure scCaption="At rest" scCode="ui-selection-mark">
        <ui-media-card
          class="sc-selection-mark-cover"
          uiSrc="/work/modern-cut.jpg"
          uiRatio="4 / 5"
          uiRadius="prominent"
          [uiScrim]="false"
        >
          <ui-selection-mark uiOverlayTrailing />
        </ui-media-card>
      </sc-figure>
      <sc-figure scCaption="Chosen" scCode="uiSelected">
        <ui-media-card
          class="sc-selection-mark-cover"
          uiSrc="/work/fade-styling.jpg"
          uiRatio="4 / 5"
          uiRadius="prominent"
          [uiScrim]="false"
        >
          <ui-selection-mark uiOverlayTrailing uiSelected />
        </ui-media-card>
      </sc-figure>
      <sc-figure
        scCaption="Cannot be chosen"
        scCode='uiUnavailable uiLabel="…"'
      >
        <ui-media-card
          class="sc-selection-mark-cover"
          uiSrc="/work/beard-shave.jpg"
          uiRatio="4 / 5"
          uiRadius="prominent"
          [uiScrim]="false"
        >
          <ui-selection-mark
            uiOverlayTrailing
            uiUnavailable
            uiLabel="Не се комбинира"
          />
        </ui-media-card>
      </sc-figure>
    </sc-figures>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectionMarkUsageExample {}
