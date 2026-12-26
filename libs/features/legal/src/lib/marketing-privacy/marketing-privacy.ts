import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { LegalDocument } from '../legal-document/legal-document';
import { PRIVACY_DOCUMENT } from '../legal-document/legal-document.vm';

/**
 * `/privacy` — what the app keeps about a person, why, who sees it, how
 * long, and the person's rights under the GDPR; the sign-in screen links
 * it (`auth.identify.legal`). A DRAFT until the owner and a lawyer have
 * read it (`legal.draft`).
 */
@Component({
  selector: 'cr-marketing-privacy',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LegalDocument],
  template: `<cr-legal-document [uiDocument]="document" />`,
  host: { 'data-testid': 'privacy-page' },
})
export class MarketingPrivacy {
  protected readonly document = PRIVACY_DOCUMENT;

  constructor() {
    inject(Title).setTitle('Privacy · Creativo');
  }
}
