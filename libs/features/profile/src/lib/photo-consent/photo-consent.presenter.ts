import { LoadState } from '@creativo/shared/view-state';
import type { PhotoConsentVm } from './photo-consent.vm';

/*
 * THE PHOTOS SECTION'S WORDS (Law 10) — the store's state in, the section
 * out. It decides nothing: whether the record holds a yes is
 * `CustomerPhotoConsent.isGranted`'s answer, read by the store; a failure
 * arrives already worded (`errors.<errorCode>`).
 */

/** How the host's catalogue answers — Transloco's `translate`, or a spec's own map. */
export type PhotoConsentTranslate = (key: string) => string;

/** What the section is worded from. */
export type PhotoConsentInput = {
  /** Where the record's read stands. */
  readonly state: LoadState;
  /** The record holds a yes (or the flip on its way says one). */
  readonly on: boolean;
  /** A flip is being recorded. */
  readonly busy: boolean;
  /** The read's or the last flip's failure, worded; `null` when none. */
  readonly failure: string | null;
  readonly translate: PhotoConsentTranslate;
};

/**
 * The section, or `null` where it is not drawn: while the record is read
 * (a moment), and for an account with no client record to answer for.
 */
export function photoConsentVm(
  input: PhotoConsentInput,
): PhotoConsentVm | null {
  if (input.state === LoadState.Loading || input.state === LoadState.Empty) {
    return null;
  }
  const t = input.translate;
  const unread = input.state === LoadState.Failed;
  return {
    title: t('account.profile.sections.photos'),
    switchLabel: t('account.profile.photoConsent.switch'),
    on: !unread && input.on,
    disabled: unread || input.busy,
    footer: input.failure ?? t('account.profile.photoConsent.footer'),
    failed: input.failure !== null,
  };
}
