import { describe, expect, it } from 'vitest';
import {
  type ServiceGalleryCall,
  ServiceGalleryEdit,
  ServicePhotoStatus,
} from '@creativo/domains/catalog/components';
import {
  Result,
  ServiceId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import {
  MediaError,
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { unwrapErr } from '@creativo/domains/contracts/testing';
import {
  type AddServicePhotoInput,
  addServicePhoto,
} from './add-service-photo.pipeline';

/*
 * `addServicePhoto` — the browser's half of a photo staff upload to a
 * service's gallery: the picture checked, staged under the signed-in
 * account and handed to `editServiceGallery` (`ADD_UPLOAD`) by its name.
 * The `changeServiceCover` precedent.
 */

const EDITOR = UserId.of('u-editor');
const CUT = ServiceId.of('cut');

/** A picture as the browser hands it over: only its type and size are read. */
const picture = (type: string, size: number): Blob =>
  ({ type, size }) as unknown as Blob;

const input = (
  over: Partial<AddServicePhotoInput> = {},
): AddServicePhotoInput => ({
  userId: EDITOR,
  serviceId: CUT,
  image: picture('image/jpeg', 90_000),
  mediaWidth: 1200,
  mediaHeight: 1500,
  ...over,
});

function rig(
  options: {
    readonly stagingFails?: boolean;
    readonly refusal?: PipelineError;
  } = {},
) {
  const staged: { userId: string; stagedName: string; image: Blob }[] = [];
  const calls: ServiceGalleryCall.Edit[] = [];
  let minted = 0;
  return {
    staged,
    calls,
    run: addServicePhoto({
      nextId: () => `minted-id-${String(++minted).padStart(8, '0')}`,
      stageUpload: async (userId, stagedName, image) => {
        if (options.stagingFails === true) {
          return Result.err(MediaError.transient('pending'));
        }
        staged.push({ userId, stagedName, image });
        return Result.ok(undefined);
      },
      editServiceGallery: async (call) => {
        calls.push(call);
        return options.refusal === undefined
          ? Result.ok({
              serviceGalleryEdit: call.serviceGalleryEdit,
              servicePhotoStatus: ServicePhotoStatus.Published,
            })
          : Result.err(options.refusal);
      },
    }),
  };
}

describe('addServicePhoto', () => {
  it('stages the picture under the signed-in account, then names it to `editServiceGallery` with its size and the act’s own name', async () => {
    const { staged, calls, run } = rig();
    const image = picture('image/png', 90_000);

    expect(await run(input({ image }))).toEqual(
      Result.ok({
        serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
        servicePhotoStatus: ServicePhotoStatus.Published,
      }),
    );

    expect(staged).toEqual([
      { userId: EDITOR, stagedName: 'minted-id-00000001', image },
    ]);
    expect(calls).toEqual([
      {
        serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
        serviceId: CUT,
        stagedName: 'minted-id-00000001',
        mediaWidth: 1200,
        mediaHeight: 1500,
        operationId: 'minted-id-00000002',
      },
    ]);
  });

  it('refuses what is no picture the shop shows before anything is uploaded', async () => {
    for (const image of [
      picture('application/pdf', 1000),
      picture('', 1000),
      picture('image/jpeg', 6 * 1024 * 1024),
      picture('image/png', 0),
    ]) {
      const { staged, calls, run } = rig();
      const refusal = unwrapErr(await run(input({ image })));
      expect(refusal.errorCode).toBe(PipelineErrorCode.InvalidRequest);
      // The sheet words it as the server would have.
      expect(refusal.serverErrorCode).toBe(
        CatalogErrorCode.ServicePhotoInvalid,
      );
      expect(staged).toEqual([]);
      expect(calls).toEqual([]);
    }
  });

  it('refuses a picture the browser could not measure — the photo holds its size', async () => {
    for (const over of [{ mediaWidth: null }, { mediaHeight: null }]) {
      const { staged, calls, run } = rig();
      const refusal = unwrapErr(await run(input(over)));
      expect(refusal.serverErrorCode).toBe(
        CatalogErrorCode.ServicePhotoInvalid,
      );
      expect(staged).toEqual([]);
      expect(calls).toEqual([]);
    }
  });

  it('an upload that fails is worth trying again, and no call is made', async () => {
    const { calls, run } = rig({ stagingFails: true });

    expect(unwrapErr(await run(input())).errorCode).toBe(
      PipelineErrorCode.Unavailable,
    );
    expect(calls).toEqual([]);
  });

  it('answers the call’s own refusal as it is', async () => {
    const refusal = PipelineError.fromWire('functions/failed-precondition', {
      errorCode: CatalogErrorCode.ServicePhotoLimit,
    });
    const { run } = rig({ refusal });

    expect(await run(input())).toEqual(Result.err(refusal));
  });
});
