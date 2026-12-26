import { onCall } from 'firebase-functions/v2/https';
import { BookingErrorCode } from '@creativo/domains/booking/errors';
import {
  bookAppointment,
  cancelAppointment as cancelAppointmentPipeline,
  editAppointment,
  markArrival,
  recordSeatTip as recordSeatTipPipeline,
  rescheduleAppointment as rescheduleAppointmentPipeline,
  transitionAppointment as transitionAppointmentPipeline,
} from '@creativo/domains/booking/pipelines';
import { Callables } from '@creativo/domains/contracts/ports';
import { Result } from '@creativo/domains/foundation/primitives';
import {
  LOG_DIGEST_SECRETS,
  WALK_IN_SECRETS,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import {
  arrivalRefusal,
  arrivedOf,
  cancelAppointmentRefusal,
  clearedOf,
  committedOf,
  decodeCancelAppointment,
  decodeClearArrival,
  decodeCommitBooking,
  decodeMarkArrived,
  decodeRecordSeatTip,
  decodeRescheduleAppointment,
  decodeStaffEditAppointment,
  decodeTransitionAppointment,
  recordSeatTipRefusal,
  rescheduledOf,
  staffEditedOf,
  transitionAppointmentRefusal,
} from '../wire/booking.wire';
import { refusalOf } from '../wire/wire-read';

export function createBookingEndpoints() {
  const commitBooking = onCall(
    WALK_IN_SECRETS,
    wiredCallable(
      plain(Callables.CommitBooking, BookingErrorCode.CommitStoreFailed),
      root.walkIns,
      decodeCommitBooking,
      async (ports, cmd) =>
        Result.map(await bookAppointment(ports)(cmd), committedOf),
      refusalOf,
    ),
  );

  const cancelAppointment = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.CancelAppointment, null),
      root.ports,
      decodeCancelAppointment,
      (ports, cmd) => cancelAppointmentPipeline(ports)(cmd),
      cancelAppointmentRefusal,
    ),
  );

  const rescheduleAppointment = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(
        Callables.RescheduleAppointment,
        BookingErrorCode.CommitStoreFailed,
      ),
      root.ports,
      decodeRescheduleAppointment,
      async (ports, cmd) =>
        Result.map(
          await rescheduleAppointmentPipeline(ports)(cmd),
          rescheduledOf,
        ),
      refusalOf,
    ),
  );

  const transitionAppointment = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.TransitionAppointment, null),
      root.ports,
      decodeTransitionAppointment,
      (ports, cmd) => transitionAppointmentPipeline(ports)(cmd),
      transitionAppointmentRefusal,
    ),
  );

  const markArrived = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.MarkArrived, null),
      root.ports,
      decodeMarkArrived,
      async (ports, cmd) =>
        Result.map(await markArrival(ports)(cmd), arrivedOf),
      arrivalRefusal,
    ),
  );

  const clearArrival = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ClearArrival, null),
      root.ports,
      decodeClearArrival,
      async (ports, cmd) =>
        Result.map(await markArrival(ports)(cmd), clearedOf),
      arrivalRefusal,
    ),
  );

  const recordSeatTip = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.RecordSeatTip, null),
      root.ports,
      decodeRecordSeatTip,
      (ports, cmd) => recordSeatTipPipeline(ports)(cmd),
      recordSeatTipRefusal,
    ),
  );

  const staffEditAppointment = onCall(
    WALK_IN_SECRETS,
    wiredCallable(
      plain(Callables.StaffEditAppointment, BookingErrorCode.CommitStoreFailed),
      root.walkIns,
      decodeStaffEditAppointment,
      async (ports, cmd) =>
        Result.map(await editAppointment(ports)(cmd), staffEditedOf),
      refusalOf,
    ),
  );

  return {
    commitBooking,
    cancelAppointment,
    rescheduleAppointment,
    transitionAppointment,
    markArrived,
    clearArrival,
    recordSeatTip,
    staffEditAppointment,
  };
}
