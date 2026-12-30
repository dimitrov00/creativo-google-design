import { InjectionToken } from '@angular/core';
import type {
  AuditReadPorts,
  ClientPrivacyGatewayPorts,
  RolesAdminPorts,
  StaffInviteCallPorts,
  ReadAsCallPorts,
  TeamAdminPorts,
} from '@creativo/domains/governance/ports';

/**
 * The admin's read of the audit trail — the five timelines and one
 * operation's rows (`AuditReadPorts`, audit-hardening WS-7). `auditLog` is
 * admin-read in the rules; no screen consumes it yet.
 */
export const AUDIT_READ_PORTS = new InjectionToken<AuditReadPorts>(
  'AUDIT_READ_PORTS',
);

/**
 * An admin's data-subject callables on the staff client card
 * (`ClientPrivacyGatewayPorts`, audit-hardening Phase 3): the export
 * (`exportClientData`, WS-C) and the erasure's read-only preview and
 * resumable act (`previewClientErasure`, `eraseClient`, WS-D). The card
 * injects it optionally — unbound, the card offers none of it.
 */
export const CLIENT_PRIVACY_PORTS =
  new InjectionToken<ClientPrivacyGatewayPorts>('CLIENT_PRIVACY_PORTS');

/**
 * The admin's roles change on the staff client card (`RolesAdminPorts`,
 * security hardening S-WS-E, S-RU-13): `setRoles`, the «Роли» block's one
 * callable. The card injects it optionally — unbound, the block is absent.
 */
export const STAFF_INVITE_PORTS = new InjectionToken<StaffInviteCallPorts>(
  'STAFF_INVITE_PORTS',
);

export const ROLES_ADMIN_PORTS = new InjectionToken<RolesAdminPorts>(
  'ROLES_ADMIN_PORTS',
);

/**
 * The support read-as's two calls (`ReadAsCallPorts`, OR-24):
 * `startImpersonation` and `endImpersonation`, over the callable client —
 * the «Виж като …» sheet and the banner's «Край».
 */
export const READ_AS_CALL_PORTS = new InjectionToken<ReadAsCallPorts>(
  'READ_AS_CALL_PORTS',
);

/**
 * The Team screens' calls (`TeamAdminPorts`): the Team page's read and the
 * owner's save of what each staff level may do — bound to
 * `teamAdminPorts(gateway)`, over the same callable client.
 */
export const TEAM_ADMIN_PORTS = new InjectionToken<TeamAdminPorts>(
  'TEAM_ADMIN_PORTS',
);
