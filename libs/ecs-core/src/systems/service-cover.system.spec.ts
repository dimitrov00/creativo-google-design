import { describe, expect, it } from 'vitest';
import { MediaRef, StoredObjectFacts } from '@core/components';
import { MediaRefId, OperationId, ServiceId, UserId } from '@core/primitives';
import { CatalogErrorCode } from '@core/errors';
import { deepFreeze, serviceFixture, unwrapErr, unwrapOk } from '@core/testing';
import { ServiceCoverSystem } from './service-cover.system';

/*
 * A service's ONE cover: where the staged bytes are, what the service will
 * hold, whether an upload is a picture the shop shows, what a change
 * writes, and which object it leaves behind.
 */

const OWNER = UserId.of('u-owner');
const CUT = ServiceId.of('cut');
const OP = OperationId.of('op-cover-0001');

const INPUT = {
  callerUserId: OWNER,
  serviceId: CUT,
  operationId: OP,
  stagedName: 'a1b2c3d4-staged',
  mediaWidth: 1200,
  mediaHeight: 1500,
};

describe('ServiceCoverSystem.planOf — where the bytes are and what the service will hold', () => {
  it('reads the staged file under the CALLER’S own folder, and names the new object after the act, centred', () => {
    expect(unwrapOk(ServiceCoverSystem.planOf(INPUT))).toEqual({
      stagedPath: `pending/${OWNER}/a1b2c3d4-staged`,
      media: {
        mediaId: MediaRefId.of(OP),
        mediaPath: `media/services/${CUT}/${OP}`,
        mediaWidth: 1200,
        mediaHeight: 1500,
        mediaBlurhash: null,
        ...MediaRef.centerFocus(),
      },
    });
  });

  it('refuses a staged name that is not one plain segment — nothing that climbs or nests', () => {
    for (const stagedName of ['../avatars', 'a/b/c/d/e/f', 'short', '']) {
      expect(
        unwrapErr(ServiceCoverSystem.planOf({ ...INPUT, stagedName })),
      ).toEqual({
        errorCode: CatalogErrorCode.EditInvalidInput,
        field: 'stagedName',
      });
    }
  });

  it('refuses a size that is not positive whole pixels within the bound, naming the axis', () => {
    expect(
      unwrapErr(ServiceCoverSystem.planOf({ ...INPUT, mediaWidth: 0 })),
    ).toEqual({
      errorCode: CatalogErrorCode.EditInvalidInput,
      field: 'mediaWidth',
    });
    expect(
      unwrapErr(ServiceCoverSystem.planOf({ ...INPUT, mediaHeight: 12.5 })),
    ).toEqual({
      errorCode: CatalogErrorCode.EditInvalidInput,
      field: 'mediaHeight',
    });
    expect(
      unwrapErr(ServiceCoverSystem.planOf({ ...INPUT, mediaWidth: 20_001 })),
    ).toEqual({
      errorCode: CatalogErrorCode.EditInvalidInput,
      field: 'mediaWidth',
    });
    expect(ServiceCoverSystem.planOf({ ...INPUT, mediaWidth: 20_000 }).ok).toBe(
      true,
    );
  });

  it('a replay of the act names the same object', () => {
    expect(unwrapOk(ServiceCoverSystem.planOf(INPUT)).media.mediaPath).toBe(
      unwrapOk(
        ServiceCoverSystem.planOf({ ...INPUT, stagedName: 'other-staged' }),
      ).media.mediaPath,
    );
  });
});

describe('ServiceCoverSystem.admitObject — a picture the shop shows', () => {
  it('takes a JPEG, a PNG and a WebP up to the limit', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(
        ServiceCoverSystem.admitObject(
          StoredObjectFacts.unmeasured(ServiceCoverSystem.MAX_BYTES, type),
        ).ok,
      ).toBe(true);
    }
  });

  it('refuses what is no such image, an empty object and one over the limit', () => {
    const refused = [
      StoredObjectFacts.unmeasured(1000, 'image/gif'),
      StoredObjectFacts.unmeasured(1000, null),
      StoredObjectFacts.unmeasured(0, 'image/jpeg'),
      StoredObjectFacts.unmeasured(
        ServiceCoverSystem.MAX_BYTES + 1,
        'image/jpeg',
      ),
    ];
    for (const facts of refused) {
      expect(unwrapErr(ServiceCoverSystem.admitObject(facts))).toEqual({
        errorCode: CatalogErrorCode.ServiceCoverInvalid,
      });
    }
  });
});

describe('ServiceCoverSystem — what a change writes and leaves behind', () => {
  const media = unwrapOk(ServiceCoverSystem.planOf(INPUT)).media;
  const covered = serviceFixture({
    id: CUT,
    ...ServiceCoverSystem.coverOf(media),
  });

  it('coverOf flattens a reference into the seven fields — none is all null', () => {
    expect(ServiceCoverSystem.coverOf(media)).toEqual({
      coverMediaId: media.mediaId,
      coverMediaPath: media.mediaPath,
      coverMediaWidth: 1200,
      coverMediaHeight: 1500,
      coverMediaBlurhash: null,
      coverMediaFocalX: 0.5,
      coverMediaFocalY: 0.5,
    });
    expect(Object.values(ServiceCoverSystem.coverOf(null))).toEqual(
      Array(7).fill(null),
    );
  });

  it('changeOf names only the fields that differ, ascending, with their values', () => {
    const change = ServiceCoverSystem.changeOf(
      serviceFixture({ id: CUT }),
      ServiceCoverSystem.coverOf(media),
    );
    expect(change.fields).toEqual([
      'coverMediaFocalX',
      'coverMediaFocalY',
      'coverMediaHeight',
      'coverMediaId',
      'coverMediaPath',
      'coverMediaWidth',
    ]);
    expect(change.values).toEqual({
      coverMediaFocalX: 0.5,
      coverMediaFocalY: 0.5,
      coverMediaHeight: 1500,
      coverMediaId: media.mediaId,
      coverMediaPath: media.mediaPath,
      coverMediaWidth: 1200,
    });
    expect(
      ServiceCoverSystem.changeOf(covered, ServiceCoverSystem.coverOf(media))
        .fields,
    ).toEqual([]);
  });

  it('replacedPathOf names the service’s own older cover, and nothing else', () => {
    const older = `media/services/${CUT}/op-older`;
    const own = serviceFixture({
      id: CUT,
      coverMediaPath: older,
    });
    expect(ServiceCoverSystem.replacedPathOf(own, media.mediaPath)).toBe(older);
    expect(ServiceCoverSystem.replacedPathOf(own, null)).toBe(older);
    expect(ServiceCoverSystem.replacedPathOf(own, older)).toBeNull();
    // The seed's picture, kept outside the folder, is nobody's to delete.
    const seeded = serviceFixture({
      id: CUT,
      coverMediaPath: 'services/cut.jpg',
    });
    expect(ServiceCoverSystem.replacedPathOf(seeded, null)).toBeNull();
    // Another service's folder is not this one's.
    const elsewhere = serviceFixture({
      id: CUT,
      coverMediaPath: 'media/services/fade/op-older',
    });
    expect(ServiceCoverSystem.replacedPathOf(elsewhere, null)).toBeNull();
    expect(
      ServiceCoverSystem.replacedPathOf(serviceFixture({ id: CUT }), null),
    ).toBeNull();
  });

  it('refOf reads the fields back into the reference — none, or a refused one, is null', () => {
    expect(ServiceCoverSystem.refOf(ServiceCoverSystem.coverOf(media))).toEqual(
      media,
    );
    expect(ServiceCoverSystem.refOf(ServiceCoverSystem.coverOf(null))).toBe(
      null,
    );
    const covers = ServiceCoverSystem.coverOf(media);
    expect(
      ServiceCoverSystem.refOf({ ...covers, coverMediaWidth: 0 }),
    ).toBeNull();
    expect(
      ServiceCoverSystem.refOf({ ...covers, coverMediaFocalY: null }),
    ).toEqual({ ...media, mediaFocalX: null, mediaFocalY: null });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const input = deepFreeze({ ...INPUT });
    const before = deepFreeze(serviceFixture({ id: CUT }));
    const next = deepFreeze(ServiceCoverSystem.coverOf(media));
    expect(ServiceCoverSystem.planOf(input)).toEqual(
      ServiceCoverSystem.planOf(input),
    );
    expect(ServiceCoverSystem.changeOf(before, next)).toEqual(
      ServiceCoverSystem.changeOf(before, next),
    );
    expect(ServiceCoverSystem.refOf(next)).toEqual(
      ServiceCoverSystem.refOf(next),
    );
  });
});
