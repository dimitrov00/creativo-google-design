import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  SiteFooterComponent,
  SiteHeaderComponent,
} from '@creativo/features/shell';
import { UiFrameDirective, UiTextDirective } from '@creativo/ui/foundations';
import { UiNotice } from '@creativo/ui/presentation';
import { UiRichText } from '@creativo/ui/content';
import { UiSectionHeader } from '@creativo/ui/layout-and-organization';
import type { LegalDocumentTable } from './legal-document.vm';
import { MarkdownBlocksPipe } from './markdown-blocks.pipe';

/** One section as the template reads it: its anchor and its two keys. */
type LegalSectionKeys = {
  readonly key: string;
  readonly anchor: string;
  readonly titleKey: string;
  readonly bodyKey: string;
};

/**
 * A LEGAL DOCUMENT'S PAGE — `/terms` and `/privacy` alike: the site's own
 * header and footer, as Careers, Courses and Events keep them, and between
 * them the site's heading, a standing note that the text is a DRAFT, and the
 * sections, each a heading over its Markdown body (`ui-rich-text`).
 *
 * The draft note stays until the owner and a lawyer have read the text and
 * the company's details have replaced the bracketed placeholders; it is the
 * page's own words (`legal.draft`), so lifting it is one change to the
 * template and the two i18n files.
 */
@Component({
  selector: 'cr-legal-document',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MarkdownBlocksPipe,
    SiteFooterComponent,
    SiteHeaderComponent,
    TranslocoDirective,
    UiFrameDirective,
    UiNotice,
    UiRichText,
    UiSectionHeader,
    UiTextDirective,
  ],
  templateUrl: './legal-document.html',
  styleUrl: './legal-document.css',
})
export class LegalDocument {
  /** Which document, and the order of its sections. */
  readonly uiDocument = input.required<LegalDocumentTable>();

  protected readonly titleKey = computed(
    () => `${this.uiDocument().wordsKey}.title`,
  );
  protected readonly ledeKey = computed(
    () => `${this.uiDocument().wordsKey}.lede`,
  );

  protected readonly sections = computed<readonly LegalSectionKeys[]>(() => {
    const { wordsKey, sections } = this.uiDocument();
    return sections.map((key) => ({
      key,
      anchor: `legal-${key}`,
      titleKey: `${wordsKey}.sections.${key}.title`,
      bodyKey: `${wordsKey}.sections.${key}.body`,
    }));
  });
}
