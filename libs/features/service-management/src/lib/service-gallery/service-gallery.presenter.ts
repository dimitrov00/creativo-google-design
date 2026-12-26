import { ServicePhotoStatus } from '@creativo/domains/catalog/components';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import type { GalleryTileVm } from './service-gallery.vm';

/** The gallery's words, in the page's language. */
export type GalleryWords = {
  /** The mark on a waiting photo — «Чака съгласие». */
  readonly waiting: string;
  /** A photo at `place` (from 1) of `count` — «Снимка 2 от 5». */
  readonly photo: (place: number, count: number) => string;
  /** A waiting one — «Снимка 2 от 5, чака съгласие на клиента». */
  readonly photoWaiting: (place: number, count: number) => string;
};

/** What the service sheet's gallery is worded from. */
export type GalleryTilesInput = {
  /** The gallery's photos, by place (`ServiceGallerySystem.ordered`). */
  readonly photos: readonly ServicePhoto[];
  /** A photo's resolved address; `null` while there is none. */
  readonly urlOf: (photo: ServicePhoto) => string | null;
  /** Whether the signed-in account may take a photo out (`ServicePhotoSystem.mayRemove`). */
  readonly removable: (photo: ServicePhoto) => boolean;
  readonly words: GalleryWords;
};

/**
 * The gallery, worded (Law 10): each photo as its tile — its picture, a
 * waiting photo's mark and the name it is read by. A photo waits when its
 * lifecycle says so (`servicePhotoStatus`, which the consent trigger
 * keeps); who may remove one is `ServicePhotoSystem.mayRemove`'s answer,
 * handed in.
 */
export function galleryTilesVm(
  input: GalleryTilesInput,
): readonly GalleryTileVm[] {
  const { photos, words } = input;
  const count = photos.length;
  return photos.map((photo, index) => {
    const waiting =
      photo.servicePhotoStatus === ServicePhotoStatus.AwaitingConsent;
    return {
      photoId: photo.id,
      url: input.urlOf(photo),
      badge: waiting ? words.waiting : null,
      accessibleName: waiting
        ? words.photoWaiting(index + 1, count)
        : words.photo(index + 1, count),
      removable: input.removable(photo),
    };
  });
}
