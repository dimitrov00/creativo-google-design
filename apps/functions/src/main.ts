import { setGlobalOptions } from 'firebase-functions/v2';
import { FUNCTIONS_REGION } from './lib/region';
import { FUNCTIONS_SERVICE_ACCOUNT } from './lib/runtime-account';
import { createIdentityEndpoints } from './endpoints/identity.endpoints';
import { createGovernanceEndpoints } from './endpoints/governance.endpoints';
import { createBookingEndpoints } from './endpoints/booking.endpoints';
import { createSchedulingEndpoints } from './endpoints/scheduling.endpoints';
import { createAnalyticsEndpoints } from './endpoints/analytics.endpoints';
import { createTeamEndpoints } from './endpoints/team.endpoints';
import { createCatalogEndpoints } from './endpoints/catalog.endpoints';
import { createMarketingEndpoints } from './endpoints/marketing.endpoints';
import { createProjectionsEndpoints } from './endpoints/projections.endpoints';
import { createWaitlistEndpoints } from './endpoints/waitlist.endpoints';
import { createNotificationsEndpoints } from './endpoints/notifications.endpoints';
import { createCustomersEndpoints } from './endpoints/customers.endpoints';
import { createLoyaltyEndpoints } from './endpoints/loyalty.endpoints';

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

export const {
  requestOtpChallenge,
  verifyOtpChallenge,
  completeRegistration,
  updateProfile,
} = createIdentityEndpoints();

export const {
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
  recomputeClientStatsOnPolicyChange,
  continueClientStatsPolicyRecompute,
  sweepClientStatsPolicyDaily,
  runBackfill,
  startImpersonation,
  endImpersonation,
  exportClientData,
  previewClientErasure,
  eraseClient,
} = createGovernanceEndpoints();

export const {
  commitBooking,
  cancelAppointment,
  rescheduleAppointment,
  transitionAppointment,
  markArrived,
  clearArrival,
  recordSeatTip,
  staffEditAppointment,
} = createBookingEndpoints();

export const {
  amendRosterBreaks,
  setRosterWeek,
  setDayExceptions,
  rebuildCapacityOnBusyChange,
  rebuildCapacityOnExceptionChange,
  rebuildCapacityOnRosterChange,
  rebuildCapacityOnLocationChange,
  rebuildCapacityOnSettingsChange,
  sweepCapacityDaily,
} = createSchedulingEndpoints();

export const {
  staffAnalytics,
  setAnalyticsGoal,
  sampleBarberLeadTimeDaily,
  writeAnalyticsDayOnExceptionChange,
  continueAnalyticsRecomputeOnJobWrite,
  sweepAnalyticsDaysDaily,
} = createAnalyticsEndpoints();

export const {
  listTeam,
  addBarber,
  editBarber,
  activateBarber,
  deleteDraftBarber,
  setBarberPhoto,
  closeEndedPeriodsDaily,
  createInvitation,
  redeemInvitation,
  setRoles,
  setStaffPermissions,
} = createTeamEndpoints();

export const {
  setBarberOfferings,
  editCatalog,
  foldServiceChangesDaily,
  editServiceGallery,
  syncServicePhotoConsentOnCustomerWrite,
} = createCatalogEndpoints();

export const {
  addProgramImage,
  sweepPositionImagesOnBodyChange,
  sweepCourseImagesOnBodyChange,
  sweepEventImagesOnBodyChange,
  sweepProgramImagesDaily,
} = createMarketingEndpoints();

export const { rebuildBusyOnAppointmentChange, dispatchClientProjections } =
  createProjectionsEndpoints();

export const {
  requestWaitlist,
  cancelWaitlist,
  matchWaitlistOnBusyChange,
  sweepWaitlistOffers,
} = createWaitlistEndpoints();

export const {
  noticeAppointmentWrite,
  sweepRemindersEvery15Min,
  deliverNotice,
} = createNotificationsEndpoints();

export const { setPhotoConsent, reportClientIssues } =
  createCustomersEndpoints();

export const { publishStreakDefinition } = createLoyaltyEndpoints();
