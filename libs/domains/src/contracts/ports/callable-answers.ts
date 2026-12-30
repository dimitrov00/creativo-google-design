import {
  AnalyticsCall,
  RebookTrial,
  BookingLinkCall,
  TillMonthCall,
  SetAnalyticsGoalCall,
} from '@creativo/domains/analytics/components';
import {
  BackfillCall,
  ClientPrivacyCall,
  GovernanceCall,
} from '@creativo/domains/governance/components';
import {
  DepositCall,
  PrepaidCall,
  BookingCall,
  RetailCall,
  TillCall,
  WalkInCall,
} from '@creativo/domains/booking/components';
import { CallAnswer } from '@creativo/domains/contracts/components';
import {
  CatalogCall,
  ServiceGalleryCall,
} from '@creativo/domains/catalog/components';
import {
  ClientImportCall,
  FeedbackCall,
  PhotoConsentCall,
} from '@creativo/domains/customers/components';
import {
  DayExceptionsCall,
  RosterCall,
} from '@creativo/domains/scheduling/components';
import { IdentityCall } from '@creativo/domains/identity/components';
import {
  InvitationCall,
  LocationHoursCall,
  BookingPolicyCall,
  PermissionsCall,
  RolesCall,
  StaffInviteCall,
  TeamCall,
} from '@creativo/domains/team/components';
import { ProgramImageCall } from '@creativo/domains/marketing/components';
import {
  ReverseRewardCall,
  RedeemRewardCall,
  StreakPublishCall,
  CompanionAnswer,
  TierRulesCall,
  RewardWalletCall,
} from '@creativo/domains/loyalty/components';
import { WaitlistCall } from '@creativo/domains/waitlist/components';
import { VisitNoticeCall } from '@creativo/domains/notifications/components';
import { Result } from '@creativo/domains/foundation/primitives';

import { Callables, type CallableName, type AnswerDecoder } from './callables';

/**
 * `reportClientIssues`' answer (OR-34) — the count of lines written, read
 * through `CallAnswer` like every answer, so a reply with nothing usable in
 * it is `PIPELINE_UNKNOWN` all the same. Kept here, not on a call
 * component: the sink's wire is one array of `ClientIssue` structs (the
 * issue's own component) and one count, and the reporter never reads the
 * count — a sink answers nothing the device acts on.
 */
const decodeIssuesLogged: AnswerDecoder<typeof Callables.ReportClientIssues> = (
  raw,
) => {
  const answer = CallAnswer.read(raw);
  const loggedCount =
    answer === null ? null : CallAnswer.whole(answer, 'loggedCount', 0);
  return loggedCount === null
    ? CallAnswer.unusable()
    : Result.ok({ loggedCount });
};

/**
 * The runtime twin of `CallableWire`: each callable's answer decoder,
 * the call component's own (§3.2) — the sink's count excepted, read above.
 * The web's `callableClient` adapter looks the decoder up here — a table
 * lookup, no rule of its own; a failing decode is `PIPELINE_UNKNOWN`,
 * today's "a 200 with nothing usable in it".
 */
export const CALLABLE_ANSWER_DECODERS: {
  readonly [N in CallableName]: AnswerDecoder<N>;
} = {
  [Callables.RequestOtpChallenge]: IdentityCall.decodeRequestOtpAnswer,
  [Callables.VerifyOtpChallenge]: IdentityCall.decodeVerifyOtpAnswer,
  [Callables.CompleteRegistration]:
    IdentityCall.decodeCompleteRegistrationAnswer,
  [Callables.RequestContactChange]: IdentityCall.decodeContactChallenges,
  [Callables.ConfirmContactChange]: IdentityCall.decodeUpdateProfileAnswer,
  [Callables.UpdateProfile]: IdentityCall.decodeUpdateProfileAnswer,
  [Callables.CommitBooking]: BookingCall.decodeCommitted,
  [Callables.PreviewStaffBooking]: BookingCall.decodePreview,
  [Callables.ManageWalkInQueue]: WalkInCall.decode,
  [Callables.CancelAppointment]: BookingCall.decodeCommitted,
  [Callables.RescheduleAppointment]: BookingCall.decodeCommitted,
  [Callables.TransitionAppointment]: BookingCall.decodeTransitioned,
  [Callables.MarkArrived]: BookingCall.decodeArrived,
  [Callables.ClearArrival]: BookingCall.decodeCleared,
  [Callables.ReviewTill]: TillCall.decode,
  [Callables.ManageRetail]: RetailCall.decode,
  [Callables.ReverseReward]: ReverseRewardCall.decode,
  [Callables.RedeemReward]: RedeemRewardCall.decode,
  [Callables.CheckVisitNotice]: VisitNoticeCall.decode,
  [Callables.RecordSeatTip]: BookingCall.decodeTipRecorded,
  [Callables.PreviewStaffEdit]: BookingCall.decodePreview,
  [Callables.StaffEditAppointment]: BookingCall.decodeStaffEdited,
  [Callables.RequestWaitlist]: WaitlistCall.decodeRequested,
  [Callables.CancelWaitlist]: WaitlistCall.decodeRequested,
  [Callables.RunBackfill]: BackfillCall.decodePage,
  [Callables.ManageCompanion]: CompanionAnswer.decode,
  [Callables.ManageTiers]: TierRulesCall.decode,
  [Callables.LoadRewardWallet]: RewardWalletCall.decode,
  [Callables.PublishStreakDefinition]: StreakPublishCall.decodeAnswer,
  [Callables.StartImpersonation]: GovernanceCall.decodeStarted,
  [Callables.EndImpersonation]: GovernanceCall.decodeEnded,
  [Callables.CreateInvitation]: InvitationCall.decodeCreated,
  [Callables.RedeemInvitation]: InvitationCall.decodeRedeemed,
  [Callables.ReportClientIssues]: decodeIssuesLogged,
  [Callables.ExportClientData]: ClientPrivacyCall.decodeExported,
  [Callables.PreviewClientErasure]: ClientPrivacyCall.decodeErasurePreview,
  [Callables.EraseClient]: ClientPrivacyCall.decodeErasure,
  [Callables.SetRoles]: RolesCall.decodeChanged,
  [Callables.StaffInvite]: StaffInviteCall.decode,
  [Callables.AmendRosterBreaks]: RosterCall.decodeAmended,
  [Callables.SetRosterWeek]: RosterCall.decodeAmended,
  [Callables.StaffAnalytics]: AnalyticsCall.decodeReport,
  [Callables.RebookReminder]: RebookTrial.decode,
  [Callables.ReadRebookReport]: RebookTrial.decodeReport,
  [Callables.ManageDeposit]: DepositCall.decode,
  [Callables.ManagePrepaid]: PrepaidCall.decode,
  [Callables.VisitFeedback]: FeedbackCall.decode,
  [Callables.ReadServiceRatings]: FeedbackCall.decodeRatings,
  [Callables.TrackBookingLink]: BookingLinkCall.decodeTracked,
  [Callables.ReadBookingLinkReport]: BookingLinkCall.decodeReport,
  [Callables.ReadTillMonth]: TillMonthCall.decode,
  [Callables.SetAnalyticsGoal]: SetAnalyticsGoalCall.decodeSet,
  [Callables.AddBarber]: TeamCall.decodeSaved,
  [Callables.EditBarber]: TeamCall.decodeSaved,
  [Callables.ActivateBarber]: TeamCall.decodeActivation,
  [Callables.DeleteDraftBarber]: TeamCall.decodeSaved,
  [Callables.SetBarberPhoto]: TeamCall.decodeSaved,
  [Callables.SetBarberOfferings]: TeamCall.decodeSaved,
  [Callables.SetDayExceptions]: DayExceptionsCall.decodeSaved,
  [Callables.ListTeam]: TeamCall.decodeListed,
  [Callables.SetLocationHours]: LocationHoursCall.decode,
  [Callables.SetBookingPolicy]: BookingPolicyCall.decodeSaved,
  [Callables.SetStaffPermissions]: PermissionsCall.decodeSaved,
  [Callables.AddProgramImage]: ProgramImageCall.decodeAdded,
  [Callables.EditCatalog]: CatalogCall.decodeSaved,
  [Callables.EditServiceGallery]: ServiceGalleryCall.decodeSaved,
  [Callables.SetPhotoConsent]: PhotoConsentCall.decodeSaved,
  [Callables.ImportClients]: ClientImportCall.decode,
};
