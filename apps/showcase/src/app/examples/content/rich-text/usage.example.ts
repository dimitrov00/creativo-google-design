import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RichTextSystem } from '@creativo/domains/foundation/systems';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { UiTextDirective } from '@creativo/ui/foundations';
import { UiRichText } from '@creativo/ui/content';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import { RICH_TEXT_SAMPLES } from './rich-text.fixture';

/**
 * A stored description, drawn. The Markdown is parsed once, in a
 * `computed()`; the body's headings sit one level under the page's title.
 */
@Component({
  selector: 'sc-ex-rich-text-usage',
  imports: [UiRichText, UiStack, UiTextDirective],
  template: `
    <ui-stack uiSpacing="regular" class="sc-rich-text-column" data-sc-verbatim>
      <h2 uiText uiFont="title2">{{ sample().title }}</h2>
      <ui-rich-text [uiBlocks]="blocks()" [uiHeadingLevel]="3" />
    </ui-stack>
  `,
  styleUrl: './rich-text.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RichTextUsageExample {
  private readonly samples = inject(SampleLanguage);

  protected readonly sample = computed(
    () => RICH_TEXT_SAMPLES[this.samples.language()],
  );
  protected readonly blocks = computed(() =>
    RichTextSystem.parse(this.sample().description),
  );
}
