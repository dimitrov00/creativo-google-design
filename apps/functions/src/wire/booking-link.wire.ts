import {
  BookingLinkCall,
  BookingLinkEvent,
} from '@creativo/domains/analytics/components';
import { AnalyticsError } from '@creativo/domains/analytics/errors';
import type {
  ReadBookingLinkReportCommand,
  TrackBookingLinkCommand,
} from '@creativo/domains/analytics/pipelines';
import {
  AppointmentId,
  BarberId,
  ClientOperationId,
  LocalDate,
  Result,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { AccessError } from '@creativo/domains/identity/errors';
import type { EdgeError } from '../edge';
import { callerKnownRoles, callerUserId } from '../lib/booking/caller-roles';
import { decodeFields, optId, reqId, reqTag } from './decode';
import { payloadOf, type WireRequest } from './wire-read';

export function decodeTrackBookingLink(
  request: WireRequest,
): Result<TrackBookingLinkCommand, EdgeError> {
  const payload = payloadOf(request);
  const fields = [
    'event',
    'attemptId',
    'serviceId',
    'barberId',
    'appointmentId',
    'operationId',
  ];
  if (
    Object.keys(payload).some((field) => !fields.includes(field)) ||
    Object.values(payload).some(
      (value) => typeof value === 'string' && value.length > 128,
    )
  ) {
    return Result.err(AnalyticsError.invalidInput('event'));
  }
  const input = decodeFields(
    payload,
    {
      event: reqTag(BookingLinkEvent),
      attemptId: reqId(ClientOperationId.parse),
      serviceId: optId(ServiceId.parse),
      barberId: optId(BarberId.parse),
      appointmentId: optId(AppointmentId.parse),
    },
    AnalyticsError.invalidInput,
  );
  if (!input.ok) return input;
  const { event, serviceId, barberId, appointmentId } = input.value;
  const confirm = event === BookingLinkEvent.Confirmed;
  if (
    !BookingLinkCall.channel(serviceId, barberId) ||
    confirm !== (appointmentId !== null)
  ) {
    return Result.err(AnalyticsError.invalidInput('event'));
  }
  const caller = confirm ? callerUserId(request) : null;
  if (confirm && !caller) return Result.err(AnalyticsError.unauthenticated());
  return Result.ok({ ...input.value, callerUserId: caller });
}

export function decodeReadBookingLinkReport(
  request: WireRequest,
): Result<ReadBookingLinkReportCommand, EdgeError> {
  const callerUserIdValue = callerUserId(request);
  if (!callerUserIdValue) return Result.err(AnalyticsError.unauthenticated());
  if (!callerKnownRoles(request).includes(Role.Admin))
    return Result.err(AccessError.notStaff());
  const payload = payloadOf(request);
  if (
    Object.keys(payload).some(
      (field) => !['startDate', 'endDate', 'operationId'].includes(field),
    )
  ) {
    return Result.err(AnalyticsError.invalidInput('startDate'));
  }
  const input = decodeFields(
    payload,
    {
      startDate: reqId(LocalDate.parse),
      endDate: reqId(LocalDate.parse),
    },
    AnalyticsError.invalidInput,
  );
  return input.ok
    ? Result.ok({ ...input.value, callerUserId: callerUserIdValue })
    : input;
}
