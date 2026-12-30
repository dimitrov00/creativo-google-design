import type { PipelineError } from '@creativo/domains/contracts/errors';
import type { Email } from '@creativo/domains/foundation/components';
import type { Result, UserId } from '@creativo/domains/foundation/primitives';

/** Fail closed outside a fully isolated Auth + Firestore demo. */
export type ContactChangeGate = () => boolean;
export type ReadAuthContact = (userId: UserId) => Promise<
  Result<
    {
      readonly email: Email | null;
      readonly verified: boolean;
      readonly disabled: boolean;
    },
    PipelineError
  >
>;
export type SetVerifiedContact = (
  userId: UserId,
  email: Email,
) => Promise<Result<void, PipelineError>>;
export type ContactGatePorts = {
  readonly contactChangeEnabled: ContactChangeGate;
};
export type ContactAdminPorts = {
  readonly readAuthContact: ReadAuthContact;
  readonly setVerifiedContact: SetVerifiedContact;
};
