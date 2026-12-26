import { expect, it, vi } from 'vitest';
import { memoryAppointmentPhotoPorts } from '@creativo/domains/customers/testing';
import { visitPhotoFixture } from '@creativo/domains/catalog/testing';
import { Result } from '@creativo/domains/foundation/primitives';
import { bindAppointmentPhotos } from './appointment-photos.binding';

it('exposes only the coordinated delete and retains the document reader', async () => {
  const photo = visitPhotoFixture();
  const {
    deleteAppointmentPhoto: deletePhotoRecord,
    uploadPhotoBytes,
    ...records
  } = memoryAppointmentPhotoPorts([photo]);
  const deletePhotoBytes = vi.fn(async () => Result.ok(undefined));
  const bound = bindAppointmentPhotos(
    { ...records, deletePhotoRecord },
    { deletePhotoBytes },
  );
  expect(await bound.deleteAppointmentPhoto(photo)).toEqual(
    Result.ok(undefined),
  );
  expect(deletePhotoBytes).toHaveBeenCalledWith(photo);
  expect(await bound.countPhotosByAppointment([photo.appointmentId])).toEqual(
    Result.ok([0]),
  );
  expect(bound).not.toHaveProperty('deletePhotoRecord');
  expect(bound).not.toHaveProperty('deletePhotoBytes');
  expect(Object.values(bound)).not.toContain(uploadPhotoBytes);
});
