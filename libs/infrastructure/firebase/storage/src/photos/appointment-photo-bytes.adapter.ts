import {
  type FirebaseStorage,
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { Result } from '@creativo/domains/foundation/primitives';
import { Collections } from '@creativo/domains/contracts/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type { AppointmentPhotoObjectPorts } from '@creativo/domains/customers/ports';
import {
  OBJECT_NOT_FOUND,
  mediaErrorOf,
  storageErrorCode,
} from '../internal/storage-error-code';

const PHOTOS = Collections.AppointmentPhotos;

export const appointmentPhotoObjectPorts = (
  storage: FirebaseStorage,
): AppointmentPhotoObjectPorts => ({
  deletePhotoBytes: async (photo) => {
    try {
      await deleteObject(ref(storage, photo.path));
      return Result.ok(undefined);
    } catch (cause) {
      const code = storageErrorCode(cause);
      if (code === OBJECT_NOT_FOUND) return Result.ok(undefined);
      return Result.err(
        RepositoryError.writeFailed(
          photo.path,
          code ?? (cause instanceof Error ? cause.message : null),
        ),
      );
    }
  },
  /**
   * The bytes up to `appointmentPhotos/{appointmentId}/{photoId}` (today's
   * object path, byte for byte), then their download URL. The object
   * carries the photo's six facts as its own metadata (strings only),
   * under the entity's key names: `clientCustomerId` and `takenByUserId`
   * empty when absent, `takenAtUtcMs` in decimal. That `takenAtUtcMs` is
   * PROVISIONAL — the shutter press, read before the upload; the document
   * `attachVisitPhoto` saves afterwards carries the instant read once the
   * bytes are up (audit hardening L6, DEP-16: the rules' ±300 s stamp
   * window must hold however long the upload took). The limits — an image,
   * at most `storage.rules`' 8 MiB — are the caller's guard BEFORE this
   * call (`media.port.ts`), never this adapter's: whatever slips past it,
   * Storage itself refuses, answered as `MEDIA_FORBIDDEN`.
   */
  uploadPhotoBytes: async (photo, image) => {
    const path = `${PHOTOS}/${photo.appointmentId}/${photo.id}`;
    try {
      const object = ref(storage, path);
      await uploadBytes(object, image, {
        contentType: image.type,
        customMetadata: {
          appointmentId: photo.appointmentId,
          barberId: photo.barberId,
          clientCustomerId: photo.clientCustomerId ?? '',
          clientLabel: photo.clientLabel,
          takenByUserId: photo.takenByUserId ?? '',
          takenAtUtcMs: String(photo.takenAtUtcMs),
        },
      });
      return Result.ok({ path, url: await getDownloadURL(object) });
    } catch (cause) {
      return Result.err(mediaErrorOf(path, cause));
    }
  },
});
