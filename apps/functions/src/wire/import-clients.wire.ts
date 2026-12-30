import { ClientImportCall } from '@creativo/domains/customers/components';
import type { ImportClientsCommand } from '@creativo/domains/customers/pipelines';
import { Result, StoredFields } from '@creativo/domains/foundation/primitives';
import { PrivacyError } from '@creativo/domains/governance/errors';
import { Roles } from '@creativo/domains/identity/components';
import type { EdgeError } from '../edge';
import { callerKnownRoles, callerUserId } from '../lib/booking/caller-roles';
import { operationIdOf, payloadOf, type WireRequest } from './wire-read';

/** Admin gate before parsing. Refusals name the field and never a contact. */
export function decodeImportClients(
  request: WireRequest,
): Result<ImportClientsCommand, EdgeError> {
  const uid = callerUserId(request);
  if (!uid) return Result.err(PrivacyError.unauthenticated());
  const roles = callerKnownRoles(request);
  if (!Roles.handlesClientPrivacy(roles))
    return Result.err(PrivacyError.forbidden());
  const payload = payloadOf(request);
  const source = StoredFields.field(payload, 'source');
  if (
    typeof source !== 'string' ||
    source.length > ClientImportCall.MAX_CHARS
  ) {
    return Result.err(PrivacyError.invalidInput('source'));
  }
  const approvals = ClientImportCall.approvalsOf(
    StoredFields.field(payload, 'approvals'),
  );
  if (!approvals) return Result.err(PrivacyError.invalidInput('approvals'));
  const operationId = operationIdOf(payload, 'operationId');
  if (!operationId) return Result.err(PrivacyError.invalidInput('operationId'));
  return Result.ok({
    callerUserId: uid,
    callerRoles: roles,
    source,
    approvals,
    operationId,
  });
}
