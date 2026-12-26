import { setGlobalOptions } from 'firebase-functions/v2';
import { FUNCTIONS_REGION } from './lib/region';
import { FUNCTIONS_SERVICE_ACCOUNT } from './lib/runtime-account';
import { createIdentityAndAuditEndpoints } from './endpoints/identity-and-audit.endpoints';
import { createBookingAndTeamEndpoints } from './endpoints/booking-and-team.endpoints';
import { createProjectionsAndWaitlistEndpoints } from './endpoints/projections-and-waitlist.endpoints';
import { createOperationsAndPrivacyEndpoints } from './endpoints/operations-and-privacy.endpoints';
import { createNoticeEndpoints } from './endpoints/notices.endpoints';
import { createServiceGalleryEndpoints } from './endpoints/service-gallery.endpoints';

/**
 * THE COMPOSITION ROOT (blueprint §4.3, D1(a)) — constructs global Firebase
 * Functions options once at cold start, then instantiates each domain's
 * `onCall` / `onDocument*` / `onSchedule` endpoints from `endpoints/*.ts`
 * over `runtime.ts` and `edge.ts`.
 *
 * Every export keeps its deployed name, trigger path, region, secrets,
 * retry flags, and replay protection (`main.spec.ts`).
 */

/**
 * Default per-function instance ceiling for blast-radius protection during
 * bulk backfills or Firestore trigger write storms; tighter ceilings
 * (`OTP_REQUEST_OPTIONS`, `reportClientIssues`) override this locally.
 */
const DEFAULT_MAX_INSTANCES = 10;

// Every export runs in the database's region (ADR 2026-11-18,
// europe-west8), as the dedicated least-privilege runtime account (ADR
// 2026-11-19, I1; never the default compute account and its Editor role),
// bounded by a default instance cap: set before the first function below is
// defined, which is when each one reads the global options.
setGlobalOptions({
  region: FUNCTIONS_REGION,
  serviceAccount: FUNCTIONS_SERVICE_ACCOUNT,
  maxInstances: DEFAULT_MAX_INSTANCES,
});

// ── Identity & governed audit triggers ───────────────────────────────────

export const {
  requestOtpChallenge,
  verifyOtpChallenge,
  completeRegistration,
  updateProfile,
  auditProfileChanges,
  auditSettingsChanges,
  auditServicesChanges,
  auditBarbersChanges,
  auditLocationsChanges,
  auditBarberSchedulesChanges,
  auditScheduleExceptionsChanges,
  auditCouponsChanges,
  auditPositionsChanges,
  auditCoursesChanges,
  auditEventsChanges,
  auditCustomersChanges,
  auditAppointmentNotesChanges,
  auditAppointmentPhotosChanges,
} = createIdentityAndAuditEndpoints();

// ── Booking, roster, analytics, team, and program media ──────────────────

export const {
  commitBooking,
  cancelAppointment,
  rescheduleAppointment,
  transitionAppointment,
  markArrived,
  amendRosterBreaks,
  setRosterWeek,
  setDayExceptions,
  staffAnalytics,
  setAnalyticsGoal,
  listTeam,
  addBarber,
  editBarber,
  setBarberOfferings,
  activateBarber,
  deleteDraftBarber,
  setBarberPhoto,
  addProgramImage,
  editCatalog,
  sweepPositionImagesOnBodyChange,
  sweepCourseImagesOnBodyChange,
  sweepEventImagesOnBodyChange,
  clearArrival,
  recordSeatTip,
  staffEditAppointment,
} = createBookingAndTeamEndpoints();

// ── Projections, sweeps, and waitlist ────────────────────────────────────

export const {
  rebuildBusyOnAppointmentChange,
  rebuildCapacityOnBusyChange,
  rebuildCapacityOnExceptionChange,
  rebuildCapacityOnRosterChange,
  rebuildCapacityOnLocationChange,
  rebuildCapacityOnSettingsChange,
  sweepCapacityDaily,
  closeEndedPeriodsDaily,
  foldServiceChangesDaily,
  sweepProgramImagesDaily,
  sampleBarberLeadTimeDaily,
  requestWaitlist,
  cancelWaitlist,
  matchWaitlistOnBusyChange,
  sweepWaitlistOffers,
  dispatchClientProjections,
  recomputeClientStatsOnPolicyChange,
  continueClientStatsPolicyRecompute,
  sweepClientStatsPolicyDaily,
  writeAnalyticsDayOnExceptionChange,
  continueAnalyticsRecomputeOnJobWrite,
  sweepAnalyticsDaysDaily,
} = createProjectionsAndWaitlistEndpoints();

// ── Notices: appointment news, reminders, delivery ───────────────────────

export const {
  noticeAppointmentWrite,
  sweepRemindersEvery15Min,
  deliverNotice,
} = createNoticeEndpoints();

// ── Service gallery: photos, consent, and the consent pass ───────────────

export const {
  editServiceGallery,
  setPhotoConsent,
  syncServicePhotoConsentOnCustomerWrite,
} = createServiceGalleryEndpoints();

// ── Operations, loyalty, governance, privacy, and telemetry sink ─────────

export const {
  runBackfill,
  publishStreakDefinition,
  startImpersonation,
  endImpersonation,
  createInvitation,
  redeemInvitation,
  setRoles,
  setStaffPermissions,
  exportClientData,
  previewClientErasure,
  eraseClient,
  reportClientIssues,
} = createOperationsAndPrivacyEndpoints();
