import type {
  AnalyticsCall,
  RebookTrial,
  BookingLinkCall,
  TillMonthCall,
  AnalyticsReport,
  SetAnalyticsGoalCall,
} from '@creativo/domains/analytics/components';
import type {
  BackfillCall,
  ClientPrivacyCall,
  GovernanceCall,
} from '@creativo/domains/governance/components';
import type {
  DepositCall,
  PrepaidCall,
  BookingCall,
  RetailCall,
  TillCall,
  WalkInCall,
} from '@creativo/domains/booking/components';
import type {
  CatalogCall,
  ServiceGalleryCall,
} from '@creativo/domains/catalog/components';
import type {
  ClientImportCall,
  FeedbackCall,
  ClientIssue,
  PhotoConsentCall,
} from '@creativo/domains/customers/components';
import type {
  DayExceptionsCall,
  RosterCall,
} from '@creativo/domains/scheduling/components';
import type { IdentityCall } from '@creativo/domains/identity/components';
import type {
  InvitationCall,
  LocationHoursCall,
  BookingPolicyCall,
  PermissionsCall,
  RolesCall,
  StaffInviteCall,
  TeamCall,
} from '@creativo/domains/team/components';
import type { ProgramImageCall } from '@creativo/domains/marketing/components';
import type {
  CompanionCall,
  ReverseRewardCall,
  RedeemRewardCall,
  StreakPublishCall,
  TierRulesCall,
  RewardWalletCall,
} from '@creativo/domains/loyalty/components';
import type { WaitlistCall } from '@creativo/domains/waitlist/components';
import type { VisitNoticeCall } from '@creativo/domains/notifications/components';
import { AppCheckTokenUse } from '@creativo/domains/identity/primitives';
import type { Result } from '@creativo/domains/foundation/primitives';
import type { PipelineError } from '@creativo/domains/contracts/errors';

/**
 * The callable registry (blueprint §4.1, §4.2) — the ONE spelling of every
 * server export the web dials through `CallableClient`
 * (`scheduling.port.ts`). A values file on purpose, like
 * `entities/collections.ts`: not a `*.data.ts` (it names deployed functions,
 * not a component) and not a `*.port.ts` (ports are function types). Each
 * value is the export name in `apps/functions/src/main.ts` verbatim — the
 * name Firebase deploys and the browser SDK resolves.
 *
 * Phase 4a adds `startImpersonation`, `endImpersonation` and
 * `redeemInvitation` with their server pipelines (4A-3 (4), (5)); pass F
 * adds `reportClientIssues`, the web's first-party issue sink (OR-34);
 * audit-hardening Phase 3 adds `exportClientData`, the admin's data-subject
 * export (WS-C), and `previewClientErasure` / `eraseClient`, the admin's
 * erasure (WS-D); security hardening adds `setRoles`, the admin's roles
 * change (S-WS-E); the break pass adds `amendRosterBreaks`, the desk's one
 * door to a chair's roster, and `setRosterWeek`, the hours editor's
 * (2026-11-06); staff analytics adds `staffAnalytics`, the report a barber
 * or the admin reads (`docs/designs/staff-analytics.md`), and v2 PR 6
 * `setAnalyticsGoal`, a scope's month goal; team onboarding adds the barber
 * record's four — `addBarber`, `editBarber`, `activateBarber` and
 * `deleteDraftBarber` — `setBarberOfferings`, a barber's services and
 * prices, `setDayExceptions`, a barber's days off, blocks and one-day
 * breaks, and `listTeam`, the Team page's read
 * (`docs/designs/team-onboarding.md`, D5, D6, D8, D9, D10, O4); staff
 * permissions adds `setStaffPermissions`, the owner's save of what a staff
 * level may do (`docs/designs/staff-permissions.md`, P6); the catalogue
 * editor adds `editCatalog`, one act on the services and their categories
 * (`docs/designs/catalogue-editor.md`); refer a friend adds
 * `createInvitation`, the caller's own invitation to share
 * (`docs/design-research/referral-rewards-design.md`).
 * Triggers and schedules are never dialled, so they are not here.
 */
export const Callables = {
  RequestOtpChallenge: 'requestOtpChallenge',
  VerifyOtpChallenge: 'verifyOtpChallenge',
  CompleteRegistration: 'completeRegistration',
  RequestContactChange: 'requestContactChange',
  ConfirmContactChange: 'confirmContactChange',
  UpdateProfile: 'updateProfile',
  CommitBooking: 'commitBooking',
  PreviewStaffBooking: 'previewStaffBooking',
  ManageWalkInQueue: 'manageWalkInQueue',
  CancelAppointment: 'cancelAppointment',
  RescheduleAppointment: 'rescheduleAppointment',
  TransitionAppointment: 'transitionAppointment',
  MarkArrived: 'markArrived',
  ClearArrival: 'clearArrival',
  RecordSeatTip: 'recordSeatTip',
  ReviewTill: 'reviewTill',
  ManageRetail: 'manageRetail',
  ReverseReward: 'reverseReward',
  RedeemReward: 'redeemReward',
  CheckVisitNotice: 'checkVisitNotice',
  PreviewStaffEdit: 'previewStaffEdit',
  StaffEditAppointment: 'staffEditAppointment',
  RequestWaitlist: 'requestWaitlist',
  CancelWaitlist: 'cancelWaitlist',
  RunBackfill: 'runBackfill',
  ManageCompanion: 'manageCompanion',
  ManageTiers: 'manageTiers',
  LoadRewardWallet: 'loadRewardWallet',
  PublishStreakDefinition: 'publishStreakDefinition',
  StartImpersonation: 'startImpersonation',
  EndImpersonation: 'endImpersonation',
  CreateInvitation: 'createInvitation',
  RedeemInvitation: 'redeemInvitation',
  ReportClientIssues: 'reportClientIssues',
  ExportClientData: 'exportClientData',
  PreviewClientErasure: 'previewClientErasure',
  EraseClient: 'eraseClient',
  SetRoles: 'setRoles',
  StaffInvite: 'staffInvite',
  AmendRosterBreaks: 'amendRosterBreaks',
  SetRosterWeek: 'setRosterWeek',
  StaffAnalytics: 'staffAnalytics',
  RebookReminder: 'rebookReminder',
  ReadRebookReport: 'readRebookReport',
  ManageDeposit: 'manageDeposit',
  ManagePrepaid: 'managePrepaid',
  VisitFeedback: 'visitFeedback',
  ReadServiceRatings: 'readServiceRatings',
  TrackBookingLink: 'trackBookingLink',
  ReadBookingLinkReport: 'readBookingLinkReport',
  ReadTillMonth: 'readTillMonth',
  SetAnalyticsGoal: 'setAnalyticsGoal',
  AddBarber: 'addBarber',
  EditBarber: 'editBarber',
  ActivateBarber: 'activateBarber',
  DeleteDraftBarber: 'deleteDraftBarber',
  SetBarberPhoto: 'setBarberPhoto',
  SetBarberOfferings: 'setBarberOfferings',
  SetDayExceptions: 'setDayExceptions',
  ListTeam: 'listTeam',
  SetLocationHours: 'setLocationHours',
  SetBookingPolicy: 'setBookingPolicy',
  SetStaffPermissions: 'setStaffPermissions',
  AddProgramImage: 'addProgramImage',
  EditCatalog: 'editCatalog',
  EditServiceGallery: 'editServiceGallery',
  SetPhotoConsent: 'setPhotoConsent',
  ImportClients: 'importClients',
} as const;
export type CallableName = (typeof Callables)[keyof typeof Callables];

/**
 * THE WIRE, BY NAME (Phase 4a 4A-4) — what each callable takes and answers:
 * the flat call components of `@creativo/domains/<owner>/components`. The web's
 * `callableClient` is typed through it; the server's decoders type against
 * it, and its wiring proves each pipeline's answer IS the wire answer (or a
 * named projection onto it). Total over {@link CallableName}.
 */
export type CallableWire = {
  readonly [Callables.RequestOtpChallenge]: {
    readonly input: IdentityCall;
    readonly answer: IdentityCall.RequestOtpAnswer;
  };
  readonly [Callables.VerifyOtpChallenge]: {
    readonly input: IdentityCall.VerifyOtp;
    readonly answer: IdentityCall.VerifyOtpAnswer;
  };
  readonly [Callables.CompleteRegistration]: {
    readonly input: IdentityCall.CompleteRegistration;
    readonly answer: IdentityCall.CompleteRegistrationAnswer;
  };
  readonly [Callables.RequestContactChange]: {
    readonly input: IdentityCall.RequestContactChange;
    readonly answer: IdentityCall.ContactChallenges;
  };
  readonly [Callables.ConfirmContactChange]: {
    readonly input: IdentityCall.ConfirmContactChange;
    readonly answer: IdentityCall.UpdateProfileAnswer;
  };
  readonly [Callables.UpdateProfile]: {
    readonly input: IdentityCall.UpdateProfile;
    readonly answer: IdentityCall.UpdateProfileAnswer;
  };
  readonly [Callables.CommitBooking]: {
    readonly input: BookingCall;
    readonly answer: BookingCall.Committed;
  };
  readonly [Callables.ManageWalkInQueue]: {
    readonly input: WalkInCall;
    readonly answer: WalkInCall.Answer;
  };
  readonly [Callables.PreviewStaffBooking]: {
    readonly input: BookingCall;
    readonly answer: BookingCall.Preview;
  };
  readonly [Callables.CancelAppointment]: {
    readonly input: BookingCall.Cancel;
    readonly answer: BookingCall.Committed;
  };
  readonly [Callables.RescheduleAppointment]: {
    readonly input: BookingCall.Reschedule;
    readonly answer: BookingCall.Committed;
  };
  readonly [Callables.TransitionAppointment]: {
    readonly input: BookingCall.Transition;
    readonly answer: BookingCall.Transitioned;
  };
  readonly [Callables.MarkArrived]: {
    readonly input: BookingCall.Arrival;
    readonly answer: BookingCall.Arrived;
  };
  readonly [Callables.ClearArrival]: {
    readonly input: BookingCall.Arrival;
    readonly answer: BookingCall.Cleared;
  };
  readonly [Callables.ReverseReward]: {
    readonly input: ReverseRewardCall;
    readonly answer: ReverseRewardCall.Answer;
  };
  readonly [Callables.RedeemReward]: {
    readonly input: RedeemRewardCall;
    readonly answer: RedeemRewardCall.Answer;
  };
  readonly [Callables.ManageRetail]: {
    readonly input: RetailCall;
    readonly answer: RetailCall.Answer;
  };
  readonly [Callables.ReviewTill]: {
    readonly input: TillCall;
    readonly answer: TillCall.Answer;
  };
  readonly [Callables.CheckVisitNotice]: {
    readonly input: VisitNoticeCall;
    readonly answer: VisitNoticeCall.Answer;
  };
  readonly [Callables.RecordSeatTip]: {
    readonly input: BookingCall.Tip;
    readonly answer: BookingCall.TipRecorded;
  };
  readonly [Callables.PreviewStaffEdit]: {
    readonly input: BookingCall.StaffEdit;
    readonly answer: BookingCall.Preview;
  };
  readonly [Callables.StaffEditAppointment]: {
    readonly input: BookingCall.StaffEdit;
    readonly answer: BookingCall.StaffEdited;
  };
  readonly [Callables.RequestWaitlist]: {
    readonly input: WaitlistCall;
    readonly answer: WaitlistCall.Requested;
  };
  readonly [Callables.CancelWaitlist]: {
    readonly input: WaitlistCall.Cancel;
    readonly answer: WaitlistCall.Requested;
  };
  readonly [Callables.RunBackfill]: {
    readonly input: BackfillCall;
    readonly answer: BackfillCall.Page;
  };
  readonly [Callables.ManageCompanion]: {
    readonly input: CompanionCall;
    readonly answer: CompanionCall.Answer;
  };
  readonly [Callables.ManageTiers]: {
    readonly input: TierRulesCall;
    readonly answer: TierRulesCall.Answer;
  };
  readonly [Callables.LoadRewardWallet]: {
    readonly input: RewardWalletCall;
    readonly answer: RewardWalletCall.Answer;
  };
  readonly [Callables.PublishStreakDefinition]: {
    readonly input: StreakPublishCall | StreakPublishCall.Withdraw;
    readonly answer: StreakPublishCall.Answer;
  };
  readonly [Callables.StartImpersonation]: {
    readonly input: GovernanceCall;
    readonly answer: GovernanceCall.Started;
  };
  readonly [Callables.EndImpersonation]: {
    readonly input: GovernanceCall.End;
    readonly answer: GovernanceCall.Ended;
  };
  /** The caller's invitation to share: nothing is asked beyond who calls. */
  readonly [Callables.CreateInvitation]: {
    readonly input: Record<string, never>;
    readonly answer: InvitationCall.Created;
  };
  readonly [Callables.RedeemInvitation]: {
    readonly input: InvitationCall;
    readonly answer: InvitationCall.Redeemed;
  };
  /**
   * A batch of client issues — the array `ClientIssueSystem.admitBatch`
   * holds a payload to (at most 10 issues and 4 KB, refused whole) — and
   * how many log lines the sink wrote, one per issue (OR-34).
   */
  readonly [Callables.ReportClientIssues]: {
    readonly input: readonly ClientIssue[];
    readonly answer: { readonly loggedCount: number };
  };
  /**
   * An admin's data-subject export (audit-hardening Phase 3 WS-C): the
   * record and the act's own id in; the person's ONE bundle out, as the
   * server's canonical JSON text beside its counts (P3-RU-16) — the web
   * decodes no entity of it and saves the text verbatim.
   */
  readonly [Callables.ExportClientData]: {
    readonly input: ClientPrivacyCall;
    readonly answer: ClientPrivacyCall.Exported;
  };
  /**
   * An admin's erasure preview (audit-hardening Phase 3 WS-D, P3-L-17) —
   * read-only: the record and the act's own id in; the record's erasure tag,
   * the census and the sibling walk-in records out.
   */
  readonly [Callables.PreviewClientErasure]: {
    readonly input: ClientPrivacyCall;
    readonly answer: ClientPrivacyCall.ErasurePreview;
  };
  /**
   * One resumable call of an admin's erasure — the SAME `ClientPrivacyCall`
   * (one act, one operation id) until the answer says it is done.
   */
  readonly [Callables.EraseClient]: {
    readonly input: ClientPrivacyCall;
    readonly answer: ClientPrivacyCall.Erasure;
  };
  /**
   * An admin's roles change (security hardening S-WS-E): the account and
   * the whole new set in — the act's transport operation id rides the
   * payload ({@link OPERATION_ID_FIELD}), the impersonation calls' shape;
   * the stored set and whether anything was written out.
   */
  readonly [Callables.StaffInvite]: {
    readonly input: StaffInviteCall;
    readonly answer: StaffInviteCall.Answer;
  };
  readonly [Callables.SetRoles]: {
    readonly input: RolesCall;
    readonly answer: RolesCall.Changed;
  };
  /**
   * A chair's standing breaks changed from a day on — one roster write;
   * the act's operation id rides the payload ({@link OPERATION_ID_FIELD}).
   */
  readonly [Callables.AmendRosterBreaks]: {
    readonly input: RosterCall;
    readonly answer: RosterCall.Amended;
  };
  /** A chair's whole week from a day on — the hours editor's one roster write. */
  readonly [Callables.SetRosterWeek]: {
    readonly input: RosterCall.Week;
    readonly answer: RosterCall.Amended;
  };
  /**
   * A staff analytics report — read-only: the scope and the period in, the
   * report out (every figure decided, the rows of a single-barber scope).
   */
  readonly [Callables.RebookReminder]: {
    readonly input: RebookTrial.Request;
    readonly answer: RebookTrial.State;
  };
  readonly [Callables.ReadRebookReport]: {
    readonly input: Record<string, never>;
    readonly answer: RebookTrial.Report;
  };
  readonly [Callables.ManageDeposit]: {
    readonly input: DepositCall;
    readonly answer: DepositCall.Answer;
  };
  readonly [Callables.ManagePrepaid]: {
    readonly input: PrepaidCall;
    readonly answer: PrepaidCall.Answer;
  };
  readonly [Callables.VisitFeedback]: {
    readonly input: FeedbackCall;
    readonly answer: FeedbackCall.Panel;
  };
  readonly [Callables.ReadServiceRatings]: {
    readonly input: FeedbackCall.Scope;
    readonly answer: FeedbackCall.Ratings;
  };
  readonly [Callables.TrackBookingLink]: {
    readonly input: BookingLinkCall;
    readonly answer: BookingLinkCall.Tracked;
  };
  readonly [Callables.ReadBookingLinkReport]: {
    readonly input: BookingLinkCall.Period;
    readonly answer: BookingLinkCall.Report;
  };
  readonly [Callables.ReadTillMonth]: {
    readonly input: TillMonthCall;
    readonly answer: TillMonthCall.Report;
  };
  readonly [Callables.StaffAnalytics]: {
    readonly input: AnalyticsCall;
    readonly answer: AnalyticsReport;
  };
  /**
   * A scope's takings goal for a month (staff analytics v2 PR 6): the scope,
   * month and range in — the act's operation id rides the payload
   * ({@link OPERATION_ID_FIELD}); the stored key and the set's stamp out.
   */
  readonly [Callables.SetAnalyticsGoal]: {
    readonly input: SetAnalyticsGoalCall;
    readonly answer: SetAnalyticsGoalCall.Set;
  };
  /**
   * «Добави» — a new barber record as a `DRAFT` (team onboarding D5). The
   * act's operation id is REQUIRED and IS the new record's id, so a
   * retried call answers the record its first run wrote.
   */
  readonly [Callables.AddBarber]: {
    readonly input: TeamCall;
    readonly answer: TeamCall.Saved;
  };
  /** One part of a barber record replaced whole — `barberEdit` says which. */
  readonly [Callables.EditBarber]: {
    readonly input: TeamCall.Edit;
    readonly answer: TeamCall.Saved;
  };
  /**
   * The idempotent go-live step (team onboarding D9): a `DRAFT` with every
   * needed item done goes live; the answer says what the step came to.
   */
  readonly [Callables.ActivateBarber]: {
    readonly input: TeamCall.Named;
    readonly answer: TeamCall.Activation;
  };
  /**
   * A barber's ONE photo replaced from an upload the caller staged — and
   * the linked account's avatar with it, so the two never differ.
   */
  readonly [Callables.SetBarberPhoto]: {
    readonly input: TeamCall.Photo;
    readonly answer: TeamCall.Saved;
  };
  /** «Изтрий» — a record that never went live, removed with what names it. */
  readonly [Callables.DeleteDraftBarber]: {
    readonly input: TeamCall.Named;
    readonly answer: TeamCall.Saved;
  };
  /**
   * A barber's services and prices, as one act: the editor's complete list,
   * or a colleague's terms copied (team onboarding D5, D6).
   */
  readonly [Callables.SetBarberOfferings]: {
    readonly input: TeamCall.Offerings;
    readonly answer: TeamCall.Saved;
  };
  /**
   * A barber's days off, blocks and one-day breaks, changed as one act —
   * the staff schedule's four pens (`dayExceptionsEdit`). The one door to
   * `scheduleExceptions`, which has no client writer (team onboarding O4).
   */
  readonly [Callables.SetDayExceptions]: {
    readonly input: DayExceptionsCall;
    readonly answer: DayExceptionsCall.Saved;
  };
  /**
   * The Team page's one read (team onboarding D8) — read-only: nothing in,
   * every barber record and every staff account out as the page's rows.
   */
  readonly [Callables.ListTeam]: {
    readonly input: TeamCall.ListRequest;
    readonly answer: TeamCall.Listed;
  };
  /**
   * The owner's save of what a staff level may do (staff permissions P6):
   * the cells changed in — the act's operation id rides the payload
   * ({@link OPERATION_ID_FIELD}), REQUIRED; the cells that really changed
   * out, each with its scope before and after.
   */
  readonly [Callables.SetLocationHours]: {
    readonly input: LocationHoursCall;
    readonly answer: LocationHoursCall.Answer;
  };
  readonly [Callables.SetBookingPolicy]: {
    readonly input: BookingPolicyCall;
    readonly answer: BookingPolicyCall.Saved;
  };
  readonly [Callables.SetStaffPermissions]: {
    readonly input: PermissionsCall;
    readonly answer: PermissionsCall.Saved;
  };
  /** A picture for a description, taken from an upload the caller staged. */
  readonly [Callables.AddProgramImage]: {
    readonly input: ProgramImageCall.Add;
    readonly answer: ProgramImageCall.Added;
  };
  /** One act on the catalogue — the services and their categories. */
  readonly [Callables.EditCatalog]: {
    readonly input: CatalogCall.Edit;
    readonly answer: CatalogCall.Saved;
  };
  /** One act on a service's gallery — a photo added, removed, or the order. */
  readonly [Callables.EditServiceGallery]: {
    readonly input: ServiceGalleryCall.Edit;
    readonly answer: ServiceGalleryCall.Saved;
  };
  readonly [Callables.ImportClients]: {
    readonly input: ClientImportCall;
    readonly answer: ClientImportCall.Report;
  };
  /** A client's photo consent recorded on their record. */
  readonly [Callables.SetPhotoConsent]: {
    readonly input: PhotoConsentCall.Set;
    readonly answer: PhotoConsentCall.Saved;
  };
};

/**
 * The payload field a callable's operation id rides in (WS-4.1): the staff
 * edit's spelling (`operationId`) for every act, the two booking calls'
 * `attemptId` (the id is the new appointment's / the move's ledger name)
 * and the streak publish's `requestId`.
 */
export type OperationIdField = 'operationId' | 'attemptId' | 'requestId';

/**
 * Where each callable's operation id rides on the wire (WS-4.1) — the ONE
 * table the web's callable client looks it up in (it adds a transport
 * `operationId` where the input names none); the functions decoders read
 * the same field (`operationIdOf`). `null`: the client issue sink
 * carries none (OR-34 — privacy by shape, no line of ours). Total over
 * {@link CallableName} by its mapped type.
 */
export const OPERATION_ID_FIELD: {
  readonly [N in CallableName]: OperationIdField | null;
} = {
  [Callables.RequestOtpChallenge]: 'operationId',
  [Callables.VerifyOtpChallenge]: 'operationId',
  [Callables.CompleteRegistration]: 'operationId',
  [Callables.RequestContactChange]: 'operationId',
  [Callables.ConfirmContactChange]: 'operationId',
  [Callables.UpdateProfile]: 'operationId',
  [Callables.CommitBooking]: 'attemptId',
  [Callables.PreviewStaffBooking]: 'attemptId',
  [Callables.ManageWalkInQueue]: 'operationId',
  [Callables.CancelAppointment]: 'operationId',
  [Callables.RescheduleAppointment]: 'attemptId',
  [Callables.TransitionAppointment]: 'operationId',
  [Callables.MarkArrived]: 'operationId',
  [Callables.ClearArrival]: 'operationId',
  [Callables.ReviewTill]: 'operationId',
  [Callables.ManageRetail]: 'operationId',
  [Callables.ReverseReward]: 'operationId',
  [Callables.RedeemReward]: 'operationId',
  [Callables.CheckVisitNotice]: 'operationId',
  [Callables.RecordSeatTip]: 'operationId',
  [Callables.PreviewStaffEdit]: 'operationId',
  [Callables.StaffEditAppointment]: 'operationId',
  [Callables.RequestWaitlist]: 'operationId',
  [Callables.CancelWaitlist]: 'operationId',
  [Callables.RunBackfill]: 'operationId',
  [Callables.ManageCompanion]: 'operationId',
  [Callables.ManageTiers]: 'operationId',
  [Callables.LoadRewardWallet]: 'operationId',
  [Callables.PublishStreakDefinition]: 'requestId',
  [Callables.StartImpersonation]: 'operationId',
  [Callables.EndImpersonation]: 'operationId',
  [Callables.CreateInvitation]: 'operationId',
  [Callables.RedeemInvitation]: 'operationId',
  [Callables.ReportClientIssues]: null,
  [Callables.ExportClientData]: 'operationId',
  [Callables.PreviewClientErasure]: 'operationId',
  [Callables.EraseClient]: 'operationId',
  [Callables.SetRoles]: 'operationId',
  [Callables.StaffInvite]: 'operationId',
  [Callables.AmendRosterBreaks]: 'operationId',
  [Callables.SetRosterWeek]: 'operationId',
  // A read, like the erasure preview: it changes nothing, so the id is the
  // transport's only — the web's client adds one and the outcome line
  // correlates by it; the decoder never requires it.
  [Callables.StaffAnalytics]: 'operationId',
  [Callables.RebookReminder]: 'operationId',
  [Callables.ReadRebookReport]: 'operationId',
  [Callables.ManageDeposit]: 'operationId',
  [Callables.ManagePrepaid]: 'operationId',
  [Callables.VisitFeedback]: 'operationId',
  [Callables.ReadServiceRatings]: 'operationId',
  [Callables.TrackBookingLink]: 'operationId',
  [Callables.ReadBookingLinkReport]: 'operationId',
  [Callables.ReadTillMonth]: 'operationId',
  [Callables.SetAnalyticsGoal]: 'operationId',
  // The team acts name themselves: the input carries the id, REQUIRED.
  [Callables.AddBarber]: 'operationId',
  [Callables.EditBarber]: 'operationId',
  [Callables.ActivateBarber]: 'operationId',
  [Callables.DeleteDraftBarber]: 'operationId',
  [Callables.SetBarberPhoto]: 'operationId',
  [Callables.SetBarberOfferings]: 'operationId',
  [Callables.SetDayExceptions]: 'operationId',
  // A read, like the analytics report: the id is the transport's only.
  [Callables.ListTeam]: 'operationId',
  // The save names itself: the id stamps the document and keys its row.
  [Callables.SetLocationHours]: 'operationId',
  [Callables.SetBookingPolicy]: 'operationId',
  [Callables.SetStaffPermissions]: 'operationId',
  // The upload names itself: the picture's id is made from it.
  [Callables.AddProgramImage]: 'operationId',
  // The act names itself: an added document's id is the act's.
  [Callables.EditCatalog]: 'operationId',
  // As the catalogue's: an added photo's id is the act's.
  [Callables.EditServiceGallery]: 'operationId',
  // The act stamps the record and keys its audit row.
  [Callables.SetPhotoConsent]: 'operationId',
  [Callables.ImportClients]: 'operationId',
};

/**
 * Which App Check token each callable takes (security hardening S-WS-A,
 * S-RU-21, S-L-3) — the ONE table both sides read, so they cannot drift:
 * the web's callable client asks `limitedUseAppCheckTokens` for a
 * `LIMITED_USE` callable, and the functions consume its token
 * (`consumeAppCheckToken`, replay protection) while the switch is MONITOR
 * or ENFORCE; the edge refuses a replay of it under ENFORCE. The
 * destructive and sensitive acts take limited-use tokens — the erasure,
 * its preview, the data-subject export, an impersonation start, a roles
 * change and a permissions save; every other callable a standard one. Total over
 * {@link CallableName} by its mapped type.
 */
export const CALLABLE_APP_CHECK_TOKEN: {
  readonly [N in CallableName]: AppCheckTokenUse;
} = {
  [Callables.RequestOtpChallenge]: AppCheckTokenUse.Standard,
  [Callables.VerifyOtpChallenge]: AppCheckTokenUse.Standard,
  [Callables.CompleteRegistration]: AppCheckTokenUse.Standard,
  [Callables.RequestContactChange]: AppCheckTokenUse.Standard,
  [Callables.ConfirmContactChange]: AppCheckTokenUse.Standard,
  [Callables.UpdateProfile]: AppCheckTokenUse.Standard,
  [Callables.CommitBooking]: AppCheckTokenUse.Standard,
  [Callables.PreviewStaffBooking]: AppCheckTokenUse.Standard,
  [Callables.ManageWalkInQueue]: AppCheckTokenUse.Standard,
  [Callables.CancelAppointment]: AppCheckTokenUse.Standard,
  [Callables.RescheduleAppointment]: AppCheckTokenUse.Standard,
  [Callables.TransitionAppointment]: AppCheckTokenUse.Standard,
  [Callables.MarkArrived]: AppCheckTokenUse.Standard,
  [Callables.ClearArrival]: AppCheckTokenUse.Standard,
  [Callables.ReviewTill]: AppCheckTokenUse.Standard,
  [Callables.ManageRetail]: AppCheckTokenUse.Standard,
  [Callables.ReverseReward]: AppCheckTokenUse.Standard,
  [Callables.RedeemReward]: AppCheckTokenUse.Standard,
  [Callables.CheckVisitNotice]: AppCheckTokenUse.Standard,
  [Callables.RecordSeatTip]: AppCheckTokenUse.Standard,
  [Callables.PreviewStaffEdit]: AppCheckTokenUse.Standard,
  [Callables.StaffEditAppointment]: AppCheckTokenUse.Standard,
  [Callables.RequestWaitlist]: AppCheckTokenUse.Standard,
  [Callables.CancelWaitlist]: AppCheckTokenUse.Standard,
  [Callables.RunBackfill]: AppCheckTokenUse.Standard,
  [Callables.ManageCompanion]: AppCheckTokenUse.Standard,
  [Callables.ManageTiers]: AppCheckTokenUse.Standard,
  [Callables.LoadRewardWallet]: AppCheckTokenUse.Standard,
  [Callables.PublishStreakDefinition]: AppCheckTokenUse.Standard,
  [Callables.StartImpersonation]: AppCheckTokenUse.LimitedUse,
  [Callables.EndImpersonation]: AppCheckTokenUse.Standard,
  [Callables.CreateInvitation]: AppCheckTokenUse.Standard,
  [Callables.RedeemInvitation]: AppCheckTokenUse.Standard,
  [Callables.ReportClientIssues]: AppCheckTokenUse.Standard,
  [Callables.ExportClientData]: AppCheckTokenUse.LimitedUse,
  [Callables.PreviewClientErasure]: AppCheckTokenUse.LimitedUse,
  [Callables.EraseClient]: AppCheckTokenUse.LimitedUse,
  [Callables.SetRoles]: AppCheckTokenUse.LimitedUse,
  [Callables.StaffInvite]: AppCheckTokenUse.LimitedUse,
  [Callables.AmendRosterBreaks]: AppCheckTokenUse.Standard,
  [Callables.SetRosterWeek]: AppCheckTokenUse.Standard,
  [Callables.StaffAnalytics]: AppCheckTokenUse.Standard,
  [Callables.RebookReminder]: AppCheckTokenUse.Standard,
  [Callables.ReadRebookReport]: AppCheckTokenUse.Standard,
  [Callables.ManageDeposit]: AppCheckTokenUse.Standard,
  [Callables.ManagePrepaid]: AppCheckTokenUse.Standard,
  [Callables.VisitFeedback]: AppCheckTokenUse.Standard,
  [Callables.ReadServiceRatings]: AppCheckTokenUse.Standard,
  [Callables.TrackBookingLink]: AppCheckTokenUse.Standard,
  [Callables.ReadBookingLinkReport]: AppCheckTokenUse.Standard,
  [Callables.ReadTillMonth]: AppCheckTokenUse.Standard,
  [Callables.SetAnalyticsGoal]: AppCheckTokenUse.Standard,
  [Callables.AddBarber]: AppCheckTokenUse.Standard,
  [Callables.EditBarber]: AppCheckTokenUse.Standard,
  [Callables.ActivateBarber]: AppCheckTokenUse.Standard,
  [Callables.DeleteDraftBarber]: AppCheckTokenUse.Standard,
  [Callables.SetBarberPhoto]: AppCheckTokenUse.Standard,
  [Callables.SetBarberOfferings]: AppCheckTokenUse.Standard,
  [Callables.SetDayExceptions]: AppCheckTokenUse.Standard,
  [Callables.ListTeam]: AppCheckTokenUse.Standard,
  [Callables.SetLocationHours]: AppCheckTokenUse.LimitedUse,
  [Callables.SetBookingPolicy]: AppCheckTokenUse.LimitedUse,
  [Callables.SetStaffPermissions]: AppCheckTokenUse.LimitedUse,
  [Callables.AddProgramImage]: AppCheckTokenUse.Standard,
  [Callables.EditCatalog]: AppCheckTokenUse.Standard,
  [Callables.EditServiceGallery]: AppCheckTokenUse.Standard,
  [Callables.SetPhotoConsent]: AppCheckTokenUse.Standard,
  [Callables.ImportClients]: AppCheckTokenUse.LimitedUse,
};

/** One callable's answer decoder — the only way its answer becomes branded data. */
export type AnswerDecoder<N extends CallableName> = (
  raw: unknown,
) => Result<CallableWire[N]['answer'], PipelineError>;
