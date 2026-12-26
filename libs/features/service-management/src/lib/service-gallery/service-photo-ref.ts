import { MediaRef } from '@creativo/domains/contracts/components';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';

/**
 * The width a picture stored without a size is asked for. A visit's
 * picture may have been saved unmeasured, and the resolver names its one
 * rendition by the ref's width only (`media-resolve.adapter.ts`), so any
 * whole figure serves; a wire upload always carries its measured size.
 */
const UNMEASURED_PX = 1080;

/**
 * A gallery photo as the media resolver reads it — the entity stores its
 * picture flat by prefix (`photoMedia*`, as a cover's `coverMedia*`), and
 * the `MediaRef` is built at this one seam through its edge guard
 * (`MediaRef.parse`: a malformed stored path never reaches Storage).
 * The photo's id names the object: one object, one photo.
 */
export function servicePhotoRefOf(photo: ServicePhoto): MediaRef | null {
  const ref = MediaRef.parse({
    mediaId: photo.id,
    mediaPath: photo.photoMediaPath,
    mediaWidth: photo.photoMediaWidth ?? UNMEASURED_PX,
    mediaHeight: photo.photoMediaHeight ?? UNMEASURED_PX,
    mediaBlurhash: photo.photoMediaBlurhash,
    mediaFocalX: photo.photoMediaFocalX,
    mediaFocalY: photo.photoMediaFocalY,
  });
  return ref.ok ? ref.value : null;
}
