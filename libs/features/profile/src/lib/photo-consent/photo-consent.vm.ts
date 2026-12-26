/*
 * THE PROFILE'S PHOTOS SECTION (`docs/designs/catalogue-editor.md`
 * «Gallery», Law 10.3) — what the client's own consent switch prints.
 * Filled by `photo-consent.presenter.ts`; no function lives here.
 */

/** The «Снимки» section, as it prints. */
export type PhotoConsentVm = {
  /** «Снимки». */
  readonly title: string;
  /** The switch row's words, and its accessible name. */
  readonly switchLabel: string;
  readonly on: boolean;
  /** Still: a flip is being recorded, or the record could not be read. */
  readonly disabled: boolean;
  /** The section's footnote: what the switch does, or what went wrong. */
  readonly footer: string;
  /** The footnote is a failure, said once to a screen reader. */
  readonly failed: boolean;
};
