import { ServicePhotoStatus } from '@creativo/domains/catalog/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import type {
  ClientServicePhotoPorts,
  ServiceGalleryReadPorts,
  ServiceGalleryStaffReadPorts,
} from '@creativo/domains/catalog/ports';
import { Result } from '@creativo/domains/foundation/primitives';
import { ServicePhotoSystem } from '@creativo/domains/catalog/systems';
import {
  bySortOrder,
  stream,
  type MemoryStore,
} from '@creativo/domains/contracts/testing';

/** What the gallery's read fakes read; none when omitted. */
export type ServiceGalleryState = {
  readonly servicePhotos?: readonly ServicePhoto[];
};

/**
 * `SERVICE_GALLERY_READ_PORTS` — one service's PUBLISHED photos by
 * `sortOrder`, at most a gallery's twelve, as the public query answers.
 */
export function memoryServiceGalleryReadPorts(
  state: ServiceGalleryState = {},
): ServiceGalleryReadPorts {
  return {
    observePublishedServicePhotos: (serviceId) =>
      stream(() =>
        (state.servicePhotos ?? [])
          .filter(
            (photo) =>
              photo.serviceId === serviceId &&
              photo.servicePhotoStatus === ServicePhotoStatus.Published,
          )
          .sort(bySortOrder)
          .slice(0, ServicePhotoSystem.MAX_PER_SERVICE),
      ),
  };
}

/**
 * `SERVICE_GALLERY_STAFF_READ_PORTS` — one service's every photo, a
 * waiting one too, by `sortOrder`, at most twelve and one.
 */
export function memoryServiceGalleryStaffReadPorts(
  state: ServiceGalleryState = {},
): ServiceGalleryStaffReadPorts {
  return {
    observeServiceGallery: (serviceId) =>
      stream(() =>
        (state.servicePhotos ?? [])
          .filter((photo) => photo.serviceId === serviceId)
          .sort(bySortOrder)
          .slice(0, ServicePhotoSystem.MAX_PER_SERVICE + 1),
      ),
  };
}

/**
 * `ClientServicePhotoPorts` over the given gallery photos —
 * `subjectCustomerId ==`, at most `limit`, in the order handed over.
 */
export function memoryClientServicePhotoPorts(
  photos: readonly ServicePhoto[] = [],
): ClientServicePhotoPorts {
  return {
    listServicePhotosOfClient: async (customerId, limit) =>
      Result.ok(
        photos
          .filter((photo) => photo.subjectCustomerId === customerId)
          .slice(0, limit),
      ),
  };
}

/**
 * `ClientServicePhotoPorts` over a {@link MemoryStore}: the gallery photos
 * showing a client, as the store holds them NOW — `subjectCustomerId ==`,
 * at most `limit`, insertion order. Nothing guarded.
 */
export function storeClientServicePhotoPorts(
  store: MemoryStore,
): ClientServicePhotoPorts {
  return {
    listServicePhotosOfClient: async (customerId, limit) => {
      const prefix = `${Collections.ServicePhotos}/`;
      const photos: ServicePhoto[] = [];
      for (const [key, body] of store) {
        const id = key.slice(prefix.length);
        if (!key.startsWith(prefix) || id.includes('/')) continue;
        const photo = { id, ...body } as ServicePhoto;
        if (photo.subjectCustomerId === customerId) photos.push(photo);
      }
      return Result.ok(photos.slice(0, limit));
    },
  };
}
