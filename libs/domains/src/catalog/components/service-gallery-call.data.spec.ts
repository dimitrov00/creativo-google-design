import { describe, expect, it } from 'vitest';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import { ServiceId } from '@creativo/domains/foundation/primitives';
import {
  deepFreeze,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ServiceGalleryCall,
  ServiceGalleryEdit,
} from './service-gallery-call.data';
import { ServicePhotoStatus } from './service-photo-lifecycle.data';

/*
 * The `editServiceGallery` wire (`docs/designs/catalogue-editor.md`
 * «Gallery»): one act per call on `serviceGalleryEdit`, and its answer —
 * the act made and an added photo's status — through the two
 * dictionaries; anything else `PIPELINE_UNKNOWN`.
 */

const ANSWER = deepFreeze({
  serviceGalleryEdit: 'ADD_VISIT_PHOTO',
  servicePhotoStatus: 'AWAITING_CONSENT',
});

const unusable = (result: ReturnType<typeof ServiceGalleryCall.decodeSaved>) =>
  !result.ok && result.error.errorCode === PipelineErrorCode.Unknown;

describe('ServiceGalleryEdit', () => {
  it('names the four acts, SCREAMING, each once', () => {
    expect(Object.values(ServiceGalleryEdit)).toEqual([
      'ADD_UPLOAD',
      'ADD_VISIT_PHOTO',
      'REMOVE_PHOTO',
      'ORDER_PHOTOS',
    ]);
  });

  it('every request variant is flat, keyed by its act', () => {
    const request: ServiceGalleryCall.Request = {
      serviceGalleryEdit: ServiceGalleryEdit.OrderPhotos,
      serviceId: ServiceId.of('cut'),
      servicePhotoIds: [],
    };
    expect(Object.keys(request).sort()).toEqual([
      'serviceGalleryEdit',
      'serviceId',
      'servicePhotoIds',
    ]);
  });
});

describe('ServiceGalleryCall.decodeSaved', () => {
  it('decodes the act and an added photo’s status', () => {
    expect(unwrapOk(ServiceGalleryCall.decodeSaved(ANSWER))).toEqual({
      serviceGalleryEdit: ServiceGalleryEdit.AddVisitPhoto,
      servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
    });
    expect(
      unwrapOk(
        ServiceGalleryCall.decodeSaved({
          serviceGalleryEdit: 'ADD_UPLOAD',
          servicePhotoStatus: 'PUBLISHED',
          extra: 'dropped',
        }),
      ),
    ).toEqual({
      serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
      servicePhotoStatus: ServicePhotoStatus.Published,
    });
  });

  it('a removal or a reorder answers no status', () => {
    for (const serviceGalleryEdit of ['REMOVE_PHOTO', 'ORDER_PHOTOS']) {
      expect(
        unwrapOk(
          ServiceGalleryCall.decodeSaved({
            serviceGalleryEdit,
            servicePhotoStatus: null,
          }),
        ).servicePhotoStatus,
      ).toBeNull();
    }
  });

  it('refuses what is no answer, an unknown act, and a status that is no member — or is missing', () => {
    for (const raw of [null, undefined, 'ADD_UPLOAD', 7, [ANSWER]]) {
      expect(unusable(ServiceGalleryCall.decodeSaved(raw)), String(raw)).toBe(
        true,
      );
    }
    for (const serviceGalleryEdit of ['add_upload', 'SET_COVER', null]) {
      expect(
        unusable(
          ServiceGalleryCall.decodeSaved({ ...ANSWER, serviceGalleryEdit }),
        ),
        String(serviceGalleryEdit),
      ).toBe(true);
    }
    for (const servicePhotoStatus of ['published', 'DRAFT', 0, undefined]) {
      expect(
        unusable(
          ServiceGalleryCall.decodeSaved({ ...ANSWER, servicePhotoStatus }),
        ),
        String(servicePhotoStatus),
      ).toBe(true);
    }
    expect(
      unwrapErr(
        ServiceGalleryCall.decodeSaved({ serviceGalleryEdit: 'ADD_UPLOAD' }),
      ).errorCode,
    ).toBe(PipelineErrorCode.Unknown);
  });
});
