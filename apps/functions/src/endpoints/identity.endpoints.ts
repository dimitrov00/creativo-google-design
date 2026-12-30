import { onCall } from 'firebase-functions/v2/https';
import { Callables } from '@creativo/domains/contracts/ports';
import { Result } from '@creativo/domains/foundation/primitives';
import { IdentityErrorCode } from '@creativo/domains/identity/errors';
import {
  completeRegistration as completeRegistrationPipeline,
  requestOtp,
  requestContactChange as requestContact,
  confirmContactChange as confirmContact,
  updateProfile as updateProfilePipeline,
  verifyOtp,
} from '@creativo/domains/identity/pipelines';
import { throttledCallable } from '../edge';
import {
  LOG_DIGEST_SECRETS,
  OTP_REQUEST_OPTIONS,
  onEmulator,
  otpRequestThrottle,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import {
  completeRegistrationRefusal,
  decodeCompleteRegistration,
  decodeRequestOtp,
  decodeUpdateProfile,
  decodeVerifyOtp,
  otpChallengeOf,
  requestOtpRefusal,
  verifyOtpRefusal,
} from '../wire/identity.wire';
import {
  decodeContactRequest,
  decodeContactConfirmation,
} from '../wire/contact-change.wire';
import { refusalOf } from '../wire/wire-read';

export function createIdentityEndpoints() {
  /**
   * A new sign-in code. Any device may dial it, signed in or not, so a call
   * first passes the instance's bucket (`OTP_REQUEST_RATE`, two instances at
   * most); the pipeline then holds the address to its day's allowance and
   * resend window before anything is saved or sent.
   */
  const requestOtpChallenge = onCall(
    OTP_REQUEST_OPTIONS,
    throttledCallable(
      otpRequestThrottle,
      wiredCallable(
        plain(
          Callables.RequestOtpChallenge,
          IdentityErrorCode.RepositoryFailure,
        ),
        root.identity,
        decodeRequestOtp,
        // `devCode` only ever leaves the emulator: E2E has no inbox to read from.
        async (ports, cmd) =>
          Result.map(await requestOtp(ports)(cmd), (answer) =>
            otpChallengeOf(answer, onEmulator()),
          ),
        requestOtpRefusal,
      ),
    ),
  );

  const verifyOtpChallenge = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.VerifyOtpChallenge, IdentityErrorCode.RepositoryFailure),
      root.identity,
      decodeVerifyOtp,
      (ports, cmd) => verifyOtp(ports, root.contacts())(cmd),
      verifyOtpRefusal,
    ),
  );

  const completeRegistration = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(
        Callables.CompleteRegistration,
        IdentityErrorCode.RepositoryFailure,
      ),
      root.identity,
      decodeCompleteRegistration,
      (ports, cmd) => completeRegistrationPipeline(ports)(cmd),
      completeRegistrationRefusal,
    ),
  );

  /**
   * The owner's own profile edit — over the server ports: it never needs
   * Admin Auth. Since Phase 4a the only owner write (`users/{uid}` refuses
   * every client update) and its own auditor (4A-16).
   */
  const updateProfile = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.UpdateProfile, null),
      root.ports,
      decodeUpdateProfile,
      (ports, cmd) => updateProfilePipeline(ports)(cmd),
      refusalOf,
    ),
  );

  // Both entry points require the verified caller. The shared request
  // bucket applies before the two destination budgets and any dispatch.
  const requestContactChange = onCall(
    LOG_DIGEST_SECRETS,
    throttledCallable(
      otpRequestThrottle,
      wiredCallable(
        plain(
          Callables.RequestContactChange,
          IdentityErrorCode.RepositoryFailure,
        ),
        root.contacts,
        decodeContactRequest,
        (ports, cmd) => requestContact(ports)(cmd),
        requestOtpRefusal,
      ),
    ),
  );
  const confirmContactChange = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(
        Callables.ConfirmContactChange,
        IdentityErrorCode.RepositoryFailure,
      ),
      root.contacts,
      decodeContactConfirmation,
      (ports, cmd) => confirmContact(ports)(cmd),
      verifyOtpRefusal,
    ),
  );

  return {
    requestContactChange,
    confirmContactChange,
    requestOtpChallenge,
    verifyOtpChallenge,
    completeRegistration,
    updateProfile,
  };
}
