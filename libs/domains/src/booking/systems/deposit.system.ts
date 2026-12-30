import {
  DepositCall,
  DepositProvider,
  DepositProviderState,
  SeatSubject,
  SubjectRelationship,
  TillAction,
} from '@creativo/domains/booking/components';
import type {
  Appointment,
  DepositRecord,
  TillRecord,
} from '@creativo/domains/booking/entities';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import {
  Currency,
  OperationId,
  PriceCents,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  AccountLifecycle,
  RegistrationState,
  Role,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import { BillingSystem } from './billing.system';

export type DepositAccess = {
  readonly owner: boolean;
  readonly admin: boolean;
};

function access(
  visit: Appointment | null,
  caller: User | null,
  roles: readonly string[],
  now: UtcEpochMs,
): DepositAccess | null {
  if (
    !caller ||
    !visit ||
    AccountLifecycle.isBlockedAt(caller, now) ||
    caller.registrationState !== RegistrationState.Registered ||
    caller.roles.includes(Role.Sysadmin) ||
    roles.includes(Role.Sysadmin)
  )
    return null;
  const owner =
    visit.ownerUserId === caller.id &&
    visit.ownerCustomerId !== null &&
    !visit.attachmentsClosed;
  const admin =
    roles.includes(Role.Admin) &&
    caller.roles.includes(Role.Admin) &&
    visit.ownerUserId !== caller.id;
  return owner || admin ? { owner, admin } : null;
}

/** Test policy v1. A single named holder, one service, EUR only. Tips do not
 * increase the deposit. Round down to the cent. Never round up a tiny bill. */
function terms(visit: Appointment | null) {
  const seat = visit?.seats[0];
  if (
    !visit ||
    visit.seats.length !== 1 ||
    !seat ||
    visit.attachmentsClosed ||
    seat.seatSubject !== SeatSubject.Account ||
    seat.subjectRelationship !== SubjectRelationship.Self ||
    seat.subjectUserId !== visit.ownerUserId ||
    seat.subjectCustomerId !== visit.ownerCustomerId ||
    seat.currency !== Currency.EUR
  )
    return null;
  const bill = BillingSystem.evaluate(visit);
  if (!bill.ok) return null;
  const principalCents = bill.value.balanceDueCents;
  return {
    holderCustomerId: seat.subjectCustomerId,
    locationId: visit.locationId,
    principalCents,
    serviceId: seat.serviceId,
    currency: seat.currency,
  };
}

function quote(visit: Appointment | null) {
  const basis = terms(visit);
  if (!basis) return null;
  const amount = PriceCents.of(Math.floor(basis.principalCents / 5));
  if (!amount.ok || amount.value < 50 || amount.value > 99_999_999) return null;
  return { ...basis, amountCents: amount.value };
}

function same(visit: Appointment | null, record: DepositRecord): boolean {
  const q = quote(visit);
  return (
    !!q &&
    visit?.id === record.id &&
    record.holderCustomerId === q.holderCustomerId &&
    q.locationId === record.locationId &&
    q.principalCents === record.principalCents &&
    q.serviceId === record.serviceId &&
    q.amountCents === record.amountCents &&
    record.currency === q.currency
  );
}

function collecting(till: TillRecord | null) {
  return (
    till?.tillAction === TillAction.Cash || till?.tillAction === TillAction.Card
  );
}

function funded(state: DepositCall.State): boolean {
  return (
    state === DepositProviderState.Paid ||
    state === DepositProviderState.PartiallyRefunded
  );
}
function retryable(state: DepositCall.State): boolean {
  return (
    state === DepositProviderState.Expired ||
    state === DepositProviderState.Failed
  );
}

/** No credit is a definite zero. A null result blocks collection, including
 * while a refund intent is durable but the provider has yet to confirm it. */
function credit(
  visit: Appointment,
  record: DepositRecord | null,
): PriceCents | null {
  if (!record) return PriceCents.ZERO;
  if (
    !DepositCall.validStored(record) ||
    record.id !== visit.id ||
    record.pendingAction !== null ||
    !PriceCents.is(record.paidCents) ||
    !PriceCents.is(record.refundedCents)
  )
    return null;
  if (
    retryable(record.depositState) &&
    record.paidCents === 0 &&
    record.refundedCents === 0
  )
    return PriceCents.ZERO;
  if (
    record.depositState === DepositProviderState.Refunded &&
    record.paidCents === record.amountCents &&
    record.refundedCents === record.paidCents
  )
    return PriceCents.ZERO;
  if (
    !funded(record.depositState) ||
    !OperationId.is(record.sessionId) ||
    !same(visit, record) ||
    record.paidCents !== record.amountCents ||
    record.refundedCents >= record.paidCents ||
    (record.refundedCents === 0) !==
      (record.depositState === DepositProviderState.Paid) ||
    !UtcEpochMs.is(record.paidAtUtcMs) ||
    UtcEpochMs.compare(record.paidAtUtcMs, visit.utcEpochMs) >= 0 ||
    (visit.bookingStatus !== BookingStatus.Confirmed &&
      visit.bookingStatus !== BookingStatus.Completed)
  )
    return null;
  return PriceCents.sub(record.paidCents, record.refundedCents);
}

function upcoming(visit: Appointment | null, now: UtcEpochMs): boolean {
  return (
    !!visit &&
    visit.bookingStatus === BookingStatus.Confirmed &&
    visit.seats[0]?.attendanceState === AttendanceState.Scheduled &&
    UtcEpochMs.compare(now, visit.utcEpochMs) < 0
  );
}

/** An abandoned checkout never cancels a booking. Conversely a booking no
 * longer eligible for its payment must release the entire remaining value. */
function recovery(
  visit: Appointment | null,
  record: DepositRecord,
  till: TillRecord | null,
  now: UtcEpochMs,
) {
  const current = same(visit, record);
  if (
    record.depositState === DepositProviderState.Open &&
    (!current || !upcoming(visit, now) || collecting(till))
  )
    return DepositCall.action.Abandon;
  if (!funded(record.depositState) || collecting(till)) return null;
  if (mustReturn(visit, record)) return DepositCall.action.Refund;
  return null;
}

function mustReturn(visit: Appointment | null, record: DepositRecord): boolean {
  return (
    !visit ||
    !same(visit, record) ||
    visit.bookingStatus === BookingStatus.Cancelled ||
    visit.bookingStatus === BookingStatus.NoShow ||
    (UtcEpochMs.is(record.paidAtUtcMs) &&
      UtcEpochMs.compare(record.paidAtUtcMs, visit.utcEpochMs) >= 0)
  );
}

function view(
  visit: Appointment | null,
  record: DepositRecord | null,
  till: TillRecord | null,
  now: UtcEpochMs,
  provider: DepositProvider,
  access: DepositAccess | null,
  url: string | null,
): DepositCall.Answer {
  const q = quote(visit);
  const state = DepositCall.state;
  const paidCents = record?.paidCents ?? PriceCents.ZERO;
  const refundedCents = record?.refundedCents ?? PriceCents.ZERO;
  const net = PriceCents.sub(paidCents, refundedCents);
  const canStart =
    !!access?.owner &&
    !!q &&
    upcoming(visit, now) &&
    !collecting(till) &&
    (!record || (!record.pendingAction && retryable(record.depositState)));
  const canRefund =
    !!access?.admin &&
    !!record &&
    !record.pendingAction &&
    !collecting(till) &&
    (funded(record.depositState) ||
      record.depositState === state.RefundFailed) &&
    net > 0;
  const canAbandon =
    !!access?.owner &&
    record?.depositState === state.Open &&
    !record.pendingAction &&
    same(visit, record) &&
    upcoming(visit, now);
  // A fully redeemed bill or one below the minimum can still have a
  // previous checkout. Never present its obsolete principal as money due.
  const principal = q?.principalCents ?? terms(visit)?.principalCents ?? null;
  const credited = visit ? credit(visit, record) : null;
  return {
    depositState:
      record?.depositState ?? (canStart ? state.Ready : state.Unavailable),
    revision: (record?.revision ?? 0) + (visit?.revision ?? 0),
    amountCents:
      (canStart ? q?.amountCents : record?.amountCents) ?? PriceCents.ZERO,
    paidCents,
    refundedCents,
    refundableCents: canRefund ? net : PriceCents.ZERO,
    fullRefundOnly: canRefund && mustReturn(visit, record),
    dueCents:
      collecting(till) ||
      visit?.bookingStatus === BookingStatus.Cancelled ||
      visit?.bookingStatus === BookingStatus.NoShow
        ? PriceCents.ZERO
        : credited === null || principal === null
          ? null
          : PriceCents.sub(principal, credited),
    checkoutUrl: canAbandon ? url : null,
    simulated: provider === DepositProvider.Simulator,
    canStart,
    canRefund,
    canAbandon,
  };
}

export const DepositSystem = {
  access,
  quote,
  same,
  funded,
  credit,
  collecting,
  recovery,
  view,
} as const;
