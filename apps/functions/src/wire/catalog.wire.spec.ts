import type { CallableRequest } from 'firebase-functions/v2/https';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import { decodeEditCatalog } from './catalog.wire';

/*
 * The catalogue editor's wire: the token gate before the payload, every
 * act's fields re-read, the first unreadable one named. Whether a cover's
 * staged name and size are a picture's is the system's question.
 */

function callable(
  data: unknown,
  roles: readonly unknown[] | null = ['content_manager'],
): CallableRequest<unknown> {
  return {
    data,
    ...(roles === null ? {} : { auth: { uid: 'u-editor', token: { roles } } }),
  } as unknown as CallableRequest<unknown>;
}

const OP = 'operation-0123456789ab';
const CALLER = { callerUserId: 'u-editor', callerRoles: ['content_manager'] };

const DRAFT = {
  name: { bg: 'Скин фейд', en: 'Skin fade' },
  description: { bg: '', en: '' },
  categoryId: 'hair',
  priceCents: 3000,
  currency: 'EUR',
  durationMinutes: 40,
  setupMinutes: 0,
  cleanupMinutes: 5,
};

/** A service sold on its own — the add-on slice every save of the sheet carries. */
const MAIN = { upsellOnly: false, offeredWith: [] };

/** A variant's fields, as the service sheet sends them. */
const VARIANT = {
  variantName: { bg: 'Дълга коса', en: 'Long hair' },
  variantIcon: 'LENGTH',
  priceCents: 3400,
  currency: 'EUR',
  durationMinutes: 45,
  setupMinutes: 0,
  cleanupMinutes: 0,
};

/** The refusal of a decode: its code, and the field it names (or `null`). */
function refusalOf(decoded: {
  readonly ok: boolean;
  readonly error?: { readonly errorCode: string; readonly field?: unknown };
}): readonly [string, unknown] | null {
  return decoded.ok || decoded.error === undefined
    ? null
    : [decoded.error.errorCode, decoded.error.field ?? null];
}

describe('decodeEditCatalog', () => {
  it.each([
    [{ catalogEdit: 'ADD_CATEGORY', categoryName: { bg: 'Коса', en: 'Hair' } }],
    [
      {
        catalogEdit: 'RENAME_CATEGORY',
        serviceCategoryId: 'hair',
        categoryName: { bg: 'Коса', en: 'Hair' },
      },
    ],
    [{ catalogEdit: 'REMOVE_CATEGORY', serviceCategoryId: 'hair' }],
    [
      {
        catalogEdit: 'ORDER_CATEGORIES',
        serviceCategoryIds: ['beard', 'hair'],
      },
    ],
    [
      {
        catalogEdit: 'ADD_SERVICE',
        ...DRAFT,
        ...MAIN,
        serviceStatus: 'ACTIVE',
      },
    ],
    [{ catalogEdit: 'ADD_SERVICE', ...DRAFT, ...MAIN, serviceStatus: 'DRAFT' }],
    [
      {
        catalogEdit: 'ADD_SERVICE',
        ...DRAFT,
        upsellOnly: true,
        offeredWith: ['svc-cut', 'svc-fade'],
        serviceStatus: 'ACTIVE',
      },
    ],
    [
      {
        catalogEdit: 'ADD_SERVICE',
        ...DRAFT,
        ...MAIN,
        serviceStatus: 'UPCOMING',
        launchLocalDate: '2027-03-01',
      },
    ],
    [
      {
        catalogEdit: 'LAUNCH_SERVICE',
        serviceId: 'svc-new',
        ...DRAFT,
        ...MAIN,
        serviceStatus: 'ACTIVE',
      },
    ],
    [
      {
        catalogEdit: 'LAUNCH_SERVICE',
        serviceId: 'svc-new',
        ...DRAFT,
        upsellOnly: true,
        offeredWith: [],
        serviceStatus: 'UPCOMING',
        launchLocalDate: '2027-03-01',
      },
    ],
    [{ catalogEdit: 'CANCEL_SERVICE_LAUNCH', serviceId: 'svc-new' }],
    [{ catalogEdit: 'DISCARD_SERVICE', serviceId: 'svc-new' }],
    [
      {
        catalogEdit: 'CHANGE_SERVICE',
        serviceId: 'svc-cut',
        ...DRAFT,
        ...MAIN,
      },
    ],
    [
      {
        catalogEdit: 'SET_SERVICE_STATUS',
        serviceId: 'svc-cut',
        serviceStatus: 'ARCHIVED',
      },
    ],
    [{ catalogEdit: 'ORDER_SERVICES', serviceIds: ['svc-fade', 'svc-cut'] }],
    [{ catalogEdit: 'ADD_VARIANT', serviceId: 'svc-cut', ...VARIANT }],
    [
      {
        catalogEdit: 'ADD_VARIANT',
        serviceId: 'svc-cut',
        ...VARIANT,
        variantIcon: null,
      },
    ],
    [
      {
        catalogEdit: 'CHANGE_VARIANT',
        serviceId: 'svc-cut',
        variantId: 'long',
        ...VARIANT,
      },
    ],
    [
      {
        catalogEdit: 'REMOVE_VARIANT',
        serviceId: 'svc-cut',
        variantId: 'long',
      },
    ],
    [
      {
        catalogEdit: 'ORDER_VARIANTS',
        serviceId: 'svc-cut',
        variantIds: ['long', 'short'],
      },
    ],
    [
      {
        catalogEdit: 'SET_SERVICE_COVER',
        serviceId: 'svc-cut',
        stagedName: 'a1b2c3d4-staged',
        mediaWidth: 1200,
        mediaHeight: 1500,
      },
    ],
    [{ catalogEdit: 'REMOVE_SERVICE_COVER', serviceId: 'svc-cut' }],
    [{ catalogEdit: 'SAVE_SERVICE_DRAFT', serviceId: 'svc-cut', ...DRAFT }],
    [{ catalogEdit: 'DISCARD_SERVICE_DRAFT', serviceId: 'svc-cut' }],
    [
      {
        catalogEdit: 'SCHEDULE_SERVICE_CHANGE',
        serviceId: 'svc-cut',
        ...DRAFT,
        fromLocalDate: '2027-03-01',
      },
    ],
    [{ catalogEdit: 'CANCEL_SERVICE_CHANGE', serviceId: 'svc-cut' }],
  ])('reads %o beside the verified caller', (sent) => {
    expect(decodeEditCatalog(callable({ ...sent, operationId: OP }))).toEqual({
      ok: true,
      value: { ...CALLER, ...sent, operationId: OP },
    });
  });

  it('refuses a call with no session, then a token with no catalogue role — before reading the payload', () => {
    expect(refusalOf(decodeEditCatalog(callable(null, null)))).toEqual([
      CatalogErrorCode.EditUnauthenticated,
      null,
    ]);
    expect(refusalOf(decodeEditCatalog(callable(null, ['barber'])))).toEqual([
      CatalogErrorCode.EditForbidden,
      null,
    ]);
  });

  it.each([
    [{ catalogEdit: 'DELETE_SERVICE', operationId: OP }, 'catalogEdit'],
    [
      {
        catalogEdit: 'SCHEDULE_SERVICE_CHANGE',
        serviceId: 'svc-cut',
        ...DRAFT,
        fromLocalDate: '2027-02-30',
        operationId: OP,
      },
      'fromLocalDate',
    ],
    [
      { catalogEdit: 'REMOVE_CATEGORY', serviceCategoryId: 'hair' },
      'operationId',
    ],
    [
      {
        catalogEdit: 'REMOVE_CATEGORY',
        serviceCategoryId: 'a/b',
        operationId: OP,
      },
      'serviceCategoryId',
    ],
    [
      {
        catalogEdit: 'ADD_CATEGORY',
        categoryName: { bg: 'Коса' },
        operationId: OP,
      },
      'categoryName',
    ],
    [
      {
        catalogEdit: 'ORDER_SERVICES',
        serviceIds: 'svc-cut',
        operationId: OP,
      },
      'serviceIds',
    ],
    [
      {
        catalogEdit: 'ADD_SERVICE',
        ...DRAFT,
        priceCents: '30',
        operationId: OP,
      },
      'priceCents',
    ],
    [
      { catalogEdit: 'ADD_SERVICE', ...DRAFT, ...MAIN, operationId: OP },
      'serviceStatus',
    ],
    [
      {
        catalogEdit: 'ADD_SERVICE',
        ...DRAFT,
        serviceStatus: 'ACTIVE',
        operationId: OP,
      },
      'upsellOnly',
    ],
    [
      {
        catalogEdit: 'CHANGE_SERVICE',
        serviceId: 'svc-cut',
        ...DRAFT,
        upsellOnly: true,
        offeredWith: ['svc-cut', 'a/b'],
        operationId: OP,
      },
      'offeredWith',
    ],
    [
      {
        catalogEdit: 'ADD_SERVICE',
        ...DRAFT,
        ...MAIN,
        serviceStatus: 'ARCHIVED',
        operationId: OP,
      },
      'serviceStatus',
    ],
    [
      {
        catalogEdit: 'ADD_SERVICE',
        ...DRAFT,
        ...MAIN,
        serviceStatus: 'UPCOMING',
        operationId: OP,
      },
      'launchLocalDate',
    ],
    [
      {
        catalogEdit: 'LAUNCH_SERVICE',
        serviceId: 'svc-new',
        ...DRAFT,
        ...MAIN,
        serviceStatus: 'DRAFT',
        operationId: OP,
      },
      'serviceStatus',
    ],
    [
      {
        catalogEdit: 'LAUNCH_SERVICE',
        serviceId: 'svc-new',
        ...DRAFT,
        ...MAIN,
        serviceStatus: 'UPCOMING',
        launchLocalDate: '2027-13-01',
        operationId: OP,
      },
      'launchLocalDate',
    ],
    [{ catalogEdit: 'DISCARD_SERVICE', operationId: OP }, 'serviceId'],
    [{ catalogEdit: 'CHANGE_SERVICE', ...DRAFT, operationId: OP }, 'serviceId'],
    [
      {
        catalogEdit: 'SET_SERVICE_STATUS',
        serviceId: 'svc-cut',
        serviceStatus: 'HIDDEN',
        operationId: OP,
      },
      'serviceStatus',
    ],
    [
      {
        catalogEdit: 'SET_SERVICE_STATUS',
        serviceId: 'svc-cut',
        serviceStatus: 'DRAFT',
        operationId: OP,
      },
      'serviceStatus',
    ],
    [{ catalogEdit: 'ADD_VARIANT', ...VARIANT, operationId: OP }, 'serviceId'],
    [
      {
        catalogEdit: 'ADD_VARIANT',
        serviceId: 'svc-cut',
        ...VARIANT,
        variantName: { en: 'Long hair' },
        operationId: OP,
      },
      'variantName',
    ],
    [
      {
        catalogEdit: 'ADD_VARIANT',
        serviceId: 'svc-cut',
        ...VARIANT,
        variantIcon: 'BEARD',
        operationId: OP,
      },
      'variantIcon',
    ],
    [
      {
        catalogEdit: 'CHANGE_VARIANT',
        serviceId: 'svc-cut',
        variantId: 'long',
        ...VARIANT,
        variantIcon: undefined,
        operationId: OP,
      },
      'variantIcon',
    ],
    [
      {
        catalogEdit: 'ADD_VARIANT',
        serviceId: 'svc-cut',
        ...VARIANT,
        durationMinutes: null,
        operationId: OP,
      },
      'durationMinutes',
    ],
    [
      {
        catalogEdit: 'CHANGE_VARIANT',
        serviceId: 'svc-cut',
        ...VARIANT,
        operationId: OP,
      },
      'variantId',
    ],
    [
      {
        catalogEdit: 'REMOVE_VARIANT',
        serviceId: 'svc-cut',
        variantId: 'a/b',
        operationId: OP,
      },
      'variantId',
    ],
    [
      {
        catalogEdit: 'ORDER_VARIANTS',
        serviceId: 'svc-cut',
        variantIds: [7],
        operationId: OP,
      },
      'variantIds',
    ],
    [
      {
        catalogEdit: 'SET_SERVICE_COVER',
        stagedName: 'a1b2c3d4-staged',
        mediaWidth: 1200,
        mediaHeight: 1500,
        operationId: OP,
      },
      'serviceId',
    ],
    [
      {
        catalogEdit: 'SET_SERVICE_COVER',
        serviceId: 'svc-cut',
        stagedName: 42,
        mediaWidth: 1200,
        mediaHeight: 1500,
        operationId: OP,
      },
      'stagedName',
    ],
    [
      {
        catalogEdit: 'SET_SERVICE_COVER',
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
        catalogEdit: 'SET_SERVICE_COVER',
        serviceId: 'svc-cut',
        stagedName: 'a1b2c3d4-staged',
        mediaWidth: 1200,
        mediaHeight: Number.NaN,
        operationId: OP,
      },
      'mediaHeight',
    ],
    [
      { catalogEdit: 'REMOVE_SERVICE_COVER', serviceId: '', operationId: OP },
      'serviceId',
    ],
  ])('names the first unreadable field of %o', (sent, field) => {
    expect(refusalOf(decodeEditCatalog(callable(sent)))).toEqual([
      CatalogErrorCode.EditInvalidInput,
      field,
    ]);
  });
});
