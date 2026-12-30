import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import {
  BarberId,
  ImpersonationSessionId,
  Result,
  StoredFields,
  Tag,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { GovernanceError } from '@creativo/domains/governance/errors';
import {
  BarberLinkChange,
  BarberLinkRequest,
  type PermissionChange,
  LocationHoursCall,
  BookingPolicyCall,
  PermissionsCall,
  RolesCall,
  StaffPolicy,
} from '@creativo/domains/team/components';
import { ImpersonationLifecycle } from '@creativo/domains/governance/components';
import { Roles } from '@creativo/domains/identity/components';
import {
  admitImpersonationCaller,
  type EndImpersonationCommand,
  type StartImpersonationCommand,
} from '@creativo/domains/governance/pipelines';
import {
  admitPermissionsCaller,
  admitRolesCaller,
  type SetRolesCommand,
  type SetLocationHoursCommand,
  type SetBookingPolicyCommand,
  type SetStaffPermissionsCommand,
} from '@creativo/domains/team/pipelines';
import type { EdgeError } from '../edge';
import {
  callerKnownRoles,
  callerReadAs,
  callerRevision,
  callerUserId,
} from '../lib/booking/caller-roles';
import { operationIdOf, payloadOf, type WireRequest } from './wire-read';

/**
 * THE IMPERSONATION CALLABLES' WIRE (Phase 4a 4A-3 (4)) — new with the
 * rules tightening that took the admin's direct write away
 * (`impersonationSessions` `allow write: if false`): the requests are the
 * call component `GovernanceCall` (`startImpersonation`) and
 * `GovernanceCall.End` (`endImpersonation`); each pipeline answers the call
 * component's answer itself (`GovernanceCall.Started` / `.Ended`, wired as
 * it is), and a refusal leaves as its domains struct (`refusalOf`: a store
 * failure thrown).
 *
 * Both read the caller off the VERIFIED token FIRST — no session →
 * `GOVERNANCE_IMPERSONATION_UNAUTHENTICATED`, no support role →
 * `GOVERNANCE_IMPERSONATION_FORBIDDEN` (`admitImpersonationCaller`, the
 * pipelines' own gate) — before the payload is read: a stranger learns
 * nothing about their asking. The one exception is the read-as session
 * ending ITSELF (OR-24): `endImpersonation` under a read-as token passes
 * the gate, and its pipeline admits it for its own session alone
 * (`admitEndCaller`). A start's structural faults (self, no reason, no
 * window) leave the pipeline as the FIRST of them — one flat refusal per
 * call, as every callable answers. The web's support tool is the caller
 * (docs/designs/support-read-as.md).
 *
 * `setRoles` (security hardening S-WS-E) rides the same wire: its request is
 * `RolesCall`, its answer `RolesCall.Changed`, and its caller is read off the
 * verified token first through its own pipeline's gate
 * (`admitRolesCaller`: no session → `GOVERNANCE_ROLES_UNAUTHENTICATED`,
 * claims holding no `Roles.ASSIGN` role → `GOVERNANCE_ROLES_FORBIDDEN`)
 * before the payload is read.
 *
 * `setStaffPermissions` (staff permissions P6) rides it too, behind the
 * same list: its request is `PermissionsCall`, its answer
 * `PermissionsCall.Saved`, and its caller is read off the verified token
 * first (`admitPermissionsCaller`: `GOVERNANCE_PERMISSIONS_UNAUTHENTICATED`,
 * `_FORBIDDEN`).
 */

/**
 * A text field as sent — anything that is no string reads as none (`''`,
 * which every id's smart constructor and the reason's rule refuse), never
 * `String`-coerced into an id.
 */
function sentText(source: unknown, name: string): string {
  const value = StoredFields.field(source, name);
  return typeof value === 'string' ? value : '';
}

/** The caller's gate, answered before the payload is read. */
function gate(request: WireRequest): GovernanceError | null {
  const admitted = admitImpersonationCaller(
    callerUserId(request),
    callerKnownRoles(request),
  );
  return admitted.ok ? null : admitted.error;
}

export function decodeStartImpersonation(
  request: WireRequest,
): Result<StartImpersonationCommand, EdgeError> {
  const refused = gate(request);
  if (refused !== null) return Result.err(refused);
  const payload = payloadOf(request);
  const target = UserId.parse(sentText(payload, 'targetUserId'));
  if (!target.ok) return Result.err(target.error);
  const scope = ImpersonationLifecycle.parseScope(
    sentText(payload, 'impersonationScope'),
  );
  if (!scope.ok) return Result.err(scope.error);
  const rawExpiry = StoredFields.field(payload, 'expiresAtUtcMs');
  const expiry =
    typeof rawExpiry === 'number' ? UtcEpochMs.of(rawExpiry) : null;
  if (expiry === null || !expiry.ok) {
    return Result.err(GovernanceError.impersonationInvalidExpiry());
  }
  return Result.ok({
    adminUserId: callerUserId(request),
    adminRoles: callerKnownRoles(request),
    ...callerRevision(request),
    targetUserId: target.value,
    impersonationScope: scope.value,
    reason: sentText(payload, 'reason'),
    expiresAtUtcMs: expiry.value,
    // The transport id, OPTIONAL (RU-21): absent or malformed is none.
    operationId: operationIdOf(payload, 'operationId'),
  });
}

export function decodeEndImpersonation(
  request: WireRequest,
): Result<EndImpersonationCommand, EdgeError> {
  // A read-as session ending itself passes; the pipeline admits it for its
  // own session alone (`admitEndCaller`).
  const readAs = callerReadAs(request).claims;
  const refused = readAs === null ? gate(request) : null;
  if (refused !== null) return Result.err(refused);
  const payload = payloadOf(request);
  const sessionId = ImpersonationSessionId.parse(
    sentText(payload, 'sessionId'),
  );
  if (!sessionId.ok) return Result.err(sessionId.error);
  return Result.ok({
    sessionId: sessionId.value,
    adminUserId: callerUserId(request),
    adminRoles: callerKnownRoles(request),
    readAs,
    // The transport id, OPTIONAL (RU-21): absent or malformed is none.
    operationId: operationIdOf(payload, 'operationId'),
  });
}

/**
 * The link half of a `setRoles` payload (staff analytics): an absent
 * `barberLinkChange` is `KEEP` — a client that knows nothing of links never
 * unlinks anyone; `CLEAR` releases the link; `SET` names the record in
 * `linkedBarberId`, refused as the id's own refusal when it is no id. Any
 * other value is `GOVERNANCE_ROLES_INVALID`. Beside `KEEP` and `CLEAR` a
 * sent `linkedBarberId` is ignored.
 */
function linkRequestOf(payload: unknown): Result<BarberLinkRequest, EdgeError> {
  const change = StoredFields.field(payload, 'barberLinkChange');
  if (change === undefined) return Result.ok(BarberLinkRequest.KEEP);
  if (!Tag.has(BarberLinkChange, change)) {
    return Result.err(GovernanceError.rolesInvalid());
  }
  if (change === BarberLinkChange.Keep)
    return Result.ok(BarberLinkRequest.KEEP);
  if (change === BarberLinkChange.Clear) {
    return Result.ok(BarberLinkRequest.CLEAR);
  }
  const barberId = BarberId.parse(sentText(payload, 'linkedBarberId'));
  return barberId.ok
    ? Result.ok(BarberLinkRequest.set(barberId.value))
    : Result.err(barberId.error);
}

export function decodeSetRoles(
  request: WireRequest,
): Result<SetRolesCommand, EdgeError> {
  const admitted = admitRolesCaller(
    callerUserId(request),
    callerKnownRoles(request),
  );
  if (!admitted.ok) return admitted;
  const payload = payloadOf(request);
  const target = UserId.parse(sentText(payload, 'targetUserId'));
  if (!target.ok) return Result.err(target.error);
  // The requested set as sent: an array whose every entry is a `Role` value,
  // in the order given — the system deduplicates and orders it, and refuses
  // an empty set or the sysadmin; anything else is GOVERNANCE_ROLES_INVALID.
  const roles: unknown = StoredFields.field(payload, 'roles');
  if (!Array.isArray(roles) || !roles.every(Roles.isRole)) {
    return Result.err(GovernanceError.rolesInvalid());
  }
  const link = linkRequestOf(payload);
  if (!link.ok) return link;
  const guard = RolesCall.readGuard(payload);
  if (guard === null) return Result.err(GovernanceError.rolesInvalid());
  return Result.ok({
    adminUserId: admitted.value,
    adminRoles: callerKnownRoles(request),
    targetUserId: target.value,
    roles,
    ...link.value,
    ...guard,
    // The transport id, OPTIONAL (RU-21): absent or malformed is none.
    operationId: operationIdOf(payload, 'operationId'),
  });
}

/** One sent change as a cell — its capability, level and scope each a member of its dictionary — or the field that is not. */
function changeOf(raw: unknown): Result<PermissionChange, EdgeError> {
  const invalid = (field: string) =>
    Result.err(GovernanceError.permissionsInvalid(field));
  const staffCapability = StoredFields.field(raw, 'staffCapability');
  if (!Tag.has(StaffCapability, staffCapability)) {
    return invalid('staffCapability');
  }
  const role = StoredFields.field(raw, 'role');
  if (!Roles.isRole(role)) return invalid('role');
  const accessScope = StoredFields.field(raw, 'accessScope');
  if (!Tag.has(AccessScope, accessScope)) return invalid('accessScope');
  return Result.ok({ staffCapability, role, accessScope });
}

/**
 * `setStaffPermissions` `{ changes: [{ staffCapability, role, accessScope }],
 * operationId }` → `{ changes: [{ staffCapability, role, accessScopeFrom,
 * accessScopeTo }] }`. The caller's gate first. Then the shape: `changes`
 * a list no longer than the grid, each entry's three fields a member of
 * its dictionary — the first that is not named
 * (`GOVERNANCE_PERMISSIONS_INVALID`) — and the act's name, REQUIRED: it
 * stamps the document and keys the audit row. Whether a cell is on offer,
 * and whether one is named twice, are the system's questions.
 */
export function decodeSetStaffPermissions(
  request: WireRequest,
): Result<SetStaffPermissionsCommand, EdgeError> {
  const adminRoles = callerKnownRoles(request);
  const admitted = admitPermissionsCaller(callerUserId(request), adminRoles);
  if (!admitted.ok) return admitted;
  const payload = payloadOf(request);
  const invalid = (field: string) =>
    Result.err(GovernanceError.permissionsInvalid(field));
  const sent: unknown = StoredFields.field(payload, 'changes');
  if (!Array.isArray(sent) || sent.length > PermissionsCall.CHANGES_MAX) {
    return invalid('changes');
  }
  const changes: PermissionChange[] = [];
  for (const entry of sent as readonly unknown[]) {
    const change = changeOf(entry);
    if (!change.ok) return change;
    changes.push(change.value);
  }
  const operationId = operationIdOf(payload, 'operationId');
  if (operationId === null) return invalid('operationId');
  const policy = StoredFields.field(payload, 'staffPolicy');
  if (policy !== undefined) {
    const staffPolicy = StaffPolicy.read(policy);
    if (!staffPolicy || changes.length || callerReadAs(request).claimed)
      return invalid('staffPolicy');
    return Result.ok({
      adminUserId: admitted.value,
      adminRoles,
      changes,
      operationId,
      staffPolicy,
    });
  }
  return Result.ok({
    adminUserId: admitted.value,
    adminRoles,
    changes,
    operationId,
  });
}

/** Owner gate precedes decoding. Uneditable fields never enter the command. */
export function decodeSetLocationHours(
  request: WireRequest,
): Result<SetLocationHoursCommand, EdgeError> {
  const adminRoles = callerKnownRoles(request);
  const admitted = admitPermissionsCaller(callerUserId(request), adminRoles);
  if (!admitted.ok) return admitted;
  const payload = payloadOf(request);
  const edit = LocationHoursCall.read(payload);
  const operationId = operationIdOf(payload, 'operationId');
  if (edit === null || operationId === null) {
    return Result.err(GovernanceError.permissionsInvalid('locationHours'));
  }
  return Result.ok({
    ...edit,
    adminUserId: admitted.value,
    adminRoles,
    operationId,
  });
}

/** Owner gate precedes decoding. Uneditable fields never enter the command. */
export function decodeSetBookingPolicy(
  request: WireRequest,
): Result<SetBookingPolicyCommand, EdgeError> {
  const adminRoles = callerKnownRoles(request);
  const admitted = admitPermissionsCaller(callerUserId(request), adminRoles);
  if (!admitted.ok) return admitted;
  const payload = payloadOf(request);
  const edit = BookingPolicyCall.read(payload);
  const operationId = operationIdOf(payload, 'operationId');
  if (edit === null || operationId === null) {
    return Result.err(GovernanceError.permissionsInvalid('bookingPolicy'));
  }
  return Result.ok({
    ...edit,
    adminUserId: admitted.value,
    adminRoles,
    operationId,
  });
}
