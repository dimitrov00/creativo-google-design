import {
  FIREBASE_FIRESTORE,
  loadFirestoreAdapters,
} from '@creativo/infrastructure/firebase/firestore';
import {
  type LazyAdapterScope,
  lazyAdapterScope,
} from '@creativo/infrastructure/ports/providers';
import { Result } from '@creativo/domains/foundation/primitives';
import {
  MediaError,
  RepositoryError,
} from '@creativo/domains/contracts/errors';

import { loadStorageAdapters } from '@creativo/infrastructure/firebase/storage';
import { environment } from '../../environments/environment';

/**
 * THE DATA LAYER LOADS ON ITS FIRST CALL, NOT AT BOOT.
 *
 * The Firestore and Storage SDKs, their two instances and every adapter over
 * them load alongside the loyalty and photo bindings on the first call of any port bound
 * to this scope; both instances live in ONE environment injector under the
 * root. Auth and Functions stay eager because the session needs them at boot.
 */
export const firebaseData = lazyAdapterScope('firebase-data', async () => {
  const [firestore, storage, loyalty, photos] = await Promise.all([
    loadFirestoreAdapters(),
    loadStorageAdapters(),
    import('./loyalty.lazy'),
    import('./appointment-photos.binding'),
  ]);
  return {
    module: { firestore, storage, loyalty, photos },
    providers: [
      firestore.provideFirestoreDb(environment.emulators),
      storage.provideFirebaseStorage(environment.emulators),
    ],
    instances: [storage.FIREBASE_STORAGE, FIREBASE_FIRESTORE],
  };
});

/** What `firebaseData` loads: the Firestore and Storage adapter modules. */
export type FirebaseDataModule =
  typeof firebaseData extends LazyAdapterScope<infer M> ? M : never;

/** Transient load-failure answer for Firestore-backed lazy ports. */
export const dataUnavailable = () => Result.err(RepositoryError.unavailable());

/** Transient load-failure answers for Storage-backed lazy ports by folder. */
export const avatarsUnavailable = () =>
  Result.err(MediaError.transient('avatars'));
export const mediaUnavailable = () => Result.err(MediaError.transient('media'));
export const stagingUnavailable = () =>
  Result.err(MediaError.transient('pending'));
export const photoBytesUnavailable = () =>
  Result.err(MediaError.transient('appointmentPhotos'));
