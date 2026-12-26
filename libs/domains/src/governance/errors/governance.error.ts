import type {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import type {
  BarberId,
  ImpersonationSessionId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import type { EngagementError } from '@creativo/domains/loyalty/errors';
import type {
  PipelineError,
  RepositoryError,
} from '@creativo/domains/contracts/errors';

/**
 * The governance context's error codes — the codes of the legacy
 * governance domain lib's `*.errors.ts` (deleted in Phase 4b) and of the
 * governance use
 * cases (`end-impersonation.errors.ts`, `search-users.errors.ts`), collapsed
 * from `DomainError` subclasses into one dictionary of flat structs
 * discriminated by `errorCode` (Law 7.5), SCREAMING_SNAKE with the
 * `GOVERNANCE_` prefix (flatten-spec §4.2). Every non-`errorCode` field is
 * an i18n parameter, so each one is an i18n-safe scalar (infrastructure Q5).
 *
 * Not here: the tenant-config, locale and currency codes (a deployment
 * constant, `isLocale`, and `MONEY_UNKNOWN_CURRENCY` now) and the
 * repository failures (`repository.error.ts`).
 */
export const GovernanceErrorCode = {
  /** An audit row with a blank action. */
  AuditEntryEmptyAction: 'GOVERNANCE_AUDIT_ENTRY_EMPTY_ACTION',
  /** A flags bag carrying a key outside the `FlagName` dictionary. */
  FeatureFlagsUnknownKey: 'GOVERNANCE_FEATURE_FLAGS_UNKNOWN_KEY',
  /** A flags bag carrying a non-boolean value. */
  FeatureFlagsInvalidValue: 'GOVERNANCE_FEATURE_FLAGS_INVALID_VALUE',
  /** A scope outside the `ImpersonationScope` dictionary. */
  ImpersonationScopeInvalid: 'GOVERNANCE_IMPERSONATION_SCOPE_INVALID',
  /** An admin cannot impersonate themselves. */
  ImpersonationSelf: 'GOVERNANCE_IMPERSONATION_SESSION_SELF_IMPERSONATION',
  /** Every session demands a recorded justification. */
  ImpersonationReasonRequired:
    'GOVERNANCE_IMPERSONATION_SESSION_REASON_REQUIRED',
  /** `expiresAtUtcMs` not strictly after `startedAtUtcMs`. */
  ImpersonationInvalidExpiry: 'GOVERNANCE_IMPERSONATION_SESSION_INVALID_EXPIRY',
  /** Only a staff role set may start a session. */
  ImpersonationAdminNotStaff:
    'GOVERNANCE_IMPERSONATION_SESSION_ADMIN_NOT_STAFF',
  /** The session was already ended — the first end wins. */
  ImpersonationAlreadyEnded: 'GOVERNANCE_IMPERSONATION_SESSION_ALREADY_ENDED',
  /** No such `impersonationSessions/{id}` to end. */
  EndImpersonationNotFound: 'GOVERNANCE_END_IMPERSONATION_NOT_FOUND',
  /** A user search shorter than `minLength`. */
  SearchUsersQueryTooShort: 'GOVERNANCE_SEARCH_USERS_QUERY_TOO_SHORT',
  /** `startImpersonation` / `endImpersonation` called without a signed-in session. */
  ImpersonationUnauthenticated: 'GOVERNANCE_IMPERSONATION_UNAUTHENTICATED',
  /**
   * The caller is not the vendor's support account (`Roles.SUPPORT`, owner
   * ruling 2026-11-24: the sysadmin alone opens or ends a read-as); checked
   * before any read.
   */
  ImpersonationForbidden: 'GOVERNANCE_IMPERSONATION_FORBIDDEN',
  /** `startImpersonation` named a uid with no account document. */
  ImpersonationTargetNotFound: 'GOVERNANCE_IMPERSONATION_TARGET_NOT_FOUND',
  /** `startImpersonation` named an erased account (Phase 3's ERASED tag). */
  ImpersonationTargetErased: 'GOVERNANCE_IMPERSONATION_TARGET_ERASED',
  /** `startImpersonation` named an account that never finished registering (a PROVISIONED stub). */
  ImpersonationTargetNotRegistered:
    'GOVERNANCE_IMPERSONATION_TARGET_NOT_REGISTERED',
  /*
   * The support read-as (OR-24, docs/designs/support-read-as.md).
   */
  /** A start whose window runs past the read-as's longest (`ImpersonationSystem.MAX_WINDOW_MINUTES`). */
  ImpersonationWindowTooLong: 'GOVERNANCE_IMPERSONATION_WINDOW_TOO_LONG',
  /** A start in a scope no token is minted for — only `READ` is offered. */
  ImpersonationScopeNotOffered: 'GOVERNANCE_IMPERSONATION_SCOPE_NOT_OFFERED',
  /** A write asked under a read-only read-as token — the rules and the edge refuse every one. */
  ImpersonationReadOnly: 'GOVERNANCE_IMPERSONATION_READ_ONLY',
  /** A call under a read-as token past its `impExp`, or whose read-as claims do not read. */
  ImpersonationExpired: 'GOVERNANCE_IMPERSONATION_EXPIRED',
  /*
   * `setRoles` — an admin's roles change (security hardening S-WS-E,
   * S-RU-11, S-RU-14, S-L-15).
   */
  /** `setRoles` called without a signed-in session. */
  RolesUnauthenticated: 'GOVERNANCE_ROLES_UNAUTHENTICATED',
  /**
   * The caller may not change roles: the token's claims, then the STORED
   * roles, hold no `Roles.ASSIGN` role, or the stored account is blocked
   * (or erased) at the call's instant.
   */
  RolesForbidden: 'GOVERNANCE_ROLES_FORBIDDEN',
  /** The requested set is empty, or names a role outside `Roles.ASSIGNABLE` (unknown, or the sysadmin). */
  RolesInvalid: 'GOVERNANCE_ROLES_INVALID',
  /** An admin's own account takes only a set that keeps `admin` — nobody takes the admin role from themself. */
  RolesSelf: 'GOVERNANCE_ROLES_SELF',
  /** `setRoles` named a uid with no account document. */
  RolesTargetNotFound: 'GOVERNANCE_ROLES_TARGET_NOT_FOUND',
  /** `setRoles` named an account that never finished registering (a PROVISIONED stub). */
  RolesTargetNotRegistered: 'GOVERNANCE_ROLES_TARGET_NOT_REGISTERED',
  /** `setRoles` named an erased account. */
  RolesTargetErased: 'GOVERNANCE_ROLES_TARGET_ERASED',
  /** `setRoles` named an account holding the vendor's `sysadmin` — provisioned out of band. */
  RolesTargetSysadmin: 'GOVERNANCE_ROLES_TARGET_SYSADMIN',
  /**
   * The roles are committed but the target's sessions could not be revoked
   * (S-RU-10) — retryable: the same act sent again re-revokes.
   */
  RolesSessionsNotRevoked: 'GOVERNANCE_ROLES_SESSIONS_NOT_REVOKED',
  /** `setRoles` grants the barber role without naming the barber record the account is. */
  RolesBarberLinkRequired: 'GOVERNANCE_ROLES_BARBER_LINK_REQUIRED',
  /** `setRoles` named a barber record that does not exist. */
  RolesBarberUnknown: 'GOVERNANCE_ROLES_BARBER_UNKNOWN',
  /** `setRoles` asked for a barber link on an account that will not hold the barber role. */
  RolesLinkWithoutBarber: 'GOVERNANCE_ROLES_LINK_WITHOUT_BARBER',
  /** The barber record's lock (`barbers/{id}/restricted/link`) names another account. */
  RolesBarberAlreadyLinked: 'GOVERNANCE_ROLES_BARBER_ALREADY_LINKED',
  /*
   * `setStaffPermissions` — the owner's save of what a staff level may do
   * (`docs/designs/staff-permissions.md`, P6).
   */
  /** `setStaffPermissions` called without a signed-in session. */
  PermissionsUnauthenticated: 'GOVERNANCE_PERMISSIONS_UNAUTHENTICATED',
  /**
   * The caller may not edit permissions: the token's claims, then the
   * STORED roles, hold no `Roles.ASSIGN` role, or the stored account is
   * blocked (or erased) at the call's instant. It cannot be granted.
   */
  PermissionsForbidden: 'GOVERNANCE_PERMISSIONS_FORBIDDEN',
  /**
   * A malformed save — `field` names what is at fault: `changes` (no list,
   * or too long a one, or a cell named twice), `staffCapability`, `role`,
   * `accessScope` (an unknown value) or `operationId`.
   */
  PermissionsInvalid: 'GOVERNANCE_PERMISSIONS_INVALID',
  /**
   * The save names a cell that is not on offer: a level the owner does not
   * edit (`admin`, `sysadmin`, `client`), or "own only" off the barber
   * level or on a capability that is a plain switch.
   */
  PermissionsNotOffered: 'GOVERNANCE_PERMISSIONS_NOT_OFFERED',
} as const;
export type GovernanceErrorCode =
  (typeof GovernanceErrorCode)[keyof typeof GovernanceErrorCode];

export type GovernanceError =
  | GovernanceError.AuditEntryEmptyAction
  | GovernanceError.FeatureFlagsUnknownKey
  | GovernanceError.FeatureFlagsInvalidValue
  | GovernanceError.ImpersonationScopeInvalid
  | GovernanceError.ImpersonationSelf
  | GovernanceError.ImpersonationReasonRequired
  | GovernanceError.ImpersonationInvalidExpiry
  | GovernanceError.ImpersonationAdminNotStaff
  | GovernanceError.ImpersonationAlreadyEnded
  | GovernanceError.EndImpersonationNotFound
  | GovernanceError.SearchUsersQueryTooShort
  | GovernanceError.ImpersonationUnauthenticated
  | GovernanceError.ImpersonationForbidden
  | GovernanceError.ImpersonationTargetNotFound
  | GovernanceError.ImpersonationTargetErased
  | GovernanceError.ImpersonationTargetNotRegistered
  | GovernanceError.ImpersonationWindowTooLong
  | GovernanceError.ImpersonationScopeNotOffered
  | GovernanceError.ImpersonationReadOnly
  | GovernanceError.ImpersonationExpired
  | GovernanceError.RolesUnauthenticated
  | GovernanceError.RolesForbidden
  | GovernanceError.RolesInvalid
  | GovernanceError.RolesSelf
  | GovernanceError.RolesTargetNotFound
  | GovernanceError.RolesTargetNotRegistered
  | GovernanceError.RolesTargetErased
  | GovernanceError.RolesTargetSysadmin
  | GovernanceError.RolesSessionsNotRevoked
  | GovernanceError.RolesBarberLinkRequired
  | GovernanceError.RolesBarberUnknown
  | GovernanceError.RolesLinkWithoutBarber
  | GovernanceError.RolesBarberAlreadyLinked
  | GovernanceError.PermissionsUnauthenticated
  | GovernanceError.PermissionsForbidden
  | GovernanceError.PermissionsInvalid
  | GovernanceError.PermissionsNotOffered;

export const GovernanceError = {
  auditEntryEmptyAction(): GovernanceError.AuditEntryEmptyAction {
    return { errorCode: GovernanceErrorCode.AuditEntryEmptyAction };
  },
  featureFlagsUnknownKey(
    attempted: string,
  ): GovernanceError.FeatureFlagsUnknownKey {
    return { errorCode: GovernanceErrorCode.FeatureFlagsUnknownKey, attempted };
  },
  featureFlagsInvalidValue(
    key: string,
  ): GovernanceError.FeatureFlagsInvalidValue {
    return { errorCode: GovernanceErrorCode.FeatureFlagsInvalidValue, key };
  },
  impersonationScopeInvalid(
    attempted: string,
  ): GovernanceError.ImpersonationScopeInvalid {
    return {
      errorCode: GovernanceErrorCode.ImpersonationScopeInvalid,
      attempted,
    };
  },
  impersonationSelf(): GovernanceError.ImpersonationSelf {
    return { errorCode: GovernanceErrorCode.ImpersonationSelf };
  },
  impersonationReasonRequired(): GovernanceError.ImpersonationReasonRequired {
    return { errorCode: GovernanceErrorCode.ImpersonationReasonRequired };
  },
  impersonationInvalidExpiry(): GovernanceError.ImpersonationInvalidExpiry {
    return { errorCode: GovernanceErrorCode.ImpersonationInvalidExpiry };
  },
  impersonationAdminNotStaff(
    adminUserId: UserId,
  ): GovernanceError.ImpersonationAdminNotStaff {
    return {
      errorCode: GovernanceErrorCode.ImpersonationAdminNotStaff,
      adminUserId,
    };
  },
  impersonationAlreadyEnded(
    sessionId: ImpersonationSessionId,
  ): GovernanceError.ImpersonationAlreadyEnded {
    return {
      errorCode: GovernanceErrorCode.ImpersonationAlreadyEnded,
      sessionId,
    };
  },
  endImpersonationNotFound(
    sessionId: ImpersonationSessionId,
  ): GovernanceError.EndImpersonationNotFound {
    return {
      errorCode: GovernanceErrorCode.EndImpersonationNotFound,
      sessionId,
    };
  },
  searchUsersQueryTooShort(
    minLength: number,
  ): GovernanceError.SearchUsersQueryTooShort {
    return {
      errorCode: GovernanceErrorCode.SearchUsersQueryTooShort,
      minLength,
    };
  },
  impersonationUnauthenticated(): GovernanceError.ImpersonationUnauthenticated {
    return { errorCode: GovernanceErrorCode.ImpersonationUnauthenticated };
  },
  impersonationForbidden(
    callerUserId: UserId,
  ): GovernanceError.ImpersonationForbidden {
    return {
      errorCode: GovernanceErrorCode.ImpersonationForbidden,
      callerUserId,
    };
  },
  impersonationWindowTooLong(): GovernanceError.ImpersonationWindowTooLong {
    return { errorCode: GovernanceErrorCode.ImpersonationWindowTooLong };
  },
  impersonationScopeNotOffered(): GovernanceError.ImpersonationScopeNotOffered {
    return { errorCode: GovernanceErrorCode.ImpersonationScopeNotOffered };
  },
  impersonationReadOnly(
    sessionId: ImpersonationSessionId,
  ): GovernanceError.ImpersonationReadOnly {
    return { errorCode: GovernanceErrorCode.ImpersonationReadOnly, sessionId };
  },
  impersonationExpired(): GovernanceError.ImpersonationExpired {
    return { errorCode: GovernanceErrorCode.ImpersonationExpired };
  },
  impersonationTargetNotFound(
    targetUserId: UserId,
  ): GovernanceError.ImpersonationTargetNotFound {
    return {
      errorCode: GovernanceErrorCode.ImpersonationTargetNotFound,
      targetUserId,
    };
  },
  impersonationTargetErased(
    targetUserId: UserId,
  ): GovernanceError.ImpersonationTargetErased {
    return {
      errorCode: GovernanceErrorCode.ImpersonationTargetErased,
      targetUserId,
    };
  },
  impersonationTargetNotRegistered(
    targetUserId: UserId,
  ): GovernanceError.ImpersonationTargetNotRegistered {
    return {
      errorCode: GovernanceErrorCode.ImpersonationTargetNotRegistered,
      targetUserId,
    };
  },
  rolesUnauthenticated(): GovernanceError.RolesUnauthenticated {
    return { errorCode: GovernanceErrorCode.RolesUnauthenticated };
  },
  rolesForbidden(callerUserId: UserId): GovernanceError.RolesForbidden {
    return { errorCode: GovernanceErrorCode.RolesForbidden, callerUserId };
  },
  rolesInvalid(): GovernanceError.RolesInvalid {
    return { errorCode: GovernanceErrorCode.RolesInvalid };
  },
  rolesSelf(callerUserId: UserId): GovernanceError.RolesSelf {
    return { errorCode: GovernanceErrorCode.RolesSelf, callerUserId };
  },
  rolesTargetNotFound(
    targetUserId: UserId,
  ): GovernanceError.RolesTargetNotFound {
    return {
      errorCode: GovernanceErrorCode.RolesTargetNotFound,
      targetUserId,
    };
  },
  rolesTargetNotRegistered(
    targetUserId: UserId,
  ): GovernanceError.RolesTargetNotRegistered {
    return {
      errorCode: GovernanceErrorCode.RolesTargetNotRegistered,
      targetUserId,
    };
  },
  rolesTargetErased(targetUserId: UserId): GovernanceError.RolesTargetErased {
    return { errorCode: GovernanceErrorCode.RolesTargetErased, targetUserId };
  },
  rolesTargetSysadmin(
    targetUserId: UserId,
  ): GovernanceError.RolesTargetSysadmin {
    return {
      errorCode: GovernanceErrorCode.RolesTargetSysadmin,
      targetUserId,
    };
  },
  rolesSessionsNotRevoked(
    targetUserId: UserId,
  ): GovernanceError.RolesSessionsNotRevoked {
    return {
      errorCode: GovernanceErrorCode.RolesSessionsNotRevoked,
      targetUserId,
    };
  },
  rolesBarberLinkRequired(
    targetUserId: UserId,
  ): GovernanceError.RolesBarberLinkRequired {
    return {
      errorCode: GovernanceErrorCode.RolesBarberLinkRequired,
      targetUserId,
    };
  },
  rolesBarberUnknown(barberId: BarberId): GovernanceError.RolesBarberUnknown {
    return { errorCode: GovernanceErrorCode.RolesBarberUnknown, barberId };
  },
  rolesLinkWithoutBarber(
    targetUserId: UserId,
  ): GovernanceError.RolesLinkWithoutBarber {
    return {
      errorCode: GovernanceErrorCode.RolesLinkWithoutBarber,
      targetUserId,
    };
  },
  rolesBarberAlreadyLinked(
    barberId: BarberId,
  ): GovernanceError.RolesBarberAlreadyLinked {
    return {
      errorCode: GovernanceErrorCode.RolesBarberAlreadyLinked,
      barberId,
    };
  },
  permissionsUnauthenticated(): GovernanceError.PermissionsUnauthenticated {
    return { errorCode: GovernanceErrorCode.PermissionsUnauthenticated };
  },
  permissionsForbidden(
    callerUserId: UserId,
  ): GovernanceError.PermissionsForbidden {
    return {
      errorCode: GovernanceErrorCode.PermissionsForbidden,
      callerUserId,
    };
  },
  /** The first thing a permissions save could not read. */
  permissionsInvalid(field: string): GovernanceError.PermissionsInvalid {
    return { errorCode: GovernanceErrorCode.PermissionsInvalid, field };
  },
  permissionsNotOffered(
    staffCapability: StaffCapability,
    role: string,
    accessScope: AccessScope,
  ): GovernanceError.PermissionsNotOffered {
    return {
      errorCode: GovernanceErrorCode.PermissionsNotOffered,
      staffCapability,
      role,
      accessScope,
    };
  },

  /** Narrows an error to one code — `GovernanceError.is(e, GovernanceErrorCode.ImpersonationSelf)`. */
  is<C extends GovernanceErrorCode>(
    error: GovernanceError,
    errorCode: C,
  ): error is Extract<GovernanceError, { readonly errorCode: C }> {
    return error.errorCode === errorCode;
  },
} as const;

export namespace GovernanceError {
  export type AuditEntryEmptyAction = {
    readonly errorCode: typeof GovernanceErrorCode.AuditEntryEmptyAction;
  };
  export type FeatureFlagsUnknownKey = {
    readonly errorCode: typeof GovernanceErrorCode.FeatureFlagsUnknownKey;
    readonly attempted: string;
  };
  export type FeatureFlagsInvalidValue = {
    readonly errorCode: typeof GovernanceErrorCode.FeatureFlagsInvalidValue;
    readonly key: string;
  };
  export type ImpersonationScopeInvalid = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationScopeInvalid;
    readonly attempted: string;
  };
  export type ImpersonationSelf = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationSelf;
  };
  export type ImpersonationReasonRequired = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationReasonRequired;
  };
  export type ImpersonationInvalidExpiry = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationInvalidExpiry;
  };
  export type ImpersonationAdminNotStaff = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationAdminNotStaff;
    readonly adminUserId: UserId;
  };
  export type ImpersonationAlreadyEnded = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationAlreadyEnded;
    readonly sessionId: ImpersonationSessionId;
  };
  export type EndImpersonationNotFound = {
    readonly errorCode: typeof GovernanceErrorCode.EndImpersonationNotFound;
    readonly sessionId: ImpersonationSessionId;
  };
  export type SearchUsersQueryTooShort = {
    readonly errorCode: typeof GovernanceErrorCode.SearchUsersQueryTooShort;
    readonly minLength: number;
  };
  export type ImpersonationUnauthenticated = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationUnauthenticated;
  };
  export type ImpersonationForbidden = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationForbidden;
    /** The signed-in caller who is not the support account. */
    readonly callerUserId: UserId;
  };
  export type ImpersonationWindowTooLong = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationWindowTooLong;
  };
  export type ImpersonationScopeNotOffered = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationScopeNotOffered;
  };
  export type ImpersonationReadOnly = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationReadOnly;
    /** The read-as session the refused write was asked under. */
    readonly sessionId: ImpersonationSessionId;
  };
  export type ImpersonationExpired = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationExpired;
  };
  export type ImpersonationTargetNotFound = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationTargetNotFound;
    /** The uid the start named — no `users` document holds it. */
    readonly targetUserId: UserId;
  };
  export type ImpersonationTargetErased = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationTargetErased;
    /** The uid the start named — its account is `ERASED`. */
    readonly targetUserId: UserId;
  };
  export type ImpersonationTargetNotRegistered = {
    readonly errorCode: typeof GovernanceErrorCode.ImpersonationTargetNotRegistered;
    /** The uid the start named — its account is a `PROVISIONED` stub. */
    readonly targetUserId: UserId;
  };
  export type RolesUnauthenticated = {
    readonly errorCode: typeof GovernanceErrorCode.RolesUnauthenticated;
  };
  export type RolesForbidden = {
    readonly errorCode: typeof GovernanceErrorCode.RolesForbidden;
    /** The signed-in caller who may not change roles. */
    readonly callerUserId: UserId;
  };
  export type RolesInvalid = {
    readonly errorCode: typeof GovernanceErrorCode.RolesInvalid;
  };
  export type RolesSelf = {
    readonly errorCode: typeof GovernanceErrorCode.RolesSelf;
    /** The admin who asked their own account for a set without `admin`. */
    readonly callerUserId: UserId;
  };
  export type RolesTargetNotFound = {
    readonly errorCode: typeof GovernanceErrorCode.RolesTargetNotFound;
    /** The uid the call named — no `users` document holds it. */
    readonly targetUserId: UserId;
  };
  export type RolesTargetNotRegistered = {
    readonly errorCode: typeof GovernanceErrorCode.RolesTargetNotRegistered;
    /** The uid the call named — its account is a `PROVISIONED` stub. */
    readonly targetUserId: UserId;
  };
  export type RolesTargetErased = {
    readonly errorCode: typeof GovernanceErrorCode.RolesTargetErased;
    /** The uid the call named — its account is `ERASED`. */
    readonly targetUserId: UserId;
  };
  export type RolesTargetSysadmin = {
    readonly errorCode: typeof GovernanceErrorCode.RolesTargetSysadmin;
    /** The uid the call named — its account holds `sysadmin`. */
    readonly targetUserId: UserId;
  };
  export type RolesSessionsNotRevoked = {
    readonly errorCode: typeof GovernanceErrorCode.RolesSessionsNotRevoked;
    /** The account whose roles were committed but whose sessions live on. */
    readonly targetUserId: UserId;
  };
  export type RolesBarberLinkRequired = {
    readonly errorCode: typeof GovernanceErrorCode.RolesBarberLinkRequired;
    /** The account the barber role was granted to with no barber record. */
    readonly targetUserId: UserId;
  };
  export type RolesBarberUnknown = {
    readonly errorCode: typeof GovernanceErrorCode.RolesBarberUnknown;
    /** The barber record the call named — no `barbers/{id}` document. */
    readonly barberId: BarberId;
  };
  export type RolesLinkWithoutBarber = {
    readonly errorCode: typeof GovernanceErrorCode.RolesLinkWithoutBarber;
    /** The account that would hold a link but not the barber role. */
    readonly targetUserId: UserId;
  };
  export type RolesBarberAlreadyLinked = {
    readonly errorCode: typeof GovernanceErrorCode.RolesBarberAlreadyLinked;
    /** The barber record whose lock names another account. */
    readonly barberId: BarberId;
  };
  export type PermissionsUnauthenticated = {
    readonly errorCode: typeof GovernanceErrorCode.PermissionsUnauthenticated;
  };
  export type PermissionsForbidden = {
    readonly errorCode: typeof GovernanceErrorCode.PermissionsForbidden;
    /** The signed-in caller who may not edit permissions. */
    readonly callerUserId: UserId;
  };
  export type PermissionsInvalid = {
    readonly errorCode: typeof GovernanceErrorCode.PermissionsInvalid;
    /** What the save could not read (`changes`, `staffCapability`, `role`, `accessScope`, `operationId`). */
    readonly field: string;
  };
  export type PermissionsNotOffered = {
    readonly errorCode: typeof GovernanceErrorCode.PermissionsNotOffered;
    readonly staffCapability: StaffCapability;
    /** The level as sent — a role the owner does not edit is still a role. */
    readonly role: string;
    /** The scope asked for, which the cell does not offer. */
    readonly accessScope: AccessScope;
  };
}

/** What `setStaffPermissions` answers with: a governance refusal or the store's failure. */
export type SetStaffPermissionsError = GovernanceError | RepositoryError;

/** Why the operator backfill (`runBackfill`) refused a call — the ONLY source of these strings, the field `errorCode`. */
export const RunBackfillRefusalCode = {
  /** No signed-in caller (was the wire's `ops.backfill.unauthenticated`). */
  Unauthenticated: 'OPS_BACKFILL_UNAUTHENTICATED',
  /** The stored roles hold no `sysadmin`. */
  Forbidden: 'OPS_BACKFILL_FORBIDDEN',
  /** The payload named no job, or a cursor that is not a document id. */
  InvalidInput: 'OPS_BACKFILL_INVALID_INPUT',
} as const;
export type RunBackfillRefusalCode =
  (typeof RunBackfillRefusalCode)[keyof typeof RunBackfillRefusalCode];

export type RunBackfillRefusal = { readonly errorCode: RunBackfillRefusalCode };

/*
 * The governance pipelines' named unions — homed here in pass D (E-20;
 * Law 7.5: never in a pipeline file).
 */

/**
 * What `startImpersonation` answers with: a governance refusal, the store's
 * failure, or Auth's failing to mint the read-as token.
 */
export type StartImpersonationError =
  GovernanceError | RepositoryError | PipelineError;

/** What `setRoles` answers with: a governance refusal (the failed revoke included) or the store's failure. */
export type SetRolesError = GovernanceError | RepositoryError;

/** What `endImpersonation` answers with: a governance refusal or the store's failure. */
export type EndImpersonationError = GovernanceError | RepositoryError;

/** What `createInvitation` and `redeemInvitation` answer with: the referral's refusal (`EngagementError`) or the store's failure. */
export type InvitationCallError = EngagementError | RepositoryError;
