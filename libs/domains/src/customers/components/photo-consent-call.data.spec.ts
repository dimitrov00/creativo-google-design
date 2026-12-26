import { describe, expect, it } from 'vitest';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import { ClientOperationId } from '@creativo/domains/foundation/primitives';
import { unwrapErr, unwrapOk } from '@creativo/domains/contracts/testing';
import { PhotoConsentCall } from './photo-consent-call.data';
import { PhotoConsent } from './photo-consent.data';

/*
 * The `setPhotoConsent` wire (`docs/designs/catalogue-editor.md`
 * «Gallery»): the client's answer for their own record (`customerId:
 * null`) or staff's for the one they name, and its answer — the answer the
 * record now holds; anything else `PIPELINE_UNKNOWN`.
 */

describe('PhotoConsentCall', () => {
  it('a call names the record (or none), the answer and the act', () => {
    const call: PhotoConsentCall.Set = {
      customerId: null,
      photoConsent: PhotoConsent.Granted,
      operationId: unwrapOk(ClientOperationId.parse('op_consent_000001')),
    };
    expect(Object.keys(call).sort()).toEqual([
      'customerId',
      'operationId',
      'photoConsent',
    ]);
  });
});

describe('PhotoConsentCall.decodeSaved', () => {
  it('decodes either answer; an extra field is dropped', () => {
    for (const photoConsent of ['GRANTED', 'NOT_GIVEN'] as const) {
      expect(
        unwrapOk(PhotoConsentCall.decodeSaved({ photoConsent, extra: 1 })),
      ).toEqual({ photoConsent });
    }
  });

  it('refuses what is no answer, and an answer that is no member', () => {
    for (const raw of [
      null,
      'GRANTED',
      [],
      {},
      { photoConsent: 'granted' },
      { photoConsent: true },
      { photoConsent: null },
    ]) {
      expect(
        unwrapErr(PhotoConsentCall.decodeSaved(raw)).errorCode,
        JSON.stringify(raw),
      ).toBe(PipelineErrorCode.Unknown);
    }
  });
});
