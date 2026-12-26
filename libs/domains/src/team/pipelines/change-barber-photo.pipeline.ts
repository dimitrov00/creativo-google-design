import { StoredObjectFacts } from '@creativo/domains/contracts/components';
import type { TeamCall } from '@creativo/domains/team/components';
import {
  type BarberId,
  ClientOperationId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { TeamErrorCode } from '@creativo/domains/team/errors';
import type { BarberPhotoCallPorts } from '@creativo/domains/governance/ports';
import type {
  IdPorts,
  StagedUploadPorts,
} from '@creativo/domains/contracts/ports';
import { BarberPhotoSystem } from '@creativo/domains/team/systems';

/**
 * `changeBarberPhoto` — the browser's half of a barber's ONE photo
 * (`docs/architecture/decisions/2026-11-15-one-photo-per-barber.md`): the
 * picture checked, staged under the signed-in account, and handed to
 * `setBarberPhoto` by its NAME.
 *
 * 1. **The picture** is one the shop shows (`BarberPhotoSystem.admitObject`
 *    — the server asks the same again) and one the browser could measure,
 *    since the record holds its size: else `TEAM_PHOTO_INVALID`, and
 *    nothing is uploaded.
 * 2. **Two names**, minted once: the staged file's and the act's. The act's
 *    is the new photo object's on the server, so a retried call names the
 *    same one.
 * 3. **The upload** to the account's own staging folder. A failure is the
 *    call's `PIPELINE_UNAVAILABLE`: worth trying again.
 * 4. **The call.** The server judges who may, copies the picture into the
 *    shop's media and onto the linked account's avatar, and deletes the
 *    staged file.
 *
 * Every failure answers as a `PipelineError`, so the screen words one
 * kind of refusal.
 */

export type ChangeBarberPhotoPorts = StagedUploadPorts &
  BarberPhotoCallPorts &
  IdPorts;

/**
 * What a picker hands over — the member's page, or a linked barber's own
 * account page: whose picture, and the picture as the browser sized it.
 */
export type ChangeBarberPhotoInput = {
  /** The signed-in account: the staging folder is its own. */
  readonly userId: UserId;
  readonly barberId: BarberId;
  readonly image: Blob;
  /** The picture's pixel size, as the browser measured it; `null` where it could not. */
  readonly mediaWidth: number | null;
  readonly mediaHeight: number | null;
};

export const changeBarberPhoto =
  (ports: ChangeBarberPhotoPorts) =>
  async (
    input: ChangeBarberPhotoInput,
  ): Promise<Result<TeamCall.Saved, PipelineError>> => {
    const { mediaWidth, mediaHeight } = input;
    const picture = BarberPhotoSystem.admitObject(
      StoredObjectFacts.unmeasured(
        input.image.size,
        input.image.type.length === 0 ? null : input.image.type,
      ),
    );
    if (!picture.ok || mediaWidth === null || mediaHeight === null) {
      return Result.err(
        PipelineError.of(
          PipelineErrorCode.InvalidRequest,
          TeamErrorCode.PhotoInvalid,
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
    return ports.setBarberPhoto({
      barberId: input.barberId,
      stagedName: stagedName.value,
      mediaWidth,
      mediaHeight,
      operationId: operationId.value,
    });
  };
