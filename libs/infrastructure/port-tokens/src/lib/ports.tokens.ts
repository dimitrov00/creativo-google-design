import { InjectionToken, inject } from '@angular/core';
import { AuthDeployment } from '@creativo/domains/identity/components';
import { FeatureFlags } from '@creativo/domains/contracts/components';
import type {
  AnalyticsCachePorts,
  AnalyticsCallPorts,
} from '@creativo/domains/analytics/ports';
import type {
  AppointmentNotePorts,
  AppointmentPhotoPorts,
} from '@creativo/domains/customers/ports';
import type {
  AppointmentReadPorts,
  BarberAheadPorts,
  ClientStatsReadPorts,
  GatewayPorts,
  SchedulingReadPorts,
  StaffPermissionsStreamPorts,
  WaitlistReadPorts,
  ScheduleWaitlistPorts,
} from '@creativo/domains/scheduling/ports';
import type {
  AuditReadPorts,
  ClientPrivacyGatewayPorts,
  ReadAsCallPorts,
  RolesAdminPorts,
  TeamAdminPorts,
} from '@creativo/domains/governance/ports';
import type {
  AuthDeploymentPorts,
  AuthSessionPorts,
  CustomerReadPorts,
  CustomerListPorts,
  CustomerSearchPorts,
  OtpChallengePorts,
  ProfilePorts,
  ReadAsSessionPorts,
  UserSearchPorts,
} from '@creativo/domains/identity/ports';
import type {
  AvatarPorts,
  BookingDraftPorts,
  ClientIssuePorts,
  ClockPorts,
  FlagsPorts,
  IdPorts,
  MediaResolvePorts,
  ProgramImageResolvePorts,
  StagedUploadPorts,
  TimerPorts,
} from '@creativo/domains/contracts/ports';
import type {
  CatalogEditorReadPorts,
  CatalogEditPorts,
  CatalogReadPorts,
  DefaultLocationPorts,
  LocationLoadPorts,
  PhotoConsentPorts,
  ServiceGalleryEditPorts,
  ServiceGalleryReadPorts,
  ServiceGalleryStaffReadPorts,
  TeamBarberPorts,
} from '@creativo/domains/catalog/ports';
import type {
  ClientJournalPorts,
  CouponVoucherPorts,
  InvitedFriendsReadPorts,
  LoyaltyAccountReadPorts,
  LoyaltyCatalogReadPorts,
  StreakDefinitionPorts,
  StreakPublishGatewayPorts,
} from '@creativo/domains/loyalty/ports';
import type {
  CourseBodyReadPorts,
  CourseReadPorts,
  PositionBodyReadPorts,
  PositionReadPorts,
  ProgramImageCallPorts,
  ProgramsPorts,
  ShopEventBodyReadPorts,
  ShopEventReadPorts,
} from '@creativo/domains/marketing/ports';
import type {
  InboxPorts,
  PushBrowserPorts,
  PushDeviceWritePorts,
} from '@creativo/domains/notifications/ports';
import { CLIENT_ISSUE_REPORTER } from './reporting-error-handler';

/**
 * The web's port tokens (blueprint §5.2) — the ONE file where Angular's
 * `InjectionToken` meets domains: one token per named bundle of
 * `@creativo/domains/<owner>/ports`, each bundle a plain object of port functions (Law 4: no
 * token inside domains). `app.config.ts` binds each to the
 * `(db) => bundle` export of its `libs/infrastructure/**` adapter, eager or
 * through `provideLazyPort`; features and stores `inject()` the bundle and
 * call its members, computing derived views with `@creativo/domains/<owner>/systems` (Law 3).
 * Specs bind the in-memory fakes of `@creativo/domains/<owner>/testing` (`*.fakes.ts`).
 */

/** The booking store's raw entity streams (`SchedulingReadPorts`). */
export const SCHEDULING_READ_PORTS = new InjectionToken<SchedulingReadPorts>(
  'SCHEDULING_READ_PORTS',
);

/**
 * What each staff level may do, live (`StaffPermissionsStreamPorts`) — the
 * one copy `StaffAccessService` reads; staff sessions only.
 */
export const STAFF_PERMISSIONS_PORTS =
  new InjectionToken<StaffPermissionsStreamPorts>('STAFF_PERMISSIONS_PORTS');

/** The appointment readers and the staff search window (`AppointmentReadPorts`). */
export const APPOINTMENT_READ_PORTS = new InjectionToken<AppointmentReadPorts>(
  'APPOINTMENT_READ_PORTS',
);

/**
 * What lies ahead of one barber: the days they are booked on, and a day's
 * visits (`BarberAheadPorts`) — the bookings a last working day would
 * leave behind.
 */
export const BARBER_AHEAD_PORTS = new InjectionToken<BarberAheadPorts>(
  'BARBER_AHEAD_PORTS',
);

/** An account's own waitlist requests (`WaitlistReadPorts`). */
export const WAITLIST_READ_PORTS = new InjectionToken<WaitlistReadPorts>(
  'WAITLIST_READ_PORTS',
);

export const SCHEDULE_WAITLIST_PORTS =
  new InjectionToken<ScheduleWaitlistPorts>('SCHEDULE_WAITLIST_PORTS');

/** The client-stats readers, keyed by the client record (`ClientStatsReadPorts`). */
export const CLIENT_STATS_READ_PORTS = new InjectionToken<ClientStatsReadPorts>(
  'CLIENT_STATS_READ_PORTS',
);

/**
 * The admin's read of the audit trail — the five timelines and one
 * operation's rows (`AuditReadPorts`, audit-hardening WS-7). `auditLog` is
 * admin-read in the rules; no screen consumes it yet.
 */
export const AUDIT_READ_PORTS = new InjectionToken<AuditReadPorts>(
  'AUDIT_READ_PORTS',
);

/** The catalogue's four live streams (`CatalogReadPorts`). */
export const CATALOG_PORTS = new InjectionToken<CatalogReadPorts>(
  'CATALOG_PORTS',
);

/**
 * The catalogue editor's list: every service, archived ones too
 * (`CatalogEditorReadPorts`) — bound to `catalogEditorReadPorts(db)`.
 */
export const CATALOG_EDITOR_READ_PORTS =
  new InjectionToken<CatalogEditorReadPorts>('CATALOG_EDITOR_READ_PORTS');

/**
 * The catalogue editor's one write, `editCatalog` (`CatalogEditPorts`) —
 * bound to `catalogEditPorts(gateway)`, over the callable client.
 */
export const CATALOG_EDIT_PORTS = new InjectionToken<CatalogEditPorts>(
  'CATALOG_EDIT_PORTS',
);

/**
 * A service's PUBLISHED gallery photos, live (`ServiceGalleryReadPorts`) —
 * bound to `serviceGalleryReadPorts(db)`: the client's service sheet.
 */
export const SERVICE_GALLERY_READ_PORTS =
  new InjectionToken<ServiceGalleryReadPorts>('SERVICE_GALLERY_READ_PORTS');

/**
 * A service's whole gallery, waiting photos too, live
 * (`ServiceGalleryStaffReadPorts`) — bound to
 * `serviceGalleryStaffReadPorts(db)`: staff surfaces only.
 */
export const SERVICE_GALLERY_STAFF_READ_PORTS =
  new InjectionToken<ServiceGalleryStaffReadPorts>(
    'SERVICE_GALLERY_STAFF_READ_PORTS',
  );

/**
 * The gallery's one write, `editServiceGallery` (`ServiceGalleryEditPorts`)
 * — bound to `serviceGalleryEditPorts(gateway)`, over the callable client.
 */
export const SERVICE_GALLERY_EDIT_PORTS =
  new InjectionToken<ServiceGalleryEditPorts>('SERVICE_GALLERY_EDIT_PORTS');

/**
 * A client's answer on showing photos of their visits, `setPhotoConsent`
 * (`PhotoConsentPorts`) — bound to `photoConsentPorts(gateway)`.
 */
export const PHOTO_CONSENT_PORTS = new InjectionToken<PhotoConsentPorts>(
  'PHOTO_CONSENT_PORTS',
);

/** The barbers off the public list: the whole team, and records by id (`TeamBarberPorts`). */
export const TEAM_BARBER_PORTS = new InjectionToken<TeamBarberPorts>(
  'TEAM_BARBER_PORTS',
);

/** Coupons, grants and gift vouchers (`CouponVoucherPorts`). */
export const COUPON_VOUCHER_PORTS = new InjectionToken<CouponVoucherPorts>(
  'COUPON_VOUCHER_PORTS',
);

/** The friends the signed-in account invited (`InvitedFriendsReadPorts`). */
export const INVITED_FRIENDS_PORTS =
  new InjectionToken<InvitedFriendsReadPorts>('INVITED_FRIENDS_PORTS');

/** The signed-in account's inbox (`InboxPorts`). */
export const INBOX_PORTS = new InjectionToken<InboxPorts>('INBOX_PORTS');

/**
 * This browser's push — the service worker's `SwPush`
 * (`browserPushPorts`, `@creativo/infrastructure/clock`): what the device
 * can do, its subscription, and the permission prompt.
 */
export const PUSH_BROWSER_PORTS = new InjectionToken<PushBrowserPorts>(
  'PUSH_BROWSER_PORTS',
);

/** This device's push record, `users/{uid}/pushDevices` (`PushDeviceWritePorts`). */
export const PUSH_DEVICE_PORTS = new InjectionToken<PushDeviceWritePorts>(
  'PUSH_DEVICE_PORTS',
);

/** A visit's note (`AppointmentNotePorts`). */
export const APPOINTMENT_NOTE_PORTS = new InjectionToken<AppointmentNotePorts>(
  'APPOINTMENT_NOTE_PORTS',
);

/** A visit's photos, the upload and a client record's strip (`AppointmentPhotoPorts`). */
export const APPOINTMENT_PHOTO_PORTS =
  new InjectionToken<AppointmentPhotoPorts>('APPOINTMENT_PHOTO_PORTS');

/** A client record — an account's by its uid, a walk-in's by its id (`CustomerReadPorts`). */
export const CUSTOMER_PORTS = new InjectionToken<CustomerReadPorts>(
  'CUSTOMER_PORTS',
);

/** An account's own profile — live and once (`ProfilePorts`); every write is `updateProfile`'s. */
export const PROFILE_PORTS = new InjectionToken<ProfilePorts>('PROFILE_PORTS');

/** The staff client search over `users` (`UserSearchPorts`). */
export const USER_SEARCH_PORTS = new InjectionToken<UserSearchPorts>(
  'USER_SEARCH_PORTS',
);

/** The staff client search over the client records (`CustomerSearchPorts`, OR-26). */
export const CUSTOMER_SEARCH_PORTS = new InjectionToken<CustomerSearchPorts>(
  'CUSTOMER_SEARCH_PORTS',
);

/** The client list, a page at a time (`CustomerListPorts`, behind `CLIENT_SEARCH`). */
export const CUSTOMER_LIST_PORTS = new InjectionToken<CustomerListPorts>(
  'CUSTOMER_LIST_PORTS',
);

/** A client record's loyalty account, badge and season progress (`LoyaltyAccountReadPorts`). */
export const LOYALTY_ACCOUNT_READ_PORTS =
  new InjectionToken<LoyaltyAccountReadPorts>('LOYALTY_ACCOUNT_READ_PORTS');

/** The published loyalty catalogue, the rhythm's heads included (`LoyaltyCatalogReadPorts`). */
export const LOYALTY_CATALOG_READ_PORTS =
  new InjectionToken<LoyaltyCatalogReadPorts>('LOYALTY_CATALOG_READ_PORTS');

/** A client record's journal pages — the activity feed and the ledger (`ClientJournalPorts`). */
export const CLIENT_JOURNAL_PORTS = new InjectionToken<ClientJournalPorts>(
  'CLIENT_JOURNAL_PORTS',
);

/** The rhythm's live head and its published versions (`StreakDefinitionPorts`). */
export const STREAK_DEFINITION_PORTS =
  new InjectionToken<StreakDefinitionPorts>('STREAK_DEFINITION_PORTS');

/** The rhythm's publish and withdrawal, through the callable (`StreakPublishGatewayPorts`). */
export const STREAK_PUBLISH_PORTS =
  new InjectionToken<StreakPublishGatewayPorts>('STREAK_PUBLISH_PORTS');

/** The admin programs page's suite — roles, courses, events, live and saved (`ProgramsPorts`). */
export const PROGRAMS_PORTS = new InjectionToken<ProgramsPorts>(
  'PROGRAMS_PORTS',
);

/** The careers page's roles, live (`PositionReadPorts`). */
export const POSITION_READ_PORTS = new InjectionToken<PositionReadPorts>(
  'POSITION_READ_PORTS',
);

/** A role's description, read when the role is opened (`PositionBodyReadPorts`). */
export const POSITION_BODY_READ_PORTS =
  new InjectionToken<PositionBodyReadPorts>('POSITION_BODY_READ_PORTS');

/** The courses page's courses, live (`CourseReadPorts`). */
export const COURSE_READ_PORTS = new InjectionToken<CourseReadPorts>(
  'COURSE_READ_PORTS',
);

/** A course's description, read when the course is opened (`CourseBodyReadPorts`). */
export const COURSE_BODY_READ_PORTS = new InjectionToken<CourseBodyReadPorts>(
  'COURSE_BODY_READ_PORTS',
);

/** An event's description, read when the event is opened (`ShopEventBodyReadPorts`). */
export const SHOP_EVENT_BODY_READ_PORTS =
  new InjectionToken<ShopEventBodyReadPorts>('SHOP_EVENT_BODY_READ_PORTS');

/** The events page's events on one side of now, live (`ShopEventReadPorts`). */
export const SHOP_EVENT_READ_PORTS = new InjectionToken<ShopEventReadPorts>(
  'SHOP_EVENT_READ_PORTS',
);

/** One shop by id — an event save's zone (`LocationLoadPorts`). */
export const LOCATION_LOAD_PORTS = new InjectionToken<LocationLoadPorts>(
  'LOCATION_LOAD_PORTS',
);

/** The deployment's main shop, configuration bound from `TenantConfig.DEFAULT` (`DefaultLocationPorts`). */
export const DEFAULT_LOCATION_PORTS = new InjectionToken<DefaultLocationPorts>(
  'DEFAULT_LOCATION_PORTS',
);

/** The browser's clock, as an absolute instant (`ClockPorts`). */
export const CLOCK_PORTS = new InjectionToken<ClockPorts>('CLOCK_PORTS');

/** The browser's fresh document ids (`IdPorts`). */
export const ID_PORTS = new InjectionToken<IdPorts>('ID_PORTS');

/**
 * The page's client issue sink (`ClientIssuePorts`, OR-34) — the one
 * reporter of `CLIENT_ISSUE_REPORTER`, narrowed to what a feature may call:
 * a store reports a condition it saw (a capped search window) and never
 * the reporter's `connect`.
 */
export const CLIENT_ISSUE_PORTS = new InjectionToken<ClientIssuePorts>(
  'CLIENT_ISSUE_PORTS',
  { providedIn: 'root', factory: () => inject(CLIENT_ISSUE_REPORTER) },
);

// ── The web's wiring (Phase 4a 4A-7) — one token per bundle ──────────────

/** The Firebase Auth session (`AuthSessionPorts`) — eager. */
export const AUTH_SESSION_PORTS = new InjectionToken<AuthSessionPorts>(
  'AUTH_SESSION_PORTS',
);

/** The three OTP callables (`OtpChallengePorts`). */
export const OTP_CHALLENGE_PORTS = new InjectionToken<OtpChallengePorts>(
  'OTP_CHALLENGE_PORTS',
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
 * The support read-as's session facts (`ReadAsSessionPorts`, OR-24): the
 * read-as claims off each ID token, and the sign-in with a read-as token —
 * bound to `readAsSessionPorts(auth)`.
 */
export const READ_AS_SESSION_PORTS = new InjectionToken<ReadAsSessionPorts>(
  'READ_AS_SESSION_PORTS',
);

/**
 * The Team screens' calls (`TeamAdminPorts`): the Team page's read and the
 * owner's save of what each staff level may do — bound to
 * `teamAdminPorts(gateway)`, over the same callable client.
 */
export const TEAM_ADMIN_PORTS = new InjectionToken<TeamAdminPorts>(
  'TEAM_ADMIN_PORTS',
);

/**
 * The staff «Анализи» screen's report (`AnalyticsCallPorts`,
 * `docs/designs/staff-analytics.md`): `requestReport`, the
 * `staffAnalytics` callable over the one typed client — eager, like every
 * callable bundle.
 */
export const ANALYTICS_CALL_PORTS = new InjectionToken<AnalyticsCallPorts>(
  'ANALYTICS_CALL_PORTS',
);

/**
 * The device's cache of analytics reports (`AnalyticsCachePorts`) —
 * `localStorage`, figures and day rows only, keyed by account; the session
 * clears it on sign-out and on an account switch, the screen on a refusal.
 */
export const ANALYTICS_CACHE_PORTS = new InjectionToken<AnalyticsCachePorts>(
  'ANALYTICS_CACHE_PORTS',
);

/**
 * The deployment's authentication configuration (`AuthDeploymentPorts`) —
 * `AuthDeployment.DEFAULT` unless a root binds another, as the legacy
 * `AUTH_DEPLOYMENT` token defaulted.
 */
export const AUTH_DEPLOYMENT_PORTS = new InjectionToken<AuthDeploymentPorts>(
  'AUTH_DEPLOYMENT_PORTS',
  { factory: () => ({ authDeployment: AuthDeployment.DEFAULT }) },
);

/** The one typed callable client (`GatewayPorts`) — eager. */
export const GATEWAY_PORTS = new InjectionToken<GatewayPorts>('GATEWAY_PORTS');

/** The `/book` flow's draft in `sessionStorage` (`BookingDraftPorts`). */
export const BOOKING_DRAFT_PORTS = new InjectionToken<BookingDraftPorts>(
  'BOOKING_DRAFT_PORTS',
);

/**
 * The manifest's feature flags (`FlagsPorts`) — bound by `provideFlags`
 * from the environment's manifest; every flag OFF unless a root binds it
 * (test beds and secondary roots, as the legacy `FEATURE_FLAGS` defaulted).
 */
export const FLAGS_PORTS = new InjectionToken<FlagsPorts>('FLAGS_PORTS', {
  factory: () => {
    const flags = FeatureFlags.defaults();
    return { flagOn: (key) => FeatureFlags.flagOn(flags, key) };
  },
});

/** A person's avatar in Storage (`AvatarPorts`) — lazy. */
export const AVATAR_PORTS = new InjectionToken<AvatarPorts>('AVATAR_PORTS');

/** A picture staged for a callable (`stagedUploadPorts`) — the barber's photo. */
export const STAGED_UPLOAD_PORTS = new InjectionToken<StagedUploadPorts>(
  'STAGED_UPLOAD_PORTS',
);

/** A description's picture upload (`programImageCallPorts`) — the programs editor's. */
export const PROGRAM_IMAGE_CALL_PORTS =
  new InjectionToken<ProgramImageCallPorts>('PROGRAM_IMAGE_CALL_PORTS');

/** A description's pictures, by id, in Storage (`programImageResolvePorts`) — lazy. */
export const PROGRAM_IMAGE_RESOLVE_PORTS =
  new InjectionToken<ProgramImageResolvePorts>('PROGRAM_IMAGE_RESOLVE_PORTS');

/** A catalogue image's renditions in Storage (`MediaResolvePorts`) — lazy. */
export const MEDIA_RESOLVE_PORTS = new InjectionToken<MediaResolvePorts>(
  'MEDIA_RESOLVE_PORTS',
);

/** The browser's timer (`TimerPorts`) — the session's refresh back-off. */
export const TIMER_PORTS = new InjectionToken<TimerPorts>('TIMER_PORTS');
