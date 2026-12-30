import { onCall } from 'firebase-functions/v2/https';
import { BookingErrorCode } from '@creativo/domains/booking/errors';
import {
  managePrepaid as managePrepaidPipeline,
  bookAppointment,
  previewStaffBooking as previewStaffBookingPipeline,
  manageWalkInQueue as manageWalkInQueuePipeline,
  cancelAppointment as cancelAppointmentPipeline,
  editAppointment,
  previewStaffEdit as previewStaffEditPipeline,
  markArrival,
  reviewTill as reviewTillPipeline,
  manageRetail as manageRetailPipeline,
  recordSeatTip as recordSeatTipPipeline,
  rescheduleAppointment as rescheduleAppointmentPipeline,
  transitionAppointment as transitionAppointmentPipeline,
} from '@creativo/domains/booking/pipelines';
import { Callables } from '@creativo/domains/contracts/ports';
import { checkVisitNotice as checkVisitNoticePipeline } from '@creativo/domains/notifications/pipelines';
import { Result } from '@creativo/domains/foundation/primitives';
import { WAITLIST_TIMED_OFFERS } from '../lib/flags';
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
  decodeReviewTill,
  decodeManageRetail,
  decodeManageWalkInQueue,
  decodeCheckVisitNotice,
  decodeRescheduleAppointment,
  decodeStaffEditAppointment,
  decodeTransitionAppointment,
  recordSeatTipRefusal,
  rescheduledOf,
  staffEditedOf,
  transitionAppointmentRefusal,
} from '../wire/booking.wire';
import { decodeManagePrepaid } from '../wire/prepaid.wire';
import { refusalOf } from '../wire/wire-read';

export function createBookingEndpoints() {
  const manageWalkInQueue = onCall(
    WALK_IN_SECRETS,
    wiredCallable(
      plain(Callables.ManageWalkInQueue, BookingErrorCode.CommitStoreFailed),
      root.walkIns,
      decodeManageWalkInQueue,
      (ports, cmd) => manageWalkInQueuePipeline(ports)(cmd),
      refusalOf,
    ),
  );
  const previewStaffBooking = onCall(
    WALK_IN_SECRETS,
    wiredCallable(
      plain(Callables.PreviewStaffBooking, BookingErrorCode.CommitStoreFailed),
      root.walkIns,
      decodeCommitBooking,
      (ports, cmd) => previewStaffBookingPipeline(ports)(cmd),
      refusalOf,
    ),
  );
  const commitBooking = onCall(
    WALK_IN_SECRETS,
    wiredCallable(
      plain(Callables.CommitBooking, BookingErrorCode.CommitStoreFailed),
      root.walkIns,
      (request) => decodeCommitBooking(request, WAITLIST_TIMED_OFFERS.value()),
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

  const checkVisitNotice = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.CheckVisitNotice, null),
      root.ports,
      decodeCheckVisitNotice,
      (ports, cmd) => checkVisitNoticePipeline(ports)(cmd),
      refusalOf,
    ),
  );

  const manageRetail = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ManageRetail, null),
      root.ports,
      decodeManageRetail,
      (ports, cmd) => manageRetailPipeline(ports)(cmd),
      refusalOf,
    ),
  );
  const managePrepaid = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ManagePrepaid, null),
      root.ports,
      decodeManagePrepaid,
      (ports, cmd) => managePrepaidPipeline(ports)(cmd),
      refusalOf,
    ),
  );
  const reviewTill = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ReviewTill, null),
      root.ports,
      decodeReviewTill,
      (ports, cmd) => reviewTillPipeline(ports)(cmd),
      refusalOf,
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

  const previewStaffEdit = onCall(
    WALK_IN_SECRETS,
    wiredCallable(
      plain(Callables.PreviewStaffEdit, BookingErrorCode.CommitStoreFailed),
      root.walkIns,
      decodeStaffEditAppointment,
      (ports, cmd) => previewStaffEditPipeline(ports)(cmd),
      refusalOf,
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
    previewStaffBooking,
    manageWalkInQueue,
    cancelAppointment,
    rescheduleAppointment,
    transitionAppointment,
    markArrived,
    clearArrival,
    recordSeatTip,
    managePrepaid,
    reviewTill,
    manageRetail,
    checkVisitNotice,
    previewStaffEdit,
    staffEditAppointment,
  };
}
