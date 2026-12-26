import { describe, expect, it } from 'vitest';
import { ServicePhotoId } from '@creativo/domains/foundation/primitives';
import { deepFreeze } from '@creativo/domains/contracts/testing';
import { servicePhotoFixture } from '@creativo/domains/catalog/testing';
import { ServiceGallerySystem } from './service-gallery.system';

const photoAt = (id: string, sortOrder: number) =>
  servicePhotoFixture({ id: ServicePhotoId.of(id), sortOrder });

describe('ServiceGallerySystem.ordered', () => {
  it('by place, then by id — one order for every reader, the input untouched', () => {
    const photos = deepFreeze([
      photoAt('p-c', 2),
      photoAt('p-b', 1),
      photoAt('p-a', 1),
      photoAt('p-d', 0),
    ]);
    expect(
      ServiceGallerySystem.ordered(photos).map((photo) => photo.id),
    ).toEqual(['p-d', 'p-a', 'p-b', 'p-c']);
    expect(photos.map((photo) => photo.id)).toEqual([
      'p-c',
      'p-b',
      'p-a',
      'p-d',
    ]);
  });

  it('answers an empty gallery empty, and one photo as it is', () => {
    expect(ServiceGallerySystem.ordered([])).toEqual([]);
    const one = photoAt('p-a', 7);
    expect(ServiceGallerySystem.ordered([one])).toEqual([one]);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const gallery = deepFreeze([photoAt('p-b', 1), photoAt('p-a', 0)]);
    const once = ServiceGallerySystem.ordered(gallery);
    expect(ServiceGallerySystem.ordered(gallery)).toEqual(once);
    expect(once).not.toBe(gallery);
  });
});
