import type { ServicePhotoLifecycle } from '@creativo/domains/catalog/components';
import type {
  AppointmentId,
  AppointmentPhotoId,
  BarberId,
  CustomerId,
  ServiceId,
  ServicePhotoId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * A gallery photo's identity slice: the id (the act's that added it), the
 * service whose gallery holds it, its place in that gallery, and who added
 * it and when — an account always, the barber record it is linked to when
 * the adder is a barber (`null` for the owner or a content editor).
 */
export type ServicePhotoMeta = {
  readonly id: ServicePhotoId;
  readonly serviceId: ServiceId;
  readonly sortOrder: number;
  readonly addedByUserId: UserId;
  readonly addedByBarberId: BarberId | null;
  readonly addedAtUtcMs: UtcEpochMs;
};

/**
 * The picture — the 1-to-1 media reference flattened by prefix (N9, as the
 * service's `coverMedia*`): the object it is drawn from, its size, its
 * blurhash and focal point. A published photo's object is its public copy,
 * `media/services/{serviceId}/gallery/{id}`; a waiting one's is the visit's
 * own staff-only picture, `appointmentPhotos/{appointmentId}/{photoId}`.
 * The size is `null` when the visit's picture was saved without one.
 */
export type ServicePhotoMedia = {
  readonly photoMediaPath: string;
  readonly photoMediaWidth: number | null;
  readonly photoMediaHeight: number | null;
  readonly photoMediaBlurhash: string | null;
  readonly photoMediaFocalX: number;
  readonly photoMediaFocalY: number;
};

/**
 * Where the photo came from: the visit and its picture it was taken from,
 * and the client record it shows (whose consent decides whether it may be
 * public) — `null` together for a picture staff uploaded. The link to the
 * visit stays for as long as the photo does.
 */
export type ServicePhotoSource = {
  readonly sourceAppointmentId: AppointmentId | null;
  readonly sourceAppointmentPhotoId: AppointmentPhotoId | null;
  readonly subjectCustomerId: CustomerId | null;
};

/**
 * A photo in a service's gallery — `servicePhotos/{id}`, a top-level
 * collection (Law 5: unbounded per service, though a gallery holds at most
 * `ServicePhotoSystem.MAX_PER_SERVICE`), every 1-to-1 field at the root
 * (Law 6). Anyone reads a `PUBLISHED` one; staff read them all; only the
 * callables and the consent trigger write (`firestore.rules`). The document
 * body is this type minus `id`.
 */
export type ServicePhoto = ServicePhotoMeta &
  ServicePhotoMedia &
  ServicePhotoSource &
  ServicePhotoLifecycle;
