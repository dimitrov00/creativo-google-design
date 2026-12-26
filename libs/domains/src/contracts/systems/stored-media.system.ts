import { MediaRef } from '@creativo/domains/contracts/components';
import type { Barber } from '@creativo/domains/team/entities';
import type { ServiceCover } from '@creativo/domains/catalog/entities';

/**
 * StoredMediaSystem — A STORED PHOTO READ BACK: the flat `coverMedia*` /
 * `avatarMedia*` fields a record holds (N9: all `null` together) as the
 * `MediaRef` the media resolver reads, through the edge guard
 * (`MediaRef.parse`: a malformed stored ref never reaches Storage). `null`
 * with no photo, or one the guard refuses; half a focal point is none, as
 * the stored ref always read.
 *
 * A light system of its own, apart from the upload rules
 * (`ServiceCoverSystem`, `BarberPhotoSystem`): every route that shows a
 * cover or a face reads through here, and does not load what an upload
 * checks (`tools/verify/bundle/budgets.json`).
 */
export const StoredMediaSystem = {
  /** The cover the service's fields hold — `ServiceCoverSystem.coverOf` read back. */
  coverRefOf(cover: ServiceCover): MediaRef | null {
    if (
      cover.coverMediaId === null ||
      cover.coverMediaPath === null ||
      cover.coverMediaWidth === null ||
      cover.coverMediaHeight === null
    ) {
      return null;
    }
    const focused =
      cover.coverMediaFocalX !== null && cover.coverMediaFocalY !== null;
    const ref = MediaRef.parse({
      mediaId: cover.coverMediaId,
      mediaPath: cover.coverMediaPath,
      mediaWidth: cover.coverMediaWidth,
      mediaHeight: cover.coverMediaHeight,
      mediaBlurhash: cover.coverMediaBlurhash,
      mediaFocalX: focused ? cover.coverMediaFocalX : null,
      mediaFocalY: focused ? cover.coverMediaFocalY : null,
    });
    return ref.ok ? ref.value : null;
  },

  /** The face the barber's avatar fields hold — {@link coverRefOf}'s twin for `avatarMedia*`. */
  avatarRefOf(barber: Barber): MediaRef | null {
    if (
      barber.avatarMediaId === null ||
      barber.avatarMediaPath === null ||
      barber.avatarMediaWidth === null ||
      barber.avatarMediaHeight === null
    ) {
      return null;
    }
    const focused =
      barber.avatarMediaFocalX !== null && barber.avatarMediaFocalY !== null;
    const ref = MediaRef.parse({
      mediaId: barber.avatarMediaId,
      mediaPath: barber.avatarMediaPath,
      mediaWidth: barber.avatarMediaWidth,
      mediaHeight: barber.avatarMediaHeight,
      mediaBlurhash: barber.avatarMediaBlurhash,
      mediaFocalX: focused ? barber.avatarMediaFocalX : null,
      mediaFocalY: focused ? barber.avatarMediaFocalY : null,
    });
    return ref.ok ? ref.value : null;
  },
} as const;
