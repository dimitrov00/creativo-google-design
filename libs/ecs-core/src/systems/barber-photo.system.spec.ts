import { describe, expect, it } from 'vitest';
import { StoredObjectFacts } from '@core/components';
import { BarberId, OperationId, UserId } from '@core/primitives';
import { TeamErrorCode } from '@core/errors';
import { barberFixture, deepFreeze, unwrapErr, unwrapOk } from '@core/testing';
import {
  type BarberPhotoInput,
  BarberPhotoSystem,
} from './barber-photo.system';

/*
 * A barber's ONE photo
 * (`docs/architecture/decisions/2026-11-15-one-photo-per-barber.md`): where
 * the staged bytes are, what the record will hold, which uploads are a
 * picture the shop shows, and what a change leaves behind.
 */

const CALLER = UserId.of('u-editor');
const IVAN = BarberId.of('ivan');
const OP = OperationId.of('operation-photo-0123456');

const input = (over: Partial<BarberPhotoInput> = {}): BarberPhotoInput =>
  deepFreeze({
    callerUserId: CALLER,
    barberId: IVAN,
    operationId: OP,
    stagedName: 'a1b2c3d4-staged',
    mediaWidth: 1200,
    mediaHeight: 1600,
    ...over,
  });

describe('BarberPhotoSystem.planOf — where the bytes are and what the record will hold', () => {
  it('reads the staged file under the CALLER’S own folder, and names the new object after the act', () => {
    expect(unwrapOk(BarberPhotoSystem.planOf(input()))).toEqual({
      stagedPath: 'pending/u-editor/a1b2c3d4-staged',
      media: {
        mediaId: OP,
        mediaPath: `media/barbers/ivan/${OP}`,
        mediaWidth: 1200,
        mediaHeight: 1600,
        mediaBlurhash: null,
        mediaFocalX: 0.5,
        mediaFocalY: 0.5,
      },
    });
  });

  it('refuses a staged name that is not one plain segment — nothing that climbs or nests', () => {
    for (const stagedName of [
      '../u-other/secret-file',
      'folder/file-name',
      'short',
      '',
      'name with spaces',
      'x'.repeat(65),
    ]) {
      expect(
        unwrapErr(BarberPhotoSystem.planOf(input({ stagedName }))),
        stagedName,
      ).toEqual({ errorCode: TeamErrorCode.InvalidInput, field: 'stagedName' });
    }
  });

  it('refuses a size that is not positive whole pixels, naming the axis', () => {
    for (const mediaWidth of [0, -4, 12.5, Number.NaN]) {
      expect(
        unwrapErr(BarberPhotoSystem.planOf(input({ mediaWidth }))),
      ).toEqual({ errorCode: TeamErrorCode.InvalidInput, field: 'mediaWidth' });
    }
    expect(
      unwrapErr(BarberPhotoSystem.planOf(input({ mediaHeight: 0 }))),
    ).toEqual({ errorCode: TeamErrorCode.InvalidInput, field: 'mediaHeight' });
  });

  it('a replay of the act names the same object', () => {
    expect(BarberPhotoSystem.planOf(input())).toEqual(
      BarberPhotoSystem.planOf(input()),
    );
  });
});

describe('BarberPhotoSystem.admitObject — a picture the shop shows', () => {
  it('takes a JPEG, a PNG and a WebP up to the limit', () => {
    for (const contentType of BarberPhotoSystem.CONTENT_TYPES) {
      expect(
        BarberPhotoSystem.admitObject(
          StoredObjectFacts.unmeasured(
            BarberPhotoSystem.MAX_BYTES,
            contentType,
          ),
        ).ok,
        contentType,
      ).toBe(true);
    }
  });

  it('refuses what is no such image, an empty object and one over the limit', () => {
    for (const facts of [
      StoredObjectFacts.unmeasured(1000, 'image/svg+xml'),
      StoredObjectFacts.unmeasured(1000, 'application/pdf'),
      StoredObjectFacts.unmeasured(1000, null),
      StoredObjectFacts.unmeasured(0, 'image/jpeg'),
      StoredObjectFacts.unmeasured(
        BarberPhotoSystem.MAX_BYTES + 1,
        'image/jpeg',
      ),
    ]) {
      expect(unwrapErr(BarberPhotoSystem.admitObject(facts))).toEqual({
        errorCode: TeamErrorCode.PhotoInvalid,
      });
    }
  });
});

describe('BarberPhotoSystem.adoptionOf — the photo a record takes from the account just linked (F6)', () => {
  const measured = (
    over: Partial<StoredObjectFacts> = {},
  ): StoredObjectFacts => ({
    sizeBytes: 90_000,
    contentType: 'image/jpeg',
    pixelWidth: 800,
    pixelHeight: 1000,
    ...over,
  });

  it('takes an avatar the shop shows whose size is known: a copy named after the taking, in the barber’s folder', () => {
    expect(
      BarberPhotoSystem.adoptionOf(IVAN, 'taking-0123456789abcdef', measured()),
    ).toEqual({
      mediaId: 'taking-0123456789abcdef',
      mediaPath: 'media/barbers/ivan/taking-0123456789abcdef',
      mediaWidth: 800,
      mediaHeight: 1000,
      mediaBlurhash: null,
      mediaFocalX: 0.5,
      mediaFocalY: 0.5,
    });
  });

  it('takes nothing when there is no avatar, it is no picture the shop shows, or nobody measured it', () => {
    for (const avatar of [
      null,
      measured({ contentType: 'application/pdf' }),
      measured({ sizeBytes: BarberPhotoSystem.MAX_BYTES + 1 }),
      measured({ pixelWidth: null }),
      measured({ pixelHeight: null }),
      measured({ pixelWidth: 0 }),
      measured({ pixelHeight: 12.5 }),
      measured({ pixelWidth: 1_000_000 }),
    ]) {
      expect(
        BarberPhotoSystem.adoptionOf(IVAN, 'taking-0123456789abcdef', avatar),
      ).toBeNull();
    }
  });
});

describe('BarberPhotoSystem — what a record holds and what a change leaves behind', () => {
  const plan = unwrapOk(BarberPhotoSystem.planOf(input()));
  const own = barberFixture({
    id: IVAN,
    avatarMediaPath: 'media/barbers/ivan/operation-older-0123456',
  });
  const seeded = barberFixture({
    id: IVAN,
    avatarMediaPath: 'media/barbers/ivan.jpg',
  });
  const withPhoto = barberFixture({
    id: IVAN,
    avatarMediaPath: plan.media.mediaPath,
  });

  it('isHeld says the record already holds this act’s photo', () => {
    expect(BarberPhotoSystem.isHeld(withPhoto, plan.media)).toBe(true);
    expect(BarberPhotoSystem.isHeld(own, plan.media)).toBe(false);
  });

  it('replacedPathOf names the barber’s own older photo, and nothing else', () => {
    expect(BarberPhotoSystem.replacedPathOf(own, withPhoto)).toBe(
      'media/barbers/ivan/operation-older-0123456',
    );
    // A catalogue picture kept outside the barber's folder is nobody's to delete.
    expect(BarberPhotoSystem.replacedPathOf(seeded, withPhoto)).toBeNull();
    // No photo before, and the same photo again, leave nothing behind.
    expect(
      BarberPhotoSystem.replacedPathOf(
        barberFixture({ id: IVAN, avatarMediaPath: null }),
        withPhoto,
      ),
    ).toBeNull();
    expect(BarberPhotoSystem.replacedPathOf(withPhoto, withPhoto)).toBeNull();
  });

  it('avatarRefOf reads the face back into the reference — none, or a refused one, is null', () => {
    const face = barberFixture({
      id: IVAN,
      avatarMediaId: plan.media.mediaId,
      avatarMediaPath: plan.media.mediaPath,
      avatarMediaWidth: plan.media.mediaWidth,
      avatarMediaHeight: plan.media.mediaHeight,
      avatarMediaBlurhash: plan.media.mediaBlurhash,
      avatarMediaFocalX: plan.media.mediaFocalX,
      avatarMediaFocalY: plan.media.mediaFocalY,
    });
    expect(BarberPhotoSystem.avatarRefOf(face)).toEqual(plan.media);
    expect(
      BarberPhotoSystem.avatarRefOf(barberFixture({ id: IVAN })),
    ).toBeNull();
    expect(
      BarberPhotoSystem.avatarRefOf({ ...face, avatarMediaWidth: 0 }),
    ).toBeNull();
    expect(
      BarberPhotoSystem.avatarRefOf({
        ...face,
        avatarMediaFocalX: 0.5,
        avatarMediaFocalY: null,
      }),
    ).toEqual({ ...plan.media, mediaFocalX: null, mediaFocalY: null });
    const frozen = deepFreeze(face);
    expect(BarberPhotoSystem.avatarRefOf(frozen)).toEqual(
      BarberPhotoSystem.avatarRefOf(frozen),
    );
  });

  it('names the linked account’s one avatar object', () => {
    expect(BarberPhotoSystem.accountAvatarPathOf(UserId.of('u-ivan'))).toBe(
      'avatars/u-ivan/original',
    );
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const before = deepFreeze(own);
    const after = deepFreeze(withPhoto);
    expect(BarberPhotoSystem.replacedPathOf(before, after)).toBe(
      BarberPhotoSystem.replacedPathOf(before, after),
    );
  });
});
