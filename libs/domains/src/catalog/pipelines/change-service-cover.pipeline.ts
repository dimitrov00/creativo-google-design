import {
  type CatalogCall,
  CatalogEdit,
} from '@creativo/domains/catalog/components';
import { StoredObjectFacts } from '@creativo/domains/contracts/components';
import {
  ClientOperationId,
  Result,
  type ServiceId,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import type { CatalogEditPorts } from '@creativo/domains/catalog/ports';
import type {
  IdPorts,
  StagedUploadPorts,
} from '@creativo/domains/contracts/ports';
import { ServiceCoverSystem } from '@creativo/domains/catalog/systems';

/**
 * `changeServiceCover` — the browser's half of a service's ONE cover
 * (`docs/designs/catalogue-editor.md` «Cover photos»): the picture checked,
 * staged under the signed-in account, and handed to `editCatalog`
 * (`SET_SERVICE_COVER`) by its NAME. The `changeBarberPhoto` precedent.
 *
 * 1. **The picture** is one the shop shows
 *    (`ServiceCoverSystem.admitObject` — the server asks the same again)
 *    and one the browser could measure, since the service holds its size:
 *    else `CATALOG_SERVICE_COVER_INVALID`, and nothing is uploaded.
 * 2. **Two names**, minted once: the staged file's and the act's. The act's
 *    is the new cover object's on the server, so a retried call names the
 *    same one.
 * 3. **The upload** to the account's own staging folder. A failure is the
 *    call's `PIPELINE_UNAVAILABLE`: worth trying again.
 * 4. **The call.** The server judges who may, copies the picture into the
 *    service's media, names it on the service and deletes the staged file
 *    and the cover it replaced.
 *
 * Every failure answers as a `PipelineError`, so the sheet words one kind
 * of refusal.
 */

export type ChangeServiceCoverPorts = StagedUploadPorts &
  CatalogEditPorts &
  IdPorts;

/** What the sheet's picker hands over: whose cover, and the picture as the browser sized it. */
export type ChangeServiceCoverInput = {
  /** The signed-in account: the staging folder is its own. */
  readonly userId: UserId;
  readonly serviceId: ServiceId;
  readonly image: Blob;
  /** The picture's pixel size, as the browser measured it; `null` where it could not. */
  readonly mediaWidth: number | null;
  readonly mediaHeight: number | null;
};

export const changeServiceCover =
  (ports: ChangeServiceCoverPorts) =>
  async (
    input: ChangeServiceCoverInput,
  ): Promise<Result<CatalogCall.Saved, PipelineError>> => {
    const { mediaWidth, mediaHeight } = input;
    const picture = ServiceCoverSystem.admitObject(
      StoredObjectFacts.unmeasured(
        input.image.size,
        input.image.type.length === 0 ? null : input.image.type,
      ),
    );
    if (!picture.ok || mediaWidth === null || mediaHeight === null) {
      return Result.err(
        PipelineError.of(
          PipelineErrorCode.InvalidRequest,
          CatalogErrorCode.ServiceCoverInvalid,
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
    return ports.editCatalog({
      catalogEdit: CatalogEdit.SetServiceCover,
      serviceId: input.serviceId,
      stagedName: stagedName.value,
      mediaWidth,
      mediaHeight,
      operationId: operationId.value,
    });
  };
