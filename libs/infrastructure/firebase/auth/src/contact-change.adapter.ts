import type { Auth } from 'firebase/auth';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import { ReadAsClaims } from '@creativo/domains/governance/components';
import type { ContactChangePorts } from '@creativo/domains/identity/ports';
import type { GatewayPorts } from '@creativo/domains/scheduling/ports';

/** Recheck the token when submitting, including a partial read-as marker
 * or a different account signing in while the sheet was open. */
async function ownSession(auth: Auth, owner: UserId): Promise<boolean> {
  const user = auth.currentUser;
  if (!auth.emulatorConfig || !user || user.uid !== owner) return false;
  try {
    const token = await user.getIdTokenResult();
    return auth.currentUser === user && !ReadAsClaims.claimed(token.claims);
  } catch {
    return false;
  }
}

/** No codes, addresses or challenge ids are persisted or reported. */
export const contactChangePorts = (
  auth: Auth,
  gateway: GatewayPorts,
): ContactChangePorts => ({
  requestContactChange: async (owner, input) => {
    if (!(await ownSession(auth, owner)))
      return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
    return gateway.callableClient(Callables.RequestContactChange)(input);
  },
  confirmContactChange: async (owner, input) => {
    if (!(await ownSession(auth, owner)))
      return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
    return gateway.callableClient(Callables.ConfirmContactChange)(input);
  },
});
