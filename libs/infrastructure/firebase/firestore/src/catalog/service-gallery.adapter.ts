import {
  type Firestore,
  collection,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { ServicePhotoStatus } from '@creativo/domains/catalog/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import type {
  ServiceGalleryReadPorts,
  ServiceGalleryStaffReadPorts,
} from '@creativo/domains/catalog/ports';
import { ServicePhotoSystem } from '@creativo/domains/catalog/systems';
import { observeQuery } from '../internal/observe';

/**
 * A service's gallery, live (`docs/designs/catalogue-editor.md`
 * «Gallery») — `servicePhotos where serviceId ==`, by `sortOrder`.
 *
 * - `serviceGalleryReadPorts` — the PUBLISHED photos only, at most a
 *   gallery's twelve: the query names `servicePhotoStatus == 'PUBLISHED'`
 *   (index `serviceId`, `servicePhotoStatus`, `sortOrder`), which the read
 *   rule proves for anyone — the client's service sheet.
 * - `serviceGalleryStaffReadPorts` — every photo, a waiting one too, at
 *   most twelve and one (index `serviceId`, `sortOrder`): staff only, the
 *   Services page and the visit.
 */
export const serviceGalleryReadPorts = (
  db: Firestore,
): ServiceGalleryReadPorts => ({
  observePublishedServicePhotos: (serviceId) =>
    observeQuery<ServicePhoto>(
      query(
        collection(db, Collections.ServicePhotos),
        where('serviceId', '==', serviceId),
        where('servicePhotoStatus', '==', ServicePhotoStatus.Published),
        orderBy('sortOrder'),
        limit(ServicePhotoSystem.MAX_PER_SERVICE),
      ),
      Collections.ServicePhotos,
    ),
});

export const serviceGalleryStaffReadPorts = (
  db: Firestore,
): ServiceGalleryStaffReadPorts => ({
  observeServiceGallery: (serviceId) =>
    observeQuery<ServicePhoto>(
      query(
        collection(db, Collections.ServicePhotos),
        where('serviceId', '==', serviceId),
        orderBy('sortOrder'),
        limit(ServicePhotoSystem.MAX_PER_SERVICE + 1),
      ),
      Collections.ServicePhotos,
    ),
});
