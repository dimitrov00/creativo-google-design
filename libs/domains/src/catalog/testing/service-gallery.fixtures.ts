import {
  PhotoOrigin,
  ServicePhotoLifecycle,
} from '@creativo/domains/catalog/components';
import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import {
  AppointmentPhotoId,
  ServicePhotoId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';

/*
 * A service's gallery (`servicePhotos/{id}`,
 * `docs/designs/catalogue-editor.md` «Gallery»): one photo, as staff
 * uploaded it, and the visit photo a gallery photo may be taken from — the
 * specs of `ServicePhotoSystem`, the gallery's pipelines and the privacy
 * requests build on them.
 */

/** The fixture photo's id — the act that added it. */
export const FIXTURE_SERVICE_PHOTO_ID: ServicePhotoId =
  ServicePhotoId.of('op-gallery-0001');

/** The owner who added it. */
export const FIXTURE_GALLERY_OWNER: UserId = UserId.of('u-owner');

/**
 * A PUBLISHED photo of the classic cut, uploaded by the owner an hour
 * before the pinned clock: its public copy under the service's gallery
 * folder, 1200 × 1500, a centred crop, no visit and no client. Overrides
 * replace fields verbatim — pass a whole lifecycle variant
 * (`ServicePhotoLifecycle.awaitingConsent(…)`) to make one wait.
 */
export function servicePhotoFixture(
  overrides: Partial<ServicePhoto> = {},
): ServicePhoto {
  const id = overrides.id ?? FIXTURE_SERVICE_PHOTO_ID;
  const serviceId = overrides.serviceId ?? FIXTURE_IDS.service;
  const addedAtUtcMs = UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -3_600_000);
  const base: ServicePhoto = {
    id,
    serviceId,
    sortOrder: 0,
    addedByUserId: FIXTURE_GALLERY_OWNER,
    addedByBarberId: null,
    addedAtUtcMs,
    photoMediaPath: `media/services/${serviceId}/gallery/${id}`,
    photoMediaWidth: 1200,
    photoMediaHeight: 1500,
    photoMediaBlurhash: null,
    photoMediaFocalX: 0.5,
    photoMediaFocalY: 0.5,
    sourceAppointmentId: null,
    sourceAppointmentPhotoId: null,
    subjectCustomerId: null,
    ...ServicePhotoLifecycle.published(addedAtUtcMs),
  };
  // A spread of a partial union is wider than the union; the override is the
  // spec's own choice of variant (a waiting photo passes its stamp too).
  return { ...base, ...overrides } as ServicePhoto;
}

/** The fixture visit photo's id. */
export const FIXTURE_VISIT_PHOTO_ID: AppointmentPhotoId =
  AppointmentPhotoId.of('photo-visit-1');

/**
 * A photo SHOT at the fixture visit (`appointmentFixture`: the client's
 * classic cut with Ivan), linked to the client's record, 1080 × 1350, its
 * object at the visit's own staff-only path (`uploadPhotoBytes`' layout).
 * Overrides replace fields verbatim; a moved `appointmentId` or `id` moves
 * the path with it.
 */
export function visitPhotoFixture(
  overrides: Partial<AppointmentPhoto> = {},
): AppointmentPhoto {
  const id = overrides.id ?? FIXTURE_VISIT_PHOTO_ID;
  const appointmentId = overrides.appointmentId ?? FIXTURE_IDS.appointment;
  return {
    id,
    appointmentId,
    barberId: FIXTURE_IDS.barber,
    clientCustomerId: FIXTURE_IDS.customer,
    clientLabel: 'Maria Petrova',
    takenByUserId: UserId.of('u-ivan'),
    takenAtUtcMs: UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -7_200_000),
    width: 1080,
    height: 1350,
    photoOrigin: PhotoOrigin.Shot,
    label: null,
    path: `appointmentPhotos/${appointmentId}/${id}`,
    url: `https://storage.example/appointmentPhotos/${appointmentId}/${id}`,
    ...overrides,
  };
}
