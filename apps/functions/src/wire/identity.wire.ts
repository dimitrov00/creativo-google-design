import {
  type IdentityCall,
  OtpCode,
  OtpDestinationType,
  RegistrationField,
  type RegistrationFields,
} from '@creativo/domains/identity/components';
import { IdentifierChannel } from '@creativo/domains/identity/primitives';
import {
  OtpId,
  Result,
  StoredFields,
} from '@creativo/domains/foundation/primitives';
import {
  AccountsError,
  type CompleteRegistrationError,
  CompleteRegistrationRefusalCode,
  IdentityError,
  IdentityErrorCode,
  type RegistrationProfileError,
  type RequestOtpError,
  type VerifyOtpError,
} from '@creativo/domains/identity/errors';
import {
  PhoneError,
  PhoneErrorCode,
  PhoneInvalidReason,
} from '@creativo/domains/foundation/errors';
import { PipelineError } from '@creativo/domains/contracts/errors';
import type {
  CompleteRegistrationCommand,
  RequestOtpAnswer,
  RequestOtpCommand,
  UpdateProfileCommand,
  VerifyOtpCommand,
} from '@creativo/domains/identity/pipelines';
import type { EdgeError, ThrottleRate } from '../edge';
import { callerRevision, callerUserId } from '../lib/booking/caller-roles';
import {
  isRecord,
  operationIdOf,
  refusalOf,
  type WireRequest,
} from './wire-read';

/**
 * THE IDENTITY CALLABLES' WIRE (Phase 4a 4A-4) — flipped with the web's
 * `callableClient`: the requests are the call components of `IdentityCall`,
 * the answers theirs, a refusal its domains struct.
 *
 * - **In:** `requestOtpChallenge` `{ identifierChannel, identifier }`
 *   (`identifierChannel` is NEVER refused — `PHONE` is an SMS, anything
 *   else an e-mail), `verifyOtpChallenge` `{ challengeId, code }`,
 *   `completeRegistration` `{ identifierChannel, identifier, fields }` (the
 *   verified caller first, before the payload), `updateProfile`
 *   `{ firstName, lastName, birthDate }` off a verified caller. A payload
 *   the callable cannot read is `IDENTITY_INVALID_INPUT` with today's
 *   `reason` (its `reason` words the field by its new name). The client
 *   sends `identifier` as the `Identifier` brand its own parse produced;
 *   this edge never trusts the brand — it reads the text, and the pipeline
 *   parses it again on the asked channel (F2-10, the Law 7.4 exception).
 * - **Out:** `{ challengeId, devCode }` (`devCode` only under the emulator,
 *   else `null` — `otpChallengeOf`, the one projection), then
 *   `{ sessionKind: 'NEW' | 'RETURNING', customToken }`, `{ customToken }`
 *   and `{ changed }`: those three pipelines answer the call component's
 *   answer itself, wired as it is.
 * - **Refusals:** one function per OTP callable turns the pipeline refusals
 *   whose meaning is the callable's own into their successors (an Auth
 *   failure as `IDENTITY_TOKEN_MINTING_FAILURE` /
 *   `IDENTITY_CLAIMS_PROMOTION_FAILURE`, a refused adoption as the token
 *   failure, an identifier as the invalid input it always answered, the
 *   registration's birth date wrapping its cause); every other refusal
 *   leaves as itself (`updateProfile` passes `refusalOf` alone). The registration's refused profile leaves as the
 *   aggregate it always was, each nested refusal the successor of its
 *   legacy nested code. A store failure is no refusal: it is thrown, for
 *   the edge to track and answer as the callable's coded
 *   `IDENTITY_REPOSITORY_FAILURE`.
 */

/** A non-blank text field, or `null`. */
function filledText(source: unknown, name: string): string | null {
  const value = StoredFields.field(source, name);
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

// ── requestOtpChallenge ─────────────────────────────────────────────────

/**
 * `{ identifierChannel, identifier, operationId? }` → the command. The
 * channel is never refused (`PHONE` → SMS, anything else → e-mail); a blank
 * `identifier` is `'missing or empty destination'` — checked on the
 * UNTRIMMED text's trim; the text itself is handed on untrimmed for the
 * pipeline's single trim (F2-10). The transport `operationId` is OPTIONAL
 * (RU-21, audit-hardening Phase 3 P3-DEP-8): absent or malformed is `null`,
 * never refused — it reaches no audit row (P3-L-20), only the outcome line.
 */
export function decodeRequestOtp(
  request: WireRequest,
): Result<RequestOtpCommand, EdgeError> {
  const identifier = StoredFields.field(request.data, 'identifier');
  if (typeof identifier !== 'string' || identifier.trim().length === 0) {
    return Result.err(
      IdentityError.invalidInput('missing or empty destination'),
    );
  }
  return Result.ok({
    otpDestinationType:
      StoredFields.field(request.data, 'identifierChannel') ===
      IdentifierChannel.Phone
        ? OtpDestinationType.Sms
        : OtpDestinationType.Email,
    rawDestination: identifier,
    operationId: operationIdOf(request.data, 'operationId'),
  });
}

/**
 * The challenge's wire answer, a projection: `otpId` as `challengeId`, and
 * `devCode` only when `exposeDevCode` (the root passes the
 * `FUNCTIONS_EMULATOR` gate): there is no inbox for the e2e suite to read a
 * real code from, and production never forwards it.
 */
export function otpChallengeOf(
  answer: RequestOtpAnswer,
  exposeDevCode: boolean,
): IdentityCall.RequestOtpAnswer {
  return {
    challengeId: answer.otpId,
    devCode: exposeDevCode ? answer.rawCode : null,
  };
}

/**
 * A `requestOtp` refusal (a store failure thrown). The deployed sender's
 * refusal leaves as its own code, BEFORE a failed delivery collapses to
 * `IDENTITY_OTP_SEND_FAILURE`: a retry can never succeed, and the web must
 * not offer one (WS-0).
 */
export function requestOtpRefusal(failure: RequestOtpError): EdgeError {
  const error = refusalOf(failure);
  if (error.errorCode === IdentityErrorCode.OtpSendUnavailable) return error;
  if (PipelineError.isPipelineError(error))
    return IdentityError.otpSendFailure();
  if (error.errorCode === IdentityErrorCode.IdentifierInvalid) {
    return IdentityError.invalidInput(
      error.identifierKind === IdentifierChannel.Phone
        ? 'invalid phone destination'
        : 'invalid email destination',
    );
  }
  return error;
}

/**
 * The code request's admission rate on ONE instance (2026-11-17, with the
 * real sender — performance-cost audit F-21/F-22; tightened the same day,
 * because Postmark has no spending cap): a burst of ten, then one call every
 * twenty seconds. The definition's two instances make the whole a burst of
 * twenty, then one code every ten seconds — at most 8,660 a day, against a
 * shop's few dozen. A refused call is answered `resource-exhausted` before
 * anything is read or written, so a flood costs no `otps` document, no audit
 * row and no message. Per address, the day's allowance (`OtpLimits`) is the
 * cap; this is the ceiling over every address at once, and the
 * `otp_code_sent` alert (`tools/ops/alerts/otp-codes-sent.yaml`) is how a
 * flood against it is noticed. Its cost: under a flood, real sign-ins wait
 * their turn too — accepted at this shop's size. The burst stays ten so the
 * e2e suites' handful of codes never meets it.
 */
export const OTP_REQUEST_RATE: ThrottleRate = {
  capacity: 10,
  refillMsPerCall: 20_000,
};

// ── verifyOtpChallenge ──────────────────────────────────────────────────

/**
 * `{ challengeId, code, operationId? }` → the command, the refusals in
 * today's order: a blank `challengeId`, then a `code` that is not exactly
 * six ASCII digits (untrimmed — `' 123456'` is refused), then an id that is
 * no document id. The transport `operationId` is OPTIONAL (RU-21,
 * P3-DEP-8): absent or malformed is `null`, never refused — only the
 * session row names it (P3-L-20).
 */
export function decodeVerifyOtp(
  request: WireRequest,
): Result<VerifyOtpCommand, EdgeError> {
  const challengeId = StoredFields.field(request.data, 'challengeId');
  const code = StoredFields.field(request.data, 'code');
  if (typeof challengeId !== 'string' || challengeId.trim().length === 0) {
    return Result.err(IdentityError.invalidInput('missing or empty otpId'));
  }
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return Result.err(
      IdentityError.invalidInput('code must be a 6-digit string'),
    );
  }
  const otpId = OtpId.parse(challengeId);
  if (!otpId.ok) return Result.err(IdentityError.invalidInput('invalid otpId'));
  const otpCode = OtpCode.parse(code);
  if (!otpCode.ok) {
    return Result.err(
      IdentityError.invalidInput('code must be a 6-digit string'),
    );
  }
  return Result.ok({
    otpId: otpId.value,
    code: otpCode.value,
    operationId: operationIdOf(request.data, 'operationId'),
  });
}

/** A `verifyOtp` refusal (a store failure thrown). */
export function verifyOtpRefusal(failure: VerifyOtpError): EdgeError {
  const error = refusalOf(failure);
  if (PipelineError.isPipelineError(error))
    return IdentityError.tokenMintingFailure();
  // A refused adoption answers as a failed provisioning (F2-9).
  if (error.errorCode === IdentityErrorCode.OtpAccountConflict) {
    return IdentityError.tokenMintingFailure();
  }
  return error;
}

// ── completeRegistration ────────────────────────────────────────────────

/** The about step's fields, every key present: a text as sent, anything else not sent. */
function registrationFieldsOf(raw: unknown): RegistrationFields {
  const textOf = (name: RegistrationField): string | null => {
    const value = StoredFields.field(raw, name);
    return typeof value === 'string' ? value : null;
  };
  return {
    [RegistrationField.Phone]: textOf(RegistrationField.Phone),
    [RegistrationField.Email]: textOf(RegistrationField.Email),
    [RegistrationField.FirstName]: textOf(RegistrationField.FirstName),
    [RegistrationField.LastName]: textOf(RegistrationField.LastName),
    [RegistrationField.BirthDate]: textOf(RegistrationField.BirthDate),
  };
}

/**
 * The verified caller first (`IDENTITY_REGISTRATION_UNAUTHENTICATED`, before
 * the payload is read), then the payload checks in today's order: an
 * object, an `identifierChannel` of `PHONE` or `EMAIL`, a non-blank
 * `identifier`, a `fields` object.
 */
export function decodeCompleteRegistration(
  request: WireRequest,
): Result<CompleteRegistrationCommand, EdgeError> {
  const caller = callerUserId(request);
  if (caller === null) {
    return Result.err(IdentityError.registrationUnauthenticated());
  }
  const payload = request.data;
  if (payload === null || typeof payload !== 'object') {
    return Result.err(IdentityError.invalidInput('payload must be an object'));
  }
  const channel = StoredFields.field(payload, 'identifierChannel');
  if (
    channel !== IdentifierChannel.Phone &&
    channel !== IdentifierChannel.Email
  ) {
    return Result.err(
      IdentityError.invalidInput(
        'identifierChannel must be "PHONE" or "EMAIL"',
      ),
    );
  }
  const identifier = filledText(payload, 'identifier');
  if (identifier === null) {
    return Result.err(
      IdentityError.invalidInput('missing or empty identifier'),
    );
  }
  const fields = StoredFields.field(payload, 'fields');
  if (!isRecord(fields)) {
    return Result.err(IdentityError.invalidInput('missing fields'));
  }
  return Result.ok({
    callerUserId: caller,
    ...callerRevision(request),
    identifierChannel: channel,
    rawIdentifier: identifier,
    fields: registrationFieldsOf(fields),
    // The transport id, OPTIONAL (RU-21): absent or malformed is none.
    operationId: operationIdOf(payload, 'operationId'),
  });
}

/** The birth-date refusals — wrapped as `IDENTITY_REGISTRATION_BIRTH_DATE_INVALID`, their cause nested. */
const BIRTH_DATE_CODES: ReadonlySet<string> = new Set([
  IdentityErrorCode.BirthDateInvalid,
  IdentityErrorCode.BirthDateInFuture,
  IdentityErrorCode.BirthDateTooYoung,
  IdentityErrorCode.BirthDateTooOld,
]);

function isBirthDateRefusal(
  error: IdentityError,
): error is IdentityError.BirthDate {
  return BIRTH_DATE_CODES.has(error.errorCode);
}

/**
 * One refusal of the registered profile as its aggregate nests it — each
 * the successor of the legacy nested code: an unsupported country is the
 * invalid phone (`reason: 'invalid-country'`), a birth date in the future
 * the invalid one (`attempted`); every other refusal as itself.
 */
function nestedProfileRefusal(
  error: RegistrationProfileError,
): RegistrationProfileError {
  switch (error.errorCode) {
    case PhoneErrorCode.CountryUnsupported:
      return PhoneError.invalid(
        error.attempted,
        PhoneInvalidReason.InvalidCountry,
      );
    case IdentityErrorCode.BirthDateInFuture:
      return IdentityError.birthDateInvalid(error.attempted);
    default:
      return error;
  }
}

/** A `completeRegistration` refusal (a store failure thrown). */
export function completeRegistrationRefusal(
  failure: CompleteRegistrationError,
): EdgeError {
  const error = refusalOf(failure);
  if (PipelineError.isPipelineError(error))
    return IdentityError.claimsPromotionFailure();
  if (error.errorCode === CompleteRegistrationRefusalCode.ProfileInvalid) {
    return { ...error, errors: error.errors.map(nestedProfileRefusal) };
  }
  if (error.errorCode === IdentityErrorCode.IdentifierInvalid) {
    return IdentityError.invalidInput('invalid identifier value');
  }
  if (isBirthDateRefusal(error)) {
    return IdentityError.registrationBirthDateInvalid([error]);
  }
  return error;
}

// ── updateProfile ───────────────────────────────────────────────────────

/** An edit field: text as sent, absent or `null` as `null` (keep), anything else a refusal. */
type EditField = { readonly text: string | null; readonly valid: boolean };

function editFieldOf(raw: unknown, name: string): EditField {
  const value = StoredFields.field(raw, name);
  if (value === undefined || value === null) return { text: null, valid: true };
  return typeof value === 'string'
    ? { text: value, valid: true }
    : { text: null, valid: false };
}

/**
 * `{ firstName, lastName, birthDate }` (`ProfileEdits`) off a verified
 * caller: no caller → `ACCOUNTS_UPDATE_PROFILE_UNAUTHENTICATED`; a field
 * present but not text → `ACCOUNTS_UPDATE_PROFILE_VALIDATION_FAILED`; a
 * `null` field keeps the stored value (there is no clearing).
 */
export function decodeUpdateProfile(
  request: WireRequest,
): Result<UpdateProfileCommand, EdgeError> {
  const caller = callerUserId(request);
  if (caller === null) {
    return Result.err(AccountsError.updateProfileUnauthenticated());
  }
  const firstName = editFieldOf(request.data, 'firstName');
  const lastName = editFieldOf(request.data, 'lastName');
  const birthDate = editFieldOf(request.data, 'birthDate');
  // An ordinary profile edit cannot establish possession of a channel.
  // Reject the whole request so a client never reports a contact as changed.
  if (
    !firstName.valid ||
    !lastName.valid ||
    !birthDate.valid ||
    StoredFields.field(request.data, 'phone') !== undefined ||
    StoredFields.field(request.data, 'email') !== undefined
  ) {
    return Result.err(AccountsError.updateProfileValidationFailed());
  }
  return Result.ok({
    callerUserId: caller,
    edits: {
      firstName: firstName.text,
      lastName: lastName.text,
      birthDate: birthDate.text,
    },
    // The transport id, OPTIONAL (RU-21): absent or malformed is none.
    operationId: operationIdOf(request.data, 'operationId'),
  });
}
