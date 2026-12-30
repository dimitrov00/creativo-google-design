import {
  Actor,
  Identifier,
  OtpDestinationType,
  OtpPurpose,
  Role,
} from '@creativo/domains/identity/components';
import type { ContactOtp } from '@creativo/domains/identity/entities';
import {
  AuditAction,
  AuditContext,
  AuditedProfileField,
  AuditTargetRef,
  PolicyPassStamp,
} from '@creativo/domains/governance/components';
import { ClientStatsPolicy } from '@creativo/domains/customers/components';
import {
  CouponValue,
  GrantCapacityTerms,
  GrantExpiryTerms,
  GrantLifecycle,
  RedemptionCount,
  ReferralProgress,
  ReferralReward,
  ReferralStep,
  VoucherCode,
  VoucherLifecycle,
  type VoucherRedemption,
} from '@creativo/domains/loyalty/components';
import { E164, Email } from '@creativo/domains/foundation/components';
import { NotificationPayload } from '@creativo/domains/notifications/components';
import { PhotoOrigin } from '@creativo/domains/catalog/components';
import {
  DepositCall,
  DepositProvider,
  SeatLabel,
  SeatOccupant,
  SubjectRelationship,
  TillAction,
  type TillCall,
} from '@creativo/domains/booking/components';
import { WaitlistLifecycle } from '@creativo/domains/waitlist/components';
import {
  AppointmentId,
  AppointmentPhotoId,
  AuditEntryId,
  AuditResourceId,
  ClientMoneyStatsId,
  ClientOperationId,
  CouponGrantId,
  CouponId,
  CustomerId,
  GiftVoucherId,
  ImpersonationSessionId,
  InvitationId,
  InvitedFriendId,
  JournalEntryId,
  Locale,
  NotificationId,
  OperationId,
  OtpId,
  PushDeviceId,
  SeatId,
  UserId,
  UtcEpochMs,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import type {
  Appointment,
  DepositRecord,
} from '@creativo/domains/booking/entities';
import type {
  AppointmentNote,
  AppointmentPhoto,
  ClientMoneyRecord,
  ClientStatsRecord,
} from '@creativo/domains/customers/entities';
import type { AuditEntry } from '@creativo/domains/governance/entities';
import type {
  BadgeProgress,
  CouponGrant,
  GiftVoucher,
  InvitedFriend,
  JournalEntry,
  LoyaltyAccount,
  Referral,
  SeasonProgress,
} from '@creativo/domains/loyalty/entities';
import type {
  InboxNotification,
  PushDevice,
} from '@creativo/domains/notifications/entities';
import type { Invitation } from '@creativo/domains/team/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import { AppointmentIndexSystem } from '@creativo/domains/booking/indexing';
import type { ClientFootprint } from '@creativo/domains/governance/systems';
import { ClientStatsSystem } from '@creativo/domains/customers/statistics';
import {
  appointmentFixture,
  seatFixture,
  cents,
  EUR,
} from '@creativo/domains/booking/testing';

import {
  type LoyaltyWorld,
  type LoyaltyClientFixture,
  loyaltyAccountFixtures,
} from '@creativo/domains/loyalty/testing';
import {
  customerFixture,
  impersonationSessionFixture,
  otpFixture,
  userFixture,
} from '@creativo/domains/identity/testing';

import type { ClientFootprintState } from './privacy.fakes';
import type { ClientStatsReadState } from '@creativo/domains/scheduling/testing';
import {
  customerOf,
  FIXTURE_NOW,
  FIXTURE_NOW_UTC_MS,
  fixtureWalkInHash,
  unwrapOk,
} from '@creativo/domains/contracts/testing';

/** A completed return with private operation, session and staff references. */
export function privacyDeposit(visit: Appointment): DepositRecord {
  const seat = visit.seats[0];
  if (!visit.ownerCustomerId || !seat)
    throw new Error('test deposit needs a holder');
  return {
    id: visit.id,
    holderCustomerId: visit.ownerCustomerId,
    serviceId: seat.serviceId,
    locationId: visit.locationId,
    revision: 6,
    currency: EUR,
    principalCents: cents(2500),
    amountCents: cents(500),
    paidCents: cents(500),
    refundedCents: cents(500),
    refundTargetCents: cents(500),
    paidAtUtcMs: FIXTURE_NOW_UTC_MS,
    updatedAtUtcMs: FIXTURE_NOW_UTC_MS,
    expiresAtUtcMs: UtcEpochMs.plusHours(FIXTURE_NOW_UTC_MS, 1),
    depositProvider: DepositProvider.Simulator,
    depositState: DepositCall.state.Refunded,
    pendingAction: null,
    requestedAction: DepositCall.action.Refund,
    requestedRefundCents: cents(500),
    requestedBy: UserId.of('private-deposit-operator'),
    sessionId: OperationId.of('private-deposit-session'),
    attemptId: unwrapOk(ClientOperationId.parse('private-deposit-attempt')),
    requestId: unwrapOk(ClientOperationId.parse('private-deposit-request')),
  };
}

/** Repeated operator references must never leave in a client's file. */
export function privacyTillEntry(visit: Appointment): TillCall.Entry {
  return {
    appointmentId: visit.id,
    visitRevision: visit.revision,
    visitWriteOperationId: visit.writeOperationId,
    localDate: visit.localDate,
    locationId: visit.locationId,
    currency: EUR,
    balanceDueCents: cents(2450),
    depositCents: cents(0),
    tipsCents: cents(150),
    redeemedCents: cents(0),
    discountCents: cents(100),
    tillAction: TillAction.Cash,
    previousId: null,
    operationId: unwrapOk(
      ClientOperationId.parse('private-till-operation-001'),
    ),
    recordedBy: UserId.of('private-till-operator'),
    utcEpochMs: FIXTURE_NOW_UTC_MS,
  };
}

// ── The sentinels ─────────────────────────────────────────────────────────

/** P's personal values — each a string no other fixture spells. */
export const PRIVACY_SENTINELS = {
  name: 'Sentinel Firstname',
  lastName: 'Sentinel Lastname',
  phone: E164.of('+359880000777'),
  email: Email.of('sentinel@example.invalid'),
  note: 'sentinel note text',
  contactNote: 'sentinel contact note',
  label: 'Sentinel Label',
  voucherCode: 'PSENTINELCODE',
  shotUrl: 'https://example.invalid/sentinel-shot-token',
  libraryUrl: 'https://example.invalid/sentinel-library-token',
  sessionReason: 'sentinel session reason',
  pushEndpoint: 'https://push.example.invalid/sentinel-device',
  pushAuth: 'PSentinelPushAuth00000',
} as const;

/** P has requested a change but does not yet own the proposed address. */
export function contactOtpPair(
  userId: UserId,
): readonly [ContactOtp, ContactOtp] {
  const currentId = OtpId.of('otp-p-current');
  const current: ContactOtp = {
    ...otpFixture({ id: currentId }),
    otpDestinationType: OtpDestinationType.Email,
    destination: Identifier.of(PRIVACY_SENTINELS.email),
    otpPurpose: OtpPurpose.ContactCurrent,
    contactUserId: userId,
    contactCurrentId: currentId,
    sessionRevision: null,
  };
  return [
    current,
    {
      ...current,
      id: OtpId.of('otp-p-proposed'),
      destination: Identifier.of('unconfirmed@example.invalid'),
      otpPurpose: OtpPurpose.ContactReplacement,
    },
  ];
}

/** Q's personal values — none may reach P's bundle. */
export const OTHER_SENTINELS = {
  name: 'Other Sentinel',
  phone: E164.of('+359880000888'),
  email: Email.of('other@example.invalid'),
  note: 'other note text',
  contactNote: 'other contact note',
  label: 'Other Label',
  guestLabel: 'Other Guest',
  voucherCode: 'QSENTINELCODE',
  url: 'https://example.invalid/other-photo-token',
  sessionReason: 'other session reason',
  pushEndpoint: 'https://push.example.invalid/other-device',
  pushAuth: 'QSentinelPushAuth00000',
} as const;

/** W's values (a walk-in) and a THIRD person's contact on W's own visit. */
export const WALK_IN_SENTINELS = {
  label: 'Walkin Sentinel',
  phone: E164.of('+359880000999'),
  thirdName: 'Third Sentinel',
  thirdPhone: E164.of('+359880000555'),
} as const;

// ── The world ─────────────────────────────────────────────────────────────

/** An instant `days` before the pinned clock. */
function daysAgo(days: number): UtcEpochMs {
  return UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -days * 86_400_000);
}

function label(text: string): SeatLabel {
  const parsed = SeatLabel.parse(text);
  if (!parsed.ok) throw new Error(`a broken fixture label: ${text}`);
  return parsed.value;
}

/** A voucher line of `code`, live. */
function redemption(voucherId: GiftVoucherId, code: string): VoucherRedemption {
  return {
    voucherId,
    code: VoucherCode.of(code),
    amountCents: cents(1000),
    balanceAfterCents: cents(4000),
    currency: EUR,
    appliedAtUtcMs: daysAgo(5),
    reversedAtUtcMs: null,
  };
}

function voucher(
  id: GiftVoucherId,
  code: string,
  customerId: CustomerId,
  userId: UserId,
): GiftVoucher {
  return {
    id,
    code: VoucherCode.of(code),
    initialValueCents: cents(5000),
    balanceCents: cents(4000),
    currency: EUR,
    issuedAtUtcMs: daysAgo(30),
    expiresAtUtcMs: null,
    expiresLocalDate: null,
    issuedToCustomerId: customerId,
    holderUserId: userId,
    ...VoucherLifecycle.active(),
  };
}

function grant(
  id: string,
  customerId: CustomerId,
  userId: UserId,
): CouponGrant {
  const value = CouponValue.percentOff(10);
  if (!value.ok) throw new Error('a broken fixture coupon value');
  return {
    id: CouponGrantId.of(id),
    customerId,
    holderUserId: userId,
    couponId: CouponId.of('coupon-autumn'),
    grantedAtUtcMs: daysAgo(20),
    ...value.value,
    ...GrantLifecycle.active(
      GrantCapacityTerms.singleUse(),
      GrantExpiryTerms.none(),
    ),
  };
}

function photo(
  id: string,
  appointmentId: AppointmentId,
  clientCustomerId: CustomerId | null,
  clientLabel: string,
  photoOrigin: PhotoOrigin,
  url: string,
): AppointmentPhoto {
  return {
    id: AppointmentPhotoId.of(id),
    appointmentId,
    barberId: seatFixture().barberId,
    clientCustomerId,
    clientLabel,
    takenByUserId: null,
    takenAtUtcMs: daysAgo(10),
    width: null,
    height: null,
    photoOrigin,
    label: null,
    // The object a SHOT photo owns — `uploadPhotoBytes`' own layout.
    path: `appointmentPhotos/${appointmentId}/${id}`,
    url,
  };
}

function statsOf(customerId: CustomerId): ClientStatsRecord {
  return {
    id: customerId,
    customerId,
    ...ClientStatsSystem.stats(
      customerId,
      [],
      ClientStatsPolicy.DEFAULT,
      FIXTURE_NOW,
    ),
    version: 1,
    updatedAtUtcMs: daysAgo(1),
    ...PolicyPassStamp.NONE,
  };
}

function moneyOf(customerId: CustomerId): ClientMoneyRecord {
  return {
    id: ClientMoneyStatsId.FIXED,
    customerId,
    ...ClientStatsSystem.money(customerId, []),
    version: 1,
    updatedAtUtcMs: daysAgo(1),
  };
}

function waitlistRequest(id: string, ownerUserId: UserId): WaitlistRequest {
  return {
    id: WaitlistRequestId.of(id),
    offerLocationId: null,
    offerLocalDate: null,
    offerExpiresAtUtcMs: null,
    offerSeats: [],
    ownerUserId,
    locationId: null,
    localDates: [FIXTURE_NOW.localDate],
    utcEpochMs: FIXTURE_NOW_UTC_MS,
    createdAtUtcMs: daysAgo(2),
    cartSeats: [],
    cartNextSequence: 0,
    flexibleDays: [],
    ...WaitlistLifecycle.open(daysAgo(2)),
  };
}

function notification(
  id: string,
  appointmentId: AppointmentId,
): InboxNotification {
  return {
    id: NotificationId.of(id),
    sentAtUtcMs: daysAgo(3),
    readAtUtcMs: null,
    ...NotificationPayload.appointmentReminder(
      appointmentId,
      FIXTURE_NOW.localDate,
      seatFixture().startMinutes,
    ),
  };
}

/** A device's P-256 public key — 65 bytes of unpadded base64url, no person's value. */
const FIXTURE_P256DH = `B${'A'.repeat(86)}`;

/** One device an account receives push notices on, subscribed a month ago. */
function pushDevice(
  id: string,
  pushEndpoint: string,
  pushAuth: string,
): PushDevice {
  return {
    id: PushDeviceId.of(id),
    subscribedAtUtcMs: daysAgo(30),
    pushEndpoint,
    pushP256dh: FIXTURE_P256DH,
    pushAuth,
    pushLocale: Locale.Bg,
  };
}

function invitation(
  id: string,
  inviterUserId: UserId,
  inviterName: string,
): Invitation {
  return {
    id: InvitationId.of(id),
    inviterUserId,
    inviterName,
    redemptionCount: RedemptionCount.zero(),
    createdAtUtcMs: daysAgo(40),
    ...ReferralReward.IN_FORCE,
  };
}

/** One friend as their inviter reads them: joined, nothing booked yet. */
function invitedFriend(id: string, friendFirstName: string): InvitedFriend {
  return {
    id: InvitedFriendId.of(id),
    friendFirstName,
    friendJoinedAtUtcMs: daysAgo(20),
    ...ReferralReward.IN_FORCE,
    ...ReferralProgress.open(ReferralStep.Joined),
  };
}

/** The referral behind {@link invitedFriend}: the friend's record, ids only. */
function referral(
  friendCustomerId: CustomerId,
  inviterUserId: UserId,
  invitationId: string,
  invitedFriendId: string,
): Referral {
  return {
    id: friendCustomerId,
    invitationId: InvitationId.of(invitationId),
    inviterUserId,
    invitedFriendId: InvitedFriendId.of(invitedFriendId),
    friendJoinedAtUtcMs: daysAgo(20),
    referralCompletedAtUtcMs: null,
    ...ReferralReward.IN_FORCE,
    ...ReferralProgress.open(ReferralStep.Joined),
  };
}

/** One audit row, filed at `days` ago — ids, tags and the target only. */
function auditRow(
  id: string,
  days: number,
  actor: Actor,
  target: AuditTargetRef,
  resourceId: AuditResourceId,
): AuditEntry {
  return {
    id: AuditEntryId.of(id),
    recordedAtUtcMs: daysAgo(days),
    resourceId,
    auditOperationId: null,
    ...actor,
    ...AuditContext.profile(AuditAction.ProfileUpdated, [
      AuditedProfileField.FirstName,
    ]),
    ...target,
  };
}

/** One person's loyalty documents. */
type PersonLoyalty = {
  readonly account: LoyaltyAccount;
  readonly badgeProgress: readonly BadgeProgress[];
  readonly seasonProgress: readonly SeasonProgress[];
  readonly journal: readonly JournalEntry[];
};

/** One person's loyalty documents, re-keyed onto the record (the fixture accounts are someone else's). */
function loyaltyOf(
  customerId: CustomerId,
  from: LoyaltyClientFixture,
): PersonLoyalty {
  return {
    account: { ...from.account, id: customerId, customerId },
    badgeProgress: from.badgeProgress,
    seasonProgress: from.seasonProgress,
    journal: from.clientJournal.slice(0, 2).map((entry): JournalEntry => ({
      ...entry,
      id: JournalEntryId.forEntry(customerId, entry.seq),
      customerId,
    })),
  };
}

/** The audit rows of the world filed against P (the record, the account, P's party seat). */
export const PERSON_ROW_IDS: readonly string[] = [
  'row-p-record',
  'row-p-account',
  'row-p-party',
];

/** The three people's ids, and the visits and documents the specs name. */
export type PrivacyWorld = {
  readonly person: { readonly userId: UserId; readonly customerId: CustomerId };
  readonly other: { readonly userId: UserId; readonly customerId: CustomerId };
  /** W — a walk-in record keyed by W's phone under `fixtureWalkInHash`. */
  readonly walkIn: { readonly customerId: CustomerId };
  /** Q's walk-in companion on the party. */
  readonly otherWalkIn: { readonly customerId: CustomerId };
  /** The admin who asks (stored `admin`), and a sysadmin and a barber who may not. */
  readonly admin: UserId;
  readonly sysadmin: UserId;
  readonly barber: UserId;
  readonly visits: {
    /** P alone; P's contact; P's voucher line; a note; a shot photo and a photo naming nobody. */
    readonly solo: Appointment;
    /** Q's party: Q (self), P (companion), Q's walk-in companion, an anonymous guest; Q's contact, note and voucher line. */
    readonly party: Appointment;
    /** A staff party `[WALK_IN W, ANONYMOUS]`, no owner — its contact is W's. */
    readonly walkInParty: Appointment;
    /** A visit only W sat, carrying a third person's contact. */
    readonly walkInThird: Appointment;
  };
  readonly state: ClientFootprintState;
  readonly loyalty: LoyaltyWorld;
  readonly stats: ClientStatsReadState;
  readonly auditRows: readonly AuditEntry[];
  readonly roles: ReadonlyMap<UserId, readonly Role[]>;
  /** P's footprint exactly as `exportClientData` reads it. */
  readonly personFootprint: ClientFootprint;
};

/** A fresh world (every value new, so a spec may freeze or reorder it). */
export function privacyWorld(): PrivacyWorld {
  const pUser = UserId.of('u-privacy-p');
  const qUser = UserId.of('u-privacy-q');
  const p = customerOf(pUser);
  const q = customerOf(qUser);
  const w = CustomerId.forWalkIn(WALK_IN_SENTINELS.phone, fixtureWalkInHash);
  const qw = CustomerId.forWalkIn('+359880000444', fixtureWalkInHash);
  const admin = UserId.of('u-privacy-admin');
  const sysadmin = UserId.of('u-privacy-sysadmin');
  const barber = UserId.of('u-privacy-barber');
  const pVoucher = GiftVoucherId.of('voucher-p');
  const qVoucher = GiftVoucherId.of('voucher-q');

  const solo = appointmentFixture({
    id: AppointmentId.of('appt-p-solo'),
    ownerUserId: pUser,
    subjectUserIds: [pUser],
    ownerCustomerId: p,
    subjectCustomerIds: [p],
    seats: [
      seatFixture({
        seatId: SeatId.of('seat-p-solo'),
        occupant: SeatOccupant.account(pUser, p, SubjectRelationship.Self),
      }),
    ],
    contactName: PRIVACY_SENTINELS.name,
    contactPhone: PRIVACY_SENTINELS.phone,
    contactEmail: PRIVACY_SENTINELS.email,
    contactNote: PRIVACY_SENTINELS.contactNote,
    voucherRedemptions: [redemption(pVoucher, PRIVACY_SENTINELS.voucherCode)],
    utcEpochMs: daysAgo(10),
  });
  const party = appointmentFixture({
    id: AppointmentId.of('appt-q-party'),
    ownerUserId: qUser,
    subjectUserIds: [pUser, qUser],
    ownerCustomerId: q,
    subjectCustomerIds: [p, q, qw].sort(),
    seats: [
      seatFixture({
        seatId: SeatId.of('seat-q-self'),
        occupant: SeatOccupant.account(qUser, q, SubjectRelationship.Self),
      }),
      seatFixture({
        seatId: SeatId.of('seat-p-companion'),
        occupant: SeatOccupant.account(pUser, p, SubjectRelationship.Companion),
      }),
      seatFixture({
        seatId: SeatId.of('seat-q-walk-in'),
        occupant: SeatOccupant.walkIn(qw, label(OTHER_SENTINELS.label)),
      }),
      seatFixture({
        seatId: SeatId.of('seat-q-guest'),
        occupant: SeatOccupant.anonymous(label(OTHER_SENTINELS.guestLabel)),
      }),
    ],
    contactName: OTHER_SENTINELS.name,
    contactPhone: OTHER_SENTINELS.phone,
    contactEmail: OTHER_SENTINELS.email,
    contactNote: OTHER_SENTINELS.contactNote,
    voucherRedemptions: [redemption(qVoucher, OTHER_SENTINELS.voucherCode)],
    utcEpochMs: daysAgo(5),
  });
  const walkInParty = appointmentFixture({
    id: AppointmentId.of('appt-w-party'),
    ownerUserId: null,
    subjectUserIds: [],
    ownerCustomerId: null,
    subjectCustomerIds: [w],
    seats: [
      seatFixture({
        seatId: SeatId.of('seat-w'),
        occupant: SeatOccupant.walkIn(w, label(WALK_IN_SENTINELS.label)),
      }),
      seatFixture({
        seatId: SeatId.of('seat-w-guest'),
        occupant: SeatOccupant.anonymous(label('Гост 2')),
      }),
    ],
    contactName: WALK_IN_SENTINELS.label,
    contactPhone: WALK_IN_SENTINELS.phone,
    utcEpochMs: daysAgo(7),
  });
  const walkInThird = appointmentFixture({
    id: AppointmentId.of('appt-w-third'),
    ownerUserId: null,
    subjectUserIds: [],
    ownerCustomerId: null,
    subjectCustomerIds: [w],
    seats: [
      seatFixture({
        seatId: SeatId.of('seat-w-alone'),
        occupant: SeatOccupant.walkIn(w, label(WALK_IN_SENTINELS.label)),
      }),
    ],
    contactName: WALK_IN_SENTINELS.thirdName,
    contactPhone: WALK_IN_SENTINELS.thirdPhone,
    utcEpochMs: daysAgo(3),
  });

  const pRecord = customerFixture({
    id: p,
    userId: pUser,
    displayName: `${PRIVACY_SENTINELS.name} ${PRIVACY_SENTINELS.lastName}`,
    phone: PRIVACY_SENTINELS.phone,
    email: PRIVACY_SENTINELS.email,
    searchName: 'sentinel firstname sentinel lastname',
    searchPrefixes: ['s', 'se', 'sen'],
  });
  const qRecord = customerFixture({
    id: q,
    userId: qUser,
    displayName: OTHER_SENTINELS.name,
    phone: OTHER_SENTINELS.phone,
    email: OTHER_SENTINELS.email,
    searchName: 'other sentinel',
    searchPrefixes: ['o', 'ot', 'oth'],
  });
  const wRecord = customerFixture({
    id: w,
    userId: null,
    displayName: WALK_IN_SENTINELS.label,
    phone: WALK_IN_SENTINELS.phone,
    email: null,
    searchName: 'walkin sentinel',
    searchPrefixes: ['w', 'wa', 'wal'],
  });
  const qwRecord = customerFixture({
    id: qw,
    userId: null,
    displayName: OTHER_SENTINELS.label,
    phone: E164.of('+359880000444'),
    email: null,
    searchName: 'other label',
    searchPrefixes: ['o', 'ot', 'oth'],
  });
  const pAccount = userFixture({
    id: pUser,
    firstName: PRIVACY_SENTINELS.name,
    lastName: PRIVACY_SENTINELS.lastName,
    phone: PRIVACY_SENTINELS.phone,
    email: PRIVACY_SENTINELS.email,
    searchName: 'sentinel firstname sentinel lastname',
    searchPrefixes: ['s', 'se', 'sen'],
  });
  const qAccount = userFixture({
    id: qUser,
    firstName: OTHER_SENTINELS.name,
    lastName: 'Other',
    phone: OTHER_SENTINELS.phone,
    email: OTHER_SENTINELS.email,
    searchName: 'other sentinel',
    searchPrefixes: ['o', 'ot', 'oth'],
  });

  const soloNote: AppointmentNote = {
    id: solo.id,
    text: PRIVACY_SENTINELS.note,
    authorUserId: barber,
    writtenAtUtcMs: daysAgo(10),
  };
  const partyNote: AppointmentNote = {
    id: party.id,
    text: OTHER_SENTINELS.note,
    authorUserId: barber,
    writtenAtUtcMs: daysAgo(5),
  };
  const pShot = photo(
    'photo-p-shot',
    solo.id,
    p,
    PRIVACY_SENTINELS.label,
    PhotoOrigin.Shot,
    PRIVACY_SENTINELS.shotUrl,
  );
  const pLibrary = photo(
    'photo-p-library',
    party.id,
    p,
    PRIVACY_SENTINELS.label,
    PhotoOrigin.Library,
    PRIVACY_SENTINELS.libraryUrl,
  );
  const pNobody = photo(
    'photo-p-nobody',
    solo.id,
    null,
    PRIVACY_SENTINELS.label,
    PhotoOrigin.Shot,
    PRIVACY_SENTINELS.shotUrl,
  );
  const photos: readonly AppointmentPhoto[] = [
    pShot,
    pLibrary,
    pNobody,
    photo(
      'photo-q-shot',
      party.id,
      q,
      OTHER_SENTINELS.label,
      PhotoOrigin.Shot,
      OTHER_SENTINELS.url,
    ),
    photo(
      'photo-party-nobody',
      party.id,
      null,
      OTHER_SENTINELS.label,
      PhotoOrigin.Shot,
      OTHER_SENTINELS.url,
    ),
  ];
  const pGrant = grant('grant-p', p, pUser);
  const pVoucherDoc = voucher(
    pVoucher,
    PRIVACY_SENTINELS.voucherCode,
    p,
    pUser,
  );
  const pWaitlist = waitlistRequest('wl-p', pUser);
  const pInvitation = invitation('inv-p', pUser, PRIVACY_SENTINELS.name);
  const pSession = impersonationSessionFixture({
    id: ImpersonationSessionId.of('session-p'),
    adminUserId: admin,
    targetUserId: pUser,
    reason: PRIVACY_SENTINELS.sessionReason,
  });
  const pOtp = otpFixture({
    id: OtpId.of('otp-p-phone'),
    destination: Identifier.of(PRIVACY_SENTINELS.phone),
  });
  const pLoyalty = loyaltyOf(p, loyaltyAccountFixtures.georgi);
  const qLoyalty = loyaltyOf(q, loyaltyAccountFixtures.martin);
  const notifications = new Map<UserId, readonly InboxNotification[]>([
    [pUser, [notification('note-p-1', solo.id)]],
    [qUser, [notification('note-q-1', party.id)]],
  ]);
  const pushDevices = new Map<UserId, readonly PushDevice[]>([
    [
      pUser,
      [
        pushDevice(
          'device-p-1',
          PRIVACY_SENTINELS.pushEndpoint,
          PRIVACY_SENTINELS.pushAuth,
        ),
      ],
    ],
    [
      qUser,
      [
        pushDevice(
          'device-q-1',
          OTHER_SENTINELS.pushEndpoint,
          OTHER_SENTINELS.pushAuth,
        ),
      ],
    ],
  ]);

  const pResource = AuditResourceId.forCustomer(p);
  const auditRows: readonly AuditEntry[] = [
    auditRow(
      'row-p-record',
      10,
      Actor.user(pUser),
      AuditTargetRef.customer(p),
      pResource,
    ),
    auditRow(
      'row-p-account',
      8,
      Actor.admin(admin),
      AuditTargetRef.user(pUser),
      AuditResourceId.forUser(pUser),
    ),
    auditRow(
      'row-p-party',
      5,
      Actor.user(qUser),
      AuditTargetRef.customer(p),
      pResource,
    ),
    auditRow(
      'row-q-record',
      5,
      Actor.user(qUser),
      AuditTargetRef.customer(q),
      AuditResourceId.forCustomer(q),
    ),
    auditRow(
      'row-p-acts-on-q',
      4,
      Actor.user(pUser),
      AuditTargetRef.customer(q),
      AuditResourceId.forCustomer(q),
    ),
  ];
  // P invited somebody else; Q invited P, so Q reads P's name.
  const invitedFriends = new Map<UserId, readonly InvitedFriend[]>([
    [pUser, [invitedFriend('inv-p_000001', OTHER_SENTINELS.name)]],
    [qUser, [invitedFriend('inv-q_000001', PRIVACY_SENTINELS.name)]],
  ]);
  const pReferral = referral(p, qUser, 'inv-q', 'inv-q_000001');
  const state: ClientFootprintState = {
    records: [pRecord, qRecord, wRecord, qwRecord],
    users: [pAccount, qAccount],
    visits: [solo, party, walkInParty, walkInThird],
    notes: [soloNote, partyNote],
    photos,
    uploads: [],
    tillChanges: [],
    deposits: [],
    grants: [pGrant, grant('grant-q', q, qUser)],
    vouchers: [
      pVoucherDoc,
      voucher(qVoucher, OTHER_SENTINELS.voucherCode, q, qUser),
    ],
    journal: [...pLoyalty.journal, ...qLoyalty.journal],
    notifications,
    pushDevices,
    waitlist: [pWaitlist, waitlistRequest('wl-q', qUser)],
    waitlistOutcomes: [],
    visitFeedback: [],
    staffInvites: [],
    invitations: [
      pInvitation,
      invitation('inv-q', qUser, OTHER_SENTINELS.name),
    ],
    invitedFriends,
    referrals: [pReferral],
    rebookTrials: [],
    clientIntakes: [],
    sessions: [
      pSession,
      impersonationSessionFixture({
        id: ImpersonationSessionId.of('session-q'),
        adminUserId: admin,
        targetUserId: qUser,
        reason: OTHER_SENTINELS.sessionReason,
      }),
    ],
    otps: [
      pOtp,
      otpFixture({
        id: OtpId.of('otp-q-phone'),
        destination: Identifier.of(OTHER_SENTINELS.phone),
      }),
    ],
  };
  const loyalty: LoyaltyWorld = {
    accounts: new Map([
      [p, pLoyalty.account],
      [q, qLoyalty.account],
    ]),
    badgeProgress: new Map([
      [p, pLoyalty.badgeProgress],
      [q, qLoyalty.badgeProgress],
    ]),
    seasonProgress: new Map([
      [p, pLoyalty.seasonProgress],
      [q, qLoyalty.seasonProgress],
    ]),
    calls: [],
  };
  const stats: ClientStatsReadState = {
    stats: [statsOf(p), statsOf(q)],
    money: [moneyOf(p), moneyOf(q)],
  };
  const personFootprint: ClientFootprint = {
    record: pRecord,
    account: pAccount,
    visits: [solo, party],
    notes: [soloNote],
    // `clientCustomerId == P` (the shot and the library photo), then the
    // photos of P's sole-subject visit (the shot again and the one naming nobody).
    photos: [pShot, pLibrary, pShot, pNobody],
    uploads: [],
    tillChanges: [],
    deposits: [],
    // No gallery photo shows P: `servicePhotos` has its own specs.
    servicePhotos: [],
    couponGrants: [pGrant],
    giftVouchers: [pVoucherDoc],
    loyaltyAccount: pLoyalty.account,
    badgeProgress: pLoyalty.badgeProgress,
    seasonProgress: pLoyalty.seasonProgress,
    clientStats: statsOf(p),
    clientMoney: moneyOf(p),
    journal: pLoyalty.journal,
    notifications: notifications.get(pUser) ?? [],
    pushDevices: pushDevices.get(pUser) ?? [],
    waitlistRequests: [pWaitlist],
    waitlistOutcomes: [],
    invitations: [pInvitation],
    visitFeedback: [],
    staffInvites: [],
    invitedFriends: invitedFriends.get(pUser) ?? [],
    referral: pReferral,
    rebookTrial: null,
    clientIntake: null,
    auditRows: auditRows.filter((row) => PERSON_ROW_IDS.includes(row.id)),
  };
  return {
    person: { userId: pUser, customerId: p },
    other: { userId: qUser, customerId: q },
    walkIn: { customerId: w },
    otherWalkIn: { customerId: qw },
    admin,
    sysadmin,
    barber,
    visits: { solo, party, walkInParty, walkInThird },
    state,
    loyalty,
    stats,
    auditRows,
    roles: new Map<UserId, readonly Role[]>([
      [admin, [Role.Admin]],
      [sysadmin, [Role.Sysadmin]],
      [barber, [Role.Barber]],
      [pUser, [Role.Client]],
      [qUser, [Role.Client]],
    ]),
    personFootprint,
  };
}

// ── A visit that kept a removed person's contact (P3-DEP-28) ──────────────

/**
 * A visit as a staff edit leaves it once `REMOVE_SEAT` took `seatId`: the
 * seats without it and the query mirrors (`ownerUserId`, `ownerCustomerId`,
 * `subjectCustomerIds`, …) recomputed by
 * `AppointmentIndexSystem.withQueryKeys` — the edit pipeline's own write —
 * every other field, the `BookingContact` included, as stored.
 */
export function withSeatRemoved(
  visit: Appointment,
  seatId: SeatId,
): Appointment {
  return AppointmentIndexSystem.withQueryKeys({
    ...visit,
    seats: visit.seats.filter((seat) => seat.seatId !== seatId),
  });
}

/** The seat {@link personsParty} seats P on — P's own, the booker's SELF seat. */
export const PERSONS_PARTY_SELF_SEAT = SeatId.of('seat-p-party-self');

/**
 * P's own booking of a party — P's SELF seat and Q on a companion seat, P's
 * contact (name, phone, e-mail, note) on the visit — the visit a desk edit
 * may strip of P's seat ({@link withSeatRemoved}) while keeping P's contact.
 */
export function personsParty(world: PrivacyWorld): Appointment {
  const p = world.person;
  const q = world.other;
  return appointmentFixture({
    id: AppointmentId.of('appt-p-party'),
    ownerUserId: p.userId,
    subjectUserIds: [p.userId, q.userId].sort(),
    ownerCustomerId: p.customerId,
    subjectCustomerIds: [p.customerId, q.customerId].sort(),
    seats: [
      seatFixture({
        seatId: PERSONS_PARTY_SELF_SEAT,
        occupant: SeatOccupant.account(
          p.userId,
          p.customerId,
          SubjectRelationship.Self,
        ),
      }),
      seatFixture({
        seatId: SeatId.of('seat-q-party-companion'),
        occupant: SeatOccupant.account(
          q.userId,
          q.customerId,
          SubjectRelationship.Companion,
        ),
      }),
    ],
    contactName: PRIVACY_SENTINELS.name,
    contactPhone: PRIVACY_SENTINELS.phone,
    contactEmail: PRIVACY_SENTINELS.email,
    contactNote: PRIVACY_SENTINELS.contactNote,
    utcEpochMs: daysAgo(2),
  });
}
