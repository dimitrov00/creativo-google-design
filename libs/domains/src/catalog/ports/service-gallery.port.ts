import type { Observable } from 'rxjs';
import type { PhotoConsentCall } from '@creativo/domains/customers/components';
import type { ServiceGalleryCall } from '@creativo/domains/catalog/components';
import type {
  CustomerId,
  Result,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import type { Callable } from '@creativo/domains/scheduling/ports';

/*
 * A service's gallery and a client's photo consent
 * (`docs/designs/catalogue-editor.md` «Gallery»): the web's live reads of
 * `servicePhotos`, its two callables, and the server's list of one
 * client's gallery photos — the consent trigger's and the erasure's.
 */

/**
 * Live the PUBLISHED photos of one service's gallery, `sortOrder`
 * ascending, at most `ServicePhotoSystem.MAX_PER_SERVICE` — anyone's read
 * (`firestore.rules`: a published photo is public). The client's service
 * sheet.
 */
export type ObservePublishedServicePhotos = (
  serviceId: ServiceId,
) => Observable<Result<readonly ServicePhoto[], RepositoryError>>;

/**
 * Live EVERY photo of one service's gallery, waiting ones too, `sortOrder`
 * ascending, at most `ServicePhotoSystem.MAX_PER_SERVICE + 1` — staff only
 * (`firestore.rules`). The admin's service sheet and the staff visit.
 */
export type ObserveServiceGallery = (
  serviceId: ServiceId,
) => Observable<Result<readonly ServicePhoto[], RepositoryError>>;

/**
 * `editServiceGallery` — one act on a service's gallery: a photo added
 * from a staged upload or from a visit's photo, a photo removed, the
 * gallery reordered.
 */
export type EditServiceGallery = Callable<
  ServiceGalleryCall.Edit,
  ServiceGalleryCall.Saved
>;

/**
 * `setPhotoConsent` — a client's answer to "may the shop show photos of
 * my visits?" recorded on their record: their own, or one staff name.
 */
export type SetPhotoConsent = Callable<
  PhotoConsentCall.Set,
  PhotoConsentCall.Saved
>;

/**
 * Every gallery photo showing one client (`servicePhotos where
 * subjectCustomerId ==`, the automatic single-field index), at most
 * `limit` — the consent trigger's and the erasure's read (functions).
 */
export type ListServicePhotosOfClient = (
  customerId: CustomerId,
  limit: number,
) => Promise<Result<readonly ServicePhoto[], RepositoryError>>;

// ── Focused bundles (Law 9 — composed with `&`, never sliced) ─────────────

/** A service's published photos, live — the client's service sheet (`SERVICE_GALLERY_READ_PORTS`). */
export type ServiceGalleryReadPorts = {
  readonly observePublishedServicePhotos: ObservePublishedServicePhotos;
};

/** A service's whole gallery, live — staff surfaces (`SERVICE_GALLERY_STAFF_READ_PORTS`). */
export type ServiceGalleryStaffReadPorts = {
  readonly observeServiceGallery: ObserveServiceGallery;
};

/** The gallery's one write — bound to the callable client (`SERVICE_GALLERY_EDIT_PORTS`). */
export type ServiceGalleryEditPorts = {
  readonly editServiceGallery: EditServiceGallery;
};

/** The consent's one write — bound to the callable client (`PHOTO_CONSENT_PORTS`). */
export type PhotoConsentPorts = {
  readonly setPhotoConsent: SetPhotoConsent;
};

/** One client's gallery photos — `firestoreServicePhotoPorts` (functions). */
export type ClientServicePhotoPorts = {
  readonly listServicePhotosOfClient: ListServicePhotosOfClient;
};
