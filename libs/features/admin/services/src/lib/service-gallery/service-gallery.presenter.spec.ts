import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ServicePhotoLifecycle } from '@creativo/domains/catalog/components';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import {
  ServicePhotoId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import { servicePhotoFixture } from '@creativo/domains/catalog/testing';
import { type GalleryWords, galleryTilesVm } from './service-gallery.presenter';

/*
 * The service sheet's gallery, worded from the app's own catalogues — each
 * photo's mark and the name its tile is read by, in Bulgarian and English.
 */

type GalleryCatalogue = {
  readonly waiting: string;
  readonly photo: string;
  readonly photoWaiting: string;
};

/** The gallery's words in `lang`, read from the app's own catalogue. */
function wordsIn(lang: 'bg' | 'en'): GalleryWords {
  const file = resolve(
    __dirname,
    `../../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
  );
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
  const catalogue = JSON.parse(readFileSync(file, 'utf8')) as {
    readonly admin: {
      readonly services: { readonly gallery: GalleryCatalogue };
    };
  };
  const words = catalogue.admin.services.gallery;
  const placed = (template: string, place: number, count: number): string =>
    template
      .replace('{{place}}', String(place))
      .replace('{{count}}', String(count));
  return {
    waiting: words.waiting,
    photo: (place, count) => placed(words.photo, place, count),
    photoWaiting: (place, count) => placed(words.photoWaiting, place, count),
  };
}

/** Two published uploads and, between them, a visit's photo waiting for its client. */
const PHOTOS: readonly ServicePhoto[] = deepFreeze([
  servicePhotoFixture({ id: ServicePhotoId.of('p-first'), sortOrder: 0 }),
  servicePhotoFixture({
    id: ServicePhotoId.of('p-waiting'),
    sortOrder: 1,
    photoMediaPath: 'appointmentPhotos/apt-1/photo-visit-1',
    ...ServicePhotoLifecycle.awaitingConsent(
      UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -60_000),
    ),
  }),
  servicePhotoFixture({ id: ServicePhotoId.of('p-last'), sortOrder: 2 }),
]);

const urlOf = (photo: ServicePhoto): string | null =>
  photo.id === 'p-waiting' ? null : `https://media.test/${photo.id}`;

describe('galleryTilesVm', () => {
  it('words each photo by its place in Bulgarian, a waiting one marked and named so', () => {
    const tiles = galleryTilesVm({
      photos: PHOTOS,
      urlOf,
      removable: () => true,
      words: wordsIn('bg'),
    });
    expect(
      tiles.map((tile) => [tile.photoId, tile.badge, tile.accessibleName]),
    ).toEqual([
      ['p-first', null, 'Снимка 1 от 3'],
      ['p-waiting', 'Чака съгласие', 'Снимка 2 от 3, чака съгласие на клиента'],
      ['p-last', null, 'Снимка 3 от 3'],
    ]);
  });

  it('words them in English', () => {
    const tiles = galleryTilesVm({
      photos: PHOTOS,
      urlOf,
      removable: () => true,
      words: wordsIn('en'),
    });
    expect(tiles.map((tile) => [tile.badge, tile.accessibleName])).toEqual([
      [null, 'Photo 1 of 3'],
      ['Awaiting consent', "Photo 2 of 3, waiting for the client's consent"],
      [null, 'Photo 3 of 3'],
    ]);
  });

  it('carries each picture’s address — none while it has none — and who may take it out, as handed in', () => {
    const tiles = galleryTilesVm({
      photos: PHOTOS,
      urlOf,
      removable: (photo) => photo.id !== 'p-last',
      words: wordsIn('bg'),
    });
    expect(tiles.map((tile) => [tile.url, tile.removable])).toEqual([
      ['https://media.test/p-first', true],
      [null, true],
      ['https://media.test/p-last', false],
    ]);
  });

  it('an empty gallery is no tiles', () => {
    expect(
      galleryTilesVm({
        photos: [],
        urlOf,
        removable: () => true,
        words: wordsIn('bg'),
      }),
    ).toEqual([]);
  });
});
