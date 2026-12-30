import { PhotoOrigin } from '@creativo/domains/catalog/components';
import { Result, UtcEpochMs } from '@creativo/domains/foundation/primitives';
import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import type { AppointmentPhotoPorts } from '@creativo/domains/customers/ports';
import { PagingSystem } from '@creativo/domains/foundation/systems';
import { byString, stream } from '@creativo/domains/contracts/testing';

/**
 * `APPOINTMENT_PHOTO_PORTS` — `appointmentPhotos` in `photos`, written IN
 * PLACE: a visit's photos (every origin, ascending by `takenAtUtcMs`, stably
 * — the adapter's order), a save (by id), a delete, a
 * client record's newest `limit` SHOTS (`photoOrigin == SHOT`,
 * `takenAtUtcMs desc`, ties by id desc as Firestore breaks them; nothing
 * for a `limit` under one — index #22's query), the shots per visit — and
 * the upload, which stores nothing and answers today's object path
 * `appointmentPhotos/{appointmentId}/{id}` and a `memory://` URL of it.
 * Library pictures adopted onto a visit are stored like any photo and
 * answered exactly where the adapter answers them
 * (`PhotoOrigin.countsForClient`), so a fixture never sets them aside by
 * hand.
 */
export function memoryAppointmentPhotoPorts(
  photos: AppointmentPhoto[],
): AppointmentPhotoPorts {
  const isShot = (entry: AppointmentPhoto): boolean =>
    PhotoOrigin.countsForClient(entry.photoOrigin);
  return {
    // Ascending by the instant taken, stably — the adapter's `byTaken` order.
    observeAppointmentPhotos: (appointmentId) =>
      stream(() =>
        photos
          .filter((entry) => entry.appointmentId === appointmentId)
          .sort((a, b) => UtcEpochMs.compare(a.takenAtUtcMs, b.takenAtUtcMs)),
      ),
    beginPhotoUpload: async () => Result.ok(undefined),
    saveAppointmentPhoto: async (photo) => {
      const at = photos.findIndex((entry) => entry.id === photo.id);
      if (at >= 0) photos.splice(at, 1, photo);
      else photos.push(photo);
      return Result.ok(undefined);
    },
    deleteAppointmentPhoto: async (photo) => {
      const at = photos.findIndex((entry) => entry.id === photo.id);
      if (at >= 0) photos.splice(at, 1);
      return Result.ok(undefined);
    },
    listClientPhotos: async (clientCustomerId, limit) =>
      Result.ok(
        limit >= 1
          ? photos
              .filter(
                (entry) =>
                  entry.clientCustomerId === clientCustomerId && isShot(entry),
              )
              .sort(
                (a, b) =>
                  UtcEpochMs.compare(b.takenAtUtcMs, a.takenAtUtcMs) ||
                  byString(b.id, a.id),
              )
              .slice(0, PagingSystem.pageSize(limit))
          : [],
      ),
    countPhotosByAppointment: async (appointmentIds) =>
      Result.ok(
        appointmentIds.map(
          (appointmentId) =>
            photos.filter(
              (entry) => entry.appointmentId === appointmentId && isShot(entry),
            ).length,
        ),
      ),
    uploadPhotoBytes: async (photo) => {
      const path = `appointmentPhotos/${photo.appointmentId}/${photo.id}`;
      return Result.ok({ path, url: `memory://${path}` });
    },
  };
}
