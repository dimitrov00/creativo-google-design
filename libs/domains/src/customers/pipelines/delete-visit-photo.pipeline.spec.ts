import { describe, expect, it, vi } from 'vitest';
import { PhotoOrigin } from '@creativo/domains/catalog/components';
import { Result } from '@creativo/domains/foundation/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { visitPhotoFixture } from '@creativo/domains/catalog/testing';
import { deleteVisitPhoto } from './delete-visit-photo.pipeline';

describe('deleteVisitPhoto', () => {
  const shot = visitPhotoFixture();
  const ok = Result.ok(undefined);
  const failure = Result.err(RepositoryError.writeFailed(shot.path, 'denied'));
  it('only removes an owned image after the record delete completes', async () => {
    const order: string[] = [];
    const remove = deleteVisitPhoto({
      deletePhotoRecord: async () => {
        await Promise.resolve();
        order.push('record');
        return ok;
      },
      deletePhotoBytes: async () => {
        order.push('bytes');
        return ok;
      },
    });
    expect(await remove(shot)).toEqual(ok);
    expect(order).toEqual(['record', 'bytes']);
  });
  it('removes a reference to a gallery image without touching the original', async () => {
    const photo = visitPhotoFixture({
      photoOrigin: PhotoOrigin.Library,
      path: '/work/gallery.jpg',
    });
    const deletePhotoBytes = vi.fn(async () => ok);
    const deletePhotoRecord = vi.fn(async () => ok);
    expect(
      await deleteVisitPhoto({ deletePhotoRecord, deletePhotoBytes })(photo),
    ).toEqual(ok);
    expect(deletePhotoRecord).toHaveBeenCalledWith(photo);
    expect(deletePhotoBytes).not.toHaveBeenCalled();
  });
  it('preserves the file if the record was not removed', async () => {
    const deletePhotoBytes = vi.fn(async () => ok);
    expect(
      await deleteVisitPhoto({
        deletePhotoRecord: async () => failure,
        deletePhotoBytes,
      })(shot),
    ).toEqual(failure);
    expect(deletePhotoBytes).not.toHaveBeenCalled();
  });
  it('propagates a real object deletion failure', async () => {
    expect(
      await deleteVisitPhoto({
        deletePhotoRecord: async () => ok,
        deletePhotoBytes: async () => failure,
      })(shot),
    ).toEqual(failure);
  });
});
