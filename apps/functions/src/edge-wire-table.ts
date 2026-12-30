import {
  type FunctionsErrorCode,
  HttpsError,
} from 'firebase-functions/v2/https';
import {
  PrimitiveErrorCode,
  StoredFields,
} from '@creativo/domains/foundation/primitives';
import {
  AccessErrorCode,
  AccountsErrorCode,
  AppCheckErrorCode,
  CompleteRegistrationRefusalCode,
  IdentityErrorCode,
} from '@creativo/domains/identity/errors';
import { AnalyticsErrorCode } from '@creativo/domains/analytics/errors';
import {
  BookingErrorCode,
  BookingFlowErrorCode,
  CancellationRefusalCode,
  MoveErrorCode,
  SearchQueryErrorCode,
  StaffEditErrorCode,
} from '@creativo/domains/booking/errors';
import {
  CancelWaitlistRefusalCode,
  WaitlistErrorCode,
} from '@creativo/domains/waitlist/errors';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import { ClientIssueErrorCode } from '@creativo/domains/customers/errors';
import {
  EngagementErrorCode,
  PointsErrorCode,
  StreakPublishErrorCode,
} from '@creativo/domains/loyalty/errors';
import {
  GovernanceErrorCode,
  PrivacyErrorCode,
  RunBackfillRefusalCode,
} from '@creativo/domains/governance/errors';
import {
  HttpsStatus,
  MediaErrorCode,
  PipelineErrorCode,
  RepositoryErrorCode,
  WIRE_PARAM_ALLOWLIST,
} from '@creativo/domains/contracts/errors';
import {
  MoneyErrorCode,
  PhoneErrorCode,
  TimeErrorCode,
} from '@creativo/domains/foundation/errors';
import { NoticeErrorCode } from '@creativo/domains/notifications/errors';
import { SchedulingErrorCode } from '@creativo/domains/scheduling/errors';
import { TeamErrorCode } from '@creativo/domains/team/errors';

// ── The vocabulary ─────────────────────────────────────────────────────────

/**
 * Every dictionary the table covers, by name — the spec proves each of
 * their codes maps, and that no domains error dictionary is missing here.
 */
export const EDGE_DICTIONARIES = {
  AccessErrorCode,
  AccountsErrorCode,
  AnalyticsErrorCode,
  AppCheckErrorCode,
  PrimitiveErrorCode,
  BookingErrorCode,
  BookingFlowErrorCode,
  CancellationRefusalCode,
  CancelWaitlistRefusalCode,
  CatalogErrorCode,
  ClientIssueErrorCode,
  CompleteRegistrationRefusalCode,
  EngagementErrorCode,
  GovernanceErrorCode,
  IdentityErrorCode,
  MediaErrorCode,
  MoneyErrorCode,
  MoveErrorCode,
  NoticeErrorCode,
  PhoneErrorCode,
  PipelineErrorCode,
  PointsErrorCode,
  PrivacyErrorCode,
  RepositoryErrorCode,
  RunBackfillRefusalCode,
  SchedulingErrorCode,
  SearchQueryErrorCode,
  StaffEditErrorCode,
  StreakPublishErrorCode,
  TeamErrorCode,
  TimeErrorCode,
  WaitlistErrorCode,
} as const;

/** Every code the edge can put on the wire. */
export type EdgeCode =
  | AccessErrorCode
  | AccountsErrorCode
  | AnalyticsErrorCode
  | AppCheckErrorCode
  | PrimitiveErrorCode
  | BookingErrorCode
  | BookingFlowErrorCode
  | CancellationRefusalCode
  | CancelWaitlistRefusalCode
  | CatalogErrorCode
  | ClientIssueErrorCode
  | CompleteRegistrationRefusalCode
  | EngagementErrorCode
  | GovernanceErrorCode
  | IdentityErrorCode
  | MediaErrorCode
  | MoneyErrorCode
  | MoveErrorCode
  | NoticeErrorCode
  | PhoneErrorCode
  | PipelineErrorCode
  | PointsErrorCode
  | PrivacyErrorCode
  | RepositoryErrorCode
  | RunBackfillRefusalCode
  | SchedulingErrorCode
  | SearchQueryErrorCode
  | StaffEditErrorCode
  | StreakPublishErrorCode
  | TeamErrorCode
  | TimeErrorCode
  | WaitlistErrorCode;

/**
 * A refusal as a pipeline returns it: a domain error struct — its code
 * named `errorCode` (Law 7.5) and its own flat fields; an aggregate carries
 * its nested refusals as `errors`.
 */
export type EdgeError = { readonly errorCode: EdgeCode } & {
  readonly [field: string]: unknown;
};

// ── The wire rules ─────────────────────────────────────────────────────────

/** Which `details` a refusal leaves with. */
export const WireShape = {
  /** The projected struct: `{ errorCode, …its listed fields }`. */
  Fields: 'FIELDS',
  /** `{ errors: [<projected struct>, …] }` — an aggregate, no top-level code. */
  Errors: 'ERRORS',
  /** `{ errorCode, errors: [<projected struct>, …] }` — a wrapper code and its cause. */
  CodeAndErrors: 'CODE_AND_ERRORS',
  /** Never thrown: the callable RETURNS it in its answer (the streak publish's refusals). */
  Answered: 'ANSWERED',
} as const;
export type WireShape = (typeof WireShape)[keyof typeof WireShape];

/** The two fields a row may name beside its code's allowlist. */
export const NamedField = {
  /** The payload field an invalid request names. */
  Field: 'field',
  /** The reason one level down a refusal names (a carried seat's). */
  Refusal: 'refusal',
} as const;
export type NamedField = (typeof NamedField)[keyof typeof NamedField];

export type ThrownWireRule = {
  readonly wireShape: Exclude<WireShape, typeof WireShape.Answered>;
  readonly httpsStatus: HttpsStatus;
  /**
   * The struct fields that leave beside `errorCode`, by the struct's own
   * names: the row's named fields, then the code's allowlist. Nothing else
   * ever leaves.
   */
  readonly wireFields: readonly string[];
};
export type AnsweredWireRule = {
  readonly wireShape: typeof WireShape.Answered;
};

/** A code's whole rule: how it leaves. */
export type WireRule = ThrownWireRule | AnsweredWireRule;

/** A row before its code's allowlist is joined on ({@link EDGE_WIRE}). */
type RuleBody =
  | {
      readonly wireShape: Exclude<WireShape, typeof WireShape.Answered>;
      readonly httpsStatus: HttpsStatus;
      readonly named: readonly NamedField[];
    }
  | AnsweredWireRule;

type WireTable<C extends string> = { readonly [K in C]: RuleBody };

/**
 * The statuses the edge answers with — `@creativo/domains/<owner>/errors`' {@link HttpsStatus},
 * the one dictionary of the callable protocol's status strings; the
 * `satisfies` keeps the compile-time link to the server SDK's own
 * `FunctionsErrorCode` (every status is one `HttpsError` takes).
 */
const S = HttpsStatus satisfies Readonly<Record<string, FunctionsErrorCode>>;

/** The projected struct: its code and its allowlisted context. */
const fields = (httpsStatus: HttpsStatus): RuleBody => ({
  wireShape: WireShape.Fields,
  httpsStatus,
  named: [],
});
/** …and the payload `field` it names. */
const withField = (httpsStatus: HttpsStatus): RuleBody => ({
  wireShape: WireShape.Fields,
  httpsStatus,
  named: [NamedField.Field],
});
/** …and the `refusal` one level down. */
const withRefusal = (httpsStatus: HttpsStatus): RuleBody => ({
  wireShape: WireShape.Fields,
  httpsStatus,
  named: [NamedField.Refusal],
});
const aggregate = (httpsStatus: HttpsStatus): RuleBody => ({
  wireShape: WireShape.Errors,
  httpsStatus,
  named: [],
});
const wrapped = (httpsStatus: HttpsStatus): RuleBody => ({
  wireShape: WireShape.CodeAndErrors,
  httpsStatus,
  named: [],
});
const ANSWERED: AnsweredWireRule = { wireShape: WireShape.Answered };

/**
 * A dictionary whose codes share one rule, but for the listed exceptions —
 * the validation-heavy dictionaries, where every code is a refusal of what
 * was sent unless it says otherwise.
 */
function uniform<C extends string>(
  dictionary: { readonly [name: string]: C },
  rule: RuleBody,
  exceptions: Partial<Record<C, RuleBody>>,
): WireTable<C> {
  const overrides = new Map<string, RuleBody>(Object.entries(exceptions));
  const table = new Map<string, RuleBody>();
  for (const code of Object.values(dictionary)) {
    table.set(code, overrides.get(code) ?? rule);
  }
  return Object.fromEntries(table) as WireTable<C>;
}

// Statuses for codes no callable returns yet follow the legacy precedents: a
// refusal of what was sent is `invalid-argument`, a state that forbids it
// `failed-precondition`, a stored or configured value the server cannot
// stand by `internal`, a lost race `aborted`.

const BOOKING_WIRE: WireTable<BookingErrorCode> = {
  [BookingErrorCode.Unauthenticated]: fields(S.Unauthenticated),
  // `detail` (a person key, a location) and `reason` stay OFF the wire:
  // only `field` names what was refused.
  [BookingErrorCode.InvalidInput]: withField(S.InvalidArgument),
  [BookingErrorCode.UnknownService]: fields(S.NotFound),
  [BookingErrorCode.ServiceNotAtLocation]: fields(S.FailedPrecondition),
  [BookingErrorCode.ConflictingServices]: fields(S.FailedPrecondition),
  [BookingErrorCode.BarberNotRostered]: fields(S.FailedPrecondition),
  [BookingErrorCode.BarberNotBookable]: fields(S.FailedPrecondition),
  // `aborted`: the honest status of a lost race, retryable as no other is.
  [BookingErrorCode.SlotUnavailable]: fields(S.Aborted),
  [BookingErrorCode.TooSoon]: fields(S.FailedPrecondition),
  [BookingErrorCode.BeyondHorizon]: fields(S.FailedPrecondition),
  [BookingErrorCode.PartyTooLarge]: fields(S.FailedPrecondition),
  // The violations stay on the server, as today.
  [BookingErrorCode.InvariantViolated]: fields(S.InvalidArgument),
  // The booking callables' own refusals (Phase 4a 4A-4) — the successors of
  // the legacy dotted codes, each on its legacy row's status. Their `field`
  // and `appointmentId` stay on the server, as the legacy `{ code }` did.
  [BookingErrorCode.CommitForbidden]: fields(S.PermissionDenied),
  [BookingErrorCode.CommitStoreFailed]: fields(S.Internal),
  [BookingErrorCode.TransitionUnauthenticated]: fields(S.Unauthenticated),
  [BookingErrorCode.TransitionForbidden]: fields(S.PermissionDenied),
  [BookingErrorCode.TransitionInvalidInput]: fields(S.InvalidArgument),
  [BookingErrorCode.TransitionNotFound]: fields(S.NotFound),
  [BookingErrorCode.TransitionNotAllowed]: fields(S.FailedPrecondition),
  [BookingErrorCode.TransitionReopenWindowClosed]: fields(S.FailedPrecondition),
  [BookingErrorCode.TransitionSlotTaken]: fields(S.FailedPrecondition),
  [BookingErrorCode.ArrivedUnauthenticated]: fields(S.Unauthenticated),
  [BookingErrorCode.ArrivedForbidden]: fields(S.PermissionDenied),
  [BookingErrorCode.ArrivedInvalidInput]: fields(S.InvalidArgument),
  [BookingErrorCode.ArrivedNotFound]: fields(S.NotFound),
  [BookingErrorCode.ArrivedNotAllowed]: fields(S.FailedPrecondition),
  [BookingErrorCode.TipUnauthenticated]: fields(S.Unauthenticated),
  [BookingErrorCode.TipForbidden]: fields(S.PermissionDenied),
  [BookingErrorCode.TipInvalidInput]: fields(S.InvalidArgument),
  [BookingErrorCode.TipNotFound]: fields(S.NotFound),
  // The booking surfaces' own words (Phase 4b, 4B-5): no pipeline raises
  // them; inert rows — the answer the edge gives a code it does not know.
  [BookingErrorCode.CallFailed]: fields(S.Internal),
  [BookingErrorCode.TransitionSeatResolved]: fields(S.Internal),
  // A seated or created record under erasure (audit-hardening Phase 3,
  // P3-RU-20): a state that forbids the booking — the code alone, no id
  // (the desk knows whom it typed).
  [BookingErrorCode.ClientErased]: fields(S.FailedPrecondition),
};

const MOVE_WIRE: WireTable<MoveErrorCode> = {
  // NOT `aborted`: only the shop can re-seat somebody else on the visit.
  [MoveErrorCode.CarriedSeatUnplaceable]: withRefusal(S.FailedPrecondition),
  // The client booking flow's own move refusals (pass D, X-4: the folded
  // `MoveRefusal`, `rescheduleFrom`'s answer in the browser): no callable
  // raises them — inert rows, each a state that forbids the move, as the
  // booking flow's own refusals are (`BOOKING_FLOW_WIRE`).
  [MoveErrorCode.CompanionsOnly]: fields(S.FailedPrecondition),
  [MoveErrorCode.Unavailable]: fields(S.FailedPrecondition),
  [MoveErrorCode.CarriedOutOfReach]: fields(S.FailedPrecondition),
};

const STAFF_EDIT_WIRE: WireTable<StaffEditErrorCode> = {
  [StaffEditErrorCode.Unauthenticated]: fields(S.Unauthenticated),
  [StaffEditErrorCode.Forbidden]: fields(S.PermissionDenied),
  [StaffEditErrorCode.InvalidCommand]: withField(S.InvalidArgument),
  // An offer, not a lost race: `failed-precondition`, never `aborted`.
  [StaffEditErrorCode.Overlaps]: fields(S.FailedPrecondition),
  // The visit's end and the arrival, each a shop wall clock — `localDate` +
  // `finishMinutes` (an end may be the closing midnight, `1440`) and
  // `arrivalLocalDate` + `arrivalMinutes`, as the struct holds them.
  [StaffEditErrorCode.BeforeArrival]: fields(S.FailedPrecondition),
  [StaffEditErrorCode.Stale]: fields(S.FailedPrecondition),
  // A server bug in the staff family's own words — never the caller's fault.
  [StaffEditErrorCode.InvariantViolated]: fields(S.Internal),
};

const CANCELLATION_WIRE: WireTable<CancellationRefusalCode> = {
  [CancellationRefusalCode.PolicyUnavailable]: fields(S.Unavailable),
  [CancellationRefusalCode.NotCancellable]: fields(S.FailedPrecondition),
  [CancellationRefusalCode.WindowClosed]: fields(S.FailedPrecondition),
  // The cancel callable's own refusals (Phase 4a 4A-4).
  [CancellationRefusalCode.Unauthenticated]: fields(S.Unauthenticated),
  [CancellationRefusalCode.InvalidInput]: fields(S.InvalidArgument),
  // Not-yours answers exactly as not-found: an id's existence is no leak.
  [CancellationRefusalCode.NotFound]: fields(S.NotFound),
};

const CANCEL_WAITLIST_WIRE: WireTable<CancelWaitlistRefusalCode> = {
  [CancelWaitlistRefusalCode.NotFound]: fields(S.NotFound),
  [CancelWaitlistRefusalCode.NotCancellable]: fields(S.FailedPrecondition),
};

const RUN_BACKFILL_WIRE: WireTable<RunBackfillRefusalCode> = {
  [RunBackfillRefusalCode.Unauthenticated]: fields(S.Unauthenticated),
  [RunBackfillRefusalCode.Forbidden]: fields(S.PermissionDenied),
  [RunBackfillRefusalCode.InvalidInput]: fields(S.InvalidArgument),
};

/**
 * The registration's refused profile is an AGGREGATE, as its legacy
 * `user_validation_failed` was: `{ errors: [...] }`, each nested refusal by
 * its own row, no top-level code — the web words the FIRST one.
 */
const COMPLETE_REGISTRATION_WIRE: WireTable<CompleteRegistrationRefusalCode> = {
  [CompleteRegistrationRefusalCode.ProfileInvalid]: aggregate(
    S.InvalidArgument,
  ),
};

/** Both waitlist callables' door refusals — `cancelWaitlist`'s no caller and no request id included. */
const WAITLIST_WIRE: WireTable<WaitlistErrorCode> = {
  [WaitlistErrorCode.Unauthenticated]: fields(S.Unauthenticated),
  [WaitlistErrorCode.InvalidRequest]: withField(S.InvalidArgument),
  [WaitlistErrorCode.TooManyDays]: fields(S.FailedPrecondition),
  [WaitlistErrorCode.AlreadyWatching]: fields(S.AlreadyExists),
};

/**
 * The client issue sink's door (OR-34): a payload that is no admitted batch
 * is a refusal of what was sent. Its code leaves alone — the reason, the
 * issue's index and the field at fault stay in the sink's own log line
 * (`client-issue.wire.ts`): the reporter never words a refusal, it drops it.
 */
const CLIENT_ISSUE_WIRE: WireTable<ClientIssueErrorCode> = {
  [ClientIssueErrorCode.BatchRefused]: fields(S.InvalidArgument),
};

/**
 * A device's push (`docs/designs/notifications.md` §5). No callable answers
 * these today — the browser subscribes and writes its own record under the
 * rules — so the rows say how they would leave if one ever did: a channel
 * the guard refused is a bad argument, a «no» is the person's, a failure
 * is the browser's. The code alone leaves.
 */
const NOTICE_WIRE: WireTable<NoticeErrorCode> = {
  [NoticeErrorCode.PushDeviceInvalid]: fields(S.InvalidArgument),
  [NoticeErrorCode.PushBlocked]: fields(S.PermissionDenied),
  [NoticeErrorCode.PushFailed]: fields(S.Unavailable),
};

/**
 * App Check under ENFORCE (security hardening S-RU-17, S-RU-24): a request
 * with no verified token, or a replayed one on a limited-use callable, is
 * refused before it is decoded — a state that forbids the act, so
 * `failed-precondition` (the web reads `unauthenticated` as "sign in" and
 * `permission-denied` as "blocked"). Its code leaves alone: the outcome tag
 * stays on the outcome line, no `WIRE_PARAM_ALLOWLIST` row.
 */
/**
 * Staff analytics' refusals (`staffAnalytics`): the code alone — a barber
 * id or a date on the wire would add nothing the screen needs to word it —
 * but a malformed request, which names its field as every `INVALID_INPUT`
 * does (`withField`).
 */
const ANALYTICS_WIRE: WireTable<AnalyticsErrorCode> = {
  [AnalyticsErrorCode.Unauthenticated]: fields(S.Unauthenticated),
  [AnalyticsErrorCode.BarberNotLinked]: fields(S.FailedPrecondition),
  [AnalyticsErrorCode.PeriodOutOfRange]: fields(S.InvalidArgument),
  [AnalyticsErrorCode.ScopeUnknown]: fields(S.NotFound),
  [AnalyticsErrorCode.LocationUnknown]: fields(S.NotFound),
  [AnalyticsErrorCode.InvalidInput]: withField(S.InvalidArgument),
  // PR 6: a goal for another's scope, and a range or month that is no goal.
  [AnalyticsErrorCode.GoalForbidden]: fields(S.PermissionDenied),
  [AnalyticsErrorCode.GoalInvalidRange]: withField(S.InvalidArgument),
};

const APP_CHECK_WIRE: WireTable<AppCheckErrorCode> = {
  [AppCheckErrorCode.Required]: fields(S.FailedPrecondition),
  [AppCheckErrorCode.Replayed]: fields(S.FailedPrecondition),
};

/**
 * The streak publish's refusals are ANSWERED —
 * `{ streakPublishOutcome: 'REFUSED', errorCode, fields, earliest, … }`
 * (`StreakPublishCall.refused`) — never thrown, but for a caller without a
 * session, thrown `unauthenticated`, and the callable's own faults.
 */
const STREAK_PUBLISH_WIRE: WireTable<StreakPublishErrorCode> = {
  [StreakPublishErrorCode.CallerUnauthenticated]: fields(S.Unauthenticated),
  [StreakPublishErrorCode.CallerNotAdmin]: ANSWERED,
  [StreakPublishErrorCode.Stale]: ANSWERED,
  [StreakPublishErrorCode.Invalid]: ANSWERED,
  [StreakPublishErrorCode.TooEarly]: ANSWERED,
  [StreakPublishErrorCode.RecomputeNeedsEngine]: ANSWERED,
  [StreakPublishErrorCode.PreviewStale]: ANSWERED,
  // The callable's own faults — thrown, never answered.
  [StreakPublishErrorCode.InvalidInput]: withField(S.InvalidArgument),
  [StreakPublishErrorCode.StoreFailed]: fields(S.Internal),
};

const IDENTITY_WIRE: WireTable<IdentityErrorCode> = {
  [IdentityErrorCode.OtpAlreadyConsumed]: fields(S.FailedPrecondition),
  [IdentityErrorCode.OtpExpired]: fields(S.DeadlineExceeded),
  [IdentityErrorCode.OtpLockedOut]: fields(S.ResourceExhausted),
  [IdentityErrorCode.OtpWrongCode]: fields(S.InvalidArgument),
  [IdentityErrorCode.IdentifierInvalid]: fields(S.InvalidArgument),
  [IdentityErrorCode.OtpCodeInvalid]: fields(S.InvalidArgument),
  [IdentityErrorCode.BirthDateInvalid]: fields(S.InvalidArgument),
  [IdentityErrorCode.BirthDateInFuture]: fields(S.InvalidArgument),
  [IdentityErrorCode.BirthDateTooYoung]: fields(S.InvalidArgument),
  [IdentityErrorCode.BirthDateTooOld]: fields(S.InvalidArgument),
  [IdentityErrorCode.AuthClaimsEmptyRoles]: fields(S.Internal),
  [IdentityErrorCode.AuthStrategyUnknownKind]: fields(S.Internal),
  [IdentityErrorCode.AuthStrategyUnknownField]: fields(S.Internal),
  [IdentityErrorCode.AuthStrategyRequiredEmpty]: fields(S.Internal),
  [IdentityErrorCode.AuthStrategyPhoneMissing]: fields(S.Internal),
  [IdentityErrorCode.AuthStrategyInvalidPolicy]: fields(S.Internal),
  [IdentityErrorCode.AuthFlowInvalidTransition]: fields(S.FailedPrecondition),
  [IdentityErrorCode.OnboardingFlowInvalidTransition]: fields(
    S.FailedPrecondition,
  ),
  // The identity pipelines' refusals (F2-4). NOT `permission-denied` for a
  // forbidden registration: the web reads that status as the lockout.
  [IdentityErrorCode.OtpChannelMismatch]: fields(S.FailedPrecondition),
  [IdentityErrorCode.OtpRateLimited]: fields(S.ResourceExhausted),
  [IdentityErrorCode.OtpDailyLimit]: fields(S.ResourceExhausted),
  [IdentityErrorCode.OtpNotFound]: fields(S.NotFound),
  [IdentityErrorCode.OtpDestinationCorrupted]: fields(S.Internal),
  [IdentityErrorCode.OtpAccountConflict]: fields(S.Internal),
  [IdentityErrorCode.RegistrationUnauthenticated]: fields(S.Unauthenticated),
  [IdentityErrorCode.RegistrationForbidden]: fields(S.FailedPrecondition),
  [IdentityErrorCode.RegistrationUserNotFound]: fields(S.FailedPrecondition),
  [IdentityErrorCode.RegistrationFieldMissing]: withField(S.InvalidArgument),
  // The deployed sender refuses every delivery (WS-0) — a precondition of
  // the deployment, never `permission-denied` (the lockout) and never
  // `internal` (the web would offer a retry that cannot succeed).
  [IdentityErrorCode.OtpSendUnavailable]: fields(S.FailedPrecondition),
  // The identity callables' own faults and payload refusals (Phase 4a 4A-4);
  // `reason` leaves for the invalid input, as the legacy one did.
  [IdentityErrorCode.InvalidInput]: fields(S.InvalidArgument),
  [IdentityErrorCode.RepositoryFailure]: fields(S.Internal),
  [IdentityErrorCode.OtpSendFailure]: fields(S.Internal),
  [IdentityErrorCode.TokenMintingFailure]: fields(S.Internal),
  [IdentityErrorCode.ClaimsPromotionFailure]: fields(S.Internal),
  [IdentityErrorCode.RegistrationBirthDateInvalid]: wrapped(S.InvalidArgument),
  // The web's own failure words (Phase 4b, 4B-5): no pipeline raises them;
  // inert rows — the answer the edge gives a code it does not know.
  [IdentityErrorCode.IdentifierMissing]: fields(S.Internal),
  [IdentityErrorCode.CallFailed]: fields(S.Internal),
};

/**
 * Staff access (staff permissions P6): every refusal of who may make a
 * staff act leaves `permission-denied`, with the capability the caller
 * lacks (its allowlist row) so the web can name it.
 */
const ACCESS_WIRE = uniform(AccessErrorCode, fields(S.PermissionDenied), {});

const ACCOUNTS_WIRE: WireTable<AccountsErrorCode> = {
  [AccountsErrorCode.BlockReasonInvalid]: fields(S.InvalidArgument),
  [AccountsErrorCode.UserRoleInvalid]: fields(S.InvalidArgument),
  [AccountsErrorCode.UserRolesEmpty]: fields(S.InvalidArgument),
  [AccountsErrorCode.FirstNameTooShort]: fields(S.InvalidArgument),
  [AccountsErrorCode.LastNameTooShort]: fields(S.InvalidArgument),
  [AccountsErrorCode.EmailInvalid]: fields(S.InvalidArgument),
  [AccountsErrorCode.UpdateProfileNotFound]: fields(S.NotFound),
  [AccountsErrorCode.UpdateProfileValidationFailed]: fields(S.InvalidArgument),
  [AccountsErrorCode.UpdateProfileUnauthenticated]: fields(S.Unauthenticated),
  [AccountsErrorCode.UploadAvatarNotAnImage]: fields(S.InvalidArgument),
  [AccountsErrorCode.UploadAvatarTooLarge]: fields(S.InvalidArgument),
  // The web's own failure words (Phase 4b, 4B-5): no pipeline raises them;
  // inert rows — the answer the edge gives a code it does not know.
  [AccountsErrorCode.UploadAvatarUploadFailed]: fields(S.Internal),
  // The web's own word: no callable raises it — an inert row.
  [AccountsErrorCode.UploadAvatarShopManaged]: fields(S.PermissionDenied),
  [AccountsErrorCode.RemoveAvatarRemoveFailed]: fields(S.Internal),
  [AccountsErrorCode.UpdateProfileRepositoryFailure]: fields(S.Internal),
  [AccountsErrorCode.RepositoryFailure]: fields(S.Internal),
};

const GOVERNANCE_WIRE: WireTable<GovernanceErrorCode> = {
  [GovernanceErrorCode.AuditEntryEmptyAction]: fields(S.Internal),
  [GovernanceErrorCode.FeatureFlagsUnknownKey]: fields(S.InvalidArgument),
  [GovernanceErrorCode.FeatureFlagsInvalidValue]: fields(S.InvalidArgument),
  [GovernanceErrorCode.ImpersonationScopeInvalid]: fields(S.InvalidArgument),
  [GovernanceErrorCode.ImpersonationSelf]: fields(S.InvalidArgument),
  [GovernanceErrorCode.ImpersonationReasonRequired]: fields(S.InvalidArgument),
  [GovernanceErrorCode.ImpersonationInvalidExpiry]: fields(S.InvalidArgument),
  [GovernanceErrorCode.ImpersonationAdminNotStaff]: fields(S.PermissionDenied),
  [GovernanceErrorCode.ImpersonationAlreadyEnded]: fields(S.FailedPrecondition),
  [GovernanceErrorCode.EndImpersonationNotFound]: fields(S.NotFound),
  [GovernanceErrorCode.SearchUsersQueryTooShort]: fields(S.InvalidArgument),
  // The impersonation callables' caller gate (Phase 4a 4A-3 (4)).
  [GovernanceErrorCode.ImpersonationUnauthenticated]: fields(S.Unauthenticated),
  [GovernanceErrorCode.ImpersonationForbidden]: fields(S.PermissionDenied),
  // The start's target guard (security hardening S-RU-5): no account, an
  // erased one, a stub that never registered — the code alone, the uid
  // stays on the server.
  [GovernanceErrorCode.ImpersonationTargetNotFound]: fields(S.NotFound),
  [GovernanceErrorCode.ImpersonationTargetErased]: fields(S.FailedPrecondition),
  [GovernanceErrorCode.ImpersonationTargetNotRegistered]: fields(
    S.FailedPrecondition,
  ),
  // The support read-as (OR-24): a window past the cap or a scope with no
  // token are the start's own refusals; a write under a read-as token and
  // a call past its window are the edge's — the code alone, the session id
  // stays on the server.
  [GovernanceErrorCode.ImpersonationWindowTooLong]: fields(S.InvalidArgument),
  [GovernanceErrorCode.ImpersonationScopeNotOffered]: fields(S.InvalidArgument),
  [GovernanceErrorCode.ImpersonationReadOnly]: fields(S.PermissionDenied),
  [GovernanceErrorCode.ImpersonationExpired]: fields(S.Unauthenticated),
  // The admin's roles change (security hardening S-WS-E, S-L-15): the
  // caller's gate, a malformed set, one's own account, a target that is
  // absent / unregistered / erased / the vendor's sysadmin — the code alone,
  // the uids stay on the server; a failed revoke is retryable.
  [GovernanceErrorCode.RolesUnauthenticated]: fields(S.Unauthenticated),
  [GovernanceErrorCode.RolesForbidden]: fields(S.PermissionDenied),
  [GovernanceErrorCode.RolesInvalid]: fields(S.InvalidArgument),
  [GovernanceErrorCode.RolesSelf]: fields(S.FailedPrecondition),
  [GovernanceErrorCode.RolesTargetNotFound]: fields(S.NotFound),
  [GovernanceErrorCode.RolesTargetNotRegistered]: fields(S.FailedPrecondition),
  [GovernanceErrorCode.RolesTargetErased]: fields(S.FailedPrecondition),
  [GovernanceErrorCode.RolesTargetSysadmin]: fields(S.FailedPrecondition),
  [GovernanceErrorCode.RolesSessionsNotRevoked]: fields(S.Unavailable),
  [GovernanceErrorCode.RolesBarberLinkRequired]: fields(S.InvalidArgument),
  [GovernanceErrorCode.RolesBarberUnknown]: fields(S.NotFound),
  [GovernanceErrorCode.RolesLinkWithoutBarber]: fields(S.InvalidArgument),
  [GovernanceErrorCode.RolesBarberAlreadyLinked]: fields(S.FailedPrecondition),
  // The permissions save (staff permissions P6), as the roles change.
  [GovernanceErrorCode.PermissionsUnauthenticated]: fields(S.Unauthenticated),
  [GovernanceErrorCode.PermissionsForbidden]: fields(S.PermissionDenied),
  [GovernanceErrorCode.PermissionsInvalid]: withField(S.InvalidArgument),
  [GovernanceErrorCode.PermissionsNotOffered]: fields(S.FailedPrecondition),
};

const PIPELINE_WIRE: WireTable<PipelineErrorCode> = {
  [PipelineErrorCode.Unauthenticated]: fields(S.Unauthenticated),
  [PipelineErrorCode.SlotUnavailable]: fields(S.Aborted),
  [PipelineErrorCode.CatalogChanged]: fields(S.FailedPrecondition),
  [PipelineErrorCode.InvalidRequest]: fields(S.InvalidArgument),
  [PipelineErrorCode.Unavailable]: fields(S.Unavailable),
  [PipelineErrorCode.Unknown]: fields(S.Internal),
};

/**
 * The admin's data-subject requests (audit-hardening Phase 3, WS-C / WS-D):
 * the caller's gate, a payload field missing or malformed (its NAME leaves,
 * never its value), the deployment's flag, an unknown record, an export or
 * an erasure past its cap — refused whole, never truncated — a staff
 * account, and a record whose account link fails the D29 check (one row for
 * all three privacy callables, P3-RU-37 (h)): each a state that forbids the
 * act, its code alone on the wire.
 */
const PRIVACY_WIRE: WireTable<PrivacyErrorCode> = {
  [PrivacyErrorCode.Unauthenticated]: fields(S.Unauthenticated),
  [PrivacyErrorCode.Forbidden]: fields(S.PermissionDenied),
  [PrivacyErrorCode.InvalidInput]: withField(S.InvalidArgument),
  [PrivacyErrorCode.Unavailable]: fields(S.FailedPrecondition),
  [PrivacyErrorCode.ClientNotFound]: fields(S.NotFound),
  [PrivacyErrorCode.ExportTooLarge]: fields(S.FailedPrecondition),
  [PrivacyErrorCode.ErasureStaffAccount]: fields(S.FailedPrecondition),
  [PrivacyErrorCode.AccountLinkMismatch]: fields(S.FailedPrecondition),
  [PrivacyErrorCode.ErasureTooLarge]: fields(S.FailedPrecondition),
  // `setPhotoConsent`: a record under erasure has nobody left to agree.
  [PrivacyErrorCode.PhotoConsentErased]: fields(S.FailedPrecondition),
};

const REPOSITORY_WIRE: WireTable<RepositoryErrorCode> = {
  // As the retired `repository_failure` did: `internal`, the cause in the
  // log only.
  [RepositoryErrorCode.ReadFailed]: fields(S.Internal),
  [RepositoryErrorCode.WriteFailed]: fields(S.Internal),
  // A `Create` that met its document — normally read by the pipeline as the
  // replay; one that reaches the edge answers in the store's own word.
  [RepositoryErrorCode.AlreadyExists]: fields(S.AlreadyExists),
  [RepositoryErrorCode.Malformed]: fields(S.Internal),
  [RepositoryErrorCode.Unavailable]: fields(S.Unavailable),
};

const MEDIA_WIRE: WireTable<MediaErrorCode> = {
  [MediaErrorCode.NotFound]: fields(S.NotFound),
  [MediaErrorCode.Forbidden]: fields(S.PermissionDenied),
  [MediaErrorCode.Transient]: fields(S.Unavailable),
  // The visit photo's upload guard (`attachVisitPhoto`, in the browser,
  // before any byte goes up): no callable raises them — inert rows, a
  // refusal of what was sent, as the avatar's own guard codes are.
  [MediaErrorCode.PhotoNotAnImage]: fields(S.InvalidArgument),
  [MediaErrorCode.PhotoTooLarge]: fields(S.InvalidArgument),
};

const BOOKING_FLOW_WIRE: WireTable<BookingFlowErrorCode> = {
  [BookingFlowErrorCode.InvalidTransition]: fields(S.FailedPrecondition),
  [BookingFlowErrorCode.InvalidGuest]: fields(S.InvalidArgument),
  [BookingFlowErrorCode.GuestNotFound]: fields(S.InvalidArgument),
  [BookingFlowErrorCode.PartyFull]: fields(S.FailedPrecondition),
  [BookingFlowErrorCode.EmptyCart]: fields(S.InvalidArgument),
  [BookingFlowErrorCode.SeatWithoutService]: fields(S.InvalidArgument),
  [BookingFlowErrorCode.FlexibleDaysFull]: fields(S.FailedPrecondition),
  [BookingFlowErrorCode.NoFlexibleDays]: fields(S.InvalidArgument),
  [BookingFlowErrorCode.InvalidCartOperation]: fields(S.InvalidArgument),
};

const SCHEDULING_WIRE = uniform(
  SchedulingErrorCode,
  fields(S.InvalidArgument),
  {
    [SchedulingErrorCode.AppointmentPastStartTime]: fields(
      S.FailedPrecondition,
    ),
    [SchedulingErrorCode.AppointmentBarberDoubleBooked]: fields(
      S.FailedPrecondition,
    ),
    [SchedulingErrorCode.AppointmentInvalidTransition]: fields(
      S.FailedPrecondition,
    ),
    [SchedulingErrorCode.AppointmentReopenWindowClosed]: fields(
      S.FailedPrecondition,
    ),
    [SchedulingErrorCode.AppointmentReopenSlotTaken]: fields(
      S.FailedPrecondition,
    ),
    [SchedulingErrorCode.AppointmentUnknownSeat]: fields(S.NotFound),
    [SchedulingErrorCode.AppointmentSeatAlreadyResolved]: fields(
      S.FailedPrecondition,
    ),
    [SchedulingErrorCode.AppointmentNotArrivable]: fields(S.FailedPrecondition),
    [SchedulingErrorCode.BookingPolicyInvalid]: fields(S.Internal),
    [SchedulingErrorCode.ClientStatsPolicyInvalid]: fields(S.Internal),
    [SchedulingErrorCode.FlexibleWhenFull]: fields(S.FailedPrecondition),
    [SchedulingErrorCode.RosterBreakInPast]: fields(S.FailedPrecondition),
    [SchedulingErrorCode.RosterMissing]: fields(S.FailedPrecondition),
    [SchedulingErrorCode.RosterUnauthenticated]: fields(S.Unauthenticated),
    [SchedulingErrorCode.RosterOutsideShops]: fields(S.FailedPrecondition),
    [SchedulingErrorCode.RosterDeparted]: fields(S.FailedPrecondition),
    [SchedulingErrorCode.StaffScheduleRetroactiveAmendment]: fields(
      S.FailedPrecondition,
    ),
    [SchedulingErrorCode.WaitlistInvalidTransition]: fields(
      S.FailedPrecondition,
    ),
  },
);

const ENGAGEMENT_WIRE = uniform(
  EngagementErrorCode,
  fields(S.InvalidArgument),
  {
    [EngagementErrorCode.CouponGrantNotActive]: fields(S.FailedPrecondition),
    [EngagementErrorCode.GiftVoucherNotRedeemable]: fields(
      S.FailedPrecondition,
    ),
    [EngagementErrorCode.GiftVoucherInsufficientBalance]: fields(
      S.FailedPrecondition,
    ),
    [EngagementErrorCode.GiftVoucherOverRestore]: fields(S.FailedPrecondition),
    [EngagementErrorCode.GiftVoucherCurrencyMismatch]: fields(
      S.FailedPrecondition,
    ),
    [EngagementErrorCode.InvitationSelfRedemption]: fields(
      S.FailedPrecondition,
    ),
    // `redeemInvitation` (Phase 4a 4A-3 (5)): a missing invitation reads as
    // every other missing document, a second redemption as the store's own
    // word for a document that is there.
    [EngagementErrorCode.InvitationNotFound]: fields(S.NotFound),
    [EngagementErrorCode.InvitationAlreadyRedeemed]: fields(S.AlreadyExists),
    [EngagementErrorCode.InvitationUnauthenticated]: fields(S.Unauthenticated),
    // Both invitation callables: the shop does not offer them, the account is
    // not finished, or the person has already been here.
    [EngagementErrorCode.InvitationSwitchedOff]: fields(S.FailedPrecondition),
    [EngagementErrorCode.InvitationRegistrationRequired]: fields(
      S.FailedPrecondition,
    ),
    [EngagementErrorCode.InvitationNotNewClient]: fields(S.FailedPrecondition),
    [EngagementErrorCode.StreakScheduleVersionNotRising]: fields(
      S.FailedPrecondition,
    ),
    [EngagementErrorCode.StreakScheduleNotAfterCurrent]: fields(
      S.FailedPrecondition,
    ),
    // The programs refusals (flip 4, F4-6): no callable returns them today
    // (D9(b) — the admin write is a rules-guarded browser pipeline), but a
    // missing program reads as every other missing document does, and an
    // event whose shop has no zone as a precondition the deployment owes.
    // `addProgramImage`: who may act, then what was asked.
    [EngagementErrorCode.ProgramImageUnauthenticated]: fields(
      S.Unauthenticated,
    ),
    [EngagementErrorCode.ProgramImageForbidden]: fields(S.PermissionDenied),
    [EngagementErrorCode.ProgramImageInvalidInput]: withField(
      S.InvalidArgument,
    ),
    [EngagementErrorCode.ProgramImageMissing]: fields(S.FailedPrecondition),
    [EngagementErrorCode.ProgramImagesFull]: fields(S.ResourceExhausted),
    [EngagementErrorCode.PositionNotFound]: fields(S.NotFound),
    [EngagementErrorCode.CourseNotFound]: fields(S.NotFound),
    [EngagementErrorCode.ShopEventNotFound]: fields(S.NotFound),
    [EngagementErrorCode.ShopEventZoneUnknown]: fields(S.FailedPrecondition),
    // An event naming a shop that is not stored (OR-38, DEP-F28): refused,
    // never placed on another shop's clock — a precondition of the save, as
    // the missing zone is. Its `locationId` stays on the server.
    [EngagementErrorCode.ShopEventLocationUnknown]: fields(
      S.FailedPrecondition,
    ),
    // The admin rhythm page's own failure word (Phase 4b, 4B-5): no pipeline
    // raises it; an inert row — the answer the edge gives a code it does not
    // know, not the dictionary's `invalid-argument` default.
    [EngagementErrorCode.RepositoryFailure]: fields(S.Internal),
    // A voucher code repeated in one request (pass D, X-4, DEP-18:
    // `VoucherCode.distinct`): the booking wire reads it as no codes at all
    // (`voucherCodesOf` → `null`), so no callable raises it — an inert row,
    // a refusal of what was sent (the dictionary's default, spelled out).
    [EngagementErrorCode.VoucherCodeDuplicate]: fields(S.InvalidArgument),
  },
);

// The team callables (team onboarding D5): who may act, then what was asked.
const TEAM_WIRE: WireTable<TeamErrorCode> = {
  [TeamErrorCode.Unauthenticated]: fields(S.Unauthenticated),
  [TeamErrorCode.InvalidInput]: withField(S.InvalidArgument),
  [TeamErrorCode.BarberNotFound]: fields(S.NotFound),
  [TeamErrorCode.BarberDeparted]: fields(S.FailedPrecondition),
  [TeamErrorCode.PeriodInvalid]: fields(S.InvalidArgument),
  [TeamErrorCode.BarberNotDeparted]: fields(S.FailedPrecondition),
  [TeamErrorCode.ReturnTooEarly]: fields(S.InvalidArgument),
  [TeamErrorCode.SessionsNotEnded]: fields(S.Unavailable),
  [TeamErrorCode.ShopUnknown]: fields(S.NotFound),
  [TeamErrorCode.ShopHasHours]: fields(S.FailedPrecondition),
  [TeamErrorCode.ServiceUnknown]: fields(S.NotFound),
  [TeamErrorCode.NotDraft]: fields(S.FailedPrecondition),
  [TeamErrorCode.PhotoMissing]: fields(S.FailedPrecondition),
  [TeamErrorCode.PhotoInvalid]: fields(S.InvalidArgument),
  [TeamErrorCode.InvitePending]: fields(S.AlreadyExists),
  [TeamErrorCode.InviteUnavailable]: fields(S.FailedPrecondition),
  [TeamErrorCode.InviteSendFailed]: fields(S.Unavailable),
  [TeamErrorCode.InviteLinked]: fields(S.FailedPrecondition),
};

const CATALOG_WIRE = uniform(CatalogErrorCode, fields(S.InvalidArgument), {
  // A boundary with no zone to read (`resolveShopZone`): a precondition the
  // deployment owes, as an event with no zone is. The server pipelines fold
  // it into their store failure before it reaches here (4A-2 (e)).
  [CatalogErrorCode.LocationZoneUnknown]: fields(S.FailedPrecondition),
  // `editCatalog`: who may act, what was asked, and what the stored
  // catalogue refuses — a missing document reads as every other does.
  [CatalogErrorCode.EditUnauthenticated]: fields(S.Unauthenticated),
  [CatalogErrorCode.EditForbidden]: fields(S.PermissionDenied),
  [CatalogErrorCode.EditInvalidInput]: withField(S.InvalidArgument),
  [CatalogErrorCode.ServiceNotFound]: fields(S.NotFound),
  [CatalogErrorCode.CategoryNotFound]: fields(S.NotFound),
  [CatalogErrorCode.CategoryInUse]: fields(S.FailedPrecondition),
  [CatalogErrorCode.ServiceVariantNotFound]: fields(S.NotFound),
  [CatalogErrorCode.ServiceVariantLimit]: fields(S.FailedPrecondition),
  [CatalogErrorCode.ServiceCoverMissing]: fields(S.FailedPrecondition),
  // A new service before it is published: an act for the other side of
  // its first publication.
  [CatalogErrorCode.ServiceNotPublished]: fields(S.FailedPrecondition),
  [CatalogErrorCode.ServiceAlreadyPublished]: fields(S.FailedPrecondition),
  // An add-on's link: a service gone is not found, one another add-on
  // names a precondition; naming itself or another add-on is the input's.
  [CatalogErrorCode.AddOnServiceNotFound]: fields(S.NotFound),
  [CatalogErrorCode.AddOnHasAddOns]: fields(S.FailedPrecondition),
  // `editServiceGallery`: who may change which gallery, and what the stored
  // gallery, the staged upload and the visit refuse.
  [CatalogErrorCode.ServicePhotoForbidden]: fields(S.PermissionDenied),
  [CatalogErrorCode.ServicePhotoNotFound]: fields(S.NotFound),
  [CatalogErrorCode.ServicePhotoLimit]: fields(S.FailedPrecondition),
  [CatalogErrorCode.ServicePhotoUploadMissing]: fields(S.FailedPrecondition),
  [CatalogErrorCode.ServicePhotoVisitPhotoNotFound]: fields(S.NotFound),
  [CatalogErrorCode.ServicePhotoVisitMismatch]: fields(S.FailedPrecondition),
  [CatalogErrorCode.ServicePhotoNoClient]: fields(S.FailedPrecondition),
});
const MONEY_WIRE = uniform(MoneyErrorCode, fields(S.InvalidArgument), {});
const POINTS_WIRE = uniform(PointsErrorCode, fields(S.InvalidArgument), {
  [PointsErrorCode.Insufficient]: fields(S.FailedPrecondition),
});
const PHONE_WIRE = uniform(PhoneErrorCode, fields(S.InvalidArgument), {});
/** A saved search that does not read back: a device-only refusal (`SearchQuery.parse` over localStorage), listed because the table is total. */
const SEARCH_QUERY_WIRE = uniform(
  SearchQueryErrorCode,
  fields(S.InvalidArgument),
  {},
);
const TIME_WIRE = uniform(TimeErrorCode, fields(S.InvalidArgument), {
  // As the retired `invalid_time_zone` did — a server zone, never the caller's.
  [TimeErrorCode.InvalidTimeZone]: fields(S.Internal),
});
/** A refused primitive: what was sent is not one. */
const PRIMITIVE_WIRE = uniform(
  PrimitiveErrorCode,
  fields(S.InvalidArgument),
  {},
);

/** The shared allowlist, read by code — no dynamic index. */
const ALLOWLIST = new Map<string, readonly string[]>(
  Object.entries(WIRE_PARAM_ALLOWLIST),
);

/** Each row joined with its code's allowlist — the ONE list of what may leave. */
function withAllowlists<C extends string>(
  table: WireTable<C>,
): { readonly [K in C]: WireRule } {
  const joined = new Map<string, WireRule>();
  for (const [code, rule] of Object.entries<RuleBody>(table)) {
    joined.set(
      code,
      rule.wireShape === WireShape.Answered
        ? rule
        : {
            wireShape: rule.wireShape,
            httpsStatus: rule.httpsStatus,
            wireFields: [...rule.named, ...(ALLOWLIST.get(code) ?? [])],
          },
    );
  }
  return Object.fromEntries(joined) as { readonly [K in C]: WireRule };
}

/** The whole table — total over {@link EdgeCode} by its type. */
export const EDGE_WIRE: { readonly [K in EdgeCode]: WireRule } =
  withAllowlists<EdgeCode>({
    ...ACCESS_WIRE,
    ...ACCOUNTS_WIRE,
    ...ANALYTICS_WIRE,
    ...APP_CHECK_WIRE,
    ...PRIMITIVE_WIRE,
    ...BOOKING_WIRE,
    ...BOOKING_FLOW_WIRE,
    ...CANCELLATION_WIRE,
    ...CANCEL_WAITLIST_WIRE,
    ...CATALOG_WIRE,
    ...CLIENT_ISSUE_WIRE,
    ...COMPLETE_REGISTRATION_WIRE,
    ...ENGAGEMENT_WIRE,
    ...GOVERNANCE_WIRE,
    ...IDENTITY_WIRE,
    ...MEDIA_WIRE,
    ...MONEY_WIRE,
    ...POINTS_WIRE,
    ...MOVE_WIRE,
    ...NOTICE_WIRE,
    ...PHONE_WIRE,
    ...PIPELINE_WIRE,
    ...PRIVACY_WIRE,
    ...REPOSITORY_WIRE,
    ...RUN_BACKFILL_WIRE,
    ...SCHEDULING_WIRE,
    ...SEARCH_QUERY_WIRE,
    ...STAFF_EDIT_WIRE,
    ...STREAK_PUBLISH_WIRE,
    ...TEAM_WIRE,
    ...TIME_WIRE,
    ...WAITLIST_WIRE,
  });

const WIRE_BY_CODE = new Map<string, WireRule>(Object.entries(EDGE_WIRE));

/** A code the table does not know (a struct typed loosely at runtime): `internal`, its code alone. */
const UNMAPPED: ThrownWireRule = {
  wireShape: WireShape.Fields,
  httpsStatus: S.Internal,
  wireFields: [],
};

/** The rule a code leaves by — an unknown code leaves `internal`, as itself. */
export function wireRuleOf(code: string): WireRule {
  return WIRE_BY_CODE.get(code) ?? UNMAPPED;
}

/** True when the callable answers this refusal instead of throwing it. */
export function isAnswered(code: string): boolean {
  return wireRuleOf(code).wireShape === WireShape.Answered;
}

// ── Result.err → HttpsError ────────────────────────────────────────────────

function isEdgeError(value: unknown): value is EdgeError {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof StoredFields.field(value, 'errorCode') === 'string'
  );
}

/**
 * A struct projected to a field list: `errorCode`, then each listed field
 * the struct holds, as it holds it (`null` included — absent is `null` in a
 * flat struct). An `undefined` field is left out.
 */
export function projected(
  error: EdgeError,
  wireFields: readonly string[],
): Record<string, unknown> {
  const entries: [string, unknown][] = [['errorCode', error.errorCode]];
  for (const name of wireFields) {
    const value = StoredFields.field(error, name);
    if (value !== undefined) entries.push([name, value]);
  }
  return Object.fromEntries(entries);
}

/** One struct as its own row projects it — an answered code (never nested today) as its code alone. */
function projectedByRule(error: EdgeError): Record<string, unknown> {
  const rule = wireRuleOf(error.errorCode);
  return projected(
    error,
    rule.wireShape === WireShape.Answered ? [] : rule.wireFields,
  );
}

/** An aggregate's nested refusals, each projected by its own row. */
function nestedOf(error: EdgeError): readonly Record<string, unknown>[] {
  const nested = StoredFields.field(error, 'errors');
  if (!Array.isArray(nested)) return [];
  return nested.filter(isEdgeError).map(projectedByRule);
}

/** The `details` a refusal leaves with — exactly its rule's shape. */
export function wireDetails(error: EdgeError): Record<string, unknown> {
  const rule = wireRuleOf(error.errorCode);
  switch (rule.wireShape) {
    case WireShape.Answered:
      return { errorCode: error.errorCode };
    case WireShape.Fields:
      return projected(error, rule.wireFields);
    case WireShape.Errors:
      return { errors: nestedOf(error) };
    case WireShape.CodeAndErrors:
      return { errorCode: error.errorCode, errors: nestedOf(error) };
  }
}

/**
 * The one `Result.err` → `HttpsError` mapping. The message is the
 * `errorCode` (no client reads it; the UI words `details`). An ANSWERED
 * refusal that reaches here was wired to a callable that does not answer
 * it: `internal`, never a status that would invite the client to act on it.
 */
export function toHttpsError(error: EdgeError): HttpsError {
  const rule = wireRuleOf(error.errorCode);
  const status =
    rule.wireShape === WireShape.Answered ? S.Internal : rule.httpsStatus;
  return new HttpsError(status, error.errorCode, wireDetails(error));
}
