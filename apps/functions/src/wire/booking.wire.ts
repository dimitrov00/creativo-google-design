import {
  ArrivalVerb,
  BarberPreference,
  BookingCall,
  TillCall,
  WalkInCall,
  RetailCall,
  type BookingContact,
  BookingLifecycle,
  CancellationReason,
  DiscountSource,
  EditCommand,
  MarkArrivalAction,
  RequestedSubjectRole,
  ResizeEdge,
  SeatLabel,
} from '@creativo/domains/booking/components';
import {
  CouponValue,
  DiscountMethod,
  VoucherCode,
} from '@creativo/domains/loyalty/components';
import { Email } from '@creativo/domains/foundation/components';
import { VisitNoticeCall } from '@creativo/domains/notifications/components';
import type { CheckVisitNoticeCommand } from '@creativo/domains/notifications/pipelines';
import {
  AppointmentId,
  WaitlistRequestId,
  UtcEpochMs,
  BarberId,
  ClientOperationId,
  CouponGrantId,
  DurationMinutes,
  EndMinute,
  GuestKey,
  LocalDate,
  LocationId,
  MinuteOfDay,
  PriceCents,
  Result,
  SeatId,
  ServiceId,
  ServiceVariantId,
  StoredFields,
  Tag,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  BookingError,
  BookingErrorCode,
  type CancelAppointmentError,
  CancellationRefusal,
  type MarkArrivalError,
  type RecordSeatTipError,
  StaffEditError,
  StaffEditErrorCode,
  type TransitionAppointmentError,
} from '@creativo/domains/booking/errors';
import { SchedulingErrorCode } from '@creativo/domains/scheduling/errors';
import type {
  BookAppointmentAnswer,
  BookAppointmentCommand,
  CancelAppointmentCommand,
  EditAppointmentAnswer,
  EditAppointmentCommand,
  MarkArrivalAnswer,
  MarkArrivalCommand,
  ReviewTillCommand,
  ManageWalkInQueueCommand,
  ManageRetailCommand,
  RecordSeatTipCommand,
  RescheduleAppointmentAnswer,
  RescheduleAppointmentCommand,
  TransitionAppointmentCommand,
} from '@creativo/domains/booking/pipelines';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import type { EdgeError } from '../edge';
import {
  callerActorAsClaimed,
  callerReadAs,
  callerRoles,
  callerUserId,
  callerWorksTheBook,
} from '../lib/booking/caller-roles';
import { isStaffPlacement } from '../lib/booking/staff-placement';
import {
  idOf,
  isRecord,
  listOf,
  numberOrNull,
  operationIdOf,
  payloadOf,
  refusalOf,
  text,
  textOrNull,
  type WireRequest,
} from './wire-read';
import { wholeOf } from './decode';

/**
 * THE BOOKING CALLABLES' WIRE (Phase 4a 4A-4) — flipped with the web's
 * `callableClient`: the request is the call component `BookingCall` (its
 * seats and subjects in their raw twins, `BookingCall.SeatInput` /
 * `SubjectInput`, for the pipeline's own parsing order), the answer its
 * answer type, a refusal its domains struct.
 *
 * - **In:** one decoder per callable reads the `unknown` payload as the call
 *   component, every field a primitive and nothing into existence: ids
 *   through their smart constructors (Law 7.4), every placement the shop's
 *   wall clock (`localDate` + minutes — the pipeline, having read the shop,
 *   places it on ITS zone, Law 7.3), SCREAMING discriminators, money in
 *   cents, the caller and their roles off the VERIFIED token. The refusals
 *   a decoder answers itself — unauthenticated, forbidden, a payload that is
 *   no request — are the domains successors of the legacy codes.
 * - **Out:** a pipeline whose answer IS the call component's answer
 *   (cancel, transition, tip) is answered as it is; one that keeps
 *   server-only fields (`replayed`, `revision`) or one arrival answer worded
 *   two ways is projected by name (`committedOf`, `rescheduledOf`,
 *   `staffEditedOf`, `arrivedOf`, `clearedOf`). A refusal function exists
 *   only where a pipeline refusal's meaning is the callable's own — it turns
 *   it into its successor struct (`BOOKING_CANCEL_NOT_FOUND`,
 *   `BOOKING_TRANSITION_NOT_ALLOWED` with its SCREAMING
 *   `fromBookingStatus`/`toBookingStatus`, …); every other callable passes
 *   `refusalOf`, and its refusals leave as themselves, projected by the
 *   shared table (`EDGE_WIRE`). A store
 *   failure is no refusal: it is thrown, for the edge to track and answer as
 *   the callable's coded `internal` (`BOOKING_COMMIT_STORE_FAILED`) or the
 *   platform's bare one.
 */

/**
 * The states a lifecycle refusal names that the `BookingStatus` graph does
 * not — the callable's own words, SCREAMING beside the graph's values (the
 * web words them with its status table, its own for these). An arrival
 * refusal names the arrival asked for in `ArrivalVerb`'s words, declared
 * once there.
 */
export const CallStateWord = {
  /** A seat whose story is over (served, no-show, cancelled). */
  Resolved: 'RESOLVED',
} as const;
export type CallStateWord = (typeof CallStateWord)[keyof typeof CallStateWord];

/** A `barberPreference` — what the client ASKED for; anything else is unknown, never guessed. */
function preferenceOf(raw: unknown): BarberPreference | null {
  if (raw === BarberPreference.Any) return BarberPreference.Any;
  if (raw === BarberPreference.Specific) return BarberPreference.Specific;
  return null;
}

/** The pipelines' "no such visit": invalid input naming `appointmentId`. */
function isAppointmentMiss(error: { readonly errorCode: string }): boolean {
  return (
    error.errorCode === BookingErrorCode.InvalidInput &&
    StoredFields.field(error, 'field') === 'appointmentId'
  );
}

// ── The seats (commitBooking, rescheduleAppointment) ──────────────────────

/** The longest phone text a guest's contact is parsed from — the booking contact's bound. */
const GUEST_PHONE_MAX = 32;
/** The longest e-mail text a guest's contact is parsed from (RFC 5321's path limit). */
const GUEST_EMAIL_MAX = 254;

/**
 * A guest's contact (OR-26), parsed ONCE, here: the phone through
 * `PhoneSystem.parse` (E.164 or an international form — no default
 * country, the booking contact's rule), the e-mail through `Email.parse`,
 * each bounded first. A part that does not parse is dropped, never
 * refused — the guest is then kept by what remains, or by label alone, as
 * a name-only guest is; neither part leaves the contact absent (`null`).
 */
function guestContactOf(raw: unknown): BookingCall.GuestContact | null {
  if (!isRecord(raw)) return null;
  const phone = StoredFields.field(raw, 'phone');
  const email = StoredFields.field(raw, 'email');
  const parsed =
    typeof phone === 'string' && phone.length <= GUEST_PHONE_MAX
      ? PhoneSystem.parse(phone, null)
      : null;
  return BookingCall.guestContact(
    parsed !== null && parsed.ok ? parsed.value.e164 : null,
    typeof email === 'string' && email.length <= GUEST_EMAIL_MAX
      ? Email.parse(email)
      : null,
  );
}

/**
 * A seat's subject, raw: a guest by label (its `guestKey` kept only when it
 * has the key's shape — dropped, never refused — and the contact the desk
 * took, parsed here, OR-26), an account by id, else the booker. A companion
 * on a client cart is the decision's to refuse; a contact on one is the
 * pipeline's to ignore (only the shop's placement keeps a record).
 */
function subjectOf(raw: unknown): BookingCall.SubjectInput {
  switch (StoredFields.field(raw, 'requestedSubjectRole')) {
    case RequestedSubjectRole.Guest: {
      const guestKey = StoredFields.field(raw, 'guestKey');
      return {
        requestedSubjectRole: RequestedSubjectRole.Guest,
        label: text(raw, 'label'),
        guestKey: GuestKey.is(guestKey) ? guestKey : null,
        contact: guestContactOf(StoredFields.field(raw, 'contact')),
      };
    }
    case RequestedSubjectRole.Companion:
      return {
        requestedSubjectRole: RequestedSubjectRole.Companion,
        companionUserId: text(raw, 'companionUserId'),
      };
    default:
      return { requestedSubjectRole: RequestedSubjectRole.Self };
  }
}

/**
 * The seats, re-read as primitives and nothing defaulted into existence: a
 * missing id reaches the decision as `''` it refuses, never `"undefined"`;
 * a start that is no number reaches it as `null`.
 */
function seatsOf(raw: unknown): readonly BookingCall.SeatInput[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry: unknown): BookingCall.SeatInput => ({
    lineId: text(entry, 'lineId'),
    serviceId: text(entry, 'serviceId'),
    variantId: textOrNull(entry, 'variantId'),
    barberId: text(entry, 'barberId'),
    barberPreference: preferenceOf(
      StoredFields.field(entry, 'barberPreference'),
    ),
    startMinutes: numberOrNull(entry, 'startMinutes'),
    subject: subjectOf(StoredFields.field(entry, 'subject')),
  }));
}

// ── commitBooking ────────────────────────────────────────────────────────

/** A Firebase uid as a staff placement names one (`onBehalfOfUserId`). */
const ON_BEHALF_OF = /^[A-Za-z0-9_-]{1,128}$/;

/** The rebooking edge — dropped, never refused, when it does not fit. */
const BOOKED_FROM = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * The contact, read as primitives and bounded before it reaches the
 * decision. Absent means absent; the decision does the real validation.
 */
function contactOf(raw: unknown): BookingContact.Input | null {
  if (!isRecord(raw)) return null;
  const bounded = (name: string, max: number): string => {
    const value = StoredFields.field(raw, name);
    return typeof value === 'string' ? value.slice(0, max) : '';
  };
  const name = bounded('name', 120);
  const phone = bounded('phone', 32);
  const email = bounded('email', 254);
  const note = bounded('note', 400);
  if (name.length === 0 && phone.length === 0) return null;
  return {
    name,
    phone,
    email: email.length > 0 ? email : null,
    note: note.length > 0 ? note : null,
  };
}

/**
 * Is this the SHOP placing its own book? The call says so itself
 * (`placement: 'STAFF'` — the staff day's create, a client it books for or
 * a walk-in) — or names a client to book for (`onBehalfOfUserId`), which
 * only the shop may. Anything else is a client's own booking, whoever
 * calls: a staff member booking from `/book` books for themselves, guests
 * only or not — today's two doors, now told apart by the call's own field
 * (the frozen wire read the presence of `onBehalfOfUserId`, which the
 * flipped wire always sends, 4A-4).
 */
export function decodeCommitBooking(
  request: WireRequest,
  timedOffers = false,
): Result<BookAppointmentCommand, EdgeError> {
  const payload = payloadOf(request);
  const seats = seatsOf(StoredFields.field(payload, 'seats'));
  const onBehalfOf = StoredFields.field(payload, 'onBehalfOfUserId');
  const staffPlacement = isStaffPlacement(payload);
  if (staffPlacement && !callerWorksTheBook(request)) {
    return Result.err(BookingError.bare(BookingErrorCode.CommitForbidden));
  }
  const owner = callerUserId(request);
  // The pipeline's own first refusal, answered before the attempt id is
  // judged: an anonymous client still hears "sign in" (WS-4.1 — the refusal
  // order stays unauthenticated → forbidden → payload fields).
  if (!staffPlacement && owner === null) {
    return Result.err(BookingError.unauthenticated());
  }
  // The attempt id is REQUIRED (WS-4.1): it is the new visit's id and the
  // act's operation id — the key's shape, then a plain id (a reserved
  // `__x__` name is refused here, never a store throw).
  const operationId = operationIdOf(payload, 'attemptId');
  const attemptId =
    operationId === null ? null : idOf(operationId, AppointmentId.parse);
  if (operationId === null || attemptId === null) {
    return Result.err(BookingError.invalidInput('attemptId'));
  }
  const named =
    typeof onBehalfOf === 'string' && ON_BEHALF_OF.test(onBehalfOf)
      ? UserId.of(onBehalfOf)
      : null;
  const rawId = StoredFields.field(payload, 'repeatSeriesId');
  const weeks = StoredFields.field(payload, 'repeatEveryWeeks');
  const slots = StoredFields.field(payload, 'repeatSlots');
  const repeatSeriesId = idOf(rawId, AppointmentId.parse);
  const repeatSlots: BookingCall.RepeatSlot[] = [];
  if (rawId != null || weeks != null || slots != null) {
    if (!staffPlacement || !repeatSeriesId)
      return Result.err(BookingError.invalidInput('repeatSeriesId'));
    if (repeatSeriesId === attemptId) {
      if (
        typeof weeks !== 'number' ||
        !Array.isArray(slots) ||
        slots.length < 2 ||
        slots.length > 12
      )
        return Result.err(BookingError.invalidInput('repeatSlots'));
      for (const slot of slots) {
        const appointmentId = idOf(
          StoredFields.field(slot, 'appointmentId'),
          AppointmentId.parse,
        );
        const localDate = StoredFields.field(slot, 'localDate');
        if (!appointmentId || !LocalDate.is(localDate))
          return Result.err(BookingError.invalidInput('repeatSlots'));
        repeatSlots.push({ appointmentId, localDate });
      }
    } else if (weeks != null || slots != null)
      return Result.err(BookingError.invalidInput('repeatSlots'));
  }
  const bookedFrom = StoredFields.field(payload, 'bookedFromAppointmentId');
  const waitlistRequestId = StoredFields.field(payload, 'waitlistRequestId');
  const offerExpiresAtUtcMs = StoredFields.field(
    payload,
    'offerExpiresAtUtcMs',
  );
  if (
    (waitlistRequestId != null || offerExpiresAtUtcMs != null) &&
    (!timedOffers ||
      staffPlacement ||
      !WaitlistRequestId.is(waitlistRequestId) ||
      !UtcEpochMs.is(offerExpiresAtUtcMs))
  )
    return Result.err(BookingError.invalidInput('waitlistRequestId'));
  return Result.ok({
    locationId: text(payload, 'locationId'),
    localDate: text(payload, 'localDate'),
    seats,
    attemptId,
    repeatSeriesId,
    repeatSlots: typeof weeks === 'number' ? repeatSlots : null,
    repeatEveryWeeks: typeof weeks === 'number' ? weeks : null,
    operationId,
    ...(WaitlistRequestId.is(waitlistRequestId) &&
    UtcEpochMs.is(offerExpiresAtUtcMs)
      ? { waitlistRequestId, offerExpiresAtUtcMs }
      : { waitlistRequestId: null, offerExpiresAtUtcMs: null }),
    bookedFromAppointmentId:
      typeof bookedFrom === 'string' && BOOKED_FROM.test(bookedFrom)
        ? AppointmentId.of(bookedFrom)
        : null,
    contact: contactOf(StoredFields.field(payload, 'contact')),
    ownerUserId: staffPlacement ? named : owner,
    staffPlacement,
    actor: callerActorAsClaimed(request),
  });
}

/**
 * The commit's wire answer, a projection: the id alone — `replayed` stays
 * on the server (a replay answers exactly as the first commit did). The
 * commit's refusals all leave as themselves (`refusalOf`).
 */
export function committedOf(
  answer: BookAppointmentAnswer,
): BookingCall.Committed {
  return { appointmentId: answer.appointmentId };
}

// ── cancelAppointment ────────────────────────────────────────────────────

export function decodeCancelAppointment(
  request: WireRequest,
): Result<CancelAppointmentCommand, EdgeError> {
  const caller = callerUserId(request);
  if (caller === null) return Result.err(CancellationRefusal.unauthenticated());
  const payload = payloadOf(request);
  const appointmentId = idOf(
    StoredFields.field(payload, 'appointmentId'),
    AppointmentId.parse,
  );
  if (appointmentId === null) {
    return Result.err(CancellationRefusal.invalidInput('appointmentId'));
  }
  // The code the client files the cancellation under (code-only, D23).
  const reason = StoredFields.field(payload, 'reason');
  if (!Tag.has(CancellationReason, reason)) {
    return Result.err(CancellationRefusal.invalidInput('reason'));
  }
  // The act's name, REQUIRED (WS-4.1) — the web mints one per cancel.
  const operationId = operationIdOf(payload, 'operationId');
  if (operationId === null) {
    return Result.err(CancellationRefusal.invalidInput('operationId'));
  }
  return Result.ok({
    appointmentId,
    callerUserId: caller,
    reason,
    operationId,
    actor: callerActorAsClaimed(request),
  });
}

/** A visit that is not there — or not the caller's — is `BOOKING_CANCEL_NOT_FOUND`. */
export function cancelAppointmentRefusal(
  error: CancelAppointmentError,
  cmd: CancelAppointmentCommand,
): EdgeError {
  const refusal = refusalOf(error);
  return isAppointmentMiss(refusal)
    ? CancellationRefusal.notFound(cmd.appointmentId)
    : refusal;
}

// ── rescheduleAppointment ────────────────────────────────────────────────

export function decodeRescheduleAppointment(
  request: WireRequest,
): Result<RescheduleAppointmentCommand, EdgeError> {
  const payload = payloadOf(request);
  const appointmentId = idOf(
    StoredFields.field(payload, 'appointmentId'),
    AppointmentId.parse,
  );
  if (appointmentId === null) {
    return Result.err(BookingError.invalidInput('appointmentId'));
  }
  // The pipeline's own first refusal, answered before the attempt id is
  // judged (WS-4.1 — an anonymous caller still hears "sign in").
  const caller = callerUserId(request);
  if (caller === null) return Result.err(BookingError.unauthenticated());
  // The move's name, REQUIRED (WS-4.1): the ledger key and the act's
  // operation id, one text.
  const attemptId = ClientOperationId.inPayload(payload, 'attemptId');
  const operationId = operationIdOf(payload, 'attemptId');
  if (attemptId === null || operationId === null) {
    return Result.err(BookingError.invalidInput('attemptId'));
  }
  return Result.ok({
    appointmentId,
    callerUserId: caller,
    contact: contactOf(StoredFields.field(payload, 'contact')),
    locationId: text(payload, 'locationId'),
    localDate: text(payload, 'localDate'),
    seats: seatsOf(StoredFields.field(payload, 'seats')),
    attemptId,
    operationId,
    actor: callerActorAsClaimed(request),
  });
}

/**
 * The move's wire answer, a projection: the id alone — `revision` and
 * `replayed` stay on the server. The move's refusals — the commit's codes
 * and its own — all leave as themselves (`refusalOf`).
 */
export function rescheduledOf(
  answer: RescheduleAppointmentAnswer,
): BookingCall.Committed {
  return { appointmentId: answer.appointmentId };
}

// ── transitionAppointment ────────────────────────────────────────────────

/**
 * A cancel's reason: one of the dictionary's values, `UNSPECIFIED` when the
 * shop names none — `null` when refused. CODE-ONLY (D23): `OTHER` stands on
 * its own; the words a barber types beside it are the visit's note
 * (`appointmentNotes`), written by the staff day after the cancel lands,
 * never carried here.
 */
function transitionReasonOf(raw: unknown): CancellationReason | null {
  if (raw === undefined || raw === null) return CancellationReason.Unspecified;
  return Tag.has(CancellationReason, raw) ? raw : null;
}

export function decodeTransitionAppointment(
  request: WireRequest,
): Result<TransitionAppointmentCommand, EdgeError> {
  if (callerUserId(request) === null) {
    return Result.err(
      BookingError.bare(BookingErrorCode.TransitionUnauthenticated),
    );
  }
  // Deliberately NOT masked as not-found: the caller lacks the role.
  if (!callerWorksTheBook(request)) {
    return Result.err(BookingError.bare(BookingErrorCode.TransitionForbidden));
  }
  const payload = payloadOf(request);
  const invalid = (name: string) =>
    Result.err(
      BookingError.callInvalidInput(
        BookingErrorCode.TransitionInvalidInput,
        name,
      ),
    );
  const appointmentId = idOf(
    StoredFields.field(payload, 'appointmentId'),
    AppointmentId.parse,
  );
  if (appointmentId === null) return invalid('appointmentId');
  const raw = StoredFields.field(payload, 'toBookingStatus');
  const to = BookingLifecycle.isTransitionTarget(raw) ? raw : null;
  if (to === null) return invalid('toBookingStatus');
  const rawSeat = StoredFields.field(payload, 'seatId');
  const seatId =
    rawSeat === undefined || rawSeat === null
      ? null
      : idOf(rawSeat, SeatId.parse);
  if (rawSeat !== undefined && rawSeat !== null && seatId === null) {
    return invalid('seatId');
  }
  const reason =
    to === BookingStatus.Cancelled
      ? transitionReasonOf(StoredFields.field(payload, 'cancellationReason'))
      : null;
  if (to === BookingStatus.Cancelled && reason === null) {
    return invalid('cancellationReason');
  }
  const rawSeries = StoredFields.field(payload, 'repeatSeriesId') ?? null;
  const repeatSeriesId = idOf(rawSeries, AppointmentId.parse);
  const expectedVersion =
    StoredFields.field(payload, 'expectedVersion') ?? null;
  if (rawSeries !== null || expectedVersion !== null) {
    if (!repeatSeriesId || to !== BookingStatus.Cancelled || seatId !== null) {
      return invalid('repeatSeriesId');
    }
    if (!StoredFields.isCount(expectedVersion))
      return invalid('expectedVersion');
  }
  // The act's name, REQUIRED (WS-4.1) — the web mints one per transition.
  const operationId = operationIdOf(payload, 'operationId');
  if (operationId === null) return invalid('operationId');
  return Result.ok({
    repeatSeriesId,
    expectedVersion: StoredFields.isCount(expectedVersion)
      ? expectedVersion
      : null,
    appointmentId,
    to,
    seatId,
    reason,
    operationId,
    actor: callerActorAsClaimed(request),
  });
}

/** A state as the refusal names it: a `BookingStatus` value, else the callable's own word. */
function stateOf(raw: unknown): string {
  return Tag.has(BookingStatus, raw) ? raw : String(raw);
}

/** The lifecycle's refusals in the transition callable's own codes. */
export function transitionAppointmentRefusal(
  failure: TransitionAppointmentError,
  cmd: TransitionAppointmentCommand,
): EdgeError {
  const error = refusalOf(failure);
  if (isAppointmentMiss(error)) {
    return BookingError.callNotFound(
      BookingErrorCode.TransitionNotFound,
      cmd.appointmentId,
    );
  }
  switch (error.errorCode) {
    case BookingErrorCode.InvalidInput:
      return BookingError.callInvalidInput(
        BookingErrorCode.TransitionInvalidInput,
        error.field,
      );
    case SchedulingErrorCode.AppointmentUnknownSeat:
      return BookingError.callNotFound(
        BookingErrorCode.TransitionNotFound,
        cmd.appointmentId,
      );
    case SchedulingErrorCode.AppointmentEmptyCancellationReason:
      return BookingError.callInvalidInput(
        BookingErrorCode.TransitionInvalidInput,
        'cancellationReason',
      );
    case SchedulingErrorCode.AppointmentInvalidTransition:
      // Confirming says nothing about the work: no per-seat meaning.
      return cmd.seatId !== null && cmd.to === BookingStatus.Confirmed
        ? BookingError.callInvalidInput(
            BookingErrorCode.TransitionInvalidInput,
            'seatId',
          )
        : BookingError.statusMove(
            BookingErrorCode.TransitionNotAllowed,
            stateOf(error.from),
            stateOf(error.to),
          );
    case SchedulingErrorCode.AppointmentSeatAlreadyResolved:
      return BookingError.statusMove(
        BookingErrorCode.TransitionNotAllowed,
        CallStateWord.Resolved,
        cmd.to,
      );
    case SchedulingErrorCode.AppointmentReopenWindowClosed:
      return BookingError.statusMove(
        BookingErrorCode.TransitionReopenWindowClosed,
        stateOf(error.from),
        cmd.to,
      );
    case SchedulingErrorCode.AppointmentReopenSlotTaken:
      return BookingError.statusMove(
        BookingErrorCode.TransitionSlotTaken,
        stateOf(error.from),
        cmd.to,
      );
    default:
      return error;
  }
}

// ── markArrived / clearArrival ───────────────────────────────────────────

/** Both arrival callables read one payload and refuse alike (`BOOKING_ARRIVED_*`). */
function arrivalOf(
  request: WireRequest,
  markArrivalAction: MarkArrivalAction,
): Result<MarkArrivalCommand, EdgeError> {
  if (callerUserId(request) === null) {
    return Result.err(
      BookingError.bare(BookingErrorCode.ArrivedUnauthenticated),
    );
  }
  if (!callerWorksTheBook(request)) {
    return Result.err(BookingError.bare(BookingErrorCode.ArrivedForbidden));
  }
  const payload = payloadOf(request);
  const invalid = (name: string) =>
    Result.err(
      BookingError.callInvalidInput(BookingErrorCode.ArrivedInvalidInput, name),
    );
  const appointmentId = idOf(
    StoredFields.field(payload, 'appointmentId'),
    AppointmentId.parse,
  );
  if (appointmentId === null) return invalid('appointmentId');
  // The act's name, REQUIRED (WS-4.1) — the web mints one per tap.
  const operationId = operationIdOf(payload, 'operationId');
  if (operationId === null) return invalid('operationId');
  return Result.ok({
    markArrivalAction,
    appointmentId,
    operationId,
    actor: callerActorAsClaimed(request),
  });
}

export function decodeMarkArrived(
  request: WireRequest,
): Result<MarkArrivalCommand, EdgeError> {
  return arrivalOf(request, MarkArrivalAction.Arrive);
}

export function decodeClearArrival(
  request: WireRequest,
): Result<MarkArrivalCommand, EdgeError> {
  return arrivalOf(request, MarkArrivalAction.Clear);
}

/**
 * `markArrived`'s wire answer: the one arrival pipeline's `unchanged`
 * worded as the arrival's own `alreadyArrived` (a second tap).
 */
export function arrivedOf(answer: MarkArrivalAnswer): BookingCall.Arrived {
  return {
    appointmentId: answer.appointmentId,
    alreadyArrived: answer.unchanged,
  };
}

/**
 * `clearArrival`'s wire answer: the one arrival pipeline's `unchanged`
 * worded as the clearing's own `alreadyClear`.
 */
export function clearedOf(answer: MarkArrivalAnswer): BookingCall.Cleared {
  return {
    appointmentId: answer.appointmentId,
    alreadyClear: answer.unchanged,
  };
}

/** A settled visit is `BOOKING_ARRIVED_NOT_ALLOWED` from its status to the arrival asked for. */
export function arrivalRefusal(
  failure: MarkArrivalError,
  cmd: MarkArrivalCommand,
): EdgeError {
  const error = refusalOf(failure);
  if (isAppointmentMiss(error)) {
    return BookingError.callNotFound(
      BookingErrorCode.ArrivedNotFound,
      cmd.appointmentId,
    );
  }
  if (error.errorCode === SchedulingErrorCode.AppointmentNotArrivable) {
    return BookingError.statusMove(
      BookingErrorCode.ArrivedNotAllowed,
      error.bookingStatus,
      cmd.markArrivalAction === MarkArrivalAction.Arrive
        ? ArrivalVerb.Arrived
        : ArrivalVerb.Unarrived,
    );
  }
  return error;
}

// ── recordSeatTip ────────────────────────────────────────────────────────

export function decodeCheckVisitNotice(
  request: WireRequest,
): Result<CheckVisitNoticeCommand, EdgeError> {
  const caller = callerUserId(request);
  if (!caller) return Result.err(BookingError.unauthenticated());
  const input = payloadOf(request);
  if (!VisitNoticeCall.accepts(input))
    return Result.err(BookingError.invalidInput('notice'));
  return Result.ok({
    input,
    callerUserId: caller,
    callerRoles: callerRoles(request),
  });
}

export function decodeManageWalkInQueue(
  request: WireRequest,
): Result<ManageWalkInQueueCommand, EdgeError> {
  const caller = callerUserId(request);
  if (!caller) return Result.err(BookingError.unauthenticated());
  if (callerReadAs(request).claimed || !callerWorksTheBook(request))
    return Result.err(BookingError.bare(BookingErrorCode.CommitForbidden));
  const input = payloadOf(request);
  if (!WalkInCall.accepts(input))
    return Result.err(BookingError.invalidInput('queue'));
  return Result.ok({
    input,
    callerUserId: caller,
    callerRoles: callerRoles(request),
    actor: callerActorAsClaimed(request),
  });
}

export function decodeManageRetail(
  request: WireRequest,
): Result<ManageRetailCommand, EdgeError> {
  const caller = callerUserId(request);
  if (!caller) return Result.err(BookingError.unauthenticated());
  if (callerReadAs(request).claimed)
    return Result.err(StaffEditError.forbidden());
  const input = payloadOf(request);
  if (!RetailCall.accepts(input))
    return Result.err(BookingError.invalidInput('retail'));
  return Result.ok({
    input,
    callerUserId: caller,
    callerRoles: callerRoles(request),
  });
}

export function decodeReviewTill(
  request: WireRequest,
): Result<ReviewTillCommand, EdgeError> {
  const caller = callerUserId(request);
  if (!caller) return Result.err(BookingError.unauthenticated());
  if (callerReadAs(request).claimed)
    return Result.err(StaffEditError.forbidden());
  const input = payloadOf(request);
  if (!TillCall.accepts(input))
    return Result.err(BookingError.invalidInput('till'));
  return Result.ok({
    input,
    callerUserId: caller,
    callerRoles: callerRoles(request),
  });
}

export function decodeRecordSeatTip(
  request: WireRequest,
): Result<RecordSeatTipCommand, EdgeError> {
  if (callerUserId(request) === null) {
    return Result.err(BookingError.bare(BookingErrorCode.TipUnauthenticated));
  }
  if (!callerWorksTheBook(request)) {
    return Result.err(BookingError.bare(BookingErrorCode.TipForbidden));
  }
  const payload = payloadOf(request);
  const invalid = (name: string) =>
    Result.err(
      BookingError.callInvalidInput(BookingErrorCode.TipInvalidInput, name),
    );
  const appointmentId = idOf(
    StoredFields.field(payload, 'appointmentId'),
    AppointmentId.parse,
  );
  if (appointmentId === null) return invalid('appointmentId');
  const seatId = idOf(StoredFields.field(payload, 'seatId'), SeatId.parse);
  if (seatId === null) return invalid('seatId');
  // `null` clears; anything else must be a whole, non-negative number of
  // cents — nothing is rounded into plausibility.
  const raw = StoredFields.field(payload, 'amountCents');
  const amount =
    raw === null || raw === undefined
      ? null
      : typeof raw === 'number' && Number.isInteger(raw) && raw >= 0
        ? PriceCents.of(raw)
        : undefined;
  if (amount === undefined || (amount !== null && !amount.ok)) {
    return invalid('amountCents');
  }
  // The act's name, REQUIRED (WS-4.1) — the web mints one per tip.
  const operationId = operationIdOf(payload, 'operationId');
  if (operationId === null) return invalid('operationId');
  return Result.ok({
    appointmentId,
    seatId,
    tipCents: amount === null ? null : amount.value,
    operationId,
    actor: callerActorAsClaimed(request),
  });
}

/** No such visit, or no such seat on it, is `BOOKING_TIP_NOT_FOUND`. */
export function recordSeatTipRefusal(
  failure: RecordSeatTipError,
  cmd: RecordSeatTipCommand,
): EdgeError {
  const error = refusalOf(failure);
  return isAppointmentMiss(error) ||
    error.errorCode === SchedulingErrorCode.AppointmentUnknownSeat
    ? BookingError.callNotFound(BookingErrorCode.TipNotFound, cmd.appointmentId)
    : error;
}

// ── staffEditAppointment ─────────────────────────────────────────────────

type CommandResult = Result<BookingCall.EditCommand, EdgeError>;

const invalid = (name: string): Result.Err<EdgeError> =>
  Result.err(StaffEditError.invalidCommand(name));

/** A non-empty string. */
function named(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * A seat scope: `null` is the whole party; present must be a non-empty list
 * of ids — an empty list or a bare string is never widened to everyone.
 */
function scopeOf(raw: unknown): readonly SeatId[] | null | undefined {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const ids: SeatId[] = [];
  for (const entry of raw) {
    const id = idOf(entry, SeatId.parse);
    if (id === null) return undefined;
    ids.push(id);
  }
  return ids;
}

/** A shop day, or `null`. */
function dayOf(raw: unknown): LocalDate | null {
  return idOf(raw, LocalDate.parse);
}

/**
 * A manual discount the counter typed, or `null`: its shape decoded here,
 * its range the companion's — a whole percent 1–100
 * (`CouponValue.manualPercentOff`, DEP-6) or a positive whole amount of
 * cents (`CouponValue.positiveAmount`, the figure `fixedAmount` guards).
 */
function manualDiscountOf(entry: unknown): BookingCall.StaffDiscount | null {
  switch (StoredFields.field(entry, 'discountMethod')) {
    case DiscountMethod.PercentOff: {
      const percent = StoredFields.field(entry, 'discountPercent');
      if (typeof percent !== 'number') return null;
      const value = CouponValue.manualPercentOff(percent);
      return value.ok
        ? {
            discountSource: DiscountSource.Manual,
            discountMethod: DiscountMethod.PercentOff,
            discountPercent: value.value.discountPercent,
          }
        : null;
    }
    case DiscountMethod.FixedAmount: {
      const cents = wholeOf(
        StoredFields.field(entry, 'discountAmountCents'),
        PriceCents.of,
      );
      if (cents === null) return null;
      // Only the cents travel (`BookingCall.StaffDiscount`): the visit's own
      // currency is chosen when the batch is decided
      // (`BillingSystem.pendingDiscounts`).
      const amount = CouponValue.positiveAmount(cents);
      return amount.ok
        ? {
            discountSource: DiscountSource.Manual,
            discountMethod: DiscountMethod.FixedAmount,
            discountAmountCents: amount.value,
          }
        : null;
    }
    default:
      return null;
  }
}

function discountsOf(
  raw: unknown,
): readonly BookingCall.StaffDiscount[] | null {
  if (!Array.isArray(raw)) return null;
  const out: BookingCall.StaffDiscount[] = [];
  for (const entry of raw) {
    switch (StoredFields.field(entry, 'discountSource')) {
      case DiscountSource.Grant: {
        const grantId = StoredFields.field(entry, 'grantId');
        const id =
          typeof grantId === 'string' && grantId.trim().length > 0
            ? idOf(grantId, CouponGrantId.parse)
            : null;
        if (id === null) return null;
        out.push({ discountSource: DiscountSource.Grant, grantId: id });
        break;
      }
      case DiscountSource.Code: {
        const code = StoredFields.field(entry, 'code');
        const parsed =
          typeof code === 'string' && code.trim().length > 0
            ? VoucherCode.parseTyped(code)
            : null;
        if (parsed === null || !parsed.ok) return null;
        out.push({ discountSource: DiscountSource.Code, code: parsed.value });
        break;
      }
      case DiscountSource.Manual: {
        const manual = manualDiscountOf(entry);
        if (manual === null) return null;
        out.push(manual);
        break;
      }
      default:
        return null;
    }
  }
  return out;
}

/**
 * A list of typed codes, decoded here; which vouchers it names is
 * `VoucherCode.distinct`'s — no blanks and no voucher twice (the second draw
 * would be measured against a moved balance).
 */
function voucherCodesOf(raw: unknown): readonly VoucherCode[] | null {
  if (
    !Array.isArray(raw) ||
    !raw.every((entry): entry is string => typeof entry === 'string')
  ) {
    return null;
  }
  const codes = VoucherCode.distinct(raw);
  return codes.ok ? codes.value : null;
}

/**
 * Who an added seat is for: the owner, or a guest by a label the seat rules
 * accept — with the contact the desk took, parsed here (OR-26).
 */
function addedSubjectOf(raw: unknown): BookingCall.AddedSubject | null {
  switch (StoredFields.field(raw, 'requestedSubjectRole')) {
    case RequestedSubjectRole.Self:
      return { requestedSubjectRole: RequestedSubjectRole.Self };
    case RequestedSubjectRole.Guest: {
      const label = StoredFields.field(raw, 'label');
      const parsed = named(label) ? SeatLabel.parse(label) : null;
      return parsed === null || !parsed.ok
        ? null
        : {
            requestedSubjectRole: RequestedSubjectRole.Guest,
            label: parsed.value,
            contact: guestContactOf(StoredFields.field(raw, 'contact')),
          };
    }
    default:
      return null;
  }
}

/**
 * One wire command shape-checked and decoded — every field a primitive,
 * every placement the shop's wall clock, nothing coerced into plausibility,
 * the refusal naming the field.
 */
function editCommandOf(raw: unknown): CommandResult {
  switch (StoredFields.field(raw, 'editCommand')) {
    case EditCommand.Move: {
      const seatIds = scopeOf(StoredFields.field(raw, 'seatIds'));
      if (seatIds === undefined) return invalid('seatIds');
      const localDate = dayOf(StoredFields.field(raw, 'localDate'));
      if (localDate === null) return invalid('localDate');
      const startMinutes = wholeOf(
        StoredFields.field(raw, 'startMinutes'),
        MinuteOfDay.of,
      );
      if (startMinutes === null) return invalid('startMinutes');
      return Result.ok({
        editCommand: EditCommand.Move,
        localDate,
        startMinutes,
        seatIds,
      });
    }
    case EditCommand.Resize: {
      const edge = StoredFields.field(raw, 'resizeEdge');
      if (edge !== ResizeEdge.Start && edge !== ResizeEdge.End) {
        return invalid('resizeEdge');
      }
      const seatIds = scopeOf(StoredFields.field(raw, 'seatIds'));
      if (seatIds === undefined) return invalid('seatIds');
      const localDate = dayOf(StoredFields.field(raw, 'localDate'));
      if (localDate === null) return invalid('localDate');
      if (edge === ResizeEdge.Start) {
        const atMinutes = wholeOf(
          StoredFields.field(raw, 'atMinutes'),
          MinuteOfDay.of,
        );
        if (atMinutes === null) return invalid('atMinutes');
        return Result.ok({
          editCommand: EditCommand.Resize,
          resizeEdge: ResizeEdge.Start,
          localDate,
          atMinutes,
          seatIds,
        });
      }
      const atMinutes = wholeOf(
        StoredFields.field(raw, 'atMinutes'),
        EndMinute.of,
      );
      if (atMinutes === null) return invalid('atMinutes');
      return Result.ok({
        editCommand: EditCommand.Resize,
        resizeEdge: ResizeEdge.End,
        localDate,
        atMinutes,
        seatIds,
      });
    }
    case EditCommand.Reprice: {
      const seatId = idOf(StoredFields.field(raw, 'seatId'), SeatId.parse);
      if (seatId === null) return invalid('seatId');
      const price = StoredFields.field(raw, 'priceCents');
      const cents =
        typeof price === 'number' && Number.isInteger(price) && price >= 0
          ? PriceCents.of(price)
          : null;
      if (cents === null || !cents.ok) return invalid('priceCents');
      return Result.ok({
        editCommand: EditCommand.Reprice,
        seatId,
        priceCents: cents.value,
      });
    }
    case EditCommand.AddSeat: {
      const seatId = idOf(StoredFields.field(raw, 'seatId'), SeatId.parse);
      if (seatId === null) return invalid('seatId');
      const serviceId = idOf(
        StoredFields.field(raw, 'serviceId'),
        ServiceId.parse,
      );
      if (serviceId === null) return invalid('serviceId');
      const barberId = idOf(
        StoredFields.field(raw, 'barberId'),
        BarberId.parse,
      );
      if (barberId === null) return invalid('barberId');
      const localDate = dayOf(StoredFields.field(raw, 'localDate'));
      if (localDate === null) return invalid('localDate');
      const startMinutes = wholeOf(
        StoredFields.field(raw, 'startMinutes'),
        MinuteOfDay.of,
      );
      if (startMinutes === null) return invalid('startMinutes');
      const duration = wholeOf(
        StoredFields.field(raw, 'durationMinutes'),
        DurationMinutes.of,
      );
      if (duration === null) return invalid('durationMinutes');
      const addedSubject = addedSubjectOf(
        StoredFields.field(raw, 'addedSubject'),
      );
      if (addedSubject === null) return invalid('addedSubject');
      const variant = StoredFields.field(raw, 'variantId');
      let variantId: ServiceVariantId | null = null;
      if (variant !== undefined && variant !== null) {
        variantId = named(variant)
          ? idOf(variant, ServiceVariantId.parse)
          : null;
        if (variantId === null) return invalid('variantId');
      }
      return Result.ok({
        editCommand: EditCommand.AddSeat,
        seatId,
        serviceId,
        variantId,
        barberId,
        localDate,
        startMinutes,
        durationMinutes: duration,
        addedSubject,
      });
    }
    case EditCommand.RemoveSeat: {
      const seatId = idOf(StoredFields.field(raw, 'seatId'), SeatId.parse);
      return seatId === null
        ? invalid('seatId')
        : Result.ok({ editCommand: EditCommand.RemoveSeat, seatId });
    }
    case EditCommand.Relocate: {
      const locationId = idOf(
        StoredFields.field(raw, 'locationId'),
        LocationId.parse,
      );
      return locationId === null
        ? invalid('locationId')
        : Result.ok({ editCommand: EditCommand.Relocate, locationId });
    }
    case EditCommand.Discounts: {
      const discounts = discountsOf(StoredFields.field(raw, 'discounts'));
      return discounts === null
        ? invalid('discounts')
        : Result.ok({ editCommand: EditCommand.Discounts, discounts });
    }
    case EditCommand.Vouchers: {
      const codes = voucherCodesOf(StoredFields.field(raw, 'codes'));
      return codes === null
        ? invalid('codes')
        : Result.ok({ editCommand: EditCommand.Vouchers, codes });
    }
    case EditCommand.Redurate: {
      const seatId = idOf(StoredFields.field(raw, 'seatId'), SeatId.parse);
      if (seatId === null) return invalid('seatId');
      const duration = wholeOf(
        StoredFields.field(raw, 'durationMinutes'),
        DurationMinutes.of,
      );
      if (duration === null) return invalid('durationMinutes');
      return Result.ok({
        editCommand: EditCommand.Redurate,
        seatId,
        durationMinutes: duration,
      });
    }
    case EditCommand.Restaff: {
      const seatId = idOf(StoredFields.field(raw, 'seatId'), SeatId.parse);
      if (seatId === null) return invalid('seatId');
      const barber = StoredFields.field(raw, 'barberId');
      const barberId =
        typeof barber === 'string' && barber.trim().length > 0
          ? idOf(barber, BarberId.parse)
          : null;
      if (barberId === null) return invalid('barberId');
      return Result.ok({ editCommand: EditCommand.Restaff, seatId, barberId });
    }
    default:
      return invalid('editCommand');
  }
}

export function decodeStaffEditAppointment(
  request: WireRequest,
): Result<EditAppointmentCommand, EdgeError> {
  if (callerUserId(request) === null) {
    return Result.err({ errorCode: StaffEditErrorCode.Unauthenticated });
  }
  // `mayBook`, NOT `isStaff`: a content manager the rules refuse every
  // appointment READ is refused the book's writes too.
  if (!callerWorksTheBook(request)) {
    return Result.err(StaffEditError.forbidden());
  }
  const payload = payloadOf(request);
  const appointmentId = idOf(
    StoredFields.field(payload, 'appointmentId'),
    AppointmentId.parse,
  );
  if (appointmentId === null) return invalid('appointmentId');
  // The save's name, REQUIRED (WS-4.1): absent, malformed or reserved is
  // refused alike — the web always sent one.
  const operationId = operationIdOf(payload, 'operationId');
  if (operationId === null) return invalid('operationId');
  const version = StoredFields.field(payload, 'expectedVersion');
  let expectedVersion: number | null = null;
  if (version !== undefined && version !== null) {
    if (
      typeof version !== 'number' ||
      !Number.isInteger(version) ||
      version < 0
    ) {
      return invalid('expectedVersion');
    }
    expectedVersion = version;
  }
  const rawSeries = StoredFields.field(payload, 'repeatSeriesId');
  const repeatSeriesId = idOf(rawSeries, AppointmentId.parse);
  if (rawSeries != null && repeatSeriesId === null)
    return invalid('repeatSeriesId');
  const arms = listOf(payload, 'commands');
  if (arms.length === 0) return invalid('commands');
  const commands: BookingCall.EditCommand[] = [];
  for (const arm of arms) {
    const decoded = editCommandOf(arm);
    if (!decoded.ok) return decoded;
    commands.push(decoded.value);
  }
  return Result.ok({
    appointmentId,
    repeatSeriesId,
    actorRoles: callerRoles(request),
    commands,
    acknowledgedOverlap:
      StoredFields.field(payload, 'acknowledgedOverlap') === true,
    expectedVersion,
    operationId,
    actor: callerActorAsClaimed(request),
  });
}

/**
 * The staff edit's wire answer, a projection: the id and the revision the
 * sheet sends next — `replayed` stays on the server. Its refusals leave as
 * themselves (`refusalOf`) — an overlap with its SCREAMING `resizeEdge`.
 */
export function staffEditedOf(
  answer: EditAppointmentAnswer,
): BookingCall.StaffEdited {
  return { appointmentId: answer.appointmentId, revision: answer.revision };
}
