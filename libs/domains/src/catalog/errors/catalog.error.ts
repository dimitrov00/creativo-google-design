import {
  BarberId,
  type Currency,
  type LocalDate,
  type Locale,
  type LocationId,
  type ServiceCategoryId,
  type ServiceId,
  type ServicePhotoId,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import type { MoneyError } from '@creativo/domains/foundation/errors';

/**
 * The catalog context's error codes — the codes of the legacy catalog
 * domain lib's `*.errors.ts` (deleted in Phase 4b), SCREAMING_SNAKE with the
 * `CATALOG_` prefix (Law 7.5, flatten-spec §4.2; the legacy dotted
 * `catalog.service.invalid_duration` is now `CATALOG_SERVICE_INVALID_DURATION`):
 * the `DomainError` subclasses collapse into this one dictionary of flat
 * structs discriminated by `errorCode`. Every other field is an i18n
 * parameter, so each one is an i18n-safe scalar (infrastructure Q5); the UI
 * resolves `errors.<errorCode>`.
 *
 * Raised by the catalogue edge guards — `LocalizedText.parse`,
 * `MediaRef.parse`, `GeoPoint.parse`, `ServiceTerms.parse`,
 * `BarberOffering.parse`, `DayHours.parseWeek`, `VenuePhone.of` — and, for
 * the entity-level checks (sort orders, handle, years of experience, map
 * URL), by whichever edge validates a whole catalogue document. The bundle
 * and zone refusals that had no producer are gone (OR-22): no admin
 * location writer exists, and a stored zone is read through
 * `CATALOG_LOCATION_ZONE_UNKNOWN`.
 */
export const CatalogErrorCode = {
  /** A blank id where a catalogue id was required (`idType` names which). */
  IdEmpty: 'CATALOG_ID_EMPTY',
  /** One locale of a `LocalizedText` is blank. */
  LocalizedTextFieldEmpty: 'CATALOG_LOCALIZED_TEXT_FIELD_EMPTY',
  /** A `MediaRef` with a blank Storage path. */
  MediaRefEmptyPath: 'CATALOG_MEDIA_REF_EMPTY_PATH',
  /** A `MediaRef` width or height that is not a positive integer. */
  MediaRefInvalidDimension: 'CATALOG_MEDIA_REF_INVALID_DIMENSION',
  /** A focal point outside 0..1 on either axis. */
  MediaRefFocalPointOutOfRange: 'CATALOG_MEDIA_REF_FOCAL_POINT_OUT_OF_RANGE',
  /** A venue phone whose display text is blank. */
  VenuePhoneBlankDisplay: 'CATALOG_VENUE_PHONE_BLANK_DISPLAY',
  /** A barber with a blank handle. */
  BarberEmptyHandle: 'CATALOG_BARBER_EMPTY_HANDLE',
  /** Years of experience that are not a non-negative integer. */
  BarberInvalidYearsExperience: 'CATALOG_BARBER_INVALID_YEARS_EXPERIENCE',
  BarberInvalidSortOrder: 'CATALOG_BARBER_INVALID_SORT_ORDER',
  ServiceCategoryInvalidSortOrder:
    'CATALOG_SERVICE_CATEGORY_INVALID_SORT_ORDER',
  /**
   * A duration that is not a positive integer of minutes — and, as in the
   * legacy `ServiceTerms.create`, a setup or cleanup pad that is not a
   * non-negative integer (`rawValue` is the offending figure).
   */
  ServiceInvalidDuration: 'CATALOG_SERVICE_INVALID_DURATION',
  ServiceInvalidSortOrder: 'CATALOG_SERVICE_INVALID_SORT_ORDER',
  /** An offering prices a variant its service does not declare. */
  ServiceUnknownVariantTerms: 'CATALOG_SERVICE_UNKNOWN_VARIANT_TERMS',
  /** An offering prices one variant twice. */
  ServiceDuplicateVariantTerms: 'CATALOG_SERVICE_DUPLICATE_VARIANT_TERMS',
  /** A service declares one variant id twice. */
  ServiceDuplicateVariant: 'CATALOG_SERVICE_DUPLICATE_VARIANT',
  /** A service lists one barber's offering twice. */
  ServiceDuplicateOffering: 'CATALOG_SERVICE_DUPLICATE_OFFERING',
  /** A price on the terms matrix in a currency other than the base terms'. */
  ServiceMixedCurrencyTerms: 'CATALOG_SERVICE_MIXED_CURRENCY_TERMS',
  /** Latitude outside −90..90 or longitude outside −180..180. */
  LocationInvalidGeoCoordinate: 'CATALOG_LOCATION_INVALID_GEO_COORDINATE',
  LocationInvalidSortOrder: 'CATALOG_LOCATION_INVALID_SORT_ORDER',
  /** A map link that is not an absolute URL. */
  LocationInvalidMapUrl: 'CATALOG_LOCATION_INVALID_MAP_URL',
  /** Opening hours that are not exactly seven days, Monday first. */
  LocationInvalidHoursLength: 'CATALOG_LOCATION_INVALID_HOURS_LENGTH',
  /**
   * An opening-hours figure off the clock: an opening that is not a minute
   * of the day (00:00–23:59), or a close that is not an exclusive end
   * (00:01–24:00 — 24:00 is a shop open until midnight).
   */
  LocationInvalidTimeOfDay: 'CATALOG_LOCATION_INVALID_TIME_OF_DAY',
  /** An open day whose closing time is not after its opening time. */
  LocationInvalidHoursRange: 'CATALOG_LOCATION_INVALID_HOURS_RANGE',
  /**
   * No zone can be read for a boundary: neither the named location nor the
   * deployment's default one is stored (`resolveShopZone`, Phase 4a 4A-11).
   */
  LocationZoneUnknown: 'CATALOG_LOCATION_ZONE_UNKNOWN',
  /*
   * The catalogue editor (`editCatalog`, `docs/designs/catalogue-editor.md`):
   * who may act, what was asked, and what the stored catalogue refuses.
   */
  /** `editCatalog` was reached without a signed-in session. */
  EditUnauthenticated: 'CATALOG_EDIT_UNAUTHENTICATED',
  /** The caller's account holds no role that edits the catalogue (`Roles.CATALOG`). */
  EditForbidden: 'CATALOG_EDIT_FORBIDDEN',
  /** A malformed `editCatalog` request — `field` names the first unreadable one. */
  EditInvalidInput: 'CATALOG_EDIT_INVALID_INPUT',
  /** A name or description longer than its bound (`field`, `maxLength`). */
  TextTooLong: 'CATALOG_TEXT_TOO_LONG',
  /** The service an edit names is not stored. */
  ServiceNotFound: 'CATALOG_SERVICE_NOT_FOUND',
  /** The category an edit names — or a service is put in — is not stored. */
  CategoryNotFound: 'CATALOG_CATEGORY_NOT_FOUND',
  /** A category still holds services (archived ones too), so it is not removed. */
  CategoryInUse: 'CATALOG_CATEGORY_IN_USE',
  /** The variant an edit names is not one its service declares (removed meanwhile). */
  ServiceVariantNotFound: 'CATALOG_SERVICE_VARIANT_NOT_FOUND',
  /** The service already declares as many variants as one may hold (`maxCount`). */
  ServiceVariantLimit: 'CATALOG_SERVICE_VARIANT_LIMIT',
  /** A service's cover names a staged upload that is not there (never sent, or already taken). */
  ServiceCoverMissing: 'CATALOG_SERVICE_COVER_MISSING',
  /** A service's cover is no picture the shop shows: not an image, empty, too large, or unmeasured. */
  ServiceCoverInvalid: 'CATALOG_SERVICE_COVER_INVALID',
  /*
   * A service's gallery (`editServiceGallery`, `docs/designs/catalogue-editor.md`
   * «Gallery»): who may add to which service, and what a photo must be.
   */
  /**
   * The caller may not change this service's gallery: a barber who does not
   * perform it, or one removing or reordering what is not theirs to.
   */
  ServicePhotoForbidden: 'CATALOG_SERVICE_PHOTO_FORBIDDEN',
  /** The gallery photo an act names is not stored (removed meanwhile). */
  ServicePhotoNotFound: 'CATALOG_SERVICE_PHOTO_NOT_FOUND',
  /** The service's gallery already holds as many photos as one may (`maxCount`). */
  ServicePhotoLimit: 'CATALOG_SERVICE_PHOTO_LIMIT',
  /** A gallery photo names a staged upload that is not there (never sent, or already taken). */
  ServicePhotoUploadMissing: 'CATALOG_SERVICE_PHOTO_UPLOAD_MISSING',
  /** A gallery photo is no picture the shop shows: not an image, empty, too large, or unmeasured. */
  ServicePhotoInvalid: 'CATALOG_SERVICE_PHOTO_INVALID',
  /** The visit photo an act names is gone, or is no picture taken at the visit. */
  ServicePhotoVisitPhotoNotFound: 'CATALOG_SERVICE_PHOTO_VISIT_PHOTO_NOT_FOUND',
  /** The visit had no seat of this service, or none the calling barber did. */
  ServicePhotoVisitMismatch: 'CATALOG_SERVICE_PHOTO_VISIT_MISMATCH',
  /** The visit photo names no client record, so nobody can agree to showing it. */
  ServicePhotoNoClient: 'CATALOG_SERVICE_PHOTO_NO_CLIENT',
  /**
   * A change scheduled for a day that is not after today on every shop's
   * wall clock (`fromLocalDate`; `shopLocalDate` the latest shop's today,
   * `null` with no shop to read a day from): what starts today is saved now.
   */
  ScheduleNotAfterToday: 'CATALOG_SCHEDULE_NOT_AFTER_TODAY',
  /*
   * A new service before it is published
   * (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`).
   */
  /**
   * The act needs a published service — archived or restored, a draft of a
   * change, a change scheduled, a gallery photo — and this one is still a
   * draft or upcoming: its own fields are saved as they are.
   */
  ServiceNotPublished: 'CATALOG_SERVICE_NOT_PUBLISHED',
  /**
   * The act is for a service not published yet — launched, its launch
   * called off, thrown away — and this one has been: clients may have
   * booked it.
   */
  ServiceAlreadyPublished: 'CATALOG_SERVICE_ALREADY_PUBLISHED',
  /*
   * An add-on (`upsellOnly`), sold only beside the services it is offered
   * with (`offeredWith`, empty for every service — `docs/designs/catalogue-editor.md`
   * «Add-ons»).
   */
  /** An add-on is offered with a service that is not stored (`serviceId`). */
  AddOnServiceNotFound: 'CATALOG_ADD_ON_SERVICE_NOT_FOUND',
  /** An add-on is offered with another add-on (`serviceId`): only a service sold on its own carries one. */
  AddOnOfAddOn: 'CATALOG_ADD_ON_OF_ADD_ON',
  /** A service is offered as an add-on to itself. */
  AddOnOfItself: 'CATALOG_ADD_ON_OF_ITSELF',
  /**
   * A service would become an add-on while another add-on is offered with it
   * by name (`addOnServiceId`, the first such): it would be an add-on of an
   * add-on.
   */
  AddOnHasAddOns: 'CATALOG_ADD_ON_HAS_ADD_ONS',
} as const;
export type CatalogErrorCode =
  (typeof CatalogErrorCode)[keyof typeof CatalogErrorCode];

/** Which side of a `MediaRef` failed `CATALOG_MEDIA_REF_INVALID_DIMENSION`. */
export const MediaDimension = {
  Width: 'WIDTH',
  Height: 'HEIGHT',
} as const;
export type MediaDimension =
  (typeof MediaDimension)[keyof typeof MediaDimension];

/** Which coordinate failed `CATALOG_LOCATION_INVALID_GEO_COORDINATE`. */
export const GeoAxis = {
  Lat: 'LAT',
  Lng: 'LNG',
} as const;
export type GeoAxis = (typeof GeoAxis)[keyof typeof GeoAxis];

export type CatalogError =
  | CatalogError.IdEmpty
  | CatalogError.LocalizedTextFieldEmpty
  | CatalogError.MediaRefEmptyPath
  | CatalogError.MediaRefInvalidDimension
  | CatalogError.MediaRefFocalPointOutOfRange
  | CatalogError.VenuePhoneBlankDisplay
  | CatalogError.BarberEmptyHandle
  | CatalogError.BarberInvalidYearsExperience
  | CatalogError.BarberInvalidSortOrder
  | CatalogError.ServiceCategoryInvalidSortOrder
  | CatalogError.ServiceInvalidDuration
  | CatalogError.ServiceInvalidSortOrder
  | CatalogError.ServiceUnknownVariantTerms
  | CatalogError.ServiceDuplicateVariantTerms
  | CatalogError.ServiceDuplicateVariant
  | CatalogError.ServiceDuplicateOffering
  | CatalogError.ServiceMixedCurrencyTerms
  | CatalogError.LocationInvalidGeoCoordinate
  | CatalogError.LocationInvalidSortOrder
  | CatalogError.LocationInvalidMapUrl
  | CatalogError.LocationInvalidHoursLength
  | CatalogError.LocationInvalidTimeOfDay
  | CatalogError.LocationInvalidHoursRange
  | CatalogError.LocationZoneUnknown
  | CatalogError.EditUnauthenticated
  | CatalogError.EditForbidden
  | CatalogError.EditInvalidInput
  | CatalogError.TextTooLong
  | CatalogError.ServiceNotFound
  | CatalogError.CategoryNotFound
  | CatalogError.CategoryInUse
  | CatalogError.ServiceVariantNotFound
  | CatalogError.ServiceVariantLimit
  | CatalogError.ServiceCoverMissing
  | CatalogError.ServiceCoverInvalid
  | CatalogError.ServicePhotoForbidden
  | CatalogError.ServicePhotoNotFound
  | CatalogError.ServicePhotoLimit
  | CatalogError.ServicePhotoUploadMissing
  | CatalogError.ServicePhotoInvalid
  | CatalogError.ServicePhotoVisitPhotoNotFound
  | CatalogError.ServicePhotoVisitMismatch
  | CatalogError.ServicePhotoNoClient
  | CatalogError.ScheduleNotAfterToday
  | CatalogError.ServiceNotPublished
  | CatalogError.ServiceAlreadyPublished
  | CatalogError.AddOnServiceNotFound
  | CatalogError.AddOnOfAddOn
  | CatalogError.AddOnOfItself
  | CatalogError.AddOnHasAddOns;

export const CatalogError = {
  idEmpty(idType: string): CatalogError.IdEmpty {
    return { errorCode: CatalogErrorCode.IdEmpty, idType };
  },
  localizedTextFieldEmpty(
    locale: Locale,
  ): CatalogError.LocalizedTextFieldEmpty {
    return { errorCode: CatalogErrorCode.LocalizedTextFieldEmpty, locale };
  },
  mediaRefEmptyPath(): CatalogError.MediaRefEmptyPath {
    return { errorCode: CatalogErrorCode.MediaRefEmptyPath };
  },
  mediaRefInvalidDimension(
    mediaDimension: MediaDimension,
    rawValue: number,
  ): CatalogError.MediaRefInvalidDimension {
    return {
      errorCode: CatalogErrorCode.MediaRefInvalidDimension,
      mediaDimension,
      rawValue,
    };
  },
  mediaRefFocalPointOutOfRange(
    x: number,
    y: number,
  ): CatalogError.MediaRefFocalPointOutOfRange {
    return { errorCode: CatalogErrorCode.MediaRefFocalPointOutOfRange, x, y };
  },
  venuePhoneBlankDisplay(): CatalogError.VenuePhoneBlankDisplay {
    return { errorCode: CatalogErrorCode.VenuePhoneBlankDisplay };
  },
  barberEmptyHandle(): CatalogError.BarberEmptyHandle {
    return { errorCode: CatalogErrorCode.BarberEmptyHandle };
  },
  barberInvalidYearsExperience(
    rawValue: number,
  ): CatalogError.BarberInvalidYearsExperience {
    return {
      errorCode: CatalogErrorCode.BarberInvalidYearsExperience,
      rawValue,
    };
  },
  barberInvalidSortOrder(
    rawValue: number,
  ): CatalogError.BarberInvalidSortOrder {
    return { errorCode: CatalogErrorCode.BarberInvalidSortOrder, rawValue };
  },
  serviceCategoryInvalidSortOrder(
    rawValue: number,
  ): CatalogError.ServiceCategoryInvalidSortOrder {
    return {
      errorCode: CatalogErrorCode.ServiceCategoryInvalidSortOrder,
      rawValue,
    };
  },
  serviceInvalidDuration(
    rawValue: number,
  ): CatalogError.ServiceInvalidDuration {
    return { errorCode: CatalogErrorCode.ServiceInvalidDuration, rawValue };
  },
  serviceInvalidSortOrder(
    rawValue: number,
  ): CatalogError.ServiceInvalidSortOrder {
    return { errorCode: CatalogErrorCode.ServiceInvalidSortOrder, rawValue };
  },
  /** The raw ids are echoed as authored (i18n params), under their brands. */
  serviceUnknownVariantTerms(
    barberId: string,
    variantId: string,
  ): CatalogError.ServiceUnknownVariantTerms {
    return {
      errorCode: CatalogErrorCode.ServiceUnknownVariantTerms,
      barberId: BarberId.of(barberId),
      variantId: ServiceVariantId.of(variantId),
    };
  },
  serviceDuplicateVariantTerms(
    barberId: string,
    variantId: string,
  ): CatalogError.ServiceDuplicateVariantTerms {
    return {
      errorCode: CatalogErrorCode.ServiceDuplicateVariantTerms,
      barberId: BarberId.of(barberId),
      variantId: ServiceVariantId.of(variantId),
    };
  },
  serviceDuplicateVariant(
    variantId: string,
  ): CatalogError.ServiceDuplicateVariant {
    return {
      errorCode: CatalogErrorCode.ServiceDuplicateVariant,
      variantId: ServiceVariantId.of(variantId),
    };
  },
  serviceDuplicateOffering(
    barberId: string,
  ): CatalogError.ServiceDuplicateOffering {
    return {
      errorCode: CatalogErrorCode.ServiceDuplicateOffering,
      barberId: BarberId.of(barberId),
    };
  },
  serviceMixedCurrencyTerms(
    expected: Currency,
    found: Currency,
  ): CatalogError.ServiceMixedCurrencyTerms {
    return {
      errorCode: CatalogErrorCode.ServiceMixedCurrencyTerms,
      expected,
      found,
    };
  },
  locationInvalidGeoCoordinate(
    geoAxis: GeoAxis,
    rawValue: number,
  ): CatalogError.LocationInvalidGeoCoordinate {
    return {
      errorCode: CatalogErrorCode.LocationInvalidGeoCoordinate,
      geoAxis,
      rawValue,
    };
  },
  locationInvalidSortOrder(
    rawValue: number,
  ): CatalogError.LocationInvalidSortOrder {
    return { errorCode: CatalogErrorCode.LocationInvalidSortOrder, rawValue };
  },
  locationInvalidMapUrl(rawValue: string): CatalogError.LocationInvalidMapUrl {
    return { errorCode: CatalogErrorCode.LocationInvalidMapUrl, rawValue };
  },
  locationInvalidHoursLength(
    rawLength: number,
  ): CatalogError.LocationInvalidHoursLength {
    return {
      errorCode: CatalogErrorCode.LocationInvalidHoursLength,
      rawLength,
    };
  },
  locationInvalidTimeOfDay(
    rawValue: string,
  ): CatalogError.LocationInvalidTimeOfDay {
    return { errorCode: CatalogErrorCode.LocationInvalidTimeOfDay, rawValue };
  },
  locationInvalidHoursRange(
    dayIndex: number,
  ): CatalogError.LocationInvalidHoursRange {
    return { errorCode: CatalogErrorCode.LocationInvalidHoursRange, dayIndex };
  },
  /** `locationId` — the location last asked for (the default one when the named one was absent). */
  locationZoneUnknown(
    locationId: LocationId,
  ): CatalogError.LocationZoneUnknown {
    return { errorCode: CatalogErrorCode.LocationZoneUnknown, locationId };
  },

  editUnauthenticated(): CatalogError.EditUnauthenticated {
    return { errorCode: CatalogErrorCode.EditUnauthenticated };
  },
  editForbidden(): CatalogError.EditForbidden {
    return { errorCode: CatalogErrorCode.EditForbidden };
  },
  /** `field` — the first field of the request that could not be read. */
  editInvalidInput(field: string): CatalogError.EditInvalidInput {
    return { errorCode: CatalogErrorCode.EditInvalidInput, field };
  },
  /** `field` — `name` or `description`; `maxLength` — its bound in characters. */
  textTooLong(field: string, maxLength: number): CatalogError.TextTooLong {
    return { errorCode: CatalogErrorCode.TextTooLong, field, maxLength };
  },
  serviceNotFound(serviceId: ServiceId): CatalogError.ServiceNotFound {
    return { errorCode: CatalogErrorCode.ServiceNotFound, serviceId };
  },
  categoryNotFound(
    serviceCategoryId: ServiceCategoryId,
  ): CatalogError.CategoryNotFound {
    return { errorCode: CatalogErrorCode.CategoryNotFound, serviceCategoryId };
  },
  /** `serviceCount` — how many services, archived ones included, the category still holds. */
  categoryInUse(
    serviceCategoryId: ServiceCategoryId,
    serviceCount: number,
  ): CatalogError.CategoryInUse {
    return {
      errorCode: CatalogErrorCode.CategoryInUse,
      serviceCategoryId,
      serviceCount,
    };
  },
  serviceVariantNotFound(
    serviceId: ServiceId,
    variantId: ServiceVariantId,
  ): CatalogError.ServiceVariantNotFound {
    return {
      errorCode: CatalogErrorCode.ServiceVariantNotFound,
      serviceId,
      variantId,
    };
  },
  /** `maxCount` — how many variants one service may declare. */
  serviceVariantLimit(
    serviceId: ServiceId,
    maxCount: number,
  ): CatalogError.ServiceVariantLimit {
    return {
      errorCode: CatalogErrorCode.ServiceVariantLimit,
      serviceId,
      maxCount,
    };
  },
  serviceCoverMissing(): CatalogError.ServiceCoverMissing {
    return { errorCode: CatalogErrorCode.ServiceCoverMissing };
  },
  serviceCoverInvalid(): CatalogError.ServiceCoverInvalid {
    return { errorCode: CatalogErrorCode.ServiceCoverInvalid };
  },
  servicePhotoForbidden(
    serviceId: ServiceId,
  ): CatalogError.ServicePhotoForbidden {
    return { errorCode: CatalogErrorCode.ServicePhotoForbidden, serviceId };
  },
  servicePhotoNotFound(
    servicePhotoId: ServicePhotoId,
  ): CatalogError.ServicePhotoNotFound {
    return {
      errorCode: CatalogErrorCode.ServicePhotoNotFound,
      servicePhotoId,
    };
  },
  /** `maxCount` — how many photos one service's gallery may hold. */
  servicePhotoLimit(
    serviceId: ServiceId,
    maxCount: number,
  ): CatalogError.ServicePhotoLimit {
    return {
      errorCode: CatalogErrorCode.ServicePhotoLimit,
      serviceId,
      maxCount,
    };
  },
  servicePhotoUploadMissing(): CatalogError.ServicePhotoUploadMissing {
    return { errorCode: CatalogErrorCode.ServicePhotoUploadMissing };
  },
  servicePhotoInvalid(): CatalogError.ServicePhotoInvalid {
    return { errorCode: CatalogErrorCode.ServicePhotoInvalid };
  },
  servicePhotoVisitPhotoNotFound(): CatalogError.ServicePhotoVisitPhotoNotFound {
    return { errorCode: CatalogErrorCode.ServicePhotoVisitPhotoNotFound };
  },
  servicePhotoVisitMismatch(
    serviceId: ServiceId,
  ): CatalogError.ServicePhotoVisitMismatch {
    return {
      errorCode: CatalogErrorCode.ServicePhotoVisitMismatch,
      serviceId,
    };
  },
  servicePhotoNoClient(): CatalogError.ServicePhotoNoClient {
    return { errorCode: CatalogErrorCode.ServicePhotoNoClient };
  },
  /** `shopLocalDate` — the latest shop's today, `null` with no shop to read one from. */
  scheduleNotAfterToday(
    fromLocalDate: LocalDate,
    shopLocalDate: LocalDate | null,
  ): CatalogError.ScheduleNotAfterToday {
    return {
      errorCode: CatalogErrorCode.ScheduleNotAfterToday,
      fromLocalDate,
      shopLocalDate,
    };
  },
  serviceNotPublished(serviceId: ServiceId): CatalogError.ServiceNotPublished {
    return { errorCode: CatalogErrorCode.ServiceNotPublished, serviceId };
  },
  serviceAlreadyPublished(
    serviceId: ServiceId,
  ): CatalogError.ServiceAlreadyPublished {
    return { errorCode: CatalogErrorCode.ServiceAlreadyPublished, serviceId };
  },
  addOnServiceNotFound(
    serviceId: ServiceId,
  ): CatalogError.AddOnServiceNotFound {
    return { errorCode: CatalogErrorCode.AddOnServiceNotFound, serviceId };
  },
  addOnOfAddOn(serviceId: ServiceId): CatalogError.AddOnOfAddOn {
    return { errorCode: CatalogErrorCode.AddOnOfAddOn, serviceId };
  },
  addOnOfItself(serviceId: ServiceId): CatalogError.AddOnOfItself {
    return { errorCode: CatalogErrorCode.AddOnOfItself, serviceId };
  },
  addOnHasAddOns(
    serviceId: ServiceId,
    addOnServiceId: ServiceId,
  ): CatalogError.AddOnHasAddOns {
    return {
      errorCode: CatalogErrorCode.AddOnHasAddOns,
      serviceId,
      addOnServiceId,
    };
  },

  /** Narrows an error to one code — `CatalogError.is(e, CatalogErrorCode.IdEmpty)`. */
  is<C extends CatalogErrorCode>(
    error: CatalogError,
    errorCode: C,
  ): error is Extract<CatalogError, { readonly errorCode: C }> {
    return error.errorCode === errorCode;
  },
} as const;

export namespace CatalogError {
  export type IdEmpty = {
    readonly errorCode: typeof CatalogErrorCode.IdEmpty;
    /** The id type that was blank, e.g. `'ServiceId'`, `'MediaRefId'`. */
    readonly idType: string;
  };
  export type LocalizedTextFieldEmpty = {
    readonly errorCode: typeof CatalogErrorCode.LocalizedTextFieldEmpty;
    readonly locale: Locale;
  };
  export type MediaRefEmptyPath = {
    readonly errorCode: typeof CatalogErrorCode.MediaRefEmptyPath;
  };
  export type MediaRefInvalidDimension = {
    readonly errorCode: typeof CatalogErrorCode.MediaRefInvalidDimension;
    readonly mediaDimension: MediaDimension;
    readonly rawValue: number;
  };
  export type MediaRefFocalPointOutOfRange = {
    readonly errorCode: typeof CatalogErrorCode.MediaRefFocalPointOutOfRange;
    readonly x: number;
    readonly y: number;
  };
  export type VenuePhoneBlankDisplay = {
    readonly errorCode: typeof CatalogErrorCode.VenuePhoneBlankDisplay;
  };
  export type BarberEmptyHandle = {
    readonly errorCode: typeof CatalogErrorCode.BarberEmptyHandle;
  };
  export type BarberInvalidYearsExperience = {
    readonly errorCode: typeof CatalogErrorCode.BarberInvalidYearsExperience;
    readonly rawValue: number;
  };
  export type BarberInvalidSortOrder = {
    readonly errorCode: typeof CatalogErrorCode.BarberInvalidSortOrder;
    readonly rawValue: number;
  };
  export type ServiceCategoryInvalidSortOrder = {
    readonly errorCode: typeof CatalogErrorCode.ServiceCategoryInvalidSortOrder;
    readonly rawValue: number;
  };
  export type ServiceInvalidDuration = {
    readonly errorCode: typeof CatalogErrorCode.ServiceInvalidDuration;
    readonly rawValue: number;
  };
  export type ServiceInvalidSortOrder = {
    readonly errorCode: typeof CatalogErrorCode.ServiceInvalidSortOrder;
    readonly rawValue: number;
  };
  export type ServiceUnknownVariantTerms = {
    readonly errorCode: typeof CatalogErrorCode.ServiceUnknownVariantTerms;
    readonly barberId: BarberId;
    readonly variantId: ServiceVariantId;
  };
  export type ServiceDuplicateVariantTerms = {
    readonly errorCode: typeof CatalogErrorCode.ServiceDuplicateVariantTerms;
    readonly barberId: BarberId;
    readonly variantId: ServiceVariantId;
  };
  export type ServiceDuplicateVariant = {
    readonly errorCode: typeof CatalogErrorCode.ServiceDuplicateVariant;
    readonly variantId: ServiceVariantId;
  };
  export type ServiceDuplicateOffering = {
    readonly errorCode: typeof CatalogErrorCode.ServiceDuplicateOffering;
    readonly barberId: BarberId;
  };
  export type ServiceMixedCurrencyTerms = {
    readonly errorCode: typeof CatalogErrorCode.ServiceMixedCurrencyTerms;
    /** The base terms' currency. */
    readonly expected: Currency;
    /** The first other currency met on the matrix. */
    readonly found: Currency;
  };
  export type LocationInvalidGeoCoordinate = {
    readonly errorCode: typeof CatalogErrorCode.LocationInvalidGeoCoordinate;
    readonly geoAxis: GeoAxis;
    readonly rawValue: number;
  };
  export type LocationInvalidSortOrder = {
    readonly errorCode: typeof CatalogErrorCode.LocationInvalidSortOrder;
    readonly rawValue: number;
  };
  export type LocationInvalidMapUrl = {
    readonly errorCode: typeof CatalogErrorCode.LocationInvalidMapUrl;
    readonly rawValue: string;
  };
  export type LocationInvalidHoursLength = {
    readonly errorCode: typeof CatalogErrorCode.LocationInvalidHoursLength;
    readonly rawLength: number;
  };
  export type LocationInvalidTimeOfDay = {
    readonly errorCode: typeof CatalogErrorCode.LocationInvalidTimeOfDay;
    /** The offending figure as its decimal string. */
    readonly rawValue: string;
  };
  export type LocationInvalidHoursRange = {
    readonly errorCode: typeof CatalogErrorCode.LocationInvalidHoursRange;
    /** `0` = Monday … `6` = Sunday — the index into the seven `DayHours`. */
    readonly dayIndex: number;
  };
  export type LocationZoneUnknown = {
    readonly errorCode: typeof CatalogErrorCode.LocationZoneUnknown;
    readonly locationId: LocationId;
  };
  export type EditUnauthenticated = {
    readonly errorCode: typeof CatalogErrorCode.EditUnauthenticated;
  };
  export type EditForbidden = {
    readonly errorCode: typeof CatalogErrorCode.EditForbidden;
  };
  export type EditInvalidInput = {
    readonly errorCode: typeof CatalogErrorCode.EditInvalidInput;
    readonly field: string;
  };
  export type TextTooLong = {
    readonly errorCode: typeof CatalogErrorCode.TextTooLong;
    readonly field: string;
    readonly maxLength: number;
  };
  export type ServiceNotFound = {
    readonly errorCode: typeof CatalogErrorCode.ServiceNotFound;
    readonly serviceId: ServiceId;
  };
  export type CategoryNotFound = {
    readonly errorCode: typeof CatalogErrorCode.CategoryNotFound;
    readonly serviceCategoryId: ServiceCategoryId;
  };
  export type CategoryInUse = {
    readonly errorCode: typeof CatalogErrorCode.CategoryInUse;
    readonly serviceCategoryId: ServiceCategoryId;
    readonly serviceCount: number;
  };
  export type ServiceVariantNotFound = {
    readonly errorCode: typeof CatalogErrorCode.ServiceVariantNotFound;
    readonly serviceId: ServiceId;
    readonly variantId: ServiceVariantId;
  };
  export type ServiceVariantLimit = {
    readonly errorCode: typeof CatalogErrorCode.ServiceVariantLimit;
    readonly serviceId: ServiceId;
    readonly maxCount: number;
  };
  export type ServiceCoverMissing = {
    readonly errorCode: typeof CatalogErrorCode.ServiceCoverMissing;
  };
  export type ServiceCoverInvalid = {
    readonly errorCode: typeof CatalogErrorCode.ServiceCoverInvalid;
  };
  export type ServicePhotoForbidden = {
    readonly errorCode: typeof CatalogErrorCode.ServicePhotoForbidden;
    readonly serviceId: ServiceId;
  };
  export type ServicePhotoNotFound = {
    readonly errorCode: typeof CatalogErrorCode.ServicePhotoNotFound;
    readonly servicePhotoId: ServicePhotoId;
  };
  export type ServicePhotoLimit = {
    readonly errorCode: typeof CatalogErrorCode.ServicePhotoLimit;
    readonly serviceId: ServiceId;
    readonly maxCount: number;
  };
  export type ServicePhotoUploadMissing = {
    readonly errorCode: typeof CatalogErrorCode.ServicePhotoUploadMissing;
  };
  export type ServicePhotoInvalid = {
    readonly errorCode: typeof CatalogErrorCode.ServicePhotoInvalid;
  };
  export type ServicePhotoVisitPhotoNotFound = {
    readonly errorCode: typeof CatalogErrorCode.ServicePhotoVisitPhotoNotFound;
  };
  export type ServicePhotoVisitMismatch = {
    readonly errorCode: typeof CatalogErrorCode.ServicePhotoVisitMismatch;
    readonly serviceId: ServiceId;
  };
  export type ServicePhotoNoClient = {
    readonly errorCode: typeof CatalogErrorCode.ServicePhotoNoClient;
  };
  export type ScheduleNotAfterToday = {
    readonly errorCode: typeof CatalogErrorCode.ScheduleNotAfterToday;
    readonly fromLocalDate: LocalDate;
    readonly shopLocalDate: LocalDate | null;
  };
  export type ServiceNotPublished = {
    readonly errorCode: typeof CatalogErrorCode.ServiceNotPublished;
    readonly serviceId: ServiceId;
  };
  export type ServiceAlreadyPublished = {
    readonly errorCode: typeof CatalogErrorCode.ServiceAlreadyPublished;
    readonly serviceId: ServiceId;
  };
  export type AddOnServiceNotFound = {
    readonly errorCode: typeof CatalogErrorCode.AddOnServiceNotFound;
    readonly serviceId: ServiceId;
  };
  export type AddOnOfAddOn = {
    readonly errorCode: typeof CatalogErrorCode.AddOnOfAddOn;
    readonly serviceId: ServiceId;
  };
  export type AddOnOfItself = {
    readonly errorCode: typeof CatalogErrorCode.AddOnOfItself;
    readonly serviceId: ServiceId;
  };
  export type AddOnHasAddOns = {
    readonly errorCode: typeof CatalogErrorCode.AddOnHasAddOns;
    readonly serviceId: ServiceId;
    readonly addOnServiceId: ServiceId;
  };
  /**
   * Every way a raw terms struct can fail its edge guard
   * (`ServiceTerms.parse`, `BarberOffering.parse`) — a catalogue refusal or
   * the price's own (`MONEY_*`). Homed here by pass D (D-9.1; was
   * `ServiceTermsError` in `service-terms.data.ts`).
   */
  export type Terms = CatalogError | MoneyError;
}
