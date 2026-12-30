import { Email } from '@creativo/domains/foundation/components';
import {
  BarberId,
  Result,
  StoredFields,
  Tag,
} from '@creativo/domains/foundation/primitives';
import { Roles } from '@creativo/domains/identity/components';
import { StaffInviteAction } from '@creativo/domains/team/components';
import { TeamError } from '@creativo/domains/team/errors';
import type { StaffInviteCommand } from '@creativo/domains/team/pipelines';
import type { EdgeError } from '../edge';
import {
  callerKnownRoles,
  callerRevision,
  callerUserId,
} from '../lib/booking/caller-roles';
import { operationIdOf, payloadOf, type WireRequest } from './wire-read';

/** Untrusted input can never supply an identity, verified email or caller role. */
export function decodeStaffInvite(
  request: WireRequest,
): Result<StaffInviteCommand, EdgeError> {
  const uid = callerUserId(request);
  if (uid === null) return Result.err(TeamError.unauthenticated());
  const data = payloadOf(request);
  const staffInviteAction = StoredFields.field(data, 'staffInviteAction');
  const operationId = operationIdOf(data, 'operationId');
  if (!Tag.has(StaffInviteAction, staffInviteAction) || operationId === null) {
    return Result.err(TeamError.invalidInput('staffInviteAction'));
  }
  const token = request.auth?.token;
  const email = StoredFields.field(token, 'email');
  const verifiedEmail =
    StoredFields.field(token, 'email_verified') === true &&
    typeof email === 'string'
      ? Email.parse(email)
      : null;
  const callerRoles = callerKnownRoles(request);
  const caller = {
    callerUserId: uid,
    ...callerRevision(request),
    callerRoles,
    verifiedEmail,
    operationId,
  };
  const revision = operationIdOf(
    { operationId: data['revision'] },
    'operationId',
  );
  if (staffInviteAction === StaffInviteAction.Discover) {
    return Result.ok({ ...caller, staffInviteAction });
  }
  if (staffInviteAction === StaffInviteAction.Accept) {
    if (revision === null) return Result.err(TeamError.inviteUnavailable());
    return Result.ok({ ...caller, staffInviteAction, revision });
  }
  if (!Roles.assignsRoles(callerRoles)) {
    return Result.err(TeamError.inviteUnavailable());
  }
  const address = data['inviteeEmail'];
  const inviteeEmail =
    typeof address === 'string' && address.length <= 254
      ? Email.parse(address)
      : null;
  if (inviteeEmail === null)
    return Result.err(TeamError.invalidInput('inviteeEmail'));
  if (staffInviteAction === StaffInviteAction.Check) {
    return Result.ok({ ...caller, staffInviteAction, inviteeEmail });
  }
  if (staffInviteAction !== StaffInviteAction.Create) {
    if (revision === null) return Result.err(TeamError.inviteUnavailable());
    return Result.ok({ ...caller, staffInviteAction, inviteeEmail, revision });
  }
  const name = data['inviteeFirstName'];
  const roles = data['grantedRoles'];
  const barber = data['barberId'];
  const parsed = typeof barber === 'string' ? BarberId.parse(barber) : null;
  if (
    typeof name !== 'string' ||
    name.trim().length === 0 ||
    name.length > 60 ||
    !/^[\p{L}\p{M} '\u2019-]+$/u.test(name)
  ) {
    return Result.err(TeamError.invalidInput('inviteeFirstName'));
  }
  if (
    !Array.isArray(roles) ||
    roles.length > Roles.INVITABLE.length ||
    !roles.every(Roles.isRole)
  )
    return Result.err(TeamError.invalidInput('grantedRoles'));
  if (barber !== null && !parsed?.ok)
    return Result.err(TeamError.invalidInput('barberId'));
  return Result.ok({
    ...caller,
    staffInviteAction,
    inviteeEmail,
    inviteeFirstName: name.trim(),
    grantedRoles: roles,
    barberId: parsed?.ok ? parsed.value : null,
  });
}
