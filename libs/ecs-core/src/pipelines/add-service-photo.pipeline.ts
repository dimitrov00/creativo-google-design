import {
  ServiceGalleryEdit,
  type ServiceGalleryCall,
  StoredObjectFacts,
} from '@core/components';
import {
  ClientOperationId,
  Result,
  type ServiceId,
  type UserId,
} from '@core/primitives';
import {
  CatalogErrorCode,
  PipelineError,
  PipelineErrorCode,
} from '@core/errors';
import type {
  IdPorts,
  ServiceGalleryEditPorts,
  StagedUploadPorts,
} from '@core/ports';
import { ServicePhotoSystem } from '@core/systems';

/**
 * `addServicePhoto` — the browser's half of a photo staff upload to a
 * service's gallery (`docs/designs/catalogue-editor.md` «Gallery»): the
 * picture checked, staged under the signed-in account, and handed to
 * `editServiceGallery` (`ADD_UPLOAD`) by its NAME. The `changeServiceCover`
 * precedent.
 *
 * 1. **The picture** is one the shop shows (`ServicePhotoSystem.admitUpload`
 *    — the server asks the same again) and one the browser could measure,
 *    since the photo holds its size: else `CATALOG_SERVICE_PHOTO_INVALID`,
 *    and nothing is uploaded.
 * 2. **Two names**, minted once: the staged file's and the act's — the
 *    act's is the photo's id, so a retried call adds it once.
 * 3. **The upload** to the account's own staging folder; a failure is
 *    `PIPELINE_UNAVAILABLE`, worth trying again.
 * 4. **The call.** The server judges who may, copies the picture to the
 *    gallery's public folder, adds the photo and deletes the staged file.
 */

export type AddServicePhotoPorts = StagedUploadPorts &
  ServiceGalleryEditPorts &
  IdPorts;

/** What the gallery's picker hands over: whose gallery, and the picture as the browser sized it. */
export type AddServicePhotoInput = {
  /** The signed-in account: the staging folder is its own. */
  readonly userId: UserId;
  readonly serviceId: ServiceId;
  readonly image: Blob;
  /** The picture's pixel size, as the browser measured it; `null` where it could not. */
  readonly mediaWidth: number | null;
  readonly mediaHeight: number | null;
};

export const addServicePhoto =
  (ports: AddServicePhotoPorts) =>
  async (
    input: AddServicePhotoInput,
  ): Promise<Result<ServiceGalleryCall.Saved, PipelineError>> => {
    const { mediaWidth, mediaHeight } = input;
    const picture = ServicePhotoSystem.admitUpload(
      StoredObjectFacts.unmeasured(
        input.image.size,
        input.image.type.length === 0 ? null : input.image.type,
      ),
    );
    if (!picture.ok || mediaWidth === null || mediaHeight === null) {
      return Result.err(
        PipelineError.of(
          PipelineErrorCode.InvalidRequest,
          CatalogErrorCode.ServicePhotoInvalid,
          null,
          null,
        ),
      );
    }
    const stagedName = ClientOperationId.parse(ports.nextId());
    const operationId = ClientOperationId.parse(ports.nextId());
    if (!stagedName.ok || !operationId.ok) {
      return Result.err(PipelineError.bare(PipelineErrorCode.InvalidRequest));
    }
    const staged = await ports.stageUpload(
      input.userId,
      stagedName.value,
      input.image,
    );
    if (!staged.ok) {
      return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
    }
    return ports.editServiceGallery({
      serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
      serviceId: input.serviceId,
      stagedName: stagedName.value,
      mediaWidth,
      mediaHeight,
      operationId: operationId.value,
    });
  };
