import {
  AnalyticsRecomputeJobId,
  BarberLinkId,
  BookingPolicySettingsId,
  ClientMoneyStatsId,
  PolicyRecomputeJobId,
  ReminderSweepId,
  StaffPermissionsSettingsId,
} from '@creativo/domains/foundation/primitives';

/**
 * The collection-name registry (blueprint §3.1, §4.2) — the ONE spelling
 * of every Firestore path segment (and, at the end, of the query filter
 * operators a `QuerySpec` names), imported by the server adapters, the web
 * bundles, the seed, the e2e seed and every `WriteOp`/`QuerySpec` path. A
 * values file on purpose: not a `*.data.ts` (it names storage, not a
 * component) and not a `*.port.ts` (ports are function types). Each Phase 3b
 * flip deletes its collections' duplicate constants (`firestore-paths.ts`,
 * the application `*_COLLECTION` exports, the functions copies, the seed
 * literals), so the 23 constants across 12 modules end here.
 *
 * Every collection is top-level and unbounded entities never nest inside a
 * shop, barber or settings document (Law 5); the subcollections below are
 * the owner- or parent-scoped exceptions §3.1 keeps.
 */

/** Top-level collections — `/{name}/{id}`. */
export const Collections = {
  /**
   * `BarberAnalyticsDay`, keyed by `BusyKey` (`{barberId}__{localDate}`) —
   * one past barber-day's figures (staff analytics v2); written by the
   * triggers and the recompute, read by the callable only; TTL `purgeAt`.
   */
  AnalyticsDays: 'analyticsDays',
  /**
   * `AnalyticsGoal`, keyed by `AnalyticsGoalKey` (`{barberId|shop}__{YYYY-MM}`)
   * — one scope's takings goal for one month (staff analytics v2 PR 6);
   * written by `setAnalyticsGoal`, read by `staffAnalytics` only — never by
   * a client (`allow read, write: if false`).
   */
  AnalyticsGoals: 'analyticsGoals',
  /** `Appointment` — callable-only in the rules, staff included. */
  Appointments: 'appointments',
  /** `AppointmentNote`, keyed by the appointment id. */
  AppointmentNotes: 'appointmentNotes',
  AppointmentPhotos: 'appointmentPhotos',
  /** `BarberBusyDay`, keyed by `BusyKey` (`{barberId}__{localDate}`); TTL `purgeAt`. */
  BarberBusy: 'barberBusy',
  /** `CapacityMonth`, keyed by `YYYY-MM` (§9 D7); TTL `purgeAt`. */
  Capacity: 'capacity',
  /** `ScheduleException`, keyed by the same `BusyKey` as the busy day. */
  ScheduleExceptions: 'scheduleExceptions',
  /** `BarberSchedule`, keyed by the barber id. */
  BarberSchedules: 'barberSchedules',
  /** `BarberLeadTimeSample`, keyed by `{barberId}__{localDate}`; TTL `purgeAt`. */
  BarberLeadTimeSamples: 'barberLeadTimeSamples',
  /** `WaitlistRequest`; TTL `purgeAt`. */
  WaitlistRequests: 'waitlistRequests',
  Services: 'services',
  ServiceCategories: 'serviceCategories',
  /**
   * `ServicePhoto` — a service's gallery, one document per photo (Law 5:
   * never embedded in the service): written by `editServiceGallery` and the
   * consent trigger, read by anyone when `PUBLISHED` and by staff always.
   */
  ServicePhotos: 'servicePhotos',
  /**
   * `ServiceDraftRecord`, keyed by its service's `ServiceId` — at most one
   * private draft per service (`docs/designs/catalogue-editor.md` «Drafts
   * and scheduled changes»); written by `editCatalog` only, read by staff
   * who keep the catalogue, never by a client.
   */
  ServiceDrafts: 'serviceDrafts',
  Barbers: 'barbers',
  Locations: 'locations',
  /**
   * `User`, keyed by the Firebase Auth uid — the flat body, created as the
   * `PROVISIONED` stub by `verifyOtp` and set as the `REGISTERED` body by
   * `completeRegistration`; the owner writes only the profile allowlist.
   */
  Users: 'users',
  /**
   * `Customer` — the client RECORD (D29), keyed by a `CustomerId`
   * (`CustomerId.forUser(uid, hash)` for an account holder,
   * `CustomerId.forWalkIn` for a walk-in, OR-26). The booking and edit
   * transactions create an account holder's record (`FIRST_BOOKING`) and a
   * walk-in's (`STAFF_WALK_IN`) in their phase-one read, and
   * `completeRegistration` creates it beside the registered account
   * (`REGISTRATION`); the web resolves a signed-in account's record by
   * `userId ==` (single-field).
   */
  Customers: 'customers',
  /** `Otp`; TTL `purgeAt` (`expiresAtUtcMs` + 24 h). */
  Otps: 'otps',
  /** `ImpersonationSession`; TTL `purgeAt` (stamped by Phase 4's writers). */
  ImpersonationSessions: 'impersonationSessions',
  /** `AuditEntry`, id `hash(rowBasis)`. */
  AuditLog: 'auditLog',
  Coupons: 'coupons',
  CouponGrants: 'couponGrants',
  GiftVouchers: 'giftVouchers',
  /** `LoyaltyAccount`, keyed by the client record's `CustomerId` (D29, flip (3)). */
  LoyaltyAccounts: 'loyaltyAccounts',
  /** `JournalEntry`, id `{customerId}_{seq:6}` (`JournalEntryId.forEntry`). */
  ClientJournal: 'clientJournal',
  /** `StreakDefinition` (the head). */
  StreakDefinitions: 'streakDefinitions',
  /** `ClientStatsRecord`, keyed by the client record's `CustomerId` (D29, flip (1)). */
  ClientStats: 'clientStats',
  BadgeCategories: 'badgeCategories',
  BadgeSeries: 'badgeSeries',
  Seasons: 'seasons',
  TierDefinitions: 'tierDefinitions',
  /** `RewardCatalogItem`. */
  RewardsCatalog: 'rewardsCatalog',
  /** `Invitation`, keyed by its shareable code; written and read by the server only. */
  Invitations: 'invitations',
  /** `Referral`, keyed by the invited friend's `CustomerId`; server only. */
  Referrals: 'referrals',
  Positions: 'positions',
  Courses: 'courses',
  Events: 'events',
  /** `PositionBody`, keyed by its role's id — the description, read when the role is opened. */
  PositionBodies: 'positionBodies',
  /** `CourseBody`, keyed by its course's id. */
  CourseBodies: 'courseBodies',
  /** `ShopEventBody`, keyed by its event's id. */
  EventBodies: 'eventBodies',
  /** Fixed-id tenant settings — `bookingPolicy` and `staffPermissions`. */
  Settings: 'settings',
  /** `BackfillJob` / `PolicyRecomputeJob` / `AnalyticsRecomputeJob`, keyed by the job. */
  BackfillJobs: 'backfillJobs',
  /**
   * `TriggerFailure`, keyed by the delivery's event id — the dead letter a
   * retrying trigger writes once when it gives up (audit-hardening WS-6):
   * admin-read, written by no client, never TTL'd.
   */
  TriggerFailures: 'triggerFailures',
} as const;

/** Subcollections — `/{parent}/{parentId}/{name}/{id}`. */
export const Subcollections = {
  /** `users/{uid}/notifications` — owner-read, TTL-purged, never queried across users. */
  Notifications: 'notifications',
  /**
   * `users/{uid}/pushDevices` — the devices an account receives push notices
   * on (`PushDevice`): owner-written under field-checked rules, read by the
   * delivery trigger, never queried across users.
   */
  PushDevices: 'pushDevices',
  /**
   * `clientStats/{customerId}/restricted/{docId}` — staff-only (`money`);
   * `barbers/{barberId}/restricted/{docId}` — callable-only (`link`).
   */
  Restricted: 'restricted',
  /** `streakDefinitions/{id}/versions/{version:6}`. */
  Versions: 'versions',
  /**
   * `users/{uid}/invitedFriends` — `InvitedFriend`: what an inviter may know
   * of the people they invited; owner-read, TTL-purged.
   */
  InvitedFriends: 'invitedFriends',
  /** `loyaltyAccounts/{customerId}/badgeProgress/{seriesId}`. */
  BadgeProgress: 'badgeProgress',
  /** `loyaltyAccounts/{customerId}/seasonProgress/{seasonId}`. */
  SeasonProgress: 'seasonProgress',
} as const;

/** `settings/bookingPolicy` — the booking policy (`BookingPolicySettings`). */
export const BOOKING_POLICY_DOC = BookingPolicySettingsId.FIXED;

/** `settings/staffPermissions` — what each staff level may do (`StaffPermissionsSettings`). */
export const STAFF_PERMISSIONS_DOC = StaffPermissionsSettingsId.FIXED;

/** `clientStats/{customerId}/restricted/money` — the staff-only money projection. */
export const CLIENT_MONEY_DOC = ClientMoneyStatsId.FIXED;

/**
 * `barbers/{barberId}/restricted/link` — the account lock of a barber
 * record (`BarberLink`): which account is this barber. Never public
 * (`barbers/*` is): written only inside `setRoles`, read there and by the
 * appointment notices (which account hears about a chair).
 */
export const BARBER_LINK_DOC = BarberLinkId.FIXED;

/** `backfillJobs/appointmentReminders` — the reminder sweep's cursor (`ReminderSweep`). */
export const REMINDER_SWEEP_DOC = ReminderSweepId.FIXED;

/** `backfillJobs/clientStatsPolicy` — the policy-change recompute pass (`PolicyRecomputeJob`). */
export const POLICY_RECOMPUTE_DOC = PolicyRecomputeJobId.FIXED;

/** `backfillJobs/analyticsRecompute` — the analytics-days recompute pass (`AnalyticsRecomputeJob`, staff analytics v2). */
export const ANALYTICS_RECOMPUTE_DOC = AnalyticsRecomputeJobId.FIXED;

/**
 * Firestore's own filter vocabulary (`WhereFilterOp`), verbatim — the ONE
 * spelling of a `QueryFilter.op` (`tx.port.ts`). The values are the SDK's
 * own strings (values: external contract — the Firestore SDK's filter
 * operators), so the adapter passes them straight through and no second
 * spelling exists to drift; a pipeline writes `op: QueryOp.ArrayContains`,
 * never `'array-contains'`. Its type is `QueryOp` beside it (pass D, S-21:
 * one name — the ports tier's `QueryOperator` alias is gone).
 */
export const QueryOp = {
  Eq: '==',
  Ne: '!=',
  Lt: '<',
  Lte: '<=',
  Gt: '>',
  Gte: '>=',
  ArrayContains: 'array-contains',
  ArrayContainsAny: 'array-contains-any',
  In: 'in',
  NotIn: 'not-in',
} as const;
export type QueryOp = (typeof QueryOp)[keyof typeof QueryOp];
