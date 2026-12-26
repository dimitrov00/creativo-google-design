import { describe, expect, it } from 'vitest';
import { MediaRef } from '@creativo/domains/contracts/components';
import { BarberId, ServiceId } from '@creativo/domains/foundation/primitives';
import {
  barberFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { deepFreeze, unwrapOk } from '@creativo/domains/contracts/testing';
import { ServiceCoverSystem } from '@creativo/domains/catalog/systems';
import { StoredMediaSystem } from './stored-media.system';

/*
 * A stored photo read back: a record's flat cover or avatar fields as the
 * reference the media resolver reads — none, or a refused one, is null.
 */

const MEDIA = unwrapOk(
  MediaRef.parse({
    mediaId: 'op-photo-0001',
    mediaPath: 'media/services/cut/op-photo-0001',
    mediaWidth: 1200,
    mediaHeight: 1500,
    mediaBlurhash: null,
    ...MediaRef.centerFocus(),
  }),
);

const COVERED = serviceFixture({
  id: ServiceId.of('cut'),
  ...ServiceCoverSystem.coverOf(MEDIA),
});

const FACE = barberFixture({
  id: BarberId.of('ivan'),
  avatarMediaId: MEDIA.mediaId,
  avatarMediaPath: MEDIA.mediaPath,
  avatarMediaWidth: MEDIA.mediaWidth,
  avatarMediaHeight: MEDIA.mediaHeight,
  avatarMediaBlurhash: MEDIA.mediaBlurhash,
  avatarMediaFocalX: MEDIA.mediaFocalX,
  avatarMediaFocalY: MEDIA.mediaFocalY,
});

describe('StoredMediaSystem.coverRefOf — a service cover read back', () => {
  it('reads the fields back into the reference — none, or a refused one, is null', () => {
    expect(StoredMediaSystem.coverRefOf(COVERED)).toEqual(MEDIA);
    expect(
      StoredMediaSystem.coverRefOf(ServiceCoverSystem.coverOf(null)),
    ).toBeNull();
    expect(
      StoredMediaSystem.coverRefOf({ ...COVERED, coverMediaWidth: 0 }),
    ).toBeNull();
  });

  it('reads half a focal point as none', () => {
    expect(
      StoredMediaSystem.coverRefOf({ ...COVERED, coverMediaFocalY: null }),
    ).toEqual({ ...MEDIA, mediaFocalX: null, mediaFocalY: null });
  });
});

describe('StoredMediaSystem.avatarRefOf — a barber face read back', () => {
  it('reads the face back into the reference — none, or a refused one, is null', () => {
    expect(StoredMediaSystem.avatarRefOf(FACE)).toEqual(MEDIA);
    expect(
      StoredMediaSystem.avatarRefOf(barberFixture({ id: BarberId.of('ivan') })),
    ).toBeNull();
    expect(
      StoredMediaSystem.avatarRefOf({ ...FACE, avatarMediaWidth: 0 }),
    ).toBeNull();
  });

  it('reads half a focal point as none', () => {
    expect(
      StoredMediaSystem.avatarRefOf({
        ...FACE,
        avatarMediaFocalX: 0.5,
        avatarMediaFocalY: null,
      }),
    ).toEqual({ ...MEDIA, mediaFocalX: null, mediaFocalY: null });
  });
});

describe('StoredMediaSystem — purity', () => {
  it('is pure: same input → same output, inputs untouched', () => {
    const cover = deepFreeze({ ...COVERED });
    const face = deepFreeze({ ...FACE });
    expect(StoredMediaSystem.coverRefOf(cover)).toEqual(
      StoredMediaSystem.coverRefOf(cover),
    );
    expect(StoredMediaSystem.avatarRefOf(face)).toEqual(
      StoredMediaSystem.avatarRefOf(face),
    );
  });
});
