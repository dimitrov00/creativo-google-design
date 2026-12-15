import { Pipe, type PipeTransform } from '@angular/core';
import type { RichText } from '@core/components';
import { RichTextSystem } from '@core/systems';

/**
 * A section's Markdown, parsed into the blocks `ui-rich-text` draws
 * (`RichTextSystem.parse`: a fixed subset, anything else printed as the text
 * it is). Pure, so a section is parsed once per language, not on every
 * check.
 */
@Pipe({ name: 'markdownBlocks' })
export class MarkdownBlocksPipe implements PipeTransform {
  transform(markdown: string): RichText {
    return RichTextSystem.parse(markdown);
  }
}
