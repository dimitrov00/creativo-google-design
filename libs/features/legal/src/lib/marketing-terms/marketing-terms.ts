import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { LegalDocument } from '../legal-document/legal-document';
import { TERMS_DOCUMENT } from '../legal-document/legal-document.vm';

/**
 * `/terms` — the terms of using the app and booking through it, which the
 * sign-in screen asks a person to accept (`auth.identify.legal`). A DRAFT
 * until the owner and a lawyer have read it (`legal.draft`).
 */
@Component({
  selector: 'cr-marketing-terms',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LegalDocument],
  template: `<cr-legal-document [uiDocument]="document" />`,
  host: { 'data-testid': 'terms-page' },
})
export class MarketingTerms {
  protected readonly document = TERMS_DOCUMENT;

  constructor() {
    inject(Title).setTitle('Terms · Creativo');
  }
}
