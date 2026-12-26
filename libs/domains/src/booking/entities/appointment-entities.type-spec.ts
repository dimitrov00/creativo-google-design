/**
 * Compile-only proofs over the appointment group's archetypes (Laws 2 and 6,
 * flatten-spec §7 notes): each entity is the intersection of FLAT slices that
 * share no field name, the intersection is never `never`, every variant is
 * flat (`NoNested`), and each domain discriminator narrows to exactly its
 * variant's fields. `tsc` failing — on a `false` constant or an unused
 * `@ts-expect-error` — IS the test; nothing here runs.
 */
import {
  type AppliedDiscount,
  type BookingContact,
  type BookingLifecycle,
  type DiscountProvenance,
  DiscountSource,
  type StoodSeatPairs,
  type AccountSeat,
  type Seat,
  SeatSubject,
} from '@creativo/domains/booking/components';
import type { TimeCoordinate } from '@creativo/domains/foundation/components';
import {
  type CouponExpiryRule,
  CouponExpiry,
  type CouponValue,
  DiscountMethod,
  GrantCapacity,
  type GrantLifecycle,
  type VoucherRedemption,
  type VoucherLifecycle,
  VoucherStatus,
} from '@creativo/domains/loyalty/components';
import type { WriteProvenance } from '@creativo/domains/contracts/components';
import {
  BookingStatus,
  AttendanceState,
} from '@creativo/domains/booking/primitives';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import type { OperationId } from '@creativo/domains/foundation/primitives';
import type {
  AllTrue,
  Disjoint,
  NoNested,
} from '@creativo/domains/contracts/testing';
import type {
  AppointmentNote,
  AppointmentPhoto,
} from '@creativo/domains/customers/entities';

import type {
  Appointment,
  AppointmentClientRefs,
  AppointmentMeta,
  AppointmentStamps,
} from './appointment.entity';
import type {
  CouponGrant,
  CouponGrantMeta,
  Coupon,
  CouponMeta,
  GiftVoucher,
  GiftVoucherMeta,
} from '@creativo/domains/loyalty/entities';

type IsNever<T> = [T] extends [never] ? true : false;
/** `true` when EVERY variant of the union is flat (distributes over `E`). */
type EveryVariantFlat<E> = E extends unknown ? AllTrue<NoNested<E>> : never;

/* ── Appointment = Meta & ClientRefs & Time & Lifecycle & Contact & Stamps & StoodPairs & Provenance ── */

export const appointmentNotNever: IsNever<Appointment> = false;
export const appointmentFlat: EveryVariantFlat<Appointment> = true;
export const clientRefsDisjoint: [
  Disjoint<AppointmentClientRefs, AppointmentMeta>,
  Disjoint<AppointmentClientRefs, TimeCoordinate>,
  Disjoint<AppointmentClientRefs, BookingLifecycle>,
  Disjoint<AppointmentClientRefs, BookingContact>,
  Disjoint<AppointmentClientRefs, AppointmentStamps>,
  Disjoint<AppointmentClientRefs, StoodSeatPairs>,
] = [true, true, true, true, true, true];
export const provenanceDisjoint: [
  Disjoint<WriteProvenance, AppointmentMeta>,
  Disjoint<WriteProvenance, AppointmentClientRefs>,
  Disjoint<WriteProvenance, TimeCoordinate>,
  Disjoint<WriteProvenance, BookingLifecycle>,
  Disjoint<WriteProvenance, BookingContact>,
  Disjoint<WriteProvenance, AppointmentStamps>,
  Disjoint<WriteProvenance, StoodSeatPairs>,
] = [true, true, true, true, true, true, true];
export const appointmentDisjoint: [
  Disjoint<AppointmentMeta, TimeCoordinate>,
  Disjoint<AppointmentMeta, BookingLifecycle>,
  Disjoint<AppointmentMeta, BookingContact>,
  Disjoint<AppointmentMeta, AppointmentStamps>,
  Disjoint<AppointmentMeta, StoodSeatPairs>,
  Disjoint<TimeCoordinate, BookingLifecycle>,
  Disjoint<TimeCoordinate, BookingContact>,
  Disjoint<TimeCoordinate, AppointmentStamps>,
  Disjoint<TimeCoordinate, StoodSeatPairs>,
  Disjoint<BookingLifecycle, BookingContact>,
  Disjoint<BookingLifecycle, AppointmentStamps>,
  Disjoint<BookingLifecycle, StoodSeatPairs>,
  Disjoint<BookingContact, AppointmentStamps>,
  Disjoint<BookingContact, StoodSeatPairs>,
  Disjoint<AppointmentStamps, StoodSeatPairs>,
] = [
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
];

declare const apt: Appointment;
if (apt.bookingStatus === BookingStatus.Cancelled) {
  void apt.cancellationReason;
  void apt.cancelledAtUtcMs;
}
if (apt.bookingStatus === BookingStatus.Confirmed) {
  void apt.confirmedAtUtcMs;
  // @ts-expect-error — a confirmed booking has no cancellationReason
  void apt.cancellationReason;
}
if (apt.bookingStatus === BookingStatus.NoShow) {
  // @ts-expect-error — a no-show has no completedAtUtcMs
  void apt.completedAtUtcMs;
}
// D29 (F1-4): the client records sit BESIDE the account keys, never instead.
void apt.ownerUserId;
void apt.ownerCustomerId;
void apt.subjectUserIds;
void apt.subjectCustomerIds;
// WS-4.3: the last writing call's operation id sits at the root (Law 6).
const aptWriteOperationId: OperationId | null = apt.writeOperationId;
void aptWriteOperationId;
// @ts-expect-error — no time-zone field on a temporal entity (Law 7.2)
void apt.zone;
// @ts-expect-error — the nested lifecycle object is gone (Law 6)
void apt.bookingStatus.kind;

/* ── Seat = Core & Terms & CatalogTerms & Occupant & Outcome (array element) ── */

export const seatNotNever: IsNever<Seat> = false;
export const seatFlat: EveryVariantFlat<Seat> = true;
export const accountSeatNotNever: IsNever<AccountSeat> = false;
export const seatIsAccountSeat: Seat extends AccountSeat ? true : false = true;
declare const seat: Seat;
if (seat.seatSubject === SeatSubject.Account) {
  void seat.subjectUserId;
  void seat.subjectCustomerId;
}
if (seat.seatSubject === SeatSubject.Anonymous) {
  void seat.guestLabel;
  // @ts-expect-error — a guest has no account
  void seat.subjectUserId;
  // @ts-expect-error — nor a client record
  void seat.subjectCustomerId;
}
if (seat.attendanceState === AttendanceState.Cancelled) {
  void seat.cancellationReason;
  void seat.cancellationWindowHours;
}
if (seat.attendanceState === AttendanceState.Worked) {
  // @ts-expect-error — a worked seat was not cancelled
  void seat.cancelledBy;
}

export const discountFlat: EveryVariantFlat<AppliedDiscount> = true;
declare const discount: AppliedDiscount;
if (discount.discountMethod === DiscountMethod.FixedAmount) {
  void discount.discountAmountCents;
  void discount.discountCurrency;
}
export const discountNotNever: IsNever<AppliedDiscount> = false;
export const provenanceValueDisjoint: Disjoint<
  DiscountProvenance,
  CouponValue
> = true;
if (discount.discountSource === DiscountSource.Grant) {
  void discount.discountGrantId;
  // @ts-expect-error — a grant was not opened with a code
  void discount.discountCode;
}
if (discount.discountSource === DiscountSource.Code) {
  void discount.discountCode;
  // @ts-expect-error — a code honours no grant
  void discount.discountGrantId;
}
if (discount.discountSource === DiscountSource.Manual) {
  // @ts-expect-error — a manual figure honours no grant
  void discount.discountGrantId;
  // @ts-expect-error — a manual figure was opened with no code
  void discount.discountCode;
}
export const redemptionFlat: EveryVariantFlat<VoucherRedemption> = true;

/* ── Coupon = Meta & Value & ExpiryRule ─────────────────────────────────── */

export const couponNotNever: IsNever<Coupon> = false;
export const couponFlat: EveryVariantFlat<Coupon> = true;
export const couponDisjoint: [
  Disjoint<CouponMeta, CouponValue>,
  Disjoint<CouponMeta, CouponExpiryRule>,
  Disjoint<CouponValue, CouponExpiryRule>,
] = [true, true, true];
declare const coupon: Coupon;
if (coupon.couponExpiry === CouponExpiry.Days) void coupon.expiryDays;
if (coupon.couponExpiry === CouponExpiry.Never) {
  // @ts-expect-error — a never-expiring coupon has no fixed instant
  void coupon.expiresAtUtcMs;
}
if (coupon.discountMethod === DiscountMethod.PercentOff) {
  void coupon.discountPercent;
  // @ts-expect-error — a percentage carries no amount
  void coupon.discountAmountCents;
}

/* ── CouponGrant = Meta & Value & Lifecycle ─────────────────────────────── */

export const grantNotNever: IsNever<CouponGrant> = false;
export const grantFlat: EveryVariantFlat<CouponGrant> = true;
export const grantDisjoint: [
  Disjoint<CouponGrantMeta, CouponValue>,
  Disjoint<CouponGrantMeta, GrantLifecycle>,
  Disjoint<CouponValue, GrantLifecycle>,
] = [true, true, true];
declare const grant: CouponGrant;
if (grant.grantStatus === GrantStatus.Active) {
  if (grant.grantCapacity === GrantCapacity.MultiUse) void grant.usesRemaining;
}
if (grant.grantStatus === GrantStatus.Revoked) void grant.revokedByUserId;
// D29: the record the grant rewards, and the account that may read it.
void grant.customerId;
void grant.holderUserId;
// @ts-expect-error — the uid key is renamed `holderUserId` (D29, flip 1)
void grant.userId;
if (grant.grantStatus === GrantStatus.Used) {
  // A used grant keeps the terms it was issued under (OR-13): a give-back
  // restores it from its own document.
  void grant.usedNote;
  void grant.grantExpiry;
  if (grant.grantCapacity === GrantCapacity.MultiUse) void grant.usesRemaining;
  // @ts-expect-error — a used grant was not revoked
  void grant.revokedByUserId;
}
if (grant.grantStatus === GrantStatus.Active) {
  // @ts-expect-error — an active grant holds no redemption note
  void grant.usedNote;
}

/* ── GiftVoucher = Meta & Lifecycle ─────────────────────────────────────── */

export const voucherNotNever: IsNever<GiftVoucher> = false;
export const voucherFlat: EveryVariantFlat<GiftVoucher> = true;
export const voucherDisjoint: Disjoint<GiftVoucherMeta, VoucherLifecycle> =
  true;
declare const voucher: GiftVoucher;
if (voucher.voucherStatus === VoucherStatus.Void) void voucher.voidReason;
void voucher.issuedToCustomerId;
void voucher.holderUserId;
// @ts-expect-error — the uid key is renamed `holderUserId` (D29, flip 1)
void voucher.issuedToUserId;
if (voucher.voucherStatus === VoucherStatus.Active) {
  // @ts-expect-error — an active voucher was not voided
  void voucher.voidedAtUtcMs;
}

/* ── The two plain archetypes ───────────────────────────────────────────── */

export const noteNotNever: IsNever<AppointmentNote> = false;
export const noteFlat: EveryVariantFlat<AppointmentNote> = true;
export const photoNotNever: IsNever<AppointmentPhoto> = false;
export const photoFlat: EveryVariantFlat<AppointmentPhoto> = true;
declare const photo: AppointmentPhoto;
void photo.clientCustomerId;
void photo.takenByUserId;
// @ts-expect-error — the photo's client is a record, not an account (D29)
void photo.clientUserId;
