import { onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { Result } from '@creativo/domains/foundation/primitives';
import { BookingErrorCode } from '@creativo/domains/booking/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  activateBarber as activateBarberPipeline,
  addBarber as addBarberPipeline,
  deleteDraftBarber as deleteDraftBarberPipeline,
  editBarber as editBarberPipeline,
  listTeam as listTeamPipeline,
  setBarberPhoto as setBarberPhotoPipeline,
} from '@creativo/domains/team/pipelines';
import {
  addProgramImage as addProgramImagePipeline,
  sweepProgramImages,
} from '@creativo/domains/marketing/pipelines';
import {
  amendRosterBreaks as amendRosterBreaksPipeline,
  setDayExceptions as setDayExceptionsPipeline,
  setRosterWeek as setRosterWeekPipeline,
} from '@creativo/domains/scheduling/pipelines';
import {
  bookAppointment,
  cancelAppointment as cancelAppointmentPipeline,
  editAppointment,
  markArrival,
  recordSeatTip as recordSeatTipPipeline,
  rescheduleAppointment as rescheduleAppointmentPipeline,
  transitionAppointment as transitionAppointmentPipeline,
} from '@creativo/domains/booking/pipelines';
import {
  editCatalog as editCatalogPipeline,
  setBarberOfferings as setBarberOfferingsPipeline,
} from '@creativo/domains/catalog/pipelines';
import {
  setAnalyticsGoal as setAnalyticsGoalPipeline,
  staffAnalytics as staffAnalyticsPipeline,
} from '@creativo/domains/analytics/pipelines';
import { retryingTrigger } from '../edge';
import {
  COURSE_BODY_DOC,
  EVENT_BODY_DOC,
  LARGE_MEMORY,
  LOG_DIGEST_SECRETS,
  POSITION_BODY_DOC,
  plain,
  root,
  WALK_IN_SECRETS,
  wiredCallable,
} from '../runtime';
import {
  decodeSetAnalyticsGoal,
  decodeStaffAnalytics,
} from '../wire/analytics.wire';
import {
  arrivalRefusal,
  arrivedOf,
  cancelAppointmentRefusal,
  clearedOf,
  committedOf,
  decodeCancelAppointment,
  decodeClearArrival,
  decodeCommitBooking,
  decodeMarkArrived,
  decodeRecordSeatTip,
  decodeRescheduleAppointment,
  decodeStaffEditAppointment,
  decodeTransitionAppointment,
  recordSeatTipRefusal,
  rescheduledOf,
  staffEditedOf,
  transitionAppointmentRefusal,
} from '../wire/booking.wire';
import { decodeEditCatalog } from '../wire/catalog.wire';
import {
  decodeAddProgramImage,
  decodeSweepProgramImagesEvent,
} from '../wire/programs.wire';
import {
  decodeAmendRosterBreaks,
  decodeSetDayExceptions,
  decodeSetRosterWeek,
} from '../wire/roster.wire';
import {
  decodeActivateBarber,
  decodeAddBarber,
  decodeDeleteDraftBarber,
  decodeEditBarber,
  decodeListTeam,
  decodeSetBarberOfferings,
  decodeSetBarberPhoto,
} from '../wire/team.wire';
import { type DocumentWriteEvent, failOnRefusal } from '../wire/triggers.wire';
import { refusalOf } from '../wire/wire-read';

const SWEEP_POSITION_IMAGES_FN = 'sweepPositionImagesOnBodyChange';
const SWEEP_COURSE_IMAGES_FN = 'sweepCourseImagesOnBodyChange';
const SWEEP_EVENT_IMAGES_FN = 'sweepEventImagesOnBodyChange';

/** One description's write, swept: the pictures it no longer names are removed (none decoded: nothing to do). */
async function sweepProgramImagesFrom(
  event: DocumentWriteEvent<{ readonly docId: string }>,
): Promise<void> {
  const cmd = decodeSweepProgramImagesEvent(event);
  if (cmd === null) return;
  failOnRefusal(await sweepProgramImages(root.programImages())(cmd));
}

/** Booking, roster, analytics, team, and program-media endpoints (instantiated after global options). */
export function createBookingAndTeamEndpoints() {
  const commitBooking = onCall(
    WALK_IN_SECRETS,
    wiredCallable(
      plain(Callables.CommitBooking, BookingErrorCode.CommitStoreFailed),
      root.walkIns,
      decodeCommitBooking,
      async (ports, cmd) =>
        Result.map(await bookAppointment(ports)(cmd), committedOf),
      refusalOf,
    ),
  );

  const cancelAppointment = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.CancelAppointment, null),
      root.ports,
      decodeCancelAppointment,
      (ports, cmd) => cancelAppointmentPipeline(ports)(cmd),
      cancelAppointmentRefusal,
    ),
  );

  const rescheduleAppointment = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(
        Callables.RescheduleAppointment,
        BookingErrorCode.CommitStoreFailed,
      ),
      root.ports,
      decodeRescheduleAppointment,
      async (ports, cmd) =>
        Result.map(
          await rescheduleAppointmentPipeline(ports)(cmd),
          rescheduledOf,
        ),
      refusalOf,
    ),
  );

  const transitionAppointment = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.TransitionAppointment, null),
      root.ports,
      decodeTransitionAppointment,
      (ports, cmd) => transitionAppointmentPipeline(ports)(cmd),
      transitionAppointmentRefusal,
    ),
  );

  const markArrived = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.MarkArrived, null),
      root.ports,
      decodeMarkArrived,
      async (ports, cmd) =>
        Result.map(await markArrival(ports)(cmd), arrivedOf),
      arrivalRefusal,
    ),
  );

  /**
   * A chair's standing breaks changed «from this day on» (owner, 2026-11-06):
   * one roster write, the roster's one door from the desk. Its capacity
   * rebuild and its audit row ride the roster's own triggers.
   */
  const amendRosterBreaks = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.AmendRosterBreaks, null),
      root.ports,
      decodeAmendRosterBreaks,
      (ports, cmd) => amendRosterBreaksPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A chair's whole week from a day on — the hours editor's save (owner,
   * 2026-11-06): one roster write, its capacity rebuild and audit row on the
   * roster's own triggers.
   */
  const setRosterWeek = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetRosterWeek, null),
      root.ports,
      decodeSetRosterWeek,
      (ports, cmd) => setRosterWeekPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A barber's days off, blocks and one-day breaks, changed as one act — the
   * staff schedule's four pens (team onboarding O4). `scheduleExceptions`
   * has no client writer: the callable judges whose days the caller may
   * change on their stored account, writes the changed days and one
   * `TEAM_DAY_EXCEPTIONS_CHANGED` row per barber in one commit. The capacity
   * rebuild of each day rides the document's own trigger.
   */
  const setDayExceptions = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetDayExceptions, null),
      root.ports,
      decodeSetDayExceptions,
      (ports, cmd) => setDayExceptionsPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A staff analytics report (`docs/designs/staff-analytics-v2.md`) —
   * read-only: the caller's stored record, the shop's rosters, departures,
   * the period's stored day documents (with `analytics.storedDays` on) and
   * the live days' visits read and computed into one report; nothing is
   * written. On the larger instance: a shop-year reads ~5,000 documents. Its
   * store failure leaves as the platform's bare INTERNAL (`failureCode:
   * null`): the analytics codes name no repository failure, and the screen
   * words every unexpected failure alike.
   */
  const staffAnalytics = onCall(
    { ...LOG_DIGEST_SECRETS, memory: LARGE_MEMORY },
    wiredCallable(
      plain(Callables.StaffAnalytics, null),
      root.analytics,
      decodeStaffAnalytics,
      (ports, cmd) => staffAnalyticsPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A scope's takings goal for a month (staff analytics v2 PR 6, CUJ 6): the
   * barber's own, or the admin's shop goal — `analyticsGoals/{key}` and its
   * `ANALYTICS_GOAL_SET` row in one commit, on the report's ports (the same
   * bundle: the caller, the records and shops for the scope and the clock,
   * and the commit).
   */
  const setAnalyticsGoal = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetAnalyticsGoal, null),
      root.analytics,
      decodeSetAnalyticsGoal,
      (ports, cmd) => setAnalyticsGoalPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * The Team page's one read (team onboarding D8): every barber record,
   * whatever its lifecycle, and every staff account, as the page's rows —
   * each with its status, the account linked to it, its one note and its
   * setup progress. Read-only, in one transaction. The whole list is the
   * team manager's (`TEAM_MANAGE`); an editor of every barber's profile or
   * offerings is answered the barber records only, with no account.
   */
  const listTeam = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ListTeam, null),
      root.ports,
      decodeListTeam,
      (ports, cmd) => listTeamPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * «Добави» — a new barber record as a `DRAFT` (team onboarding D5,
   * `docs/designs/team-onboarding.md`): the record and its
   * `TEAM_BARBER_ADDED` row in one commit. The act's operation id is the new
   * record's id, so a retried call writes nothing twice.
   */
  const addBarber = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.AddBarber, null),
      root.ports,
      decodeAddBarber,
      (ports, cmd) => addBarberPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * One part of a barber record replaced whole — the profile, the shops, the
   * working period, the «Който и да е» flag or who may book them: the record
   * and its `TEAM_BARBER_*` row in one commit. A profile is any admitted
   * editor's (the content editor, the admin, the barber's own account); the
   * rest are the team manager's. A working period whose last day has already
   * passed is closed at once, by the daily job's own close — hence the
   * period's ports, which can end the leaver's sessions.
   */
  const editBarber = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.EditBarber, null),
      root.period,
      decodeEditBarber,
      (ports, cmd) => editBarberPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A barber's services and prices, saved as one act (team onboarding D5,
   * D6): the editor's complete list, or a colleague's terms copied. Only the
   * services whose list changes are written, stamped with the act, beside
   * one `TEAM_BARBER_OFFERINGS_CHANGED` row on the barber, in one commit.
   */
  const setBarberOfferings = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetBarberOfferings, null),
      root.ports,
      decodeSetBarberOfferings,
      (ports, cmd) => setBarberOfferingsPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * The idempotent go-live step (team onboarding D9): a `DRAFT` whose needed
   * items are done goes live at the status its admin set, with its
   * `TEAM_BARBER_STATUS_CHANGED` row; anything else answers what is missing,
   * or that nothing changed, and writes nothing.
   */
  const activateBarber = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ActivateBarber, null),
      root.ports,
      decodeActivateBarber,
      (ports, cmd) => activateBarberPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * «Изтрий» — a record that never went live, removed with its roster, its
   * account lock and link and its offerings, beside its
   * `TEAM_BARBER_DELETED` row, in one commit (team onboarding D10).
   */
  const deleteDraftBarber = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.DeleteDraftBarber, null),
      root.ports,
      decodeDeleteDraftBarber,
      (ports, cmd) => deleteDraftBarberPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A barber's ONE photo, replaced from a picture the caller staged under
   * their own account: copied into the shop's media, set on the record beside
   * its `TEAM_BARBER_PHOTO_CHANGED` row, and copied onto the linked account's
   * avatar, so the two never differ
   * (`docs/architecture/decisions/2026-11-15-one-photo-per-barber.md`).
   */
  const setBarberPhoto = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.SetBarberPhoto, null),
      root.photo,
      decodeSetBarberPhoto,
      (ports, cmd) => setBarberPhotoPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * A picture for a role's, a course's or an event's description, taken from
   * an upload the caller staged under their own account and copied into the
   * description's folder under `media/`
   * (`docs/architecture/decisions/2026-11-27-rich-text-for-programs-and-posts.md`).
   */
  const addProgramImage = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.AddProgramImage, null),
      root.programImages,
      decodeAddProgramImage,
      (ports, cmd) => addProgramImagePipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /**
   * One act on the catalogue (`docs/designs/catalogue-editor.md`): a
   * category or a service added, changed, removed, archived or reordered,
   * or a service's cover set from a staged upload or removed — only the
   * documents that change, each with its `CATALOG_*` row, in one commit.
   * The cover's bytes are copied into `media/` first, so it takes the
   * Storage ports beside the server's.
   */
  const editCatalog = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.EditCatalog, null),
      root.photo,
      decodeEditCatalog,
      (ports, cmd) => editCatalogPipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /** A role's description saved or removed — retried: the sweep deletes what is not named, and a second run finds nothing. */
  const sweepPositionImagesOnBodyChange = onDocumentWritten(
    { document: POSITION_BODY_DOC, retry: true },
    retryingTrigger(
      { fn: SWEEP_POSITION_IMAGES_FN, timeoutSeconds: null },
      root.edge,
      sweepProgramImagesFrom,
    ),
  );

  /** A course's description saved or removed. */
  const sweepCourseImagesOnBodyChange = onDocumentWritten(
    { document: COURSE_BODY_DOC, retry: true },
    retryingTrigger(
      { fn: SWEEP_COURSE_IMAGES_FN, timeoutSeconds: null },
      root.edge,
      sweepProgramImagesFrom,
    ),
  );

  /** An event's description saved or removed. */
  const sweepEventImagesOnBodyChange = onDocumentWritten(
    { document: EVENT_BODY_DOC, retry: true },
    retryingTrigger(
      { fn: SWEEP_EVENT_IMAGES_FN, timeoutSeconds: null },
      root.edge,
      sweepProgramImagesFrom,
    ),
  );

  const clearArrival = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ClearArrival, null),
      root.ports,
      decodeClearArrival,
      async (ports, cmd) =>
        Result.map(await markArrival(ports)(cmd), clearedOf),
      arrivalRefusal,
    ),
  );

  const recordSeatTip = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.RecordSeatTip, null),
      root.ports,
      decodeRecordSeatTip,
      (ports, cmd) => recordSeatTipPipeline(ports)(cmd),
      recordSeatTipRefusal,
    ),
  );

  const staffEditAppointment = onCall(
    WALK_IN_SECRETS,
    wiredCallable(
      plain(Callables.StaffEditAppointment, BookingErrorCode.CommitStoreFailed),
      root.walkIns,
      decodeStaffEditAppointment,
      async (ports, cmd) =>
        Result.map(await editAppointment(ports)(cmd), staffEditedOf),
      refusalOf,
    ),
  );

  return {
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
  };
}
