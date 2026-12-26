import type { ServicePhotoId } from '@creativo/domains/foundation/primitives';

/**
 * One photo of the service sheet's gallery, as its tile prints it: the
 * picture, a waiting photo's mark, and the name the tile and its menu are
 * read by — its place, and a waiting photo's state in full.
 */
export type GalleryTileVm = {
  readonly photoId: ServicePhotoId;
  /** The picture's address; `null` draws the quiet placeholder. */
  readonly url: string | null;
  /** «Чака съгласие» on a photo waiting for its client; `null` on a published one. */
  readonly badge: string | null;
  /** «Снимка 2 от 5», and «…, чака съгласие на клиента» on a waiting one. */
  readonly accessibleName: string;
  /** Whether the signed-in account may take it out. */
  readonly removable: boolean;
};
