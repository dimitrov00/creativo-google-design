import { AnalyticsError } from '@creativo/domains/analytics/errors';
import type { ReadTillMonthCommand } from '@creativo/domains/analytics/pipelines';
import {
  LocalDate,
  LocationId,
  Result,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { AccessError } from '@creativo/domains/identity/errors';
import type { EdgeError } from '../edge';
import { callerKnownRoles, callerUserId } from '../lib/booking/caller-roles';
import { decodeFields, reqId } from './decode';
import { payloadOf, type WireRequest } from './wire-read';

export function decodeReadTillMonth(
  request: WireRequest,
): Result<ReadTillMonthCommand, EdgeError> {
  const uid = callerUserId(request);
  if (!uid) return Result.err(AnalyticsError.unauthenticated());
  const roles = callerKnownRoles(request);
  if (!roles.includes(Role.Admin) || roles.includes(Role.Sysadmin))
    return Result.err(AccessError.notStaff());
  const payload = payloadOf(request);
  if (
    Object.keys(payload).some(
      (key) => !['monthStart', 'locationId', 'operationId'].includes(key),
    )
  )
    return Result.err(AnalyticsError.invalidInput('monthStart'));
  const parsed = decodeFields(
    payload,
    {
      monthStart: reqId(LocalDate.parse),
      locationId: reqId(LocationId.parse),
    },
    AnalyticsError.invalidInput,
  );
  if (!parsed.ok) return parsed;
  if (
    LocalDate.startOfMonth(parsed.value.monthStart) !== parsed.value.monthStart
  )
    return Result.err(AnalyticsError.invalidInput('monthStart'));
  return Result.ok({ ...parsed.value, callerUserId: uid });
}
