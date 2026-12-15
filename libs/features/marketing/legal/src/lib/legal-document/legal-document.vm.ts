/**
 * ONE LEGAL DOCUMENT, as the page reads it: where its words live and the
 * order of its sections. The words themselves are the i18n files'
 * (`legal.<document>.…`): a title, a lede, and per section a title and a
 * Markdown body (`RichTextSystem`'s subset: paragraphs, lists, bold,
 * links). A section is added here and in both languages' files together;
 * `legal-document.spec.ts` holds the two in step.
 */
export type LegalDocumentTable = {
  /** The words' root in the i18n files: `legal.terms`, `legal.privacy`. */
  readonly wordsKey: string;
  /** The sections, top to bottom, by their key under `<wordsKey>.sections`. */
  readonly sections: readonly string[];
};

/** `/terms` — the terms of using the app and booking through it. */
export const TERMS_DOCUMENT: LegalDocumentTable = {
  wordsKey: 'legal.terms',
  sections: [
    'provider',
    'service',
    'account',
    'booking',
    'cancellation',
    'loyalty',
    'programs',
    'conduct',
    'liability',
    'changes',
    'law',
    'contact',
  ],
};

/** `/privacy` — what the app keeps about a person, why, and their rights. */
export const PRIVACY_DOCUMENT: LegalDocumentTable = {
  wordsKey: 'legal.privacy',
  sections: [
    'controller',
    'data',
    'sources',
    'purposes',
    'access',
    'processors',
    'retention',
    'rights',
    'children',
    'storage',
    'security',
    'changes',
    'contact',
  ],
};
