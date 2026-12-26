import { PhotoOrigin } from '@creativo/domains/catalog/components';
import type {
  DeleteAppointmentPhoto,
  DeletePhotoBytesPorts,
  DeletePhotoRecordPorts,
} from '@creativo/domains/customers/ports';

export type DeleteVisitPhotoPorts = DeletePhotoRecordPorts &
  DeletePhotoBytesPorts;

/** Remove the reference first. A shared library image outlives the visit. */
export const deleteVisitPhoto =
  (ports: DeleteVisitPhotoPorts): DeleteAppointmentPhoto =>
  async (photo) => {
    const removed = await ports.deletePhotoRecord(photo);
    if (!removed.ok || !PhotoOrigin.ownsBytes(photo.photoOrigin))
      return removed;
    return ports.deletePhotoBytes(photo);
  };
