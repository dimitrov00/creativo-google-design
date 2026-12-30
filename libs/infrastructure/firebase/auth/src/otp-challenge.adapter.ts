import { type Auth, signInWithCustomToken } from 'firebase/auth';
import { Result } from '@creativo/domains/foundation/primitives';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import type { GatewayPorts } from '@creativo/domains/scheduling/ports';
import type { OtpChallengePorts } from '@creativo/domains/identity/ports';
import type { StaffInviteCallPorts } from '@creativo/domains/governance/ports';
import {
  StaffInviteAction,
  StaffInviteAnswer,
} from '@creativo/domains/team/components';

/** Keep the fresh role token inside Auth, just as on completing registration. */
export const staffInviteCallPorts = (
  auth: Auth,
  gateway: GatewayPorts,
): StaffInviteCallPorts => ({
  staffInvite: async (input) => {
    const uid = auth.currentUser?.uid;
    const result = await gateway.callableClient(Callables.StaffInvite)(input);
    if (!result.ok) return result;
    if (result.value.staffInviteAnswer !== StaffInviteAnswer.Accepted) {
      return Result.ok(result.value);
    }
    if (
      input.staffInviteAction !== StaffInviteAction.Accept ||
      !uid ||
      auth.currentUser?.uid !== uid
    ) {
      return Result.err(PipelineError.bare(PipelineErrorCode.Unknown));
    }
    const renewed = await signInWith(auth, result.value.customToken);
    return renewed.ok
      ? Result.ok({ staffInviteAnswer: StaffInviteAnswer.Accepted })
      : renewed;
  },
});

/** The e2e suite's window hook — the emulator's code, stashed for the OTP screen's journey. */
type E2eWindow = Window & { __e2eLastOtpCode?: string };

/** Signs the browser in with a just-minted custom token; a refusal is no session. */
async function signInWith(
  auth: Auth,
  customToken: string,
): Promise<Result<void, PipelineError>> {
  try {
    await signInWithCustomToken(auth, customToken);
    return Result.ok(undefined);
  } catch {
    return Result.err(PipelineError.bare(PipelineErrorCode.Unknown));
  }
}

/**
 * THE THREE OTP CALLABLES as the web's `OtpChallengePorts` (Phase 4a §3.10;
 * the closure successor of the retired OTP-client class), dialled through the
 * ONE typed callable client (`gateway.callableClient`): its request is the
 * identity call component, its answer decoded by `IdentityCall`'s decoders, its
 * failure the one `PipelineError` classification — a blocked person is
 * `PipelineError.isBlocked` (the wire STATUS, as today).
 *
 * The one thing it adds is the browser half of a sign-in: a verify or a
 * registration answers a custom token, which this signs Firebase Auth in
 * with at once (`signInWithCustomToken`) — the token itself never crosses
 * the port. A registration re-signs in with the freshly promoted claims
 * rather than waiting for the session's next refresh, which is not
 * reliable against the Auth emulator. A sign-in that fails is
 * `PIPELINE_UNKNOWN`.
 *
 * The emulator answers a request with its code (`devCode`); it is stashed
 * on `window.__e2eLastOtpCode` for the e2e suite — `null` in every real
 * deployment, so the stash is a production no-op, not a guarded dev path.
 */
export const otpChallengePorts = (
  auth: Auth,
  gateway: GatewayPorts,
  document: Document,
): OtpChallengePorts => ({
  requestOtpChallenge: async (identifier) => {
    const answer = await gateway.callableClient(Callables.RequestOtpChallenge)(
      identifier,
    );
    if (!answer.ok) return answer;
    const view: E2eWindow | null = document.defaultView;
    if (answer.value.devCode !== null && view !== null) {
      view.__e2eLastOtpCode = answer.value.devCode;
    }
    return Result.ok(answer.value.challengeId);
  },

  verifyOtpChallenge: async (challengeId, code) => {
    const answer = await gateway.callableClient(Callables.VerifyOtpChallenge)({
      challengeId,
      code,
    });
    if (!answer.ok) return answer;
    const signedIn = await signInWith(auth, answer.value.customToken);
    return signedIn.ok ? Result.ok(answer.value.sessionKind) : signedIn;
  },

  completeRegistration: async (identifier, fields) => {
    const answer = await gateway.callableClient(Callables.CompleteRegistration)(
      { ...identifier, fields },
    );
    if (!answer.ok) return answer;
    return signInWith(auth, answer.value.customToken);
  },
});
