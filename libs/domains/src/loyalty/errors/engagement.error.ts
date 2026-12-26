import type { CatalogError } from '@creativo/domains/catalog/errors';
import {
  type BadgeCategoryId,
  type BadgeSeriesId,
  type CourseId,
  type Currency,
  type EventId,
  type InvitationId,
  type LocalDate,
  Locale,
  type LocationId,
  type PositionId,
  type PriceCents,
  type PrimitiveError,
  type RewardId,
  type SeasonId,
  type TierId,
} from '@creativo/domains/foundation/primitives';
import type {
  GrantStatus,
  VoucherRefusal,
} from '@creativo/domains/loyalty/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type { TimeError } from '@creativo/domains/foundation/errors';

/**
 * The engagement context's error codes — coupons, grants, gift vouchers,
 * invitations, the loyalty catalogue, the rhythm's rule and the programs
 * pages (blueprint §2.3); an amount of points has its own two
 * (`points.error.ts`). The legacy
 * `DomainError` subclasses of the engagement and notifications domain
 * libraries (deleted in Phase 4b), and the programs classes (deleted by
 * flip 4), collapsed into ONE dictionary of flat `{ errorCode, … }` structs
 * (Law 7.5): SCREAMING_SNAKE codes under the `ENGAGEMENT_` prefix
 * (flatten-spec §4.2), the UI's lookup key `errors.<errorCode>` (the
 * catalogues hold copy only for the codes a surface words) and the code the
 * edge sends on the wire (Phase 4a 4A-4).
 *
 * `RepositoryFailure` is the admin rhythm page's own failure word (Phase 4b,
 * 4B-4): no system or pipeline raises it, so it stays outside the
 * {@link EngagementError} union and its edge row is inert.
 *
 * Retired with their classes, never ported: the `Achievement`, `Milestone`,
 * `RewardProgram` and `RewardProgress` codes (§2.3: deleted),
 * `engagement.streak_schedule.id_mismatch` (engagement Q8: a constant id
 * cannot mismatch), and `notifications.notification.empty_title` (§9 D20:
 * a notification carries facts, not a title). Retired with their producers
 * (owner rulings 2026-10-26): the grant expiry and revoke refusals
 * (`…_COUPON_GRANT_NOT_EXPIRING`, `…_COUPON_GRANT_EMPTY_REASON` — OR-13: no
 * expiry job or admin revoke is built), the issue refusal
 * `…_GIFT_VOUCHER_INVALID_VALUE` (OR-14: no voucher is issued here),
 * `…_BADGE_CATEGORY_ORDER_NEGATIVE` (OR-28: no producer) and
 * `…_NOTIFICATION_READ_BEFORE_SENT` (OR-19: the receipt is clamped at
 * construction, never refused after the fact).
 *
 * Every non-`errorCode` field is an i18n parameter, so each is an i18n-safe
 * scalar (`string | number | boolean | null`) — a list the legacy error
 * carried (`levels`, `targets`, `options`, `tierIds`) is joined into one
 * comma-separated string.
 */
/**
 * The field of the rhythm's rule an error names: the FLAT field of
 * `StreakRule` at fault (and, for the head, its name's two locales and the
 * waiting version's three identity fields, prefixed `scheduled`), spelled
 * as the admin page keys its controls (client-card revision 3 §2.6.2). A
 * closed set, so a page that words a refusal by its field cannot miss one.
 * Field locators on the wire, not codes (flatten-spec §3.5): the publish
 * callable answers with these flat names since the loyalty flip (3), which
 * retired the legacy dotted paths of `StreakDefinitionField`
 * (`'interval.days'`, `'scheduled.version'`).
 */
export const StreakRuleField = {
  Id: 'id',
  NameBg: 'nameBg',
  NameEn: 'nameEn',
  Version: 'version',
  EffectiveFromLocalDate: 'effectiveFromLocalDate',
  QualifierKind: 'streakQualifier',
  QualifierServiceIds: 'qualifierServiceIds',
  QualifierCategoryIds: 'qualifierCategoryIds',
  MinGapDays: 'minGapDays',
  BookingHoldMaxDaysPastDue: 'bookingHoldMaxDaysPastDue',
  IntervalKind: 'streakInterval',
  IntervalDays: 'intervalDays',
  IntervalTolerancePct: 'intervalTolerancePct',
  IntervalMinDays: 'intervalMinDays',
  IntervalMaxDays: 'intervalMaxDays',
  IntervalFallbackDays: 'intervalFallbackDays',
  GraceDays: 'graceDays',
  RiskLeadDays: 'riskLeadDays',
  ProtectionsMaxBanked: 'protectionsMaxBanked',
  ProtectionsEarnEvery: 'protectionsEarnEvery',
  ProtectionsStartWith: 'protectionsStartWith',
  Excuses: 'excuses',
  ClientPauseMaxDaysPerYear: 'clientPauseMaxDaysPerYear',
  RepairWindowDays: 'repairWindowDays',
  RepairPerYear: 'repairPerYear',
  OnBreak: 'onBreak',
  ScheduledVersion: 'scheduledVersion',
  ScheduledEffectiveFromLocalDate: 'scheduledEffectiveFromLocalDate',
  ScheduledTransition: 'scheduledStreakTransition',
} as const;
export type StreakRuleField =
  (typeof StreakRuleField)[keyof typeof StreakRuleField];

export const EngagementErrorCode = {
  /** A blank id at the edge (`idType` names which). */
  IdEmpty: 'ENGAGEMENT_ID_EMPTY',

  // ── Coupons ───────────────────────────────────────────────────────────
  /** `CouponExpiry.days`: not a positive whole number of days. */
  CouponExpiryDaysInvalid: 'ENGAGEMENT_COUPON_INVALID_EXPIRY_DAYS',
  /** `percent_off` outside 0–100. */
  CouponValuePercentageInvalid: 'ENGAGEMENT_COUPON_VALUE_INVALID_PERCENTAGE',
  /** `fixed_amount` of zero or less — the legacy string is kept. */
  CouponValueAmountNotPositive: 'ENGAGEMENT_COUPON_VALUE_NEGATIVE_AMOUNT',
  CouponGrantCapacityInvalid: 'ENGAGEMENT_COUPON_GRANT_INVALID_CAPACITY',
  CouponGrantNotActive: 'ENGAGEMENT_COUPON_GRANT_NOT_ACTIVE',

  // ── Gift vouchers ─────────────────────────────────────────────────────
  VoucherCodeInvalid: 'ENGAGEMENT_VOUCHER_CODE_INVALID',
  /** A batch names one voucher twice — `attempted` is the repeat as typed (`VoucherCode.distinct`). */
  VoucherCodeDuplicate: 'ENGAGEMENT_VOUCHER_CODE_DUPLICATE',
  GiftVoucherNotRedeemable: 'ENGAGEMENT_GIFT_VOUCHER_NOT_REDEEMABLE',
  GiftVoucherInsufficientBalance:
    'ENGAGEMENT_GIFT_VOUCHER_INSUFFICIENT_BALANCE',
  GiftVoucherOverRestore: 'ENGAGEMENT_GIFT_VOUCHER_OVER_RESTORE',
  GiftVoucherCurrencyMismatch: 'ENGAGEMENT_GIFT_VOUCHER_CURRENCY_MISMATCH',

  // ── Invitations ───────────────────────────────────────────────────────
  InvitationRedemptionCountInvalid:
    'ENGAGEMENT_INVITATION_INVALID_REDEMPTION_COUNT',
  InvitationSelfRedemption: 'ENGAGEMENT_INVITATION_SELF_REDEMPTION',
  /** `redeemInvitation`: no `invitations/{id}` (Phase 4a, F3-2). */
  InvitationNotFound: 'ENGAGEMENT_INVITATION_NOT_FOUND',
  /** `redeemInvitation`: the caller has a referral already, whoever invited them. */
  InvitationAlreadyRedeemed: 'ENGAGEMENT_INVITATION_ALREADY_REDEEMED',
  /** `createInvitation` or `redeemInvitation` called without a signed-in session. */
  InvitationUnauthenticated: 'ENGAGEMENT_INVITATION_UNAUTHENTICATED',
  /** Referrals are off here, or the points that would reward one are. */
  InvitationSwitchedOff: 'ENGAGEMENT_INVITATION_SWITCHED_OFF',
  /** The caller's account has not finished registering. */
  InvitationRegistrationRequired: 'ENGAGEMENT_INVITATION_REGISTRATION_REQUIRED',
  /** `redeemInvitation`: the caller has already been to the shop. */
  InvitationNotNewClient: 'ENGAGEMENT_INVITATION_NOT_NEW_CLIENT',

  // ── The loyalty catalogue ─────────────────────────────────────────────
  LoyaltyCatalogDanglingCategory:
    'ENGAGEMENT_LOYALTY_CATALOG_DANGLING_CATEGORY',
  LoyaltyCatalogDanglingSeason: 'ENGAGEMENT_LOYALTY_CATALOG_DANGLING_SEASON',
  LoyaltyCatalogDuplicateId: 'ENGAGEMENT_LOYALTY_CATALOG_DUPLICATE_ID',
  LoyaltyCatalogTiersNotRising: 'ENGAGEMENT_LOYALTY_CATALOG_TIERS_NOT_RISING',
  LoyaltyCatalogCostNotPositive: 'ENGAGEMENT_LOYALTY_CATALOG_COST_NOT_POSITIVE',

  // ── The rhythm's rule (StreakRule) and its head ───────────────────────
  StreakIdEmpty: 'ENGAGEMENT_STREAK_DEFINITION_ID_EMPTY',
  StreakNameEmpty: 'ENGAGEMENT_STREAK_DEFINITION_NAME_EMPTY',
  StreakVersionNotPositive: 'ENGAGEMENT_STREAK_DEFINITION_VERSION_NOT_POSITIVE',
  StreakEffectiveDayInvalid:
    'ENGAGEMENT_STREAK_DEFINITION_EFFECTIVE_DAY_INVALID',
  StreakUnknownOption: 'ENGAGEMENT_STREAK_DEFINITION_UNKNOWN_OPTION',
  StreakQualifierEmpty: 'ENGAGEMENT_STREAK_DEFINITION_QUALIFIER_EMPTY',
  StreakMinGapOutOfRange: 'ENGAGEMENT_STREAK_DEFINITION_MIN_GAP_OUT_OF_RANGE',
  StreakBookingHoldOutOfRange:
    'ENGAGEMENT_STREAK_DEFINITION_BOOKING_HOLD_OUT_OF_RANGE',
  StreakIntervalOutOfRange:
    'ENGAGEMENT_STREAK_DEFINITION_INTERVAL_OUT_OF_RANGE',
  StreakToleranceOutOfRange:
    'ENGAGEMENT_STREAK_DEFINITION_TOLERANCE_OUT_OF_RANGE',
  StreakClampInverted: 'ENGAGEMENT_STREAK_DEFINITION_CLAMP_INVERTED',
  StreakFallbackOutsideClamp:
    'ENGAGEMENT_STREAK_DEFINITION_FALLBACK_OUTSIDE_CLAMP',
  StreakGraceOutOfRange: 'ENGAGEMENT_STREAK_DEFINITION_GRACE_OUT_OF_RANGE',
  StreakGraceNotShorterThanInterval:
    'ENGAGEMENT_STREAK_DEFINITION_GRACE_NOT_SHORTER_THAN_INTERVAL',
  StreakRiskLeadOutOfRange:
    'ENGAGEMENT_STREAK_DEFINITION_RISK_LEAD_OUT_OF_RANGE',
  StreakProtectionsOutOfRange:
    'ENGAGEMENT_STREAK_DEFINITION_PROTECTIONS_OUT_OF_RANGE',
  StreakStartWithAboveCap: 'ENGAGEMENT_STREAK_DEFINITION_START_WITH_ABOVE_CAP',
  StreakUnknownExcuse: 'ENGAGEMENT_STREAK_DEFINITION_UNKNOWN_EXCUSE',
  StreakClientPauseOutOfRange:
    'ENGAGEMENT_STREAK_DEFINITION_CLIENT_PAUSE_OUT_OF_RANGE',
  StreakRepairOutOfRange: 'ENGAGEMENT_STREAK_DEFINITION_REPAIR_OUT_OF_RANGE',
  /** The waiting version does not follow the one in force. */
  StreakScheduleVersionNotRising:
    'ENGAGEMENT_STREAK_SCHEDULE_VERSION_NOT_RISING',
  /** The waiting version does not take effect after the one in force did. */
  StreakScheduleNotAfterCurrent:
    'ENGAGEMENT_STREAK_SCHEDULE_SCHEDULED_NOT_AFTER_CURRENT',
  /**
   * The admin rhythm page's publish or undo failed for any reason but a
   * refusal of the rule — the page's toast and refusal fallback word it
   * (`admin-rhythm.ts`); no pipeline raises it (succeeds a retired dotted
   * i18n key — `docs/architecture/flips/phase-4b-delete.md` §2 row 7).
   */
  RepositoryFailure: 'ENGAGEMENT_REPOSITORY_FAILURE',

  // ── Programs (positions, courses, shop events) ────────────────────────
  PositionSortOrderInvalid: 'ENGAGEMENT_POSITION_INVALID_SORT_ORDER',
  PositionContactInvalid: 'ENGAGEMENT_POSITION_INVALID_CONTACT',
  CourseSortOrderInvalid: 'ENGAGEMENT_COURSE_INVALID_SORT_ORDER',
  CourseContactInvalid: 'ENGAGEMENT_COURSE_INVALID_CONTACT',
  ShopEventSortOrderInvalid: 'ENGAGEMENT_SHOP_EVENT_INVALID_SORT_ORDER',
  ShopEventContactInvalid: 'ENGAGEMENT_SHOP_EVENT_INVALID_CONTACT',
  /** A description longer than one language may hold (`rawValue`: its length). */
  ProgramBodyTooLong: 'ENGAGEMENT_PROGRAM_BODY_TOO_LONG',
  /** A description naming more pictures than one language may (`rawValue`: how many). */
  ProgramBodyTooManyImages: 'ENGAGEMENT_PROGRAM_BODY_TOO_MANY_IMAGES',
  /** An admin update of a role that is no longer stored — nothing is written. */
  PositionNotFound: 'ENGAGEMENT_POSITION_NOT_FOUND',
  /** An admin update of a course that is no longer stored — nothing is written. */
  CourseNotFound: 'ENGAGEMENT_COURSE_NOT_FOUND',
  /** An admin update of an event that is no longer stored — nothing is written. */
  ShopEventNotFound: 'ENGAGEMENT_SHOP_EVENT_NOT_FOUND',
  /**
   * No shop's zone can place the event's wall clock: the event names no
   * shop, and the deployment's default shop is not stored (F-4).
   */
  ShopEventZoneUnknown: 'ENGAGEMENT_SHOP_EVENT_ZONE_UNKNOWN',
  /**
   * The event names a shop that is not stored — refused, never placed on
   * another shop's clock (OR-38, DEP-F28): the admin picks another.
   */
  ShopEventLocationUnknown: 'ENGAGEMENT_SHOP_EVENT_LOCATION_UNKNOWN',
  /** `addProgramImage` was reached without a signed-in session. */
  ProgramImageUnauthenticated: 'ENGAGEMENT_PROGRAM_IMAGE_UNAUTHENTICATED',
  /** The caller's token holds no role that writes the programs pages. */
  ProgramImageForbidden: 'ENGAGEMENT_PROGRAM_IMAGE_FORBIDDEN',
  /** A malformed `addProgramImage` request — `field` names the first offending one. */
  ProgramImageInvalidInput: 'ENGAGEMENT_PROGRAM_IMAGE_INVALID_INPUT',
  /** The picture the call names was never uploaded by this account, or is gone. */
  ProgramImageMissing: 'ENGAGEMENT_PROGRAM_IMAGE_MISSING',
  /** The uploaded picture is no image the shop shows, or is too large. */
  ProgramImageInvalid: 'ENGAGEMENT_PROGRAM_IMAGE_INVALID',
  /** The description's folder already holds as many pictures as it may. */
  ProgramImagesFull: 'ENGAGEMENT_PROGRAM_IMAGES_FULL',
} as const;
export type EngagementErrorCode =
  (typeof EngagementErrorCode)[keyof typeof EngagementErrorCode];

export type EngagementError =
  | EngagementError.IdEmpty
  | EngagementError.CouponExpiryDaysInvalid
  | EngagementError.CouponValuePercentageInvalid
  | EngagementError.CouponValueAmountNotPositive
  | EngagementError.CouponGrantCapacityInvalid
  | EngagementError.CouponGrantNotActive
  | EngagementError.VoucherCodeInvalid
  | EngagementError.VoucherCodeDuplicate
  | EngagementError.GiftVoucherNotRedeemable
  | EngagementError.GiftVoucherInsufficientBalance
  | EngagementError.GiftVoucherOverRestore
  | EngagementError.GiftVoucherCurrencyMismatch
  | EngagementError.InvitationRedemptionCountInvalid
  | EngagementError.InvitationSelfRedemption
  | EngagementError.InvitationNotFound
  | EngagementError.InvitationAlreadyRedeemed
  | EngagementError.InvitationUnauthenticated
  | EngagementError.InvitationSwitchedOff
  | EngagementError.InvitationRegistrationRequired
  | EngagementError.InvitationNotNewClient
  | EngagementError.LoyaltyCatalogDanglingCategory
  | EngagementError.LoyaltyCatalogDanglingSeason
  | EngagementError.LoyaltyCatalogDuplicateId
  | EngagementError.LoyaltyCatalogTiersNotRising
  | EngagementError.LoyaltyCatalogCostNotPositive
  | EngagementError.StreakRuleError
  | EngagementError.StreakScheduleVersionNotRising
  | EngagementError.StreakScheduleNotAfterCurrent
  | EngagementError.ProgramError
  | EngagementError.ProgramNotFound
  | EngagementError.ProgramImageError
  | EngagementError.ShopEventZoneUnknown
  | EngagementError.ShopEventLocationUnknown;

/**
 * Any refusal of a programs field the admin typed (`ProgramsSystem`): a sort
 * order or contact, a blank locale, a location id, the start's form or date.
 */
export type ProgramFieldError =
  EngagementError.ProgramError | CatalogError | PrimitiveError | TimeError;

/**
 * Any refusal of an admin programs save (`program-content.pipeline.ts`): the
 * field refusals, an update of a document that is gone, an event at a shop
 * that is not stored, an event no shop's zone can place, or a failed read
 * or write.
 */
export type ProgramSaveError =
  | ProgramFieldError
  | EngagementError.ProgramNotFound
  | EngagementError.ShopEventZoneUnknown
  | EngagementError.ShopEventLocationUnknown
  | RepositoryError;

/**
 * The errors a voucher's balance algebra can refuse with
 * (`VoucherSystem.settle`'s answer).
 */
export type VoucherBalanceError =
  | EngagementError.GiftVoucherNotRedeemable
  | EngagementError.GiftVoucherInsufficientBalance
  | EngagementError.GiftVoucherCurrencyMismatch
  | EngagementError.GiftVoucherOverRestore;

/**
 * What a rhythm's schedule refuses (`StreakRuleSystem.parseSchedule`): a
 * waiting version that does not follow, or a transition nobody knows.
 */
export type StreakScheduleError =
  | EngagementError.StreakScheduleVersionNotRising
  | EngagementError.StreakScheduleNotAfterCurrent
  | EngagementError.StreakUnknownOption;

/** What the loyalty catalogue as a whole refuses (`LoyaltyCatalogSystem.validate`). */
export type LoyaltyCatalogError =
  | EngagementError.LoyaltyCatalogDuplicateId
  | EngagementError.LoyaltyCatalogDanglingCategory
  | EngagementError.LoyaltyCatalogDanglingSeason
  | EngagementError.LoyaltyCatalogTiersNotRising
  | EngagementError.LoyaltyCatalogCostNotPositive;

/**
 * An i18n-safe parameter: a missing value is `null`, a list is joined with
 * `', '`, anything else (an object) is flattened to a string.
 */
function scalarOf(value: unknown): EngagementError.Scalar {
  if (value === null || value === undefined) return null;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (Array.isArray(value)) return listOf(value);
  return String(value);
}

/** A list as one i18n parameter: `'1, 2, 4'`. */
function listOf(values: readonly unknown[]): string {
  let out = '';
  for (let i = 0; i < values.length; i++) {
    out += (i === 0 ? '' : ', ') + String(values[i]);
  }
  return out;
}

export const EngagementError = {
  idEmpty(idType: string): EngagementError.IdEmpty {
    return { errorCode: EngagementErrorCode.IdEmpty, idType };
  },

  // ── Coupons ───────────────────────────────────────────────────────────
  couponExpiryDaysInvalid(
    attempted: number,
  ): EngagementError.CouponExpiryDaysInvalid {
    return {
      errorCode: EngagementErrorCode.CouponExpiryDaysInvalid,
      attempted,
    };
  },
  couponValuePercentageInvalid(
    attempted: number,
  ): EngagementError.CouponValuePercentageInvalid {
    return {
      errorCode: EngagementErrorCode.CouponValuePercentageInvalid,
      attempted,
    };
  },
  couponValueAmountNotPositive(
    attemptedCents: PriceCents,
  ): EngagementError.CouponValueAmountNotPositive {
    return {
      errorCode: EngagementErrorCode.CouponValueAmountNotPositive,
      attemptedCents,
    };
  },
  couponGrantCapacityInvalid(
    attempted: number,
  ): EngagementError.CouponGrantCapacityInvalid {
    return {
      errorCode: EngagementErrorCode.CouponGrantCapacityInvalid,
      attempted,
    };
  },
  couponGrantNotActive(
    currentState: GrantStatus,
  ): EngagementError.CouponGrantNotActive {
    return {
      errorCode: EngagementErrorCode.CouponGrantNotActive,
      currentState,
    };
  },

  // ── Gift vouchers ─────────────────────────────────────────────────────
  voucherCodeInvalid(attempted: string): EngagementError.VoucherCodeInvalid {
    return { errorCode: EngagementErrorCode.VoucherCodeInvalid, attempted };
  },
  voucherCodeDuplicate(
    attempted: string,
  ): EngagementError.VoucherCodeDuplicate {
    return { errorCode: EngagementErrorCode.VoucherCodeDuplicate, attempted };
  },
  giftVoucherNotRedeemable(
    reason: VoucherRefusal,
  ): EngagementError.GiftVoucherNotRedeemable {
    return { errorCode: EngagementErrorCode.GiftVoucherNotRedeemable, reason };
  },
  giftVoucherInsufficientBalance(
    requestedCents: PriceCents,
    balanceCents: PriceCents,
  ): EngagementError.GiftVoucherInsufficientBalance {
    return {
      errorCode: EngagementErrorCode.GiftVoucherInsufficientBalance,
      requestedCents,
      balanceCents,
    };
  },
  giftVoucherOverRestore(): EngagementError.GiftVoucherOverRestore {
    return { errorCode: EngagementErrorCode.GiftVoucherOverRestore };
  },
  giftVoucherCurrencyMismatch(
    expected: Currency,
    found: Currency,
  ): EngagementError.GiftVoucherCurrencyMismatch {
    return {
      errorCode: EngagementErrorCode.GiftVoucherCurrencyMismatch,
      expected,
      found,
    };
  },

  // ── Invitations ───────────────────────────────────────────────────────
  invitationRedemptionCountInvalid(
    attempted: number,
  ): EngagementError.InvitationRedemptionCountInvalid {
    return {
      errorCode: EngagementErrorCode.InvitationRedemptionCountInvalid,
      attempted,
    };
  },
  invitationSelfRedemption(): EngagementError.InvitationSelfRedemption {
    return { errorCode: EngagementErrorCode.InvitationSelfRedemption };
  },
  invitationNotFound(
    invitationId: InvitationId,
  ): EngagementError.InvitationNotFound {
    return { errorCode: EngagementErrorCode.InvitationNotFound, invitationId };
  },
  invitationAlreadyRedeemed(
    invitationId: InvitationId,
  ): EngagementError.InvitationAlreadyRedeemed {
    return {
      errorCode: EngagementErrorCode.InvitationAlreadyRedeemed,
      invitationId,
    };
  },
  invitationUnauthenticated(): EngagementError.InvitationUnauthenticated {
    return { errorCode: EngagementErrorCode.InvitationUnauthenticated };
  },
  invitationSwitchedOff(): EngagementError.InvitationSwitchedOff {
    return { errorCode: EngagementErrorCode.InvitationSwitchedOff };
  },
  invitationRegistrationRequired(): EngagementError.InvitationRegistrationRequired {
    return { errorCode: EngagementErrorCode.InvitationRegistrationRequired };
  },
  invitationNotNewClient(): EngagementError.InvitationNotNewClient {
    return { errorCode: EngagementErrorCode.InvitationNotNewClient };
  },

  // ── The loyalty catalogue ─────────────────────────────────────────────
  loyaltyCatalogDanglingCategory(
    seriesId: BadgeSeriesId,
    categoryId: BadgeCategoryId,
  ): EngagementError.LoyaltyCatalogDanglingCategory {
    return {
      errorCode: EngagementErrorCode.LoyaltyCatalogDanglingCategory,
      seriesId,
      categoryId,
    };
  },
  loyaltyCatalogDanglingSeason(
    seasonId: SeasonId,
    seriesId: BadgeSeriesId,
  ): EngagementError.LoyaltyCatalogDanglingSeason {
    return {
      errorCode: EngagementErrorCode.LoyaltyCatalogDanglingSeason,
      seasonId,
      seriesId,
    };
  },
  loyaltyCatalogDuplicateId(
    collection: string,
    id: string,
  ): EngagementError.LoyaltyCatalogDuplicateId {
    return {
      errorCode: EngagementErrorCode.LoyaltyCatalogDuplicateId,
      collection,
      id,
    };
  },
  loyaltyCatalogTiersNotRising(
    tierIds: readonly TierId[],
  ): EngagementError.LoyaltyCatalogTiersNotRising {
    return {
      errorCode: EngagementErrorCode.LoyaltyCatalogTiersNotRising,
      tierIds: [...tierIds],
    };
  },
  loyaltyCatalogCostNotPositive(
    rewardId: RewardId,
    cost: number,
  ): EngagementError.LoyaltyCatalogCostNotPositive {
    return {
      errorCode: EngagementErrorCode.LoyaltyCatalogCostNotPositive,
      rewardId,
      cost,
    };
  },

  // ── The rhythm's rule ─────────────────────────────────────────────────
  /** A rule fault with no bounds: the field at fault and the value handed in. */
  streakRule(
    errorCode: EngagementError.StreakBareCode,
    field: StreakRuleField,
    value: unknown,
  ): EngagementError.StreakBare {
    return { errorCode, field, value: scalarOf(value) };
  },
  /** A figure outside its inclusive range `min`–`max`. */
  streakRuleRange(
    errorCode: EngagementError.StreakRangeCode,
    field: StreakRuleField,
    value: unknown,
    min: number,
    max: number,
  ): EngagementError.StreakRange {
    return { errorCode, field, value: scalarOf(value), min, max };
  },
  streakNameEmpty(
    locale: Locale,
    value: unknown,
  ): EngagementError.StreakNameEmpty {
    return {
      errorCode: EngagementErrorCode.StreakNameEmpty,
      field:
        locale === Locale.Bg ? StreakRuleField.NameBg : StreakRuleField.NameEn,
      value: scalarOf(value),
      locale,
    };
  },
  streakUnknownOption(
    field: StreakRuleField,
    value: unknown,
    options: readonly string[],
  ): EngagementError.StreakUnknownOption {
    return {
      errorCode: EngagementErrorCode.StreakUnknownOption,
      field,
      value: scalarOf(value),
      options: listOf(options),
    };
  },
  /** The personal interval's floor sits above its ceiling. */
  streakClampInverted(
    minDays: number,
    maxDays: number,
  ): EngagementError.StreakClampInverted {
    return {
      errorCode: EngagementErrorCode.StreakClampInverted,
      field: StreakRuleField.IntervalMinDays,
      value: minDays,
      minDays,
      maxDays,
    };
  },
  /** A new client's interval sits outside the personal one's bounds. */
  streakFallbackOutsideClamp(
    value: number,
    minDays: number,
    maxDays: number,
  ): EngagementError.StreakFallbackOutsideClamp {
    return {
      errorCode: EngagementErrorCode.StreakFallbackOutsideClamp,
      field: StreakRuleField.IntervalFallbackDays,
      value,
      minDays,
      maxDays,
    };
  },
  /** A grace as long as the interval is a second interval, not a grace. */
  streakGraceNotShorterThanInterval(
    value: number,
    shortestIntervalDays: number,
  ): EngagementError.StreakGraceNotShorterThanInterval {
    return {
      errorCode: EngagementErrorCode.StreakGraceNotShorterThanInterval,
      field: StreakRuleField.GraceDays,
      value,
      shortestIntervalDays,
    };
  },
  /** Nobody starts with more protections than the reserve holds. */
  streakStartWithAboveCap(
    value: number,
    maxBanked: number,
  ): EngagementError.StreakStartWithAboveCap {
    return {
      errorCode: EngagementErrorCode.StreakStartWithAboveCap,
      field: StreakRuleField.ProtectionsStartWith,
      value,
      maxBanked,
    };
  },
  streakScheduleVersionNotRising(
    currentVersion: number,
    scheduledVersion: number,
  ): EngagementError.StreakScheduleVersionNotRising {
    return {
      errorCode: EngagementErrorCode.StreakScheduleVersionNotRising,
      field: StreakRuleField.ScheduledVersion,
      value: scheduledVersion,
      currentVersion,
    };
  },
  streakScheduleNotAfterCurrent(
    currentEffectiveFromLocalDate: LocalDate,
    scheduledEffectiveFromLocalDate: LocalDate,
  ): EngagementError.StreakScheduleNotAfterCurrent {
    return {
      errorCode: EngagementErrorCode.StreakScheduleNotAfterCurrent,
      field: StreakRuleField.ScheduledEffectiveFromLocalDate,
      value: scheduledEffectiveFromLocalDate,
      currentEffectiveFromLocalDate,
    };
  },
  repositoryFailure(): EngagementError.RepositoryFailure {
    return { errorCode: EngagementErrorCode.RepositoryFailure };
  },

  // ── Programs ──────────────────────────────────────────────────────────
  /** A sort order that is not a non-negative integer, or a contact that is not its method's shape, or a method given twice. */
  program(
    errorCode: EngagementError.ProgramCode,
    rawValue: unknown,
  ): EngagementError.ProgramError {
    return { errorCode, rawValue: scalarOf(rawValue) };
  },
  /** An update of a role, course or event that is no longer stored. */
  programNotFound(
    errorCode: EngagementError.ProgramNotFoundCode,
    programId: PositionId | CourseId | EventId,
  ): EngagementError.ProgramNotFound {
    return { errorCode, programId };
  },
  /** No zone can place the event: it names no shop, and the default shop is absent. */
  shopEventZoneUnknown(
    locationId: LocationId,
  ): EngagementError.ShopEventZoneUnknown {
    return { errorCode: EngagementErrorCode.ShopEventZoneUnknown, locationId };
  },
  /** The event names a shop that is not stored. */
  shopEventLocationUnknown(
    locationId: LocationId,
  ): EngagementError.ShopEventLocationUnknown {
    return {
      errorCode: EngagementErrorCode.ShopEventLocationUnknown,
      locationId,
    };
  },

  // ── A description's pictures (`addProgramImage`) ──────────────────────
  programImageUnauthenticated(): EngagementError.ProgramImageUnauthenticated {
    return { errorCode: EngagementErrorCode.ProgramImageUnauthenticated };
  },
  programImageForbidden(): EngagementError.ProgramImageForbidden {
    return { errorCode: EngagementErrorCode.ProgramImageForbidden };
  },
  programImageInvalidInput(
    field: string,
  ): EngagementError.ProgramImageInvalidInput {
    return { errorCode: EngagementErrorCode.ProgramImageInvalidInput, field };
  },
  programImageMissing(): EngagementError.ProgramImageMissing {
    return { errorCode: EngagementErrorCode.ProgramImageMissing };
  },
  programImageInvalid(): EngagementError.ProgramImageInvalid {
    return { errorCode: EngagementErrorCode.ProgramImageInvalid };
  },
  programImagesFull(): EngagementError.ProgramImagesFull {
    return { errorCode: EngagementErrorCode.ProgramImagesFull };
  },

  /** Narrows an error to one code — `EngagementError.is(e, EngagementErrorCode.CouponGrantNotActive)`. */
  is<C extends EngagementErrorCode>(
    error: EngagementError,
    errorCode: C,
  ): error is Extract<EngagementError, { readonly errorCode: C }> {
    return error.errorCode === errorCode;
  },
} as const;

export namespace EngagementError {
  /** An i18n-safe parameter value. */
  export type Scalar = string | number | boolean | null;

  type Bare<C extends EngagementErrorCode> = { readonly errorCode: C };

  export type IdEmpty = {
    readonly errorCode: typeof EngagementErrorCode.IdEmpty;
    /** Which id was blank — `'CouponId'`, `'InvitationId'`, … */
    readonly idType: string;
  };

  export type CouponExpiryDaysInvalid = {
    readonly errorCode: typeof EngagementErrorCode.CouponExpiryDaysInvalid;
    readonly attempted: number;
  };
  export type CouponValuePercentageInvalid = {
    readonly errorCode: typeof EngagementErrorCode.CouponValuePercentageInvalid;
    readonly attempted: number;
  };
  export type CouponValueAmountNotPositive = {
    readonly errorCode: typeof EngagementErrorCode.CouponValueAmountNotPositive;
    readonly attemptedCents: PriceCents;
  };
  export type CouponGrantCapacityInvalid = {
    readonly errorCode: typeof EngagementErrorCode.CouponGrantCapacityInvalid;
    readonly attempted: number;
  };
  export type CouponGrantNotActive = {
    readonly errorCode: typeof EngagementErrorCode.CouponGrantNotActive;
    readonly currentState: GrantStatus;
  };

  export type VoucherCodeInvalid = {
    readonly errorCode: typeof EngagementErrorCode.VoucherCodeInvalid;
    readonly attempted: string;
  };
  export type VoucherCodeDuplicate = {
    readonly errorCode: typeof EngagementErrorCode.VoucherCodeDuplicate;
    /** The repeated code, as typed. */
    readonly attempted: string;
  };
  export type GiftVoucherNotRedeemable = {
    readonly errorCode: typeof EngagementErrorCode.GiftVoucherNotRedeemable;
    readonly reason: VoucherRefusal;
  };
  export type GiftVoucherInsufficientBalance = {
    readonly errorCode: typeof EngagementErrorCode.GiftVoucherInsufficientBalance;
    readonly requestedCents: PriceCents;
    readonly balanceCents: PriceCents;
  };
  export type GiftVoucherOverRestore = Bare<
    typeof EngagementErrorCode.GiftVoucherOverRestore
  >;
  export type GiftVoucherCurrencyMismatch = {
    readonly errorCode: typeof EngagementErrorCode.GiftVoucherCurrencyMismatch;
    readonly expected: Currency;
    readonly found: Currency;
  };

  export type InvitationRedemptionCountInvalid = {
    readonly errorCode: typeof EngagementErrorCode.InvitationRedemptionCountInvalid;
    readonly attempted: number;
  };
  export type InvitationSelfRedemption = Bare<
    typeof EngagementErrorCode.InvitationSelfRedemption
  >;

  export type LoyaltyCatalogDanglingCategory = {
    readonly errorCode: typeof EngagementErrorCode.LoyaltyCatalogDanglingCategory;
    readonly seriesId: BadgeSeriesId;
    readonly categoryId: BadgeCategoryId;
  };
  export type LoyaltyCatalogDanglingSeason = {
    readonly errorCode: typeof EngagementErrorCode.LoyaltyCatalogDanglingSeason;
    readonly seasonId: SeasonId;
    readonly seriesId: BadgeSeriesId;
  };
  export type LoyaltyCatalogDuplicateId = {
    readonly errorCode: typeof EngagementErrorCode.LoyaltyCatalogDuplicateId;
    readonly collection: string;
    readonly id: string;
  };
  export type LoyaltyCatalogTiersNotRising = {
    readonly errorCode: typeof EngagementErrorCode.LoyaltyCatalogTiersNotRising;
    /** The tier ids in rank order — a 1-to-N list of brands (L3), not a joined string. */
    readonly tierIds: readonly TierId[];
  };
  export type LoyaltyCatalogCostNotPositive = {
    readonly errorCode: typeof EngagementErrorCode.LoyaltyCatalogCostNotPositive;
    readonly rewardId: RewardId;
    readonly cost: number;
  };

  /** The rule faults that carry only the field and the value. */
  export type StreakBareCode =
    | typeof EngagementErrorCode.StreakIdEmpty
    | typeof EngagementErrorCode.StreakVersionNotPositive
    | typeof EngagementErrorCode.StreakEffectiveDayInvalid
    | typeof EngagementErrorCode.StreakQualifierEmpty
    | typeof EngagementErrorCode.StreakUnknownExcuse;
  /** The rule faults of a figure outside its inclusive range. */
  export type StreakRangeCode =
    | typeof EngagementErrorCode.StreakMinGapOutOfRange
    | typeof EngagementErrorCode.StreakBookingHoldOutOfRange
    | typeof EngagementErrorCode.StreakIntervalOutOfRange
    | typeof EngagementErrorCode.StreakToleranceOutOfRange
    | typeof EngagementErrorCode.StreakGraceOutOfRange
    | typeof EngagementErrorCode.StreakRiskLeadOutOfRange
    | typeof EngagementErrorCode.StreakProtectionsOutOfRange
    | typeof EngagementErrorCode.StreakClientPauseOutOfRange
    | typeof EngagementErrorCode.StreakRepairOutOfRange;

  /** Every rule fault names the field at fault and the value handed in — all a page needs to name the control. */
  export type StreakBare = {
    readonly errorCode: StreakBareCode;
    readonly field: StreakRuleField;
    readonly value: Scalar;
  };
  export type StreakRange = {
    readonly errorCode: StreakRangeCode;
    readonly field: StreakRuleField;
    readonly value: Scalar;
    readonly min: number;
    readonly max: number;
  };
  export type StreakNameEmpty = {
    readonly errorCode: typeof EngagementErrorCode.StreakNameEmpty;
    readonly field: StreakRuleField;
    readonly value: Scalar;
    readonly locale: Locale;
  };
  export type StreakUnknownOption = {
    readonly errorCode: typeof EngagementErrorCode.StreakUnknownOption;
    readonly field: StreakRuleField;
    readonly value: Scalar;
    /** The closed set, comma-separated. */
    readonly options: string;
  };
  export type StreakClampInverted = {
    readonly errorCode: typeof EngagementErrorCode.StreakClampInverted;
    readonly field: StreakRuleField;
    readonly value: number;
    readonly minDays: number;
    readonly maxDays: number;
  };
  export type StreakFallbackOutsideClamp = {
    readonly errorCode: typeof EngagementErrorCode.StreakFallbackOutsideClamp;
    readonly field: StreakRuleField;
    readonly value: number;
    readonly minDays: number;
    readonly maxDays: number;
  };
  export type StreakGraceNotShorterThanInterval = {
    readonly errorCode: typeof EngagementErrorCode.StreakGraceNotShorterThanInterval;
    readonly field: StreakRuleField;
    readonly value: number;
    readonly shortestIntervalDays: number;
  };
  export type StreakStartWithAboveCap = {
    readonly errorCode: typeof EngagementErrorCode.StreakStartWithAboveCap;
    readonly field: StreakRuleField;
    readonly value: number;
    readonly maxBanked: number;
  };
  /** Any fault `StreakRule.parse` (and its interval and qualifier) can report. */
  export type StreakRuleError =
    | StreakBare
    | StreakRange
    | StreakNameEmpty
    | StreakUnknownOption
    | StreakClampInverted
    | StreakFallbackOutsideClamp
    | StreakGraceNotShorterThanInterval
    | StreakStartWithAboveCap;
  export type StreakScheduleVersionNotRising = {
    readonly errorCode: typeof EngagementErrorCode.StreakScheduleVersionNotRising;
    readonly field: StreakRuleField;
    readonly value: number;
    readonly currentVersion: number;
  };
  export type StreakScheduleNotAfterCurrent = {
    readonly errorCode: typeof EngagementErrorCode.StreakScheduleNotAfterCurrent;
    readonly field: StreakRuleField;
    readonly value: LocalDate;
    readonly currentEffectiveFromLocalDate: LocalDate;
  };
  export type RepositoryFailure = Bare<
    typeof EngagementErrorCode.RepositoryFailure
  >;

  export type ProgramCode =
    | typeof EngagementErrorCode.PositionSortOrderInvalid
    | typeof EngagementErrorCode.PositionContactInvalid
    | typeof EngagementErrorCode.CourseSortOrderInvalid
    | typeof EngagementErrorCode.CourseContactInvalid
    | typeof EngagementErrorCode.ShopEventSortOrderInvalid
    | typeof EngagementErrorCode.ShopEventContactInvalid
    | typeof EngagementErrorCode.ProgramBodyTooLong
    | typeof EngagementErrorCode.ProgramBodyTooManyImages;
  export type ProgramError = {
    readonly errorCode: ProgramCode;
    readonly rawValue: Scalar;
  };
  export type ProgramNotFoundCode =
    | typeof EngagementErrorCode.PositionNotFound
    | typeof EngagementErrorCode.CourseNotFound
    | typeof EngagementErrorCode.ShopEventNotFound;
  export type ProgramNotFound = {
    readonly errorCode: ProgramNotFoundCode;
    readonly programId: PositionId | CourseId | EventId;
  };
  export type ProgramImageUnauthenticated = Bare<
    typeof EngagementErrorCode.ProgramImageUnauthenticated
  >;
  export type ProgramImageForbidden = Bare<
    typeof EngagementErrorCode.ProgramImageForbidden
  >;
  export type ProgramImageInvalidInput = {
    readonly errorCode: typeof EngagementErrorCode.ProgramImageInvalidInput;
    /** The request field at fault (`programId`, `stagedName`, `mediaWidth`, …). */
    readonly field: string;
  };
  export type ProgramImageMissing = Bare<
    typeof EngagementErrorCode.ProgramImageMissing
  >;
  export type ProgramImageInvalid = Bare<
    typeof EngagementErrorCode.ProgramImageInvalid
  >;
  export type ProgramImagesFull = Bare<
    typeof EngagementErrorCode.ProgramImagesFull
  >;
  /** What `addProgramImage` refuses with, beside the store's own failure. */
  export type ProgramImageError =
    | ProgramImageUnauthenticated
    | ProgramImageForbidden
    | ProgramImageInvalidInput
    | ProgramImageMissing
    | ProgramImageInvalid
    | ProgramImagesFull;
  export type ShopEventZoneUnknown = {
    readonly errorCode: typeof EngagementErrorCode.ShopEventZoneUnknown;
    /** The default shop the save read for an event at no shop, and found absent. */
    readonly locationId: LocationId;
  };
  export type ShopEventLocationUnknown = {
    readonly errorCode: typeof EngagementErrorCode.ShopEventLocationUnknown;
    /** The shop the event names — read, and not stored. */
    readonly locationId: LocationId;
  };
  export type InvitationNotFound = {
    readonly errorCode: typeof EngagementErrorCode.InvitationNotFound;
    readonly invitationId: InvitationId;
  };
  export type InvitationAlreadyRedeemed = {
    readonly errorCode: typeof EngagementErrorCode.InvitationAlreadyRedeemed;
    readonly invitationId: InvitationId;
  };
  export type InvitationUnauthenticated = Bare<
    typeof EngagementErrorCode.InvitationUnauthenticated
  >;
  export type InvitationSwitchedOff = Bare<
    typeof EngagementErrorCode.InvitationSwitchedOff
  >;
  export type InvitationRegistrationRequired = Bare<
    typeof EngagementErrorCode.InvitationRegistrationRequired
  >;
  export type InvitationNotNewClient = Bare<
    typeof EngagementErrorCode.InvitationNotNewClient
  >;
}
