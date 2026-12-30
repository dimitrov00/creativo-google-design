import { RebookAction } from '@creativo/domains/analytics/components';
import { AnalyticsError } from '@creativo/domains/analytics/errors';
import type { RebookCommand } from '@creativo/domains/analytics/pipelines';
import {
  Result,
  StoredFields,
  Tag,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { AccessError } from '@creativo/domains/identity/errors';
import type { EdgeError } from '../edge';
import { callerKnownRoles, callerUserId } from '../lib/booking/caller-roles';
import { payloadOf, type WireRequest } from './wire-read';

export function decodeRebookReminder(
  request: WireRequest,
): Result<RebookCommand, EdgeError> {
  const id = callerUserId(request);
  if (!id) return Result.err(AnalyticsError.unauthenticated());
  const payload = payloadOf(request);
  const rebookAction = payload['rebookAction'];
  const revision = payload['revision'];
  if (
    Object.keys(payload).some(
      (key) => !['rebookAction', 'revision', 'operationId'].includes(key),
    ) ||
    !Tag.has(RebookAction, rebookAction) ||
    !StoredFields.isCount(revision)
  )
    return Result.err(AnalyticsError.invalidInput('rebookAction'));
  return Result.ok({ callerUserId: id, rebookAction, revision });
}

export function decodeReadRebookReport(
  request: WireRequest,
): Result<{ readonly callerUserId: UserId }, EdgeError> {
  const id = callerUserId(request);
  if (!id) return Result.err(AnalyticsError.unauthenticated());
  const roles = callerKnownRoles(request);
  if (!roles.includes(Role.Admin) || roles.includes(Role.Sysadmin))
    return Result.err(AccessError.notStaff());
  if (Object.keys(payloadOf(request)).some((key) => key !== 'operationId'))
    return Result.err(AnalyticsError.invalidInput('operationId'));
  return Result.ok({ callerUserId: id });
}
