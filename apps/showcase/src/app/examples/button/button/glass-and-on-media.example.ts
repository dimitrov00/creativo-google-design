import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  UiBackdropDirective,
  type UiControlSize,
} from '@creativo/ui/environment';
import { UiButton } from '@creativo/ui/button';
import { UiStack } from '@creativo/ui/layout';
import {
  UiMaterialDirective,
  UiPaddingDirective,
  UiRadiusDirective,
} from '@creativo/ui/modifiers';
import { ScFigure, ScFigures } from '@showcase/shared/figure';

@Component({
  selector: 'sc-ex-button-glass-and-on-media',
  imports: [
    UiBackdropDirective,
    ScFigure,
    ScFigures,
    UiButton,
    UiMaterialDirective,
    UiPaddingDirective,
    UiRadiusDirective,
    UiStack,
  ],
  template: `
    <sc-figures class="button__glass-figures">
      @for (size of sizes; track size) {
        <sc-figure
          scTone="media"
          [scCaption]="'Glass, ' + size"
          [scCode]="
            'uiButtonStyle=&quot;glass&quot; uiControlSize=&quot;' +
            size +
            '&quot;'
          "
        >
          <button
            uiButton
            uiButtonStyle="glass"
            [uiControlSize]="size"
            type="button"
          >
            Watch reel
          </button>
        </sc-figure>
      }
      <sc-figure
        scTone="media"
        scCaption="Prominent on media"
        scCode='uiBackdrop="media"'
      >
        <button
          uiButton
          uiButtonStyle="borderedProminent"
          uiBackdrop="media"
          type="button"
        >
          Book now
        </button>
      </sc-figure>
      <sc-figure
        scTone="media"
        scCaption="Glass on a material"
        scCode='uiMaterial="thick"'
      >
        <div uiMaterial="thick" uiRadius="prominent" uiPadding="compact">
          <ui-stack
            uiAxis="horizontal"
            uiSpacing="compact"
            uiAlignment="center"
          >
            <button
              uiButton
              uiButtonStyle="glass"
              uiControlSize="small"
              type="button"
            >
              Share
            </button>
            <button
              uiButton
              uiButtonStyle="glass"
              uiControlSize="small"
              type="button"
            >
              Save
            </button>
          </ui-stack>
        </div>
      </sc-figure>
    </sc-figures>
  `,
  styleUrl: './glass-and-on-media.example.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ButtonGlassAndOnMediaExample {
  protected readonly sizes: UiControlSize[] = ['small', 'regular', 'large'];
}
