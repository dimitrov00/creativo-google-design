import { onCall } from 'firebase-functions/v2/https';
import { onDocumentWrittenWithAuthContext } from 'firebase-functions/v2/firestore';
import { Result } from '@creativo/domains/foundation/primitives';
import { IdentityErrorCode } from '@creativo/domains/identity/errors';
import { GovernedCollection } from '@creativo/domains/governance/components';
import { Callables } from '@creativo/domains/contracts/ports';
import { GovernedChangeSystem } from '@creativo/domains/governance/audit';
import { auditDocumentChange } from '@creativo/domains/governance/pipelines';
import {
  completeRegistration as completeRegistrationPipeline,
  requestOtp,
  updateProfile as updateProfilePipeline,
  verifyOtp,
} from '@creativo/domains/identity/pipelines';
import { retryingTrigger, throttledCallable } from '../edge';
import {
  LOG_DIGEST_SECRETS,
  onEmulator,
  OTP_REQUEST_OPTIONS,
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
  decodeDocumentChangeEvent,
  documentAuditReport,
  settleAttempt,
} from '../wire/triggers.wire';
import { refusalOf } from '../wire/wire-read';

/**
 * THE ONE audit trigger (audit-hardening WS-3, RU-40), behind all fourteen
 * `audit…Changes` exports: every write of a governed collection's
 * `<path>/{docId}` — `users` and the thirteen of `GovernedCollection` —
 * becomes at most one audit row, whatever wrote it, named by the auth
 * context (`decodeDocumentChangeEvent` → `auditDocumentChange`); an owner's
 * edit `updateProfile` already audited writes none. Each deploys with the
 * retry flag on and runs through `retryingTrigger`: the row's id is keyed by
 * the event id, so a redelivery writes nothing new, and only a transient
 * failure is rethrown. One export per collection, on its own path — never
 * a `{collection}/{docId}` wildcard.
 */
function documentAuditTrigger(
  fn: string,
  governedCollection: GovernedCollection,
) {
  const document =
    `${GovernedChangeSystem.pathOf(governedCollection)}/{docId}` as const;
  return onDocumentWrittenWithAuthContext(
    { document, retry: true },
    retryingTrigger(
      { fn, timeoutSeconds: null },
      root.edge,
      async (event: Parameters<typeof decodeDocumentChangeEvent>[1]) => {
        const answer = await auditDocumentChange(root.ports())(
          decodeDocumentChangeEvent(governedCollection, event),
        );
        settleAttempt(fn, event, documentAuditReport(answer), root.edge);
      },
    ),
  );
}

/** Identity callables and governed-collection audit triggers (instantiated after global options). */
export function createIdentityAndAuditEndpoints() {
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
      (ports, cmd) => verifyOtp(ports)(cmd),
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

  /**
   * Every profile change becomes an audit row — whatever wrote it, named by
   * the auth context — but an owner's edit `updateProfile` already audited.
   * The name is a deployed function's, kept; its path param is `{docId}`.
   */
  const auditProfileChanges = documentAuditTrigger(
    'auditProfileChanges',
    GovernedCollection.Users,
  );

  const auditSettingsChanges = documentAuditTrigger(
    'auditSettingsChanges',
    GovernedCollection.Settings,
  );

  const auditServicesChanges = documentAuditTrigger(
    'auditServicesChanges',
    GovernedCollection.Services,
  );

  const auditBarbersChanges = documentAuditTrigger(
    'auditBarbersChanges',
    GovernedCollection.Barbers,
  );

  const auditLocationsChanges = documentAuditTrigger(
    'auditLocationsChanges',
    GovernedCollection.Locations,
  );

  const auditBarberSchedulesChanges = documentAuditTrigger(
    'auditBarberSchedulesChanges',
    GovernedCollection.BarberSchedules,
  );

  const auditScheduleExceptionsChanges = documentAuditTrigger(
    'auditScheduleExceptionsChanges',
    GovernedCollection.ScheduleExceptions,
  );

  const auditCouponsChanges = documentAuditTrigger(
    'auditCouponsChanges',
    GovernedCollection.Coupons,
  );

  const auditPositionsChanges = documentAuditTrigger(
    'auditPositionsChanges',
    GovernedCollection.Positions,
  );

  const auditCoursesChanges = documentAuditTrigger(
    'auditCoursesChanges',
    GovernedCollection.Courses,
  );

  const auditEventsChanges = documentAuditTrigger(
    'auditEventsChanges',
    GovernedCollection.Events,
  );

  const auditCustomersChanges = documentAuditTrigger(
    'auditCustomersChanges',
    GovernedCollection.Customers,
  );

  const auditAppointmentNotesChanges = documentAuditTrigger(
    'auditAppointmentNotesChanges',
    GovernedCollection.AppointmentNotes,
  );

  const auditAppointmentPhotosChanges = documentAuditTrigger(
    'auditAppointmentPhotosChanges',
    GovernedCollection.AppointmentPhotos,
  );

  return {
    requestOtpChallenge,
    verifyOtpChallenge,
    completeRegistration,
    updateProfile,
    auditProfileChanges,
    auditSettingsChanges,
    auditServicesChanges,
    auditBarbersChanges,
    auditLocationsChanges,
    auditBarberSchedulesChanges,
    auditScheduleExceptionsChanges,
    auditCouponsChanges,
    auditPositionsChanges,
    auditCoursesChanges,
    auditEventsChanges,
    auditCustomersChanges,
    auditAppointmentNotesChanges,
    auditAppointmentPhotosChanges,
  };
}
