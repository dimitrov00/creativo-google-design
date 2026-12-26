import type { Firestore } from 'firebase-admin/firestore';
import { Collections } from '@creativo/domains/contracts/entities';
import { RepositoryErrorCode } from '@creativo/domains/contracts/errors';
import {
  CustomerId,
  ServicePhotoId,
} from '@creativo/domains/foundation/primitives';
import { servicePhotoFixture } from '@creativo/domains/catalog/testing';
import { createProjectionFirestore } from '../test-support/fake-projection-firestore';
import { firestoreServicePhotoPorts } from './firestore-service-photos.adapter';
import { bodyOf } from './store-answer';

/*
 * One client's gallery photos: `servicePhotos where subjectCustomerId ==`,
 * at most the limit handed in, each body spread as stored beside its id;
 * a failed read names the collection, never the client.
 */

const P = CustomerId.of('cus-p');
const Q = CustomerId.of('cus-q');

function seeded(photos: readonly ReturnType<typeof servicePhotoFixture>[]) {
  const docs: Record<string, Record<string, unknown>> = {};
  for (const photo of photos) {
    docs[`${Collections.ServicePhotos}/${photo.id}`] = bodyOf(photo);
  }
  return createProjectionFirestore(docs).db as unknown as Firestore;
}

describe('firestoreServicePhotoPorts.listServicePhotosOfClient', () => {
  const mine = servicePhotoFixture({
    id: ServicePhotoId.of('op-p-1'),
    subjectCustomerId: P,
  });
  const alsoMine = servicePhotoFixture({
    id: ServicePhotoId.of('op-p-2'),
    subjectCustomerId: P,
  });
  const theirs = servicePhotoFixture({
    id: ServicePhotoId.of('op-q-1'),
    subjectCustomerId: Q,
  });
  const shopOwn = servicePhotoFixture({ id: ServicePhotoId.of('op-shop') });

  it('answers the photos that show the client — and no one else’s, nor the shop’s own', async () => {
    const db = seeded([mine, alsoMine, theirs, shopOwn]);
    const read = await firestoreServicePhotoPorts(db).listServicePhotosOfClient(
      P,
      10,
    );
    expect(read.ok).toBe(true);
    const ids = read.ok ? read.value.map((photo) => photo.id).sort() : [];
    expect(ids).toEqual(['op-p-1', 'op-p-2']);
    expect(read.ok ? read.value.find((p) => p.id === mine.id) : null).toEqual(
      mine,
    );
  });

  it('reads at most the limit it is handed', async () => {
    const db = seeded([mine, alsoMine]);
    const read = await firestoreServicePhotoPorts(db).listServicePhotosOfClient(
      P,
      1,
    );
    expect(read.ok ? read.value : null).toHaveLength(1);
  });

  it('a read that throws is a failed read naming the collection only', async () => {
    const db = {
      collection: () => {
        throw Object.assign(new Error('boom cus-p'), { code: 'unavailable' });
      },
    } as unknown as Firestore;
    const read = await firestoreServicePhotoPorts(db).listServicePhotosOfClient(
      P,
      10,
    );
    expect(read).toMatchObject({
      ok: false,
      error: {
        errorCode: RepositoryErrorCode.ReadFailed,
        path: Collections.ServicePhotos,
      },
    });
    expect(JSON.stringify(read)).not.toContain('cus-p');
  });
});
