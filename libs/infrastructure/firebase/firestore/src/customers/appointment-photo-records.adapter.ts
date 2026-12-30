import {
  type Firestore,
  type QueryConstraint,
  collection,
  deleteDoc,
  doc,
  limit,
  orderBy,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { map } from 'rxjs';
import { attemptWrite, observeQuery, readQuery } from '../internal/observe';
import type { AppointmentPhotoDocumentPorts } from '@creativo/domains/customers/ports';
import {
  type AppointmentId,
  Result,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { PhotoOrigin } from '@creativo/domains/catalog/components';
import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import { Collections } from '@creativo/domains/contracts/entities';
/** Firestore's cap on the values of one `in` filter. */
const IN_FILTER_MAX = 30;

const PHOTOS = Collections.AppointmentPhotos;

/** Ascending by the instant taken — the order a visit's strip reads in. */
const byTaken = (a: AppointmentPhoto, b: AppointmentPhoto): number =>
  UtcEpochMs.compare(a.takenAtUtcMs, b.takenAtUtcMs);

/** `ids`, each once, in chunks one `in` filter can carry. */
function chunksOf(
  ids: readonly AppointmentId[],
): readonly (readonly AppointmentId[])[] {
  const distinct = [...new Set(ids)];
  const chunks: AppointmentId[][] = [];
  for (let start = 0; start < distinct.length; start += IN_FILTER_MAX) {
    chunks.push(distinct.slice(start, start + IN_FILTER_MAX));
  }
  return chunks;
}

/** Staff-only visit photo records. The stored URL avoids a separate lookup per photo. */
export const appointmentPhotoDocumentPorts = (
  db: Firestore,
): AppointmentPhotoDocumentPorts => {
  const photos = collection(db, PHOTOS);
  const readPhotos = (...constraints: readonly QueryConstraint[]) =>
    // unbounded-ok: each caller supplies a limit or one batch of appointment IDs
    readQuery<AppointmentPhoto>(query(photos, ...constraints), PHOTOS);
  return {
    // unbounded-ok: the hand-taken photos of a single visit
    observeAppointmentPhotos: (appointmentId) =>
      observeQuery<AppointmentPhoto>(
        query(photos, where('appointmentId', '==', appointmentId)),
        PHOTOS,
      ).pipe(
        map((answer) =>
          answer.ok ? Result.ok([...answer.value].sort(byTaken)) : answer,
        ),
      ),
    beginPhotoUpload: ({ id, ...body }) =>
      attemptWrite(`${Collections.AppointmentPhotoUploads}/${id}`, () =>
        setDoc(doc(db, Collections.AppointmentPhotoUploads, id), body),
      ),
    saveAppointmentPhoto: (photo) => {
      const { id, ...body } = photo;
      return attemptWrite(`${PHOTOS}/${id}`, () => {
        const target = doc(db, PHOTOS, id);
        if (photo.photoOrigin !== PhotoOrigin.Shot) return setDoc(target, body);
        const batch = writeBatch(db);
        batch.set(target, body);
        batch.delete(doc(db, Collections.AppointmentPhotoUploads, id));
        return batch.commit();
      });
    },
    deletePhotoRecord: (photo) =>
      attemptWrite(`${PHOTOS}/${photo.id}`, () =>
        deleteDoc(doc(db, PHOTOS, photo.id)),
      ),
    /**
     * A client's newest photos across visits, the visits' own shots only —
     * `clientCustomerId ==`, `photoOrigin == SHOT`, `takenAtUtcMs` desc
     * (index #22; the `orderBy` is what makes `limit` keep the newest). The
     * origin — the one `PhotoOrigin.countsForClient` admits — is a filter of
     * the query, never of the answer: a library picture adopted onto a visit
     * takes none of the `max` places. No room, no read.
     */
    listClientPhotos: async (clientCustomerId, max) => {
      if (!(max >= 1)) return Result.ok([]);
      return readPhotos(
        where('clientCustomerId', '==', clientCustomerId),
        where('photoOrigin', '==', PhotoOrigin.Shot),
        orderBy('takenAtUtcMs', 'desc'),
        limit(Math.floor(max)),
      );
    },

    /**
     * How many of its own shots each visit holds — `appointmentId in`,
     * thirty ids a query (single-field), counted here. Positions preserved:
     * `out[i]` counts `appointmentIds[i]`; an id is asked once however often
     * it is listed. No ids, no read.
     */
    countPhotosByAppointment: async (appointmentIds) => {
      const reads = await Promise.all(
        chunksOf(appointmentIds).map((batch) =>
          readPhotos(where('appointmentId', 'in', batch)),
        ),
      );
      const counts = new Map<AppointmentId, number>();
      for (const read of reads) {
        if (!read.ok) return read;
        for (const photo of read.value) {
          if (PhotoOrigin.countsForClient(photo.photoOrigin)) {
            counts.set(
              photo.appointmentId,
              (counts.get(photo.appointmentId) ?? 0) + 1,
            );
          }
        }
      }
      return Result.ok(appointmentIds.map((id) => counts.get(id) ?? 0));
    },
  };
};
