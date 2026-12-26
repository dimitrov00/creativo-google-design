import type { CallableRequest } from 'firebase-functions/v2/https';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import { PrivacyErrorCode } from '@creativo/domains/governance/errors';
import {
  decodeEditServiceGallery,
  decodeServicePhotoConsentEvent,
  decodeSetPhotoConsent,
} from './service-gallery.wire';

/*
 * The service gallery's wire: the token gate before the payload, every
 * act's fields re-read, the first unreadable one named; the consent
 * answer's session gate; and a record write read as its consent on both
 * sides, an unreadable side as no consent.
 */

function callable(
  data: unknown,
  roles: readonly unknown[] | null = ['barber'],
): CallableRequest<unknown> {
  return {
    data,
    ...(roles === null ? {} : { auth: { uid: 'u-staff', token: { roles } } }),
  } as unknown as CallableRequest<unknown>;
}

const OP = 'operation-0123456789ab';
const PHOTO = 'operation-0123456789aa';
const CALLER = { callerUserId: 'u-staff', callerRoles: ['barber'] };

/** The refusal of a decode: its code, and the field it names (or `null`). */
function refusalOf(decoded: {
  readonly ok: boolean;
  readonly error?: { readonly errorCode: string; readonly field?: unknown };
}): readonly [string, unknown] | null {
  return decoded.ok || decoded.error === undefined
    ? null
    : [decoded.error.errorCode, decoded.error.field ?? null];
}

describe('decodeEditServiceGallery', () => {
  it.each([
    [
      {
        serviceGalleryEdit: 'ADD_UPLOAD',
        serviceId: 'svc-cut',
        stagedName: 'a1b2c3d4-staged',
        mediaWidth: 1200,
        mediaHeight: 1500,
      },
    ],
    [
      {
        serviceGalleryEdit: 'ADD_VISIT_PHOTO',
        serviceId: 'svc-cut',
        appointmentPhotoId: 'photo-1',
      },
    ],
    [{ serviceGalleryEdit: 'REMOVE_PHOTO', servicePhotoId: PHOTO }],
    [
      {
        serviceGalleryEdit: 'ORDER_PHOTOS',
        serviceId: 'svc-cut',
        servicePhotoIds: [PHOTO, OP],
      },
    ],
  ])('reads %o with the caller and the act’s name', (fields) => {
    expect(
      decodeEditServiceGallery(callable({ ...fields, operationId: OP })),
    ).toEqual({
      ok: true,
      value: { ...CALLER, ...fields, operationId: OP },
    });
  });

  it('asks the token before the payload: no session, then a client token', () => {
    expect(refusalOf(decodeEditServiceGallery(callable({}, null)))).toEqual([
      CatalogErrorCode.EditUnauthenticated,
      null,
    ]);
    expect(refusalOf(decodeEditServiceGallery(callable({}, [])))).toEqual([
      CatalogErrorCode.EditForbidden,
      null,
    ]);
  });

  it.each([
    [{ operationId: OP }, 'serviceGalleryEdit'],
    [
      { serviceGalleryEdit: 'REMOVE_PHOTO', servicePhotoId: PHOTO },
      'operationId',
    ],
    [
      {
        serviceGalleryEdit: 'REMOVE_PHOTO',
        servicePhotoId: 7,
        operationId: OP,
      },
      'servicePhotoId',
    ],
    [
      {
        serviceGalleryEdit: 'ADD_UPLOAD',
        serviceId: 'svc-cut',
        stagedName: 'a1b2c3d4-staged',
        mediaWidth: '1200',
        mediaHeight: 1500,
        operationId: OP,
      },
      'mediaWidth',
    ],
    [
      {
        serviceGalleryEdit: 'ADD_VISIT_PHOTO',
        serviceId: 'svc-cut',
        operationId: OP,
      },
      'appointmentPhotoId',
    ],
    [
      {
        serviceGalleryEdit: 'ORDER_PHOTOS',
        serviceId: 'svc-cut',
        operationId: OP,
      },
      'servicePhotoIds',
    ],
    [
      {
        serviceGalleryEdit: 'ORDER_PHOTOS',
        serviceId: 'svc-cut',
        servicePhotoIds: Array.from({ length: 13 }, (_, i) => `photo-${i}`),
        operationId: OP,
      },
      'servicePhotoIds',
    ],
  ])('names the first unreadable field of %o', (payload, field) => {
    expect(refusalOf(decodeEditServiceGallery(callable(payload)))).toEqual([
      CatalogErrorCode.EditInvalidInput,
      field,
    ]);
  });
});

describe('decodeSetPhotoConsent', () => {
  it('reads a client’s answer on their own record — no record named', () => {
    expect(
      decodeSetPhotoConsent(
        callable({ photoConsent: 'GRANTED', operationId: OP }, []),
      ),
    ).toEqual({
      ok: true,
      value: {
        callerUserId: 'u-staff',
        callerRoles: [],
        customerId: null,
        photoConsent: 'GRANTED',
        operationId: OP,
      },
    });
  });

  it('reads staff’s answer for a named record', () => {
    expect(
      decodeSetPhotoConsent(
        callable({
          customerId: 'cus-1',
          photoConsent: 'NOT_GIVEN',
          operationId: OP,
        }),
      ),
    ).toMatchObject({
      ok: true,
      value: { customerId: 'cus-1', photoConsent: 'NOT_GIVEN' },
    });
  });

  it('refuses no session before reading the payload, then names the first unreadable field', () => {
    expect(refusalOf(decodeSetPhotoConsent(callable({}, null)))).toEqual([
      PrivacyErrorCode.Unauthenticated,
      null,
    ]);
    expect(
      refusalOf(
        decodeSetPhotoConsent(
          callable({ photoConsent: 'YES', operationId: OP }),
        ),
      ),
    ).toEqual([PrivacyErrorCode.InvalidInput, 'photoConsent']);
    expect(
      refusalOf(
        decodeSetPhotoConsent(
          callable({ customerId: 4, photoConsent: 'GRANTED', operationId: OP }),
        ),
      ),
    ).toEqual([PrivacyErrorCode.InvalidInput, 'customerId']);
    expect(
      refusalOf(decodeSetPhotoConsent(callable({ photoConsent: 'GRANTED' }))),
    ).toEqual([PrivacyErrorCode.InvalidInput, 'operationId']);
  });
});

describe('decodeServicePhotoConsentEvent', () => {
  const CONSENTING = {
    displayName: 'Георги',
    photoConsent: 'GRANTED',
    photoConsentAtUtcMs: 1_760_000_000_000,
    photoConsentSource: 'CLIENT',
    erasureStatus: 'NONE',
  };
  const side = (data: unknown) => ({
    exists: data !== undefined,
    data: () => data,
  });
  const event = (before: unknown, after: unknown, customerId = 'cus-1') =>
    ({
      id: 'event-1',
      time: '2026-12-17T07:00:00.000000Z',
      params: { customerId },
      data: { before: side(before), after: side(after) },
    }) as never;

  it('reads both sides’ consent — a created record has no before', () => {
    expect(
      decodeServicePhotoConsentEvent(event(undefined, CONSENTING)),
    ).toEqual({ customerId: 'cus-1', before: null, after: CONSENTING });
  });

  it('reads a side whose consent or erasure fields are broken as no consent — its photos leave view, never enter it', () => {
    const broken = { ...CONSENTING, photoConsent: 'MAYBE' };
    const erasing = { ...CONSENTING, erasureStatus: 'ERASING' };
    expect(decodeServicePhotoConsentEvent(event(CONSENTING, broken))).toEqual({
      customerId: 'cus-1',
      before: CONSENTING,
      after: null,
    });
    expect(
      decodeServicePhotoConsentEvent(event(CONSENTING, erasing))?.after,
    ).toBeNull();
  });

  it('answers null for a path id that is no record id', () => {
    expect(
      decodeServicePhotoConsentEvent(event(undefined, CONSENTING, '')),
    ).toBeNull();
  });
});
