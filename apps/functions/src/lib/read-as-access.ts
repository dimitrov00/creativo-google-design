import {
  type CallableName,
  Callables,
} from '@creativo/domains/contracts/ports';
import { PrepaidAction } from '@creativo/domains/booking/components';
import { FeedbackAction } from '@creativo/domains/customers/components';
import { StoredFields } from '@creativo/domains/foundation/primitives';
import { isStaffPlacement } from './booking/staff-placement';

/**
 * Whether a callable answers a SUPPORT READ-AS (OR-24,
 * docs/designs/support-read-as.md) — the ONLY source of these strings.
 * The functions' alone: only the callable edge reads it, so it never rides
 * the shared callable registry into the web's bundle.
 */
export const ReadAsAccess = {
  /** A read, or the session's own end — answered as it is to anyone else. */
  Open: 'OPEN',
  /** A write, or one of the owner's privacy acts — refused under every read-as. */
  Closed: 'CLOSED',
} as const;
export type ReadAsAccess = (typeof ReadAsAccess)[keyof typeof ReadAsAccess];

/**
 * Which callables a support read-as may call — the ONE table the callable
 * edge reads: under a live read-as token a `CLOSED` callable is refused
 * before its handler runs (`GOVERNANCE_IMPERSONATION_READ_ONLY`). `OPEN`:
 * the two reads (`staffAnalytics`, `listTeam`), the session's own end
 * (`endImpersonation`, which admits a read-as only for its own session)
 * and the client issue sink (no uid, no line of ours — OR-34). Everything
 * else writes, or is one of the owner's privacy acts the walls keep from
 * support (`exportClientData`, `previewClientErasure`, owner ruling
 * 2026-11-24). Total over {@link CallableName} by its mapped type, so a new
 * callable does not compile until someone decides.
 */
export const CALLABLE_READ_AS_ACCESS: {
  readonly [N in CallableName]: ReadAsAccess;
} = {
  [Callables.RequestOtpChallenge]: ReadAsAccess.Closed,
  [Callables.VerifyOtpChallenge]: ReadAsAccess.Closed,
  [Callables.CompleteRegistration]: ReadAsAccess.Closed,
  [Callables.RequestContactChange]: ReadAsAccess.Closed,
  [Callables.ConfirmContactChange]: ReadAsAccess.Closed,
  [Callables.UpdateProfile]: ReadAsAccess.Closed,
  [Callables.CommitBooking]: ReadAsAccess.Closed,
  [Callables.PreviewStaffBooking]: ReadAsAccess.Closed,
  [Callables.ManageWalkInQueue]: ReadAsAccess.Closed,
  [Callables.CancelAppointment]: ReadAsAccess.Closed,
  [Callables.RescheduleAppointment]: ReadAsAccess.Closed,
  [Callables.TransitionAppointment]: ReadAsAccess.Closed,
  [Callables.MarkArrived]: ReadAsAccess.Closed,
  [Callables.ClearArrival]: ReadAsAccess.Closed,
  [Callables.ReviewTill]: ReadAsAccess.Closed,
  [Callables.ManageRetail]: ReadAsAccess.Closed,
  [Callables.ReverseReward]: ReadAsAccess.Closed,
  [Callables.RedeemReward]: ReadAsAccess.Closed,
  [Callables.CheckVisitNotice]: ReadAsAccess.Closed,
  [Callables.RecordSeatTip]: ReadAsAccess.Closed,
  [Callables.PreviewStaffEdit]: ReadAsAccess.Closed,
  [Callables.StaffEditAppointment]: ReadAsAccess.Closed,
  [Callables.RequestWaitlist]: ReadAsAccess.Closed,
  [Callables.CancelWaitlist]: ReadAsAccess.Closed,
  [Callables.RunBackfill]: ReadAsAccess.Closed,
  [Callables.ManageCompanion]: ReadAsAccess.Closed,
  [Callables.ManageTiers]: ReadAsAccess.Closed,
  [Callables.LoadRewardWallet]: ReadAsAccess.Closed,
  [Callables.PublishStreakDefinition]: ReadAsAccess.Closed,
  [Callables.StartImpersonation]: ReadAsAccess.Closed,
  [Callables.EndImpersonation]: ReadAsAccess.Open,
  [Callables.CreateInvitation]: ReadAsAccess.Closed,
  [Callables.RedeemInvitation]: ReadAsAccess.Closed,
  [Callables.ReportClientIssues]: ReadAsAccess.Open,
  [Callables.ExportClientData]: ReadAsAccess.Closed,
  [Callables.PreviewClientErasure]: ReadAsAccess.Closed,
  [Callables.EraseClient]: ReadAsAccess.Closed,
  [Callables.SetRoles]: ReadAsAccess.Closed,
  [Callables.StaffInvite]: ReadAsAccess.Closed,
  [Callables.AmendRosterBreaks]: ReadAsAccess.Closed,
  [Callables.SetRosterWeek]: ReadAsAccess.Closed,
  [Callables.StaffAnalytics]: ReadAsAccess.Open,
  [Callables.RebookReminder]: ReadAsAccess.Closed,
  [Callables.ReadRebookReport]: ReadAsAccess.Closed,
  [Callables.ManageDeposit]: ReadAsAccess.Closed,
  [Callables.ManagePrepaid]: ReadAsAccess.Closed,
  [Callables.VisitFeedback]: ReadAsAccess.Closed,
  [Callables.ReadServiceRatings]: ReadAsAccess.Closed,
  [Callables.TrackBookingLink]: ReadAsAccess.Closed,
  [Callables.ReadBookingLinkReport]: ReadAsAccess.Closed,
  [Callables.ReadTillMonth]: ReadAsAccess.Closed,
  [Callables.SetAnalyticsGoal]: ReadAsAccess.Closed,
  [Callables.AddBarber]: ReadAsAccess.Closed,
  [Callables.EditBarber]: ReadAsAccess.Closed,
  [Callables.ActivateBarber]: ReadAsAccess.Closed,
  [Callables.DeleteDraftBarber]: ReadAsAccess.Closed,
  [Callables.SetBarberPhoto]: ReadAsAccess.Closed,
  [Callables.SetBarberOfferings]: ReadAsAccess.Closed,
  [Callables.SetDayExceptions]: ReadAsAccess.Closed,
  [Callables.ListTeam]: ReadAsAccess.Open,
  [Callables.SetLocationHours]: ReadAsAccess.Closed,
  [Callables.SetBookingPolicy]: ReadAsAccess.Closed,
  [Callables.SetStaffPermissions]: ReadAsAccess.Closed,
  [Callables.AddProgramImage]: ReadAsAccess.Closed,
  [Callables.EditCatalog]: ReadAsAccess.Closed,
  [Callables.EditServiceGallery]: ReadAsAccess.Closed,
  [Callables.SetPhotoConsent]: ReadAsAccess.Closed,
  [Callables.ImportClients]: ReadAsAccess.Closed,
};

/** A direct operator may enter support and use their own client account.
 * The existing handlers still check ownership. Keep mixed staff/client
 * endpoints explicit and deny every new callable until reviewed. A delegated
 * session uses only CALLABLE_READ_AS_ACCESS, never these exceptions. */
export function directSupportAllows(
  callable: CallableName,
  data: unknown,
): boolean {
  switch (callable) {
    case Callables.StartImpersonation:
    case Callables.EndImpersonation:
    case Callables.ReportClientIssues:
    case Callables.StaffAnalytics:
    case Callables.ListTeam:
    case Callables.RunBackfill: // Audited repair checks both token and stored operator.
    case Callables.RequestOtpChallenge:
    case Callables.VerifyOtpChallenge:
    case Callables.CompleteRegistration:
    case Callables.RequestContactChange:
    case Callables.ConfirmContactChange:
    case Callables.UpdateProfile:
    case Callables.CancelAppointment:
    case Callables.RescheduleAppointment:
    case Callables.RequestWaitlist:
    case Callables.CancelWaitlist:
    case Callables.RebookReminder:
    case Callables.CreateInvitation: // Personal referrals only.
    case Callables.RedeemInvitation:
    case Callables.LoadRewardWallet:
    case Callables.RedeemReward:
    case Callables.ReadServiceRatings:
    case Callables.TrackBookingLink:
      return true;
    case Callables.CommitBooking:
      return !isStaffPlacement(data);
    case Callables.SetPhotoConsent:
      return StoredFields.field(data, 'customerId') == null;
    case Callables.ManagePrepaid:
      return (
        StoredFields.field(data, 'prepaidAction') === PrepaidAction.Wallet &&
        StoredFields.field(data, 'customerId') === null
      );
    case Callables.VisitFeedback: {
      const action = StoredFields.field(data, 'feedbackAction');
      return (
        action === FeedbackAction.View ||
        action === FeedbackAction.Save ||
        action === FeedbackAction.Request ||
        action === FeedbackAction.Hide ||
        action === FeedbackAction.Delete
      );
    }
    default:
      return false;
  }
}
