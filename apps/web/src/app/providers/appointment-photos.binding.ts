import { deleteVisitPhoto } from '@creativo/domains/customers/pipelines';
import type {
  AppointmentPhotoDocumentPorts,
  AppointmentPhotoRecordPorts,
  DeletePhotoBytesPorts,
} from '@creativo/domains/customers/ports';

/** Keep the record-facing API unchanged and the two underlying delete operations private. */
export function bindAppointmentPhotos(
  documents: AppointmentPhotoDocumentPorts,
  objects: DeletePhotoBytesPorts,
): AppointmentPhotoRecordPorts {
  const { deletePhotoRecord, ...records } = documents;
  return {
    ...records,
    deleteAppointmentPhoto: deleteVisitPhoto({
      deletePhotoRecord,
      deletePhotoBytes: objects.deletePhotoBytes,
    }),
  };
}
