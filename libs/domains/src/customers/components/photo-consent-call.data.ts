import {
  type ClientOperationId,
  type CustomerId,
  Result,
} from '@creativo/domains/foundation/primitives';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import { CallAnswer } from '@creativo/domains/contracts/components';
import { PhotoConsent } from './photo-consent.data';

/**
 * `setPhotoConsent` on the wire (`docs/designs/catalogue-editor.md`
 * «Gallery»): a client's answer to "may the shop show photos of my visits?",
 * recorded on their client record — by the client for their own record
 * (`customerId: null`), or by staff for the record they name, told in
 * person.
 */
export const PhotoConsentCall = {
  /** The answer as recorded, or nothing usable. */
  decodeSaved(raw: unknown): Result<PhotoConsentCall.Saved, PipelineError> {
    const answer = CallAnswer.read(raw);
    const photoConsent =
      answer === null
        ? null
        : CallAnswer.tag(answer, 'photoConsent', PhotoConsent);
    return photoConsent === null
      ? CallAnswer.unusable()
      : Result.ok({ photoConsent });
  },
} as const;

export namespace PhotoConsentCall {
  export type Set = {
    /** The record staff name; `null` — the caller's own record. */
    readonly customerId: CustomerId | null;
    readonly photoConsent: PhotoConsent;
    /** The act's name — it stamps the record and keys its audit row. */
    readonly operationId: ClientOperationId;
  };
  /** The answer the record now holds. */
  export type Saved = { readonly photoConsent: PhotoConsent };
}
