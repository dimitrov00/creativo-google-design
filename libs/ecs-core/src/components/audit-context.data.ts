import type { StreakRuleDirection } from './streak-rule-direction.data';
import type { StreakRuleParameter } from './streak-rule-parameter.data';
import type { StreakTransition } from './streak-transition.data';
import type { BackfillJobName } from './backfill-job-name.data';
import {
  type AnalyticsGoalKey,
  type BarberId,
  type IdentifierChannel,
  type ImpersonationSessionId,
  type LocalDate,
  type LocationId,
  type MonthKey,
  type PriceCents,
  type SeatId,
  type ServiceId,
  Tag,
  type UtcEpochMs,
} from '@core/primitives';
import type { AccountStatus } from './account-status.data';
import type { ArrivalAction } from './arrival-action.data';
import type { AuditedProfileField } from './audited-profile-field.data';
import type { BarberStatus } from './barber-status.data';
import type { CancellationDelta } from './cancellation-delta.data';
import type { CatalogAction } from './catalog-action.data';
import type { PermissionsCall } from './permissions-call.data';
import type { PlacementAction } from './placement-action.data';
import type { CancellationReason } from './cancellation-reason.data';
import type { DayExceptionsEdit } from './day-exceptions-call.data';
import type { ImpersonationEndReason } from './end-reason-fields.data';
import type { ErasureAction } from './erasure-action.data';
import { ErasureCensus } from './erasure-census.data';
import type { GovernedAction } from './governed-action.data';
import type { GovernedCollection } from './governed-collection.data';
import type { ImpersonationScope } from './impersonation-scope.data';
import type { OtpDestinationType } from './otp-destination-type.data';
import type { OtpPurpose } from './otp-purpose.data';
import type { OtpRefusalReason } from './otp-refusal-reason.data';
import type { PhotoConsent, PhotoConsentSource } from './photo-consent.data';
import type { ProfileAction } from './profile-action.data';
import type { Role } from './role.data';
import type { RescheduleDelta } from './reschedule-delta.data';
import type { SessionKind } from './session-kind.data';
import type { StaffEditAction } from './staff-edit-action.data';
import type { StaffEditDelta } from './staff-edit-delta.data';
import type { TeamBarberAction } from './team-barber-action.data';
import type { TipAction } from './tip-action.data';
import type { TipDelta } from './tip-delta.data';
import type { TransitionAction } from './transition-action.data';
import type { TransitionDelta } from './transition-delta.data';

/**
 * The audited verbs — the ONLY source of these strings, the discriminator
 * `auditAction` of {@link AuditContext}. Today's writers' stored
 * `auditLog.action` strings (`commit-booking.ts:217`,
 * `staff-edit-appointment.ts:210`, `transition-appointment.ts:499-506`,
 * `mark-arrived.ts:112`, `clear-arrival.ts:82`, `record-seat-tip.ts:148`,
 * `reschedule-appointment.ts:172`, `cancel-appointment.ts:226`,
 * `publish-streak-definition.pipeline.ts`, `run-backfill.ts:693`,
 * `audit-profile-changes.ts:60-65`) upper-snaked, dots and camel humps to
 * `_` (flatten-spec §3.7); the stored bytes were the dotted strings until
 * the governance flip, which the legacy shims converted. A new audited act
 * is a deliberate code change here — the impersonation and governed-document
 * verbs were added by audit-hardening WS-3 (DEP-17), the sign-in verbs
 * (`IDENTITY_*`) by audit-hardening Phase 3 (P3-DEP-7), the data-subject
 * verbs (`PRIVACY_*`) by its WS-C (P3-DEP-10) and WS-D (P3-DEP-18).
 */
export const AuditAction = {
  BookingCommitted: 'BOOKING_COMMITTED',
  BookingStaffCreated: 'BOOKING_STAFF_CREATED',
  BookingRescheduled: 'BOOKING_RESCHEDULED',
  BookingCancelled: 'BOOKING_CANCELLED',
  BookingStaffConfirmed: 'BOOKING_STAFF_CONFIRMED',
  BookingStaffCompleted: 'BOOKING_STAFF_COMPLETED',
  BookingStaffNoShow: 'BOOKING_STAFF_NO_SHOW',
  BookingStaffCancelled: 'BOOKING_STAFF_CANCELLED',
  BookingStaffReopenNoShow: 'BOOKING_STAFF_REOPEN_NO_SHOW',
  BookingStaffReopenCompleted: 'BOOKING_STAFF_REOPEN_COMPLETED',
  BookingStaffReinstate: 'BOOKING_STAFF_REINSTATE',
  BookingStaffArrived: 'BOOKING_STAFF_ARRIVED',
  BookingStaffUnarrived: 'BOOKING_STAFF_UNARRIVED',
  BookingTipRecorded: 'BOOKING_TIP_RECORDED',
  BookingTipCleared: 'BOOKING_TIP_CLEARED',
  BookingStaffMove: 'BOOKING_STAFF_MOVE',
  BookingStaffResize: 'BOOKING_STAFF_RESIZE',
  BookingStaffReprice: 'BOOKING_STAFF_REPRICE',
  BookingStaffRedurate: 'BOOKING_STAFF_REDURATE',
  BookingStaffRestaff: 'BOOKING_STAFF_RESTAFF',
  BookingStaffRelocate: 'BOOKING_STAFF_RELOCATE',
  BookingStaffAddSeat: 'BOOKING_STAFF_ADD_SEAT',
  BookingStaffRemoveSeat: 'BOOKING_STAFF_REMOVE_SEAT',
  BookingStaffDiscounts: 'BOOKING_STAFF_DISCOUNTS',
  BookingStaffVouchers: 'BOOKING_STAFF_VOUCHERS',
  /** A single staff command that named no kind. */
  BookingStaffEdit: 'BOOKING_STAFF_EDIT',
  /** A batch of staff commands saved as one revision. */
  BookingStaffSave: 'BOOKING_STAFF_SAVE',
  LoyaltyStreakDefinitionPublished: 'LOYALTY_STREAK_DEFINITION_PUBLISHED',
  LoyaltyStreakDefinitionWithdrawn: 'LOYALTY_STREAK_DEFINITION_WITHDRAWN',
  OpsBackfill: 'OPS_BACKFILL',
  ProfileCreated: 'PROFILE_CREATED',
  ProfileUpdated: 'PROFILE_UPDATED',
  ProfileDeleted: 'PROFILE_DELETED',
  /**
   * An admin changed an account's roles through `setRoles` (security
   * hardening S-WS-E, S-RU-9): written inside the `users` commit, credited
   * to the admin, the roles before / after as tags (`profileRolesFrom/To`)
   * and the barber link before / after (`profileLinkedBarberIdFrom/To`),
   * each pair set iff its field changed — a link-only change is this verb
   * too, its `profileFields` naming only `linkedBarberId`.
   */
  ProfileRolesChanged: 'PROFILE_ROLES_CHANGED',
  /** An admin opened an impersonation session (no REVOKED verb: nothing revokes). */
  GovernanceImpersonationStarted: 'GOVERNANCE_IMPERSONATION_STARTED',
  /** A session was ended — by an admin, or found lapsed at the end call. */
  GovernanceImpersonationEnded: 'GOVERNANCE_IMPERSONATION_ENDED',
  /** A governed document was created (`GovernedCollection`, never USERS). */
  GovernedDocCreated: 'GOVERNED_DOC_CREATED',
  GovernedDocUpdated: 'GOVERNED_DOC_UPDATED',
  GovernedDocDeleted: 'GOVERNED_DOC_DELETED',
  /** A one-time-code challenge saved (`requestOtpChallenge`, Phase 3 WS-B). */
  IdentityOtpRequested: 'IDENTITY_OTP_REQUESTED',
  /** A challenge consumed by the right code. */
  IdentityOtpVerified: 'IDENTITY_OTP_VERIFIED',
  /** A wrong code recorded against a challenge (`otpRefusalReason` says whether it locked it). */
  IdentityOtpRefused: 'IDENTITY_OTP_REFUSED',
  /** A sign-in token answered to the caller who proved the destination (`verifyOtpChallenge`). */
  IdentitySessionIssued: 'IDENTITY_SESSION_ISSUED',
  /** An account's first registration completed (`completeRegistration`). */
  IdentityRegistrationCompleted: 'IDENTITY_REGISTRATION_COMPLETED',
  /** An admin exported a client's data (`exportClientData`, Phase 3 WS-C) — counts only. */
  PrivacyClientExported: 'PRIVACY_CLIENT_EXPORTED',
  /**
   * An admin's erasure swept, BEFORE its stamp, the contacts of visits that
   * carry the person's contact values (P3-DEP-28, P3-DEP-33): written in the
   * sweep's first commit that lands, once per act — the census BEFORE,
   * counts only.
   */
  PrivacyClientErasureSwept: 'PRIVACY_CLIENT_ERASURE_SWEPT',
  /**
   * An admin's erasure began (`eraseClient`, Phase 3 WS-D): the stamp commit
   * cleared the record and the account — the census BEFORE, counts only.
   */
  PrivacyClientErasureStarted: 'PRIVACY_CLIENT_ERASURE_STARTED',
  /** The erasure completed: nothing personal left — the residue census AFTER. */
  PrivacyClientErased: 'PRIVACY_CLIENT_ERASED',
  /** An erased record's sweep found residue and cleared it — the census BEFORE the sweep (P3-L-19). */
  PrivacyClientErasureReswept: 'PRIVACY_CLIENT_ERASURE_RESWEPT',
  /**
   * A takings goal set for a scope and a month (`setAnalyticsGoal`, staff
   * analytics v2 PR 6): written inside the goal's commit, credited to the
   * barber (their own) or the admin (the shop's), the key, scope, month and
   * both bounds — the one place a money figure sits on an audit row, as the
   * act IS the figure.
   */
  AnalyticsGoalSet: 'ANALYTICS_GOAL_SET',
  /**
   * A month's takings goal removed (`setAnalyticsGoal` with no range,
   * owner 2026-11-09): the key, scope and month — the bounds it had are
   * on the set's row.
   */
  AnalyticsGoalCleared: 'ANALYTICS_GOAL_CLEARED',
  /*
   * The team callables' writes of a barber record (team onboarding D12):
   * each written inside the callable's own commit, credited to the caller,
   * naming the changed fields — so the governed trigger plans no second row
   * for a write a callable stamped (`GovernedChangeSystem.auditedByCallable`).
   */
  /** A barber record added as a `DRAFT` (`addBarber`). */
  TeamBarberAdded: 'TEAM_BARBER_ADDED',
  /** A barber's public profile replaced (`editBarber`, `PROFILE`) — field names only, never the text. */
  TeamBarberProfileChanged: 'TEAM_BARBER_PROFILE_CHANGED',
  /** The shops a barber works at replaced (`editBarber`, `SHOPS`). */
  TeamBarberShopsChanged: 'TEAM_BARBER_SHOPS_CHANGED',
  /** A barber's photo replaced (`setBarberPhoto`) — field names only, never the picture. */
  TeamBarberPhotoChanged: 'TEAM_BARBER_PHOTO_CHANGED',
  /** A barber's working period replaced (`editBarber`, `PERIOD`). */
  TeamBarberPeriodChanged: 'TEAM_BARBER_PERIOD_CHANGED',
  /** A barber put in or taken out of the «Който и да е» pool (`editBarber`, `POOL`). */
  TeamBarberPoolChanged: 'TEAM_BARBER_POOL_CHANGED',
  /**
   * Who may book a barber changed: a draft's target or a live record's
   * status (`editBarber`, `ACCESS`), or a draft going live
   * (`activateBarber`).
   */
  TeamBarberStatusChanged: 'TEAM_BARBER_STATUS_CHANGED',
  /** A record that never went live removed (`deleteDraftBarber`). */
  TeamBarberDeleted: 'TEAM_BARBER_DELETED',
  /**
   * What a barber performs, and at what terms, changed
   * (`setBarberOfferings`): the services whose list changed — never a
   * price; the matrix is the services' own.
   */
  TeamBarberOfferingsChanged: 'TEAM_BARBER_OFFERINGS_CHANGED',
  /**
   * A barber's days off, blocks or one-day breaks changed
   * (`setDayExceptions`): which pen, and the span of days it changed —
   * geometry only, as the documents themselves (no reason has a field).
   */
  TeamDayExceptionsChanged: 'TEAM_DAY_EXCEPTIONS_CHANGED',
  /**
   * What a staff level may do changed (`setStaffPermissions`, staff
   * permissions P11): one row per save, in the save's own commit, credited
   * to the owner — each changed cell with its scope before and after.
   */
  TeamPermissionsChanged: 'TEAM_PERMISSIONS_CHANGED',
  /*
   * The catalogue editor's writes (`editCatalog`,
   * `docs/designs/catalogue-editor.md`): one row per document the act
   * writes, in the act's own commit, credited to the caller and naming the
   * changed fields — never the text or the price. A service write stamps
   * its operation, so the governed trigger plans no second row.
   */
  /** A category added. */
  CatalogCategoryAdded: 'CATALOG_CATEGORY_ADDED',
  /** A category renamed or moved in the order. */
  CatalogCategoryChanged: 'CATALOG_CATEGORY_CHANGED',
  /** An empty category removed. */
  CatalogCategoryRemoved: 'CATALOG_CATEGORY_REMOVED',
  /** A service added — published, kept as a draft, or launched on a later day. */
  CatalogServiceAdded: 'CATALOG_SERVICE_ADDED',
  /**
   * A service's fields, status or place in the order changed — a change
   * scheduled for a later day or cancelled (its `scheduled*` fields), a
   * draft published or its launch day set or called off, and a scheduled
   * change folded in or an upcoming service launched on its day (credited
   * to the job).
   */
  CatalogServiceChanged: 'CATALOG_SERVICE_CHANGED',
  /** A service never published — a draft, or upcoming — thrown away: its document deleted. */
  CatalogServiceDiscarded: 'CATALOG_SERVICE_DISCARDED',
  /*
   * A service's gallery (`editServiceGallery`, `docs/designs/catalogue-editor.md`
   * «Gallery»): one row per photo the act writes, on the photo
   * (`servicePhotos/<id>`), credited to the caller, naming the changed
   * fields — never the picture.
   */
  /** A photo added to a service's gallery, published or waiting for its client. */
  CatalogServicePhotoAdded: 'CATALOG_SERVICE_PHOTO_ADDED',
  /** A gallery photo's place in the order changed. */
  CatalogServicePhotoChanged: 'CATALOG_SERVICE_PHOTO_CHANGED',
  /** A photo taken out of a service's gallery. */
  CatalogServicePhotoRemoved: 'CATALOG_SERVICE_PHOTO_REMOVED',
  /**
   * A client's answer to "may the shop show photos of my visits?" recorded
   * on their record (`setPhotoConsent`): written inside the record's commit,
   * credited to the caller (the client, or the staff member told in
   * person), targeted at the record — the answer before and after and who
   * recorded it, tags only.
   */
  PrivacyPhotoConsentSet: 'PRIVACY_PHOTO_CONSENT_SET',
  /** A service's private draft saved, or replaced (`serviceDrafts/{id}`). */
  CatalogServiceDraftSaved: 'CATALOG_SERVICE_DRAFT_SAVED',
  /** A service's private draft discarded — by hand, or saved or scheduled away. */
  CatalogServiceDraftDiscarded: 'CATALOG_SERVICE_DRAFT_DISCARDED',
} as const;
export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

/** How an ops backfill call ended — the field `backfillOutcome`. */
export const BackfillOutcome = {
  /** The call threw; `backfillFailureCode` says why. */
  Failed: 'FAILED',
  /** The walk reached the end. */
  Complete: 'COMPLETE',
  /** A page finished; the job continues from `backfillCursor`. */
  Partial: 'PARTIAL',
} as const;
export type BackfillOutcome =
  (typeof BackfillOutcome)[keyof typeof BackfillOutcome];

/**
 * What an audit row says about its act — a union of FLAT variant slices
 * discriminated by `auditAction` alone (Law 6: the verb is the context's
 * discriminator and is never repeated elsewhere in the row), intersected at
 * the root of `AuditEntry`. Every variant-only field carries its variant's
 * prefix (`placementLocationId`, `editRevision`, `streakFromVersion`,
 * `backfillOutcome`, …) so the slice never collides with the actor, target
 * or meta slices. Every field present per variant (`null` for n/a), never an
 * open bag of optional strings; ids and CODES only (T5, R36) — never a
 * sentence somebody typed. Verbs that carry the same facts share one variant.
 * The booking verbs that change a value also carry its before / after as a
 * flat delta slice intersected into their variant (audit-hardening WS-2,
 * RU-12: `RescheduleDelta`, `StaffEditDelta`, `TipDelta`, `TransitionDelta`,
 * `CancellationDelta`) — money, time and ids only, computed by
 * `AuditDeltaSystem` from the entities the act already read.
 */
export type AuditContext =
  | AuditContext.Placement
  | AuditContext.StaffEdit
  | AuditContext.Rescheduled
  | AuditContext.Cancelled
  | AuditContext.Transition
  | AuditContext.Arrival
  | AuditContext.Tip
  | AuditContext.StreakPublished
  | AuditContext.StreakWithdrawn
  | AuditContext.Backfill
  | AuditContext.Profile
  | AuditContext.ImpersonationStarted
  | AuditContext.ImpersonationEnded
  | AuditContext.Governed
  | AuditContext.OtpRequested
  | AuditContext.OtpVerified
  | AuditContext.OtpRefused
  | AuditContext.SessionIssued
  | AuditContext.RegistrationCompleted
  | AuditContext.ClientExported
  | AuditContext.ClientErasure
  | AuditContext.AnalyticsGoalSet
  | AuditContext.AnalyticsGoalCleared
  | AuditContext.TeamBarber
  | AuditContext.TeamOfferings
  | AuditContext.TeamDayExceptions
  | AuditContext.TeamPermissions
  | AuditContext.Catalog
  | AuditContext.PhotoConsentSet;

/** A profile row's six tag fields when none of `roles`, `accountStatus` and `linkedBarberId` changed. */
const NO_TAGS: Omit<AuditContext.Profile, 'auditAction' | 'profileFields'> = {
  profileRolesFrom: null,
  profileRolesTo: null,
  profileAccountStatusFrom: null,
  profileAccountStatusTo: null,
  profileLinkedBarberIdFrom: null,
  profileLinkedBarberIdTo: null,
};

export const AuditContext = {
  /** Every audited verb, dictionary order — derived, never a second source. */
  ACTIONS: Tag.values(AuditAction),

  placement(
    auditAction: PlacementAction,
    placementLocationId: LocationId,
  ): AuditContext.Placement {
    return { auditAction, placementLocationId };
  },
  /** The delta's id lists are carried as given — read-only, never copied (Law 3; no allocation). */
  staffEdit(
    auditAction: StaffEditAction,
    editRevision: number,
    delta: StaffEditDelta,
  ): AuditContext.StaffEdit {
    return {
      auditAction,
      editRevision,
      editRepriceFromCents: delta.editRepriceFromCents,
      editRepriceToCents: delta.editRepriceToCents,
      editCurrency: delta.editCurrency,
      editDiscountFromIds: delta.editDiscountFromIds,
      editDiscountIds: delta.editDiscountIds,
      editVoucherDebitCents: delta.editVoucherDebitCents,
      editDurationFromMinutes: delta.editDurationFromMinutes,
      editDurationToMinutes: delta.editDurationToMinutes,
      editRelocateFromLocationId: delta.editRelocateFromLocationId,
      editRelocateToLocationId: delta.editRelocateToLocationId,
      editMoveFromLocalDate: delta.editMoveFromLocalDate,
      editMoveToLocalDate: delta.editMoveToLocalDate,
      editMoveFromStartMinutes: delta.editMoveFromStartMinutes,
      editMoveToStartMinutes: delta.editMoveToStartMinutes,
      editRestaffFromBarberIds: delta.editRestaffFromBarberIds,
      editRestaffToBarberIds: delta.editRestaffToBarberIds,
    };
  },
  /** The delta's barber lists are carried as given — read-only, never copied (Law 3; no allocation). */
  rescheduled(
    rescheduleRevision: number,
    delta: RescheduleDelta,
  ): AuditContext.Rescheduled {
    return {
      auditAction: AuditAction.BookingRescheduled,
      rescheduleRevision,
      rescheduleFromLocalDate: delta.rescheduleFromLocalDate,
      rescheduleToLocalDate: delta.rescheduleToLocalDate,
      rescheduleFromStartMinutes: delta.rescheduleFromStartMinutes,
      rescheduleToStartMinutes: delta.rescheduleToStartMinutes,
      rescheduleFromBarberIds: delta.rescheduleFromBarberIds,
      rescheduleToBarberIds: delta.rescheduleToBarberIds,
      rescheduleFromLocationId: delta.rescheduleFromLocationId,
      rescheduleToLocationId: delta.rescheduleToLocationId,
    };
  },
  cancelled(
    cancellationReason: CancellationReason,
    delta: CancellationDelta,
  ): AuditContext.Cancelled {
    return {
      auditAction: AuditAction.BookingCancelled,
      cancellationReason,
      cancellationFromBookingStatus: delta.cancellationFromBookingStatus,
      cancellationFromStatusAtUtcMs: delta.cancellationFromStatusAtUtcMs,
    };
  },
  transition(
    auditAction: TransitionAction,
    transitionReason: CancellationReason | null,
    transitionSeatId: SeatId | null,
    delta: TransitionDelta,
  ): AuditContext.Transition {
    return {
      auditAction,
      transitionReason,
      transitionSeatId,
      transitionFromBookingStatus: delta.transitionFromBookingStatus,
      transitionFromStatusAtUtcMs: delta.transitionFromStatusAtUtcMs,
      transitionFromAttendanceState: delta.transitionFromAttendanceState,
    };
  },
  arrival(auditAction: ArrivalAction): AuditContext.Arrival {
    return { auditAction };
  },
  tip(
    auditAction: TipAction,
    tipSeatId: SeatId,
    delta: TipDelta,
  ): AuditContext.Tip {
    return {
      auditAction,
      tipSeatId,
      tipAmountCents: delta.tipAmountCents,
      tipFromCents: delta.tipFromCents,
      tipCurrency: delta.tipCurrency,
    };
  },
  streakPublished(
    facts: Omit<AuditContext.StreakPublished, 'auditAction'>,
  ): AuditContext.StreakPublished {
    return {
      auditAction: AuditAction.LoyaltyStreakDefinitionPublished,
      streakFromVersion: facts.streakFromVersion,
      streakToVersion: facts.streakToVersion,
      streakEffectiveFrom: facts.streakEffectiveFrom,
      streakTransition: facts.streakTransition,
      streakRuleDirection: facts.streakRuleDirection,
      streakChanged: facts.streakChanged,
      streakReplacedVersion: facts.streakReplacedVersion,
    };
  },
  streakWithdrawn(
    facts: Omit<AuditContext.StreakWithdrawn, 'auditAction'>,
  ): AuditContext.StreakWithdrawn {
    return {
      auditAction: AuditAction.LoyaltyStreakDefinitionWithdrawn,
      streakFromVersion: facts.streakFromVersion,
      streakToVersion: facts.streakToVersion,
      streakEffectiveFrom: facts.streakEffectiveFrom,
      streakTransition: facts.streakTransition,
    };
  },
  backfill(
    facts: Omit<AuditContext.Backfill, 'auditAction'>,
  ): AuditContext.Backfill {
    return {
      auditAction: AuditAction.OpsBackfill,
      backfillJobName: facts.backfillJobName,
      backfillOutcome: facts.backfillOutcome,
      backfillFailureCode: facts.backfillFailureCode,
      backfillProcessed: facts.backfillProcessed,
      backfillStoredClients: facts.backfillStoredClients,
      backfillDone: facts.backfillDone,
      backfillBudgetSpent: facts.backfillBudgetSpent,
      backfillCursor: facts.backfillCursor,
    };
  },
  /**
   * A profile row that names no role, status or link change — the three tag
   * pairs `null` (an owner's own edit never touches `roles`,
   * `accountStatus` or `linkedBarberId`).
   * The field list is carried as given.
   */
  profile(
    auditAction: ProfileAction,
    profileFields: readonly AuditedProfileField[],
  ): AuditContext.Profile {
    return AuditContext.profileWithTags(auditAction, profileFields, NO_TAGS);
  },
  /**
   * A profile row with its role / status before-and-after (audit-hardening
   * WS-3: each pair set iff its field changed — `AuditSystem.profileTagDelta`).
   * The lists are carried as given — read-only, never copied (Law 3; no
   * allocation).
   */
  profileWithTags(
    auditAction: ProfileAction,
    profileFields: readonly AuditedProfileField[],
    tags: Omit<AuditContext.Profile, 'auditAction' | 'profileFields'>,
  ): AuditContext.Profile {
    return {
      auditAction,
      profileFields,
      profileRolesFrom: tags.profileRolesFrom,
      profileRolesTo: tags.profileRolesTo,
      profileAccountStatusFrom: tags.profileAccountStatusFrom,
      profileAccountStatusTo: tags.profileAccountStatusTo,
      profileLinkedBarberIdFrom: tags.profileLinkedBarberIdFrom,
      profileLinkedBarberIdTo: tags.profileLinkedBarberIdTo,
    };
  },
  /** An impersonation session opened (audit-hardening WS-3): ids, the scope and the window's end. */
  impersonationStarted(
    impersonationSessionId: ImpersonationSessionId,
    impersonationScope: ImpersonationScope,
    impersonationExpiresAtUtcMs: UtcEpochMs,
  ): AuditContext.ImpersonationStarted {
    return {
      auditAction: AuditAction.GovernanceImpersonationStarted,
      impersonationSessionId,
      impersonationScope,
      impersonationExpiresAtUtcMs,
    };
  },
  /** A takings goal set (PR 6): the goal document's key and its four facts, as written. */
  analyticsGoalSet(
    goalKey: AnalyticsGoalKey,
    goalScopeBarberId: BarberId | null,
    goalMonth: MonthKey,
    goalLowCents: PriceCents,
    goalHighCents: PriceCents,
  ): AuditContext.AnalyticsGoalSet {
    return {
      auditAction: AuditAction.AnalyticsGoalSet,
      goalKey,
      goalScopeBarberId,
      goalMonth,
      goalLowCents,
      goalHighCents,
    };
  },
  /** A takings goal removed — the key, its scope (`null` the shop) and month. */
  analyticsGoalCleared(
    goalKey: AnalyticsGoalKey,
    goalScopeBarberId: BarberId | null,
    goalMonth: MonthKey,
  ): AuditContext.AnalyticsGoalCleared {
    return {
      auditAction: AuditAction.AnalyticsGoalCleared,
      goalKey,
      goalScopeBarberId,
      goalMonth,
    };
  },
  /**
   * A team callable's write of a barber record: the verb, the changed field
   * names, the status on both sides and the working period it left.
   */
  teamBarber(
    auditAction: TeamBarberAction,
    teamBarberFields: readonly string[],
    teamBarberStatusFrom: BarberStatus | null,
    teamBarberStatusTo: BarberStatus | null,
    teamBarberStartsLocalDate: LocalDate | null,
    teamBarberLastWorkingLocalDate: LocalDate | null,
  ): AuditContext.TeamBarber {
    return {
      auditAction,
      teamBarberFields,
      teamBarberStatusFrom,
      teamBarberStatusTo,
      teamBarberStartsLocalDate,
      teamBarberLastWorkingLocalDate,
    };
  },
  /** A barber's offerings changed: the services whose list changed, and the colleague copied from (or `null`). */
  teamOfferings(
    teamOfferingServiceIds: readonly ServiceId[],
    teamOfferingsCopiedFromBarberId: BarberId | null,
  ): AuditContext.TeamOfferings {
    return {
      auditAction: AuditAction.TeamBarberOfferingsChanged,
      teamOfferingServiceIds,
      teamOfferingsCopiedFromBarberId,
    };
  },
  /** A barber's days changed: which pen, the first and last day it changed, and how many. */
  teamDayExceptions(
    dayExceptionsEdit: DayExceptionsEdit,
    dayExceptionsFromLocalDate: LocalDate,
    dayExceptionsToLocalDate: LocalDate,
    dayExceptionsDayCount: number,
  ): AuditContext.TeamDayExceptions {
    return {
      auditAction: AuditAction.TeamDayExceptionsChanged,
      dayExceptionsEdit,
      dayExceptionsFromLocalDate,
      dayExceptionsToLocalDate,
      dayExceptionsDayCount,
    };
  },
  /** What a staff level may do changed: the cells a save changed, carried as given. */
  teamPermissions(
    permissionChanges: readonly PermissionsCall.CellChange[],
  ): AuditContext.TeamPermissions {
    return {
      auditAction: AuditAction.TeamPermissionsChanged,
      permissionChanges,
    };
  },
  /** A client's photo consent recorded: the answer before and after, and who recorded it. */
  photoConsentSet(
    photoConsentFrom: PhotoConsent,
    photoConsentTo: PhotoConsent,
    photoConsentBy: PhotoConsentSource,
  ): AuditContext.PhotoConsentSet {
    return {
      auditAction: AuditAction.PrivacyPhotoConsentSet,
      photoConsentFrom,
      photoConsentTo,
      photoConsentBy,
    };
  },
  /** A catalogue document written by `editCatalog`: the verb and the changed field names. */
  catalog(
    auditAction: CatalogAction,
    catalogFields: readonly string[],
  ): AuditContext.Catalog {
    return { auditAction, catalogFields };
  },
  /** An impersonation session ended, and why (RU-14: the planner writes ADMIN_ENDED / EXPIRED only). */
  impersonationEnded(
    impersonationSessionId: ImpersonationSessionId,
    impersonationScope: ImpersonationScope,
    impersonationExpiresAtUtcMs: UtcEpochMs,
    impersonationEndReason: ImpersonationEndReason,
  ): AuditContext.ImpersonationEnded {
    return {
      auditAction: AuditAction.GovernanceImpersonationEnded,
      impersonationSessionId,
      impersonationScope,
      impersonationExpiresAtUtcMs,
      impersonationEndReason,
    };
  },
  /** A governed document write; the field-name list is carried as given. */
  governed(
    auditAction: GovernedAction,
    governedCollection: GovernedCollection,
    governedFields: readonly string[],
  ): AuditContext.Governed {
    return {
      auditAction,
      governedCollection,
      governedFields,
    };
  },
  /**
   * A challenge saved (Phase 3 WS-B): its channel, purpose and expiry —
   * never the destination, the code, its hash or its salt (R36 / T5).
   */
  otpRequested(
    otpDestinationType: OtpDestinationType,
    otpPurpose: OtpPurpose,
    otpExpiresAtUtcMs: UtcEpochMs,
  ): AuditContext.OtpRequested {
    return {
      auditAction: AuditAction.IdentityOtpRequested,
      otpDestinationType,
      otpPurpose,
      otpExpiresAtUtcMs,
    };
  },
  /** A challenge consumed: its channel, purpose and the wrong codes before the right one. */
  otpVerified(
    otpDestinationType: OtpDestinationType,
    otpPurpose: OtpPurpose,
    otpAttemptCount: number,
  ): AuditContext.OtpVerified {
    return {
      auditAction: AuditAction.IdentityOtpVerified,
      otpDestinationType,
      otpPurpose,
      otpAttemptCount,
    };
  },
  /** A wrong code recorded: why, and the attempt count after it against the limit. */
  otpRefused(
    otpDestinationType: OtpDestinationType,
    otpPurpose: OtpPurpose,
    otpRefusalReason: OtpRefusalReason,
    otpAttemptCount: number,
    otpMaxAttempts: number,
  ): AuditContext.OtpRefused {
    return {
      auditAction: AuditAction.IdentityOtpRefused,
      otpDestinationType,
      otpPurpose,
      otpRefusalReason,
      otpAttemptCount,
      otpMaxAttempts,
    };
  },
  /** A sign-in token answered: whether the person was new, and over which channel. */
  sessionIssued(
    sessionKind: SessionKind,
    otpDestinationType: OtpDestinationType,
  ): AuditContext.SessionIssued {
    return {
      auditAction: AuditAction.IdentitySessionIssued,
      sessionKind,
      otpDestinationType,
    };
  },
  /** An account's first registration completed, and the channel it signed in with. */
  registrationCompleted(
    registrationIdentifierChannel: IdentifierChannel,
  ): AuditContext.RegistrationCompleted {
    return {
      auditAction: AuditAction.IdentityRegistrationCompleted,
      registrationIdentifierChannel,
    };
  },
  /**
   * A client's data exported (Phase 3 WS-C): how many documents, audit rows
   * and bytes the bundle held — never the bundle, a section or a value.
   */
  clientExported(
    exportDocumentCount: number,
    exportAuditRowCount: number,
    exportByteCount: number,
  ): AuditContext.ClientExported {
    return {
      auditAction: AuditAction.PrivacyClientExported,
      exportDocumentCount,
      exportAuditRowCount,
      exportByteCount,
    };
  },
  /**
   * An erasure row (Phase 3 WS-D, P3-RU-22): the verb and exactly the
   * eleven census counts ({@link ErasureCensus.countsOf} — a wider struct's
   * other fields never reach the row) — never a value of the person.
   */
  clientErasure(
    auditAction: ErasureAction,
    census: ErasureCensus,
  ): AuditContext.ClientErasure {
    return { auditAction, ...ErasureCensus.countsOf(census) };
  },

  /** The edge guard for a stored or submitted verb. */
  isAuditAction(value: unknown): value is AuditAction {
    return Tag.has(AuditAction, value);
  },
} as const;

export namespace AuditContext {
  /** An appointment put in the book — by the client or by the shop. */
  export type Placement = {
    readonly auditAction: PlacementAction;
    readonly placementLocationId: LocationId;
  };
  /**
   * A staff edit; `editRevision` is the one the save stamped, and the
   * {@link StaffEditDelta} what it changed (each pair `null` when untouched).
   */
  export type StaffEdit = {
    readonly auditAction: StaffEditAction;
    readonly editRevision: number;
  } & StaffEditDelta;
  /**
   * A move, the revision it stamped and where it took the visit
   * ({@link RescheduleDelta}). A replay writes no row (WS-1: the row commits
   * with the move, so a replay has nothing left to log).
   */
  export type Rescheduled = {
    readonly auditAction: typeof AuditAction.BookingRescheduled;
    readonly rescheduleRevision: number;
  } & RescheduleDelta;
  /**
   * A client cancellation; `cancellationReason` is the cancellation reason
   * CODE, and the {@link CancellationDelta} the state it left.
   */
  export type Cancelled = {
    readonly auditAction: typeof AuditAction.BookingCancelled;
    readonly cancellationReason: CancellationReason;
  } & CancellationDelta;
  /**
   * A staff lifecycle verb; the reason for a cancel, the seat for a per-seat
   * act, and the {@link TransitionDelta} the state it left.
   */
  export type Transition = {
    readonly auditAction: TransitionAction;
    readonly transitionReason: CancellationReason | null;
    readonly transitionSeatId: SeatId | null;
  } & TransitionDelta;
  /** Arrival stamped or cleared — the verb is the whole fact. */
  export type Arrival = {
    readonly auditAction: ArrivalAction;
  };
  /**
   * A tip recorded or cleared on one seat — the act AND the amount, before
   * and after, in the seat's currency ({@link TipDelta}).
   */
  export type Tip = {
    readonly auditAction: TipAction;
    readonly tipSeatId: SeatId;
  } & TipDelta;
  /** A streak rule published: versions, the day it takes effect, what moved. */
  export type StreakPublished = {
    readonly auditAction: typeof AuditAction.LoyaltyStreakDefinitionPublished;
    readonly streakFromVersion: number;
    readonly streakToVersion: number;
    /** The shop day the new version takes effect. */
    readonly streakEffectiveFrom: LocalDate;
    readonly streakTransition: StreakTransition;
    readonly streakRuleDirection: StreakRuleDirection;
    readonly streakChanged: readonly StreakRuleParameter[];
    /** The waiting version this publish called off, if any. */
    readonly streakReplacedVersion: number | null;
  };
  /** A waiting streak rule called off before its day. */
  export type StreakWithdrawn = {
    readonly auditAction: typeof AuditAction.LoyaltyStreakDefinitionWithdrawn;
    readonly streakFromVersion: number;
    readonly streakToVersion: number;
    readonly streakEffectiveFrom: LocalDate;
    readonly streakTransition: StreakTransition;
  };
  /** One ops backfill call; the page figures are `null` when it threw. */
  export type Backfill = {
    readonly auditAction: typeof AuditAction.OpsBackfill;
    readonly backfillJobName: BackfillJobName;
    readonly backfillOutcome: BackfillOutcome;
    readonly backfillFailureCode: string | null;
    readonly backfillProcessed: number | null;
    readonly backfillStoredClients: number | null;
    readonly backfillDone: boolean | null;
    readonly backfillBudgetSpent: boolean | null;
    readonly backfillCursor: string | null;
  };
  /**
   * A `users/{uid}` write; `profileFields` are the changed field names. The
   * role and status tags are the one before-and-after a profile row carries
   * (closed vocabularies, never a typed value — R36): each pair is set iff
   * its field changed (`roles` as the known roles of each side, a side's
   * unknown status `null`), else both `null`.
   */
  export type Profile = {
    readonly auditAction: ProfileAction;
    readonly profileFields: readonly AuditedProfileField[];
    readonly profileRolesFrom: readonly Role[] | null;
    readonly profileRolesTo: readonly Role[] | null;
    readonly profileAccountStatusFrom: AccountStatus | null;
    readonly profileAccountStatusTo: AccountStatus | null;
    /**
     * The account's barber link before / after (staff analytics) — set iff
     * `linkedBarberId` changed (a side with no link `null`), else both
     * `null`. A barber record's id, never a person's data.
     */
    readonly profileLinkedBarberIdFrom: BarberId | null;
    readonly profileLinkedBarberIdTo: BarberId | null;
  };
  /**
   * An admin opened an impersonation session (audit-hardening WS-3). Ids,
   * the scope and the window's end only — never the session's `reason`
   * (free text, T5 / R36). The row is never TTL'd, unlike the session.
   */
  /** A takings goal set — the document's key, its scope (`null` the shop), month and bounds. */
  export type AnalyticsGoalSet = {
    readonly auditAction: typeof AuditAction.AnalyticsGoalSet;
    readonly goalKey: AnalyticsGoalKey;
    readonly goalScopeBarberId: BarberId | null;
    readonly goalMonth: MonthKey;
    readonly goalLowCents: PriceCents;
    readonly goalHighCents: PriceCents;
  };
  /** A takings goal removed — the document's key, its scope and month. */
  export type AnalyticsGoalCleared = {
    readonly auditAction: typeof AuditAction.AnalyticsGoalCleared;
    readonly goalKey: AnalyticsGoalKey;
    readonly goalScopeBarberId: BarberId | null;
    readonly goalMonth: MonthKey;
  };
  /**
   * A team callable's write of a barber record (team onboarding D12) — the
   * resource is `barbers/<id>`, the target none (a barber record is not an
   * account), the actor the caller. Names, tags and shop days only: a
   * profile's text stays in the record (R36 / T5).
   */
  export type TeamBarber = {
    readonly auditAction: TeamBarberAction;
    /** The record's changed top-level field NAMES, ascending, each once — a creation's or a deletion's whole key list. */
    readonly teamBarberFields: readonly string[];
    /** The lifecycle status before the write; `null` for a creation. */
    readonly teamBarberStatusFrom: BarberStatus | null;
    /** The lifecycle status after it; `null` for a deletion. */
    readonly teamBarberStatusTo: BarberStatus | null;
    /** The working period as the write left it — both `null` for a deletion. */
    readonly teamBarberStartsLocalDate: LocalDate | null;
    readonly teamBarberLastWorkingLocalDate: LocalDate | null;
  };
  /**
   * A barber's services and prices changed (`setBarberOfferings`, team
   * onboarding D12) — the resource is `barbers/<id>`, the target none, the
   * actor the admin. Ids only: the terms stay on the services.
   */
  export type TeamOfferings = {
    readonly auditAction: typeof AuditAction.TeamBarberOfferingsChanged;
    /** The services whose `offerings` the act changed, in the order its transaction read them (by id). */
    readonly teamOfferingServiceIds: readonly ServiceId[];
    /** The colleague whose terms were copied; `null` for a typed list. */
    readonly teamOfferingsCopiedFromBarberId: BarberId | null;
  };
  /**
   * A barber's days off, blocks or one-day breaks changed
   * (`setDayExceptions`, team onboarding D12) — the resource is
   * `barbers/<id>`, the target none, the actor the caller. One row per
   * barber an act changed days of, whatever the number of days.
   */
  export type TeamDayExceptions = {
    readonly auditAction: typeof AuditAction.TeamDayExceptionsChanged;
    readonly dayExceptionsEdit: DayExceptionsEdit;
    /** The first and last shop day the act changed for this barber. */
    readonly dayExceptionsFromLocalDate: LocalDate;
    readonly dayExceptionsToLocalDate: LocalDate;
    /** How many of the barber's day documents it wrote or deleted. */
    readonly dayExceptionsDayCount: number;
  };
  /**
   * What a staff level may do changed (`setStaffPermissions`, staff
   * permissions P11) — the resource is `settings/staffPermissions`, the
   * target none, the actor the owner. One row per save, whatever the
   * number of cells; tags only.
   */
  export type TeamPermissions = {
    readonly auditAction: typeof AuditAction.TeamPermissionsChanged;
    /** One element per changed cell (1-to-N): the capability, the level and its scope before and after. */
    readonly permissionChanges: readonly PermissionsCall.CellChange[];
  };
  /**
   * A catalogue document written by `editCatalog` — the resource is
   * `services/<id>` or `serviceCategories/<id>`, the target none, the actor
   * the caller. Field NAMES only: the names, descriptions and prices stay
   * in the document (R36 / T5).
   */
  /**
   * A client's photo consent recorded (`setPhotoConsent`) — the resource is
   * `customers/<id>`, the target the record, the actor the caller. Tags
   * only: no name, no photo.
   */
  export type PhotoConsentSet = {
    readonly auditAction: typeof AuditAction.PrivacyPhotoConsentSet;
    readonly photoConsentFrom: PhotoConsent;
    readonly photoConsentTo: PhotoConsent;
    /** Who recorded it: the client themselves, or staff told in person. */
    readonly photoConsentBy: PhotoConsentSource;
  };
  export type Catalog = {
    readonly auditAction: CatalogAction;
    /** The document's changed top-level field NAMES, ascending, each once — a creation's or a removal's whole key list. */
    readonly catalogFields: readonly string[];
  };
  export type ImpersonationStarted = {
    readonly auditAction: typeof AuditAction.GovernanceImpersonationStarted;
    readonly impersonationSessionId: ImpersonationSessionId;
    readonly impersonationScope: ImpersonationScope;
    readonly impersonationExpiresAtUtcMs: UtcEpochMs;
  };
  /**
   * An impersonation session ended — the start's facts and the end reason
   * (typed by the whole dictionary; only `ADMIN_ENDED` / `EXPIRED` are ever
   * written, RU-14). Never `revocationNotes` (free text).
   */
  export type ImpersonationEnded = {
    readonly auditAction: typeof AuditAction.GovernanceImpersonationEnded;
    readonly impersonationSessionId: ImpersonationSessionId;
    readonly impersonationScope: ImpersonationScope;
    readonly impersonationExpiresAtUtcMs: UtcEpochMs;
    readonly impersonationEndReason: ImpersonationEndReason;
  };
  /**
   * A governed document's write (audit-hardening WS-3, RU-40): which
   * collection (never USERS on a row — a users write is a `PROFILE_*` row)
   * and which top-level fields changed.
   */
  export type Governed = {
    readonly auditAction: GovernedAction;
    readonly governedCollection: GovernedCollection;
    /** Changed top-level field NAMES, ascending, deduplicated — never a value (R36). */
    readonly governedFields: readonly string[];
  };
  /*
   * The sign-in rows (audit-hardening Phase 3 WS-B, P3-DEP-7): tags, counts
   * and the expiry only — never the destination (a phone or an e-mail), the
   * code, its hash or salt, a name or any free text (R36 / T5). A field
   * several of these variants share (`otpDestinationType`, `otpPurpose`,
   * `otpAttemptCount`) is legal: the union is discriminated by
   * `auditAction` alone, and each field is disjoint from the actor, target
   * and meta slices (`identity-entities.type-spec.ts`).
   */
  /** A challenge saved — the resource is `otps/<id>`, the target none (no account resolved yet). */
  export type OtpRequested = {
    readonly auditAction: typeof AuditAction.IdentityOtpRequested;
    readonly otpDestinationType: OtpDestinationType;
    readonly otpPurpose: OtpPurpose;
    readonly otpExpiresAtUtcMs: UtcEpochMs;
  };
  /** A challenge consumed; `otpAttemptCount` is the wrong codes recorded before this success. */
  export type OtpVerified = {
    readonly auditAction: typeof AuditAction.IdentityOtpVerified;
    readonly otpDestinationType: OtpDestinationType;
    readonly otpPurpose: OtpPurpose;
    readonly otpAttemptCount: number;
  };
  /**
   * A wrong code recorded against a challenge; `otpAttemptCount` is the
   * count AFTER this attempt, `otpMaxAttempts` the challenge's limit
   * (`LOCKED_OUT` when the first reaches the second).
   */
  export type OtpRefused = {
    readonly auditAction: typeof AuditAction.IdentityOtpRefused;
    readonly otpDestinationType: OtpDestinationType;
    readonly otpPurpose: OtpPurpose;
    readonly otpRefusalReason: OtpRefusalReason;
    readonly otpAttemptCount: number;
    readonly otpMaxAttempts: number;
  };
  /** A sign-in token answered — on the account's own timeline (`users/<uid>`). */
  export type SessionIssued = {
    readonly auditAction: typeof AuditAction.IdentitySessionIssued;
    readonly sessionKind: SessionKind;
    readonly otpDestinationType: OtpDestinationType;
  };
  /** An account's first registration completed, credited to the verified caller. */
  export type RegistrationCompleted = {
    readonly auditAction: typeof AuditAction.IdentityRegistrationCompleted;
    readonly registrationIdentifierChannel: IdentifierChannel;
  };
  /**
   * An admin's data-subject export (audit-hardening Phase 3 WS-C, P3-RU-15):
   * the resource is `customers/<id>`, the target the client record, the
   * actor the admin. Counts only — never the bundle, a section or any value
   * of the person (R36 / T5); the row is never inside its own bundle.
   */
  export type ClientExported = {
    readonly auditAction: typeof AuditAction.PrivacyClientExported;
    /** The documents in the bundle, its audit rows included. */
    readonly exportDocumentCount: number;
    /** Of those, the audit rows that target the person. */
    readonly exportAuditRowCount: number;
    /** The UTF-8 bytes of the bundle's canonical JSON. */
    readonly exportByteCount: number;
  };
  /**
   * An admin's data-subject erasure (audit-hardening Phase 3 WS-D, P3-RU-22)
   * — the resource is `customers/<id>`, the target the client record, the
   * actor the admin. The verb says which census the row carries: SWEPT the
   * census BEFORE of the act whose pre-stamp contact sweep it accounts for
   * (P3-DEP-33), STARTED
   * the census BEFORE (what will be erased), ERASED the residue AFTER (every
   * personal count 0, beside what was retained), RESWEPT the census BEFORE a
   * sweep of an erased record that found residue (P3-L-19). Counts only
   * ({@link ErasureCensus}) — never a name, a contact value, a label, free
   * text or a sibling record's id (R36 / T5).
   */
  export type ClientErasure = {
    readonly auditAction: ErasureAction;
  } & ErasureCensus;
}
