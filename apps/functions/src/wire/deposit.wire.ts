import { DepositCall } from '@creativo/domains/booking/components';
import { BookingError, StaffEditError } from '@creativo/domains/booking/errors';
import type { ManageDepositCommand } from '@creativo/domains/booking/pipelines';
import { Result } from '@creativo/domains/foundation/primitives';
import type { EdgeError } from '../edge';
import { callerKnownRoles, callerUserId } from '../lib/booking/caller-roles';
import { payloadOf, type WireRequest } from './wire-read';

export function decodeManageDeposit(
  request: WireRequest,
): Result<ManageDepositCommand, EdgeError> {
  const uid = callerUserId(request);
  if (!uid) return Result.err(StaffEditError.forbidden());
  const input = payloadOf(request);
  if (!DepositCall.accepts(input))
    return Result.err(BookingError.invalidInput('deposit'));
  return Result.ok({
    input,
    callerUserId: uid,
    callerRoles: callerKnownRoles(request),
  });
}
