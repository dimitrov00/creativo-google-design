import type { PipelineError } from '@creativo/domains/contracts/errors';
import type { Result, UserId } from '@creativo/domains/foundation/primitives';
import type { IdentityCall } from '@creativo/domains/identity/components';

/** Browser only. The owner pins an in-memory draft to its session. It is
 * never sent to the server, which derives the owner from the token. */
export type RequestContactChange = (
  owner: UserId,
  input: IdentityCall.RequestContactChange,
) => Promise<Result<IdentityCall.ContactChallenges, PipelineError>>;

export type ConfirmContactChange = (
  owner: UserId,
  input: IdentityCall.ConfirmContactChange,
) => Promise<Result<IdentityCall.UpdateProfileAnswer, PipelineError>>;

/** The two inbox proofs, available only in the emulator rehearsal. */
export type ContactChangePorts = {
  readonly requestContactChange: RequestContactChange;
  readonly confirmContactChange: ConfirmContactChange;
};
