import { describe, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase/firestore';
import {
  type Result,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { FakeFirestore } from '../testing/fake-firestore';

vi.mock('firebase/firestore', async () =>
  (await import('../testing/fake-firestore')).fakeFirestoreModule(),
);

const { serviceGalleryReadPorts, serviceGalleryStaffReadPorts } =
  await import('./service-gallery.adapter');

const asDb = (fake: FakeFirestore) => fake as unknown as Firestore;

/** Everything a stream said, in order. */
function recorded<T>(stream: {
  subscribe: (next: (value: T) => void) => { unsubscribe(): void };
}) {
  const seen: T[] = [];
  const subscription = stream.subscribe((value) => seen.push(value));
  return { seen, stop: () => subscription.unsubscribe() };
}

const idsOf = (answer: Result<readonly { readonly id: string }[], unknown>) =>
  answer.ok ? answer.value.map((entity) => entity.id) : answer;

const CUT = ServiceId.of('svc-classic-cut');

const gallery = () =>
  new FakeFirestore({
    'servicePhotos/second': {
      serviceId: 'svc-classic-cut',
      servicePhotoStatus: 'PUBLISHED',
      sortOrder: 2,
    },
    'servicePhotos/first': {
      serviceId: 'svc-classic-cut',
      servicePhotoStatus: 'PUBLISHED',
      sortOrder: 0,
    },
    'servicePhotos/waiting': {
      serviceId: 'svc-classic-cut',
      servicePhotoStatus: 'AWAITING_CONSENT',
      sortOrder: 1,
    },
    'servicePhotos/beard': {
      serviceId: 'svc-beard',
      servicePhotoStatus: 'PUBLISHED',
      sortOrder: 0,
    },
  });

describe('serviceGalleryReadPorts — what a client sees under a service', () => {
  it('lists the one service’s PUBLISHED photos by sortOrder, at most twelve — the public composite', () => {
    const fake = gallery();

    const photos = recorded(
      serviceGalleryReadPorts(asDb(fake)).observePublishedServicePhotos(CUT),
    );

    expect(photos.seen.map(idsOf)).toEqual([['first', 'second']]);
    expect(fake.reads[0]?.constraints).toEqual([
      'serviceId == "svc-classic-cut"',
      'servicePhotoStatus == "PUBLISHED"',
      'orderBy sortOrder asc',
      'limit 12',
    ]);
    photos.stop();
  });
});

describe('serviceGalleryStaffReadPorts — the gallery staff arrange', () => {
  it('lists every photo of the one service, a waiting one too, by sortOrder, at most thirteen', () => {
    const fake = gallery();

    const photos = recorded(
      serviceGalleryStaffReadPorts(asDb(fake)).observeServiceGallery(CUT),
    );

    expect(photos.seen.map(idsOf)).toEqual([['first', 'waiting', 'second']]);
    expect(fake.reads[0]?.constraints).toEqual([
      'serviceId == "svc-classic-cut"',
      'orderBy sortOrder asc',
      'limit 13',
    ]);
    photos.stop();
  });
});
