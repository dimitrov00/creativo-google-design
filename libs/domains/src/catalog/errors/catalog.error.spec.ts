import { describe, expect, it } from 'vitest';
import {
  CatalogError,
  CatalogErrorCode,
  GeoAxis,
  MediaDimension,
} from './catalog.error';
import {
  Currency,
  Locale,
  LocationId,
  ServiceCategoryId,
  ServiceId,
  ServicePhotoId,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import { localDate } from '@creativo/domains/contracts/testing';

describe('CatalogErrorCode', () => {
  it('keeps the 50 catalog codes, SCREAMING with the CATALOG_ prefix (flatten-spec §4.2; Phase 4a adds the zone refusal; OR-22 drops the two with no producer; the catalogue editor adds seven, its covers two, its variants two, its gallery eight, its scheduled changes one, a new service before it is published two and add-ons four)', () => {
    expect(Object.values(CatalogErrorCode).sort()).toEqual(
      [
        'CATALOG_ID_EMPTY',
        'CATALOG_LOCALIZED_TEXT_FIELD_EMPTY',
        'CATALOG_MEDIA_REF_EMPTY_PATH',
        'CATALOG_MEDIA_REF_INVALID_DIMENSION',
        'CATALOG_MEDIA_REF_FOCAL_POINT_OUT_OF_RANGE',
        'CATALOG_VENUE_PHONE_BLANK_DISPLAY',
        'CATALOG_BARBER_EMPTY_HANDLE',
        'CATALOG_BARBER_INVALID_YEARS_EXPERIENCE',
        'CATALOG_BARBER_INVALID_SORT_ORDER',
        'CATALOG_SERVICE_CATEGORY_INVALID_SORT_ORDER',
        'CATALOG_SERVICE_INVALID_DURATION',
        'CATALOG_SERVICE_INVALID_SORT_ORDER',
        'CATALOG_SERVICE_UNKNOWN_VARIANT_TERMS',
        'CATALOG_SERVICE_DUPLICATE_VARIANT_TERMS',
        'CATALOG_SERVICE_DUPLICATE_VARIANT',
        'CATALOG_SERVICE_DUPLICATE_OFFERING',
        'CATALOG_SERVICE_MIXED_CURRENCY_TERMS',
        'CATALOG_LOCATION_INVALID_GEO_COORDINATE',
        'CATALOG_LOCATION_INVALID_SORT_ORDER',
        'CATALOG_LOCATION_INVALID_MAP_URL',
        'CATALOG_LOCATION_INVALID_HOURS_LENGTH',
        'CATALOG_LOCATION_INVALID_TIME_OF_DAY',
        'CATALOG_LOCATION_INVALID_HOURS_RANGE',
        'CATALOG_LOCATION_ZONE_UNKNOWN',
        'CATALOG_EDIT_UNAUTHENTICATED',
        'CATALOG_EDIT_FORBIDDEN',
        'CATALOG_EDIT_INVALID_INPUT',
        'CATALOG_TEXT_TOO_LONG',
        'CATALOG_SERVICE_NOT_FOUND',
        'CATALOG_CATEGORY_NOT_FOUND',
        'CATALOG_CATEGORY_IN_USE',
        'CATALOG_SERVICE_VARIANT_NOT_FOUND',
        'CATALOG_SERVICE_VARIANT_LIMIT',
        'CATALOG_SERVICE_COVER_MISSING',
        'CATALOG_SERVICE_COVER_INVALID',
        'CATALOG_SERVICE_PHOTO_FORBIDDEN',
        'CATALOG_SERVICE_PHOTO_NOT_FOUND',
        'CATALOG_SERVICE_PHOTO_LIMIT',
        'CATALOG_SERVICE_PHOTO_UPLOAD_MISSING',
        'CATALOG_SERVICE_PHOTO_INVALID',
        'CATALOG_SERVICE_PHOTO_VISIT_PHOTO_NOT_FOUND',
        'CATALOG_SERVICE_PHOTO_VISIT_MISMATCH',
        'CATALOG_SERVICE_PHOTO_NO_CLIENT',
        'CATALOG_SCHEDULE_NOT_AFTER_TODAY',
        'CATALOG_SERVICE_NOT_PUBLISHED',
        'CATALOG_SERVICE_ALREADY_PUBLISHED',
        'CATALOG_ADD_ON_SERVICE_NOT_FOUND',
        'CATALOG_ADD_ON_OF_ADD_ON',
        'CATALOG_ADD_ON_OF_ITSELF',
        'CATALOG_ADD_ON_HAS_ADD_ONS',
      ].sort(),
    );
  });

  it('pins the parameter vocabularies', () => {
    expect(MediaDimension).toEqual({ Width: 'WIDTH', Height: 'HEIGHT' });
    expect(GeoAxis).toEqual({ Lat: 'LAT', Lng: 'LNG' });
  });
});

describe('CatalogError factories', () => {
  it('build plain structs whose only non-errorCode fields are i18n scalars', () => {
    // The expected side is the plain serialised struct — brands erase to text.
    const cases: readonly [CatalogError, object][] = [
      [
        CatalogError.idEmpty('ServiceId'),
        { errorCode: 'CATALOG_ID_EMPTY', idType: 'ServiceId' },
      ],
      [
        CatalogError.localizedTextFieldEmpty(Locale.Bg),
        { errorCode: 'CATALOG_LOCALIZED_TEXT_FIELD_EMPTY', locale: 'bg' },
      ],
      [
        CatalogError.mediaRefEmptyPath(),
        { errorCode: 'CATALOG_MEDIA_REF_EMPTY_PATH' },
      ],
      [
        CatalogError.mediaRefInvalidDimension(MediaDimension.Height, 0),
        {
          errorCode: 'CATALOG_MEDIA_REF_INVALID_DIMENSION',
          mediaDimension: 'HEIGHT',
          rawValue: 0,
        },
      ],
      [
        CatalogError.mediaRefFocalPointOutOfRange(1.5, -1),
        {
          errorCode: 'CATALOG_MEDIA_REF_FOCAL_POINT_OUT_OF_RANGE',
          x: 1.5,
          y: -1,
        },
      ],
      [
        CatalogError.venuePhoneBlankDisplay(),
        { errorCode: 'CATALOG_VENUE_PHONE_BLANK_DISPLAY' },
      ],
      [
        CatalogError.barberEmptyHandle(),
        { errorCode: 'CATALOG_BARBER_EMPTY_HANDLE' },
      ],
      [
        CatalogError.barberInvalidYearsExperience(-1),
        { errorCode: 'CATALOG_BARBER_INVALID_YEARS_EXPERIENCE', rawValue: -1 },
      ],
      [
        CatalogError.barberInvalidSortOrder(-2),
        { errorCode: 'CATALOG_BARBER_INVALID_SORT_ORDER', rawValue: -2 },
      ],
      [
        CatalogError.serviceCategoryInvalidSortOrder(1.5),
        {
          errorCode: 'CATALOG_SERVICE_CATEGORY_INVALID_SORT_ORDER',
          rawValue: 1.5,
        },
      ],
      [
        CatalogError.serviceInvalidDuration(0),
        { errorCode: 'CATALOG_SERVICE_INVALID_DURATION', rawValue: 0 },
      ],
      [
        CatalogError.serviceInvalidSortOrder(-1),
        { errorCode: 'CATALOG_SERVICE_INVALID_SORT_ORDER', rawValue: -1 },
      ],
      [
        CatalogError.serviceUnknownVariantTerms('ivan', 'xl'),
        {
          errorCode: 'CATALOG_SERVICE_UNKNOWN_VARIANT_TERMS',
          barberId: 'ivan',
          variantId: 'xl',
        },
      ],
      [
        CatalogError.serviceDuplicateVariantTerms('ivan', 'long'),
        {
          errorCode: 'CATALOG_SERVICE_DUPLICATE_VARIANT_TERMS',
          barberId: 'ivan',
          variantId: 'long',
        },
      ],
      [
        CatalogError.serviceDuplicateVariant('short'),
        { errorCode: 'CATALOG_SERVICE_DUPLICATE_VARIANT', variantId: 'short' },
      ],
      [
        CatalogError.serviceDuplicateOffering('niko'),
        { errorCode: 'CATALOG_SERVICE_DUPLICATE_OFFERING', barberId: 'niko' },
      ],
      [
        CatalogError.serviceMixedCurrencyTerms(Currency.EUR, Currency.BGN),
        {
          errorCode: 'CATALOG_SERVICE_MIXED_CURRENCY_TERMS',
          expected: 'EUR',
          found: 'BGN',
        },
      ],
      [
        CatalogError.locationInvalidGeoCoordinate(GeoAxis.Lng, 181),
        {
          errorCode: 'CATALOG_LOCATION_INVALID_GEO_COORDINATE',
          geoAxis: 'LNG',
          rawValue: 181,
        },
      ],
      [
        CatalogError.locationInvalidSortOrder(-3),
        { errorCode: 'CATALOG_LOCATION_INVALID_SORT_ORDER', rawValue: -3 },
      ],
      [
        CatalogError.locationInvalidMapUrl('not a url'),
        {
          errorCode: 'CATALOG_LOCATION_INVALID_MAP_URL',
          rawValue: 'not a url',
        },
      ],
      [
        CatalogError.locationInvalidHoursLength(6),
        { errorCode: 'CATALOG_LOCATION_INVALID_HOURS_LENGTH', rawLength: 6 },
      ],
      [
        CatalogError.locationInvalidTimeOfDay('1440'),
        {
          errorCode: 'CATALOG_LOCATION_INVALID_TIME_OF_DAY',
          rawValue: '1440',
        },
      ],
      [
        CatalogError.locationInvalidHoursRange(4),
        { errorCode: 'CATALOG_LOCATION_INVALID_HOURS_RANGE', dayIndex: 4 },
      ],
      [
        CatalogError.locationZoneUnknown(LocationId.of('loc-center')),
        {
          errorCode: 'CATALOG_LOCATION_ZONE_UNKNOWN',
          locationId: 'loc-center',
        },
      ],
      [
        CatalogError.editUnauthenticated(),
        { errorCode: 'CATALOG_EDIT_UNAUTHENTICATED' },
      ],
      [CatalogError.editForbidden(), { errorCode: 'CATALOG_EDIT_FORBIDDEN' }],
      [
        CatalogError.editInvalidInput('priceCents'),
        { errorCode: 'CATALOG_EDIT_INVALID_INPUT', field: 'priceCents' },
      ],
      [
        CatalogError.textTooLong('name', 60),
        { errorCode: 'CATALOG_TEXT_TOO_LONG', field: 'name', maxLength: 60 },
      ],
      [
        CatalogError.serviceNotFound(ServiceId.of('svc-cut')),
        { errorCode: 'CATALOG_SERVICE_NOT_FOUND', serviceId: 'svc-cut' },
      ],
      [
        CatalogError.categoryNotFound(ServiceCategoryId.of('hair')),
        { errorCode: 'CATALOG_CATEGORY_NOT_FOUND', serviceCategoryId: 'hair' },
      ],
      [
        CatalogError.categoryInUse(ServiceCategoryId.of('hair'), 3),
        {
          errorCode: 'CATALOG_CATEGORY_IN_USE',
          serviceCategoryId: 'hair',
          serviceCount: 3,
        },
      ],
      [
        CatalogError.serviceVariantNotFound(
          ServiceId.of('svc-cut'),
          ServiceVariantId.of('long'),
        ),
        {
          errorCode: 'CATALOG_SERVICE_VARIANT_NOT_FOUND',
          serviceId: 'svc-cut',
          variantId: 'long',
        },
      ],
      [
        CatalogError.serviceVariantLimit(ServiceId.of('svc-cut'), 10),
        {
          errorCode: 'CATALOG_SERVICE_VARIANT_LIMIT',
          serviceId: 'svc-cut',
          maxCount: 10,
        },
      ],
      [
        CatalogError.serviceCoverMissing(),
        { errorCode: 'CATALOG_SERVICE_COVER_MISSING' },
      ],
      [
        CatalogError.serviceCoverInvalid(),
        { errorCode: 'CATALOG_SERVICE_COVER_INVALID' },
      ],
      [
        CatalogError.servicePhotoForbidden(ServiceId.of('svc-cut')),
        { errorCode: 'CATALOG_SERVICE_PHOTO_FORBIDDEN', serviceId: 'svc-cut' },
      ],
      [
        CatalogError.servicePhotoNotFound(ServicePhotoId.of('op-photo-1')),
        {
          errorCode: 'CATALOG_SERVICE_PHOTO_NOT_FOUND',
          servicePhotoId: 'op-photo-1',
        },
      ],
      [
        CatalogError.servicePhotoLimit(ServiceId.of('svc-cut'), 12),
        {
          errorCode: 'CATALOG_SERVICE_PHOTO_LIMIT',
          serviceId: 'svc-cut',
          maxCount: 12,
        },
      ],
      [
        CatalogError.servicePhotoUploadMissing(),
        { errorCode: 'CATALOG_SERVICE_PHOTO_UPLOAD_MISSING' },
      ],
      [
        CatalogError.servicePhotoInvalid(),
        { errorCode: 'CATALOG_SERVICE_PHOTO_INVALID' },
      ],
      [
        CatalogError.servicePhotoVisitPhotoNotFound(),
        { errorCode: 'CATALOG_SERVICE_PHOTO_VISIT_PHOTO_NOT_FOUND' },
      ],
      [
        CatalogError.servicePhotoVisitMismatch(ServiceId.of('svc-cut')),
        {
          errorCode: 'CATALOG_SERVICE_PHOTO_VISIT_MISMATCH',
          serviceId: 'svc-cut',
        },
      ],
      [
        CatalogError.servicePhotoNoClient(),
        { errorCode: 'CATALOG_SERVICE_PHOTO_NO_CLIENT' },
      ],
      [
        CatalogError.scheduleNotAfterToday(
          localDate('2027-03-01'),
          localDate('2027-03-01'),
        ),
        {
          errorCode: 'CATALOG_SCHEDULE_NOT_AFTER_TODAY',
          fromLocalDate: '2027-03-01',
          shopLocalDate: '2027-03-01',
        },
      ],
      [
        CatalogError.serviceNotPublished(ServiceId.of('svc-cut')),
        { errorCode: 'CATALOG_SERVICE_NOT_PUBLISHED', serviceId: 'svc-cut' },
      ],
      [
        CatalogError.serviceAlreadyPublished(ServiceId.of('svc-cut')),
        {
          errorCode: 'CATALOG_SERVICE_ALREADY_PUBLISHED',
          serviceId: 'svc-cut',
        },
      ],
      [
        CatalogError.addOnServiceNotFound(ServiceId.of('svc-gone')),
        {
          errorCode: 'CATALOG_ADD_ON_SERVICE_NOT_FOUND',
          serviceId: 'svc-gone',
        },
      ],
      [
        CatalogError.addOnOfAddOn(ServiceId.of('svc-pomade')),
        { errorCode: 'CATALOG_ADD_ON_OF_ADD_ON', serviceId: 'svc-pomade' },
      ],
      [
        CatalogError.addOnOfItself(ServiceId.of('svc-pomade')),
        { errorCode: 'CATALOG_ADD_ON_OF_ITSELF', serviceId: 'svc-pomade' },
      ],
      [
        CatalogError.addOnHasAddOns(
          ServiceId.of('svc-cut'),
          ServiceId.of('svc-pomade'),
        ),
        {
          errorCode: 'CATALOG_ADD_ON_HAS_ADD_ONS',
          serviceId: 'svc-cut',
          addOnServiceId: 'svc-pomade',
        },
      ],
    ];
    expect(cases).toHaveLength(Object.keys(CatalogErrorCode).length);
    for (const [built, expected] of cases) {
      expect(built).toEqual(expected);
    }
  });

  it('is() narrows by errorCode', () => {
    const error: CatalogError = CatalogError.serviceUnknownVariantTerms(
      'ivan',
      'xl',
    );
    expect(
      CatalogError.is(error, CatalogErrorCode.ServiceUnknownVariantTerms),
    ).toBe(true);
    expect(CatalogError.is(error, CatalogErrorCode.IdEmpty)).toBe(false);
    if (CatalogError.is(error, CatalogErrorCode.ServiceUnknownVariantTerms)) {
      expect(error.variantId).toBe('xl');
    }
  });
});
