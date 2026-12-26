import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RichTextSystem } from '@creativo/domains/foundation/systems';
import { UiRichText } from '@creativo/ui/content';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { RICH_TEXT_SAMPLES, samplePictureSource } from './rich-text.fixture';

/**
 * A picture's frame takes its shape from the id before the file arrives:
 * with no address yet it stays an empty frame of the right size.
 */
@Component({
  selector: 'sc-ex-rich-text-pictures',
  imports: [ScFigure, ScFigures, UiRichText],
  template: `
    <sc-figures>
      <sc-figure scCaption="Arrived" scCode="[uiImageSource]">
        <ui-rich-text
          class="sc-rich-text-narrow"
          data-sc-verbatim
          [uiBlocks]="blocks()"
          [uiImageSource]="source"
        />
      </sc-figure>
      <sc-figure scCaption="On its way" scCode="no source yet">
        <ui-rich-text
          class="sc-rich-text-narrow"
          data-sc-verbatim
          [uiBlocks]="blocks()"
        />
      </sc-figure>
    </sc-figures>
  `,
  styleUrl: './rich-text.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RichTextPicturesExample {
  private readonly samples = inject(SampleLanguage);

  protected readonly blocks = computed(() =>
    RichTextSystem.parse(
      RICH_TEXT_SAMPLES[this.samples.language()].withPicture,
    ),
  );
  protected readonly source = samplePictureSource;
}
