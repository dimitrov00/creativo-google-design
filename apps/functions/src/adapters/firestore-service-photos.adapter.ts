import type { Firestore } from 'firebase-admin/firestore';
import { Collections } from '@creativo/domains/contracts/entities';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import type { ClientServicePhotoPorts } from '@creativo/domains/catalog/ports';
import { Result } from '@creativo/domains/foundation/primitives';
import { readFailed } from './store-answer';

/**
 * One client's service gallery photos (`ClientServicePhotoPorts`) —
 * `servicePhotos where subjectCustomerId ==`, the automatic single-field
 * index, at most `limit`: the consent trigger's read
 * (`syncServicePhotoConsent`) and the erasure's and the export's
 * (`docs/designs/catalogue-editor.md` «Gallery»). Bodies spread as stored
 * (`{ id, ...data }`, Law 5 — zero mapping); a failure names the
 * collection only, never the client.
 */
export const firestoreServicePhotoPorts = (
  db: Firestore,
): ClientServicePhotoPorts => ({
  listServicePhotosOfClient: async (customerId, limit) => {
    const path = Collections.ServicePhotos;
    try {
      const snap = await db
        .collection(path)
        .where('subjectCustomerId', '==', customerId)
        .limit(limit)
        .get();
      return Result.ok(
        snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as ServicePhoto),
      );
    } catch (error) {
      return Result.err(readFailed(path, error));
    }
  },
});
