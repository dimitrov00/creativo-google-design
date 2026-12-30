import { VoucherSystem } from '@creativo/domains/loyalty/redemption';
import { AttendanceState } from '@creativo/domains/booking/primitives';
import type { GiftVoucher } from '@creativo/domains/loyalty/entities';
import {
  SeatSubject,
  type Seat,
  PrepaidAction as A,
  PrepaidCall,
  PrepaidProduct as P,
  PrepaidState as S,
  type TillShift,
} from '@creativo/domains/booking/components';
import type {
  PrepaidMovement,
  PrepaidVoucher,
} from '@creativo/domains/booking/entities';
import { BookingError } from '@creativo/domains/booking/errors';
import { ServiceStatus } from '@creativo/domains/catalog/components';
import type { Service } from '@creativo/domains/catalog/entities';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  Collections as C,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  Currency,
  CustomerId,
  GiftVoucherId,
  LocalDate,
  MinuteOfDay,
  PriceCents,
  Result,
  Tag,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  AccountLifecycle,
  Registration,
  Role,
  Roles,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import {
  VoucherCode,
  VoucherLifecycle,
  VoucherStatus,
  VoucherRedemption,
} from '@creativo/domains/loyalty/components';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { TillShiftSystem } from './till-shift.system';

type Change = PrepaidCall.Sell | PrepaidCall.Refund;
type Plan = Result<
  { readonly writes: readonly WriteOp[]; readonly answer: PrepaidCall.Answer },
  BookingError.InvalidInput
>;
type Snapshot = {
  readonly customer: Customer;
  readonly actor: UserId;
  readonly now: UtcEpochMs;
  readonly existing: PrepaidVoucher | null;
  readonly sale: PrepaidMovement | null;
  readonly refund: PrepaidMovement | null;
  readonly operation: GiftVoucherId | null;
  readonly shop: ShopLocation | null;
  readonly service: Service | null;
  readonly drawer: TillShift | null;
  readonly code: VoucherCode | null;
  readonly voucherId: GiftVoucherId;
  readonly entryId: GiftVoucherId;
};
const invalid = (): Plan => Result.err(BookingError.invalidInput('prepaid'));

function admitted(user: User | null, now: UtcEpochMs): user is User {
  return (
    !!user &&
    Registration.isRegistered(user) &&
    !AccountLifecycle.isBlockedAt(user, now)
  );
}
function desk(roles: readonly string[], refund: boolean): boolean {
  return (
    Roles.mayReconcile(roles) &&
    Roles.readsClientWords(roles) &&
    (!refund || roles.includes(Role.Admin))
  );
}
function authorizes(
  cmd: PrepaidCall,
  token: readonly string[],
  actor: User | null,
  now: UtcEpochMs,
): boolean {
  if (!admitted(actor, now)) return false;
  if (cmd.prepaidAction === A.Wallet && cmd.customerId === null) return true;
  return (
    desk(token, cmd.prepaidAction === A.Refund) &&
    desk(actor.roles, cmd.prepaidAction === A.Refund)
  );
}
function linked(
  customer: Customer | null,
  holder: User | null,
  id: CustomerId,
  now: UtcEpochMs,
): customer is Customer {
  return (
    !!customer &&
    customer.erasureStatus === ErasureStatus.None &&
    customer.id === id &&
    admitted(holder, now) &&
    customer.userId === holder.id
  );
}
function conditions(
  input: PrepaidCall.Sell | PrepaidVoucher,
): PrepaidCall.Conditions {
  const {
    initialValueCents,
    currency,
    prepaidProduct,
    prepaidUnits,
    prepaidServiceId,
    prepaidTender,
    prepaidLocationId,
    expiresLocalDate,
  } = input;
  return {
    initialValueCents,
    currency,
    prepaidProduct,
    prepaidUnits,
    prepaidServiceId,
    prepaidTender,
    prepaidLocationId,
    expiresLocalDate,
  };
}
function equal(a: PrepaidCall.Conditions, b: PrepaidCall.Conditions): boolean {
  return (
    a.initialValueCents === b.initialValueCents &&
    a.currency === b.currency &&
    a.prepaidProduct === b.prepaidProduct &&
    a.prepaidUnits === b.prepaidUnits &&
    a.prepaidServiceId === b.prepaidServiceId &&
    a.prepaidTender === b.prepaidTender &&
    a.prepaidLocationId === b.prepaidLocationId &&
    a.expiresLocalDate === b.expiresLocalDate
  );
}
function offered(cmd: PrepaidCall.Sell, service: Service | null): boolean {
  if (cmd.prepaidProduct === P.Gift) return true;
  if (
    !cmd.prepaidUnits ||
    !service ||
    service.id !== cmd.prepaidServiceId ||
    service.serviceStatus !== ServiceStatus.Active ||
    service.upsellOnly ||
    (service.locationIds.length &&
      !service.locationIds.includes(cmd.prepaidLocationId))
  )
    return false;
  const price = cmd.initialValueCents / cmd.prepaidUnits;
  return service.offerings.some(
    (row) =>
      row.currency === cmd.currency &&
      (row.priceCents === price ||
        row.overrides.some(
          (variant) =>
            variant.currency === cmd.currency && variant.priceCents === price,
        )),
  );
}

function valid(v: PrepaidVoucher, customer: Customer): boolean {
  return (
    VoucherSystem.collectionOf(v.id) === C.PrepaidVouchers &&
    PrepaidCall.terms(v) &&
    PrepaidCall.tender(v.prepaidTender) &&
    !!customer.userId &&
    v.issuedToCustomerId === customer.id &&
    v.holderUserId === customer.userId &&
    UtcEpochMs.is(v.issuedAtUtcMs) &&
    Tag.has(VoucherStatus, v.voucherStatus) &&
    ((v.expiresAtUtcMs === null && v.expiresLocalDate === null) ||
      (UtcEpochMs.is(v.expiresAtUtcMs) && LocalDate.is(v.expiresLocalDate))) &&
    PriceCents.is(v.balanceCents) &&
    v.balanceCents <= v.initialValueCents &&
    (!v.prepaidUnits ||
      v.balanceCents % (v.initialValueCents / v.prepaidUnits) === 0) &&
    VoucherCode.prepaid(v.code)
  );
}
function item(
  v: PrepaidVoucher,
  self: boolean,
  now: UtcEpochMs,
): PrepaidCall.Item {
  const prepaidState = VoucherLifecycle.isVoid(v)
    ? S.Refunded
    : v.balanceCents === 0
      ? S.Spent
      : v.expiresAtUtcMs !== null &&
          UtcEpochMs.compare(now, v.expiresAtUtcMs) > 0
        ? S.Expired
        : S.Available;
  return {
    ...conditions(v),
    id: v.id,
    issuedAtUtcMs: v.issuedAtUtcMs,
    balanceCents: v.balanceCents,
    prepaidState,
    code: self && prepaidState === S.Available ? v.code : null,
    remainingVisits:
      v.prepaidUnits === null
        ? null
        : v.balanceCents / (v.initialValueCents / v.prepaidUnits),
    refundable:
      !self &&
      prepaidState !== S.Refunded &&
      v.balanceCents === v.initialValueCents,
  };
}
function wallet(
  rows: readonly PrepaidVoucher[],
  customer: Customer,
  self: boolean,
  now: UtcEpochMs,
): Plan {
  if (rows.some((row) => !valid(row, customer))) return invalid();
  return Result.ok({
    writes: [],
    answer: {
      items: rows.slice(0, PrepaidCall.PAGE).map((v) => item(v, self, now)),
      more: rows.length > PrepaidCall.PAGE,
    },
  });
}

function issue(cmd: PrepaidCall.Sell, s: Snapshot): PrepaidVoucher | null {
  const { shop, code, now } = s;
  if (
    !shop ||
    shop.locationStatus !== LocationStatus.Active ||
    shop.id !== cmd.prepaidLocationId ||
    !VoucherCode.prepaid(code) ||
    !offered(cmd, s.service) ||
    !PrepaidCall.terms(cmd)
  )
    return null;
  let expiresAtUtcMs: UtcEpochMs | null = null;
  if (cmd.expiresLocalDate !== null) {
    const midnight = MinuteOfDay.of(0);
    if (!midnight.ok || cmd.expiresLocalDate >= '9999-12-31') return null;
    const after = ZonedTimeSystem.toUtc(
      LocalDate.addDays(cmd.expiresLocalDate, 1),
      midnight.value,
      shop.timeZone,
    );
    if (!after.ok || UtcEpochMs.compare(after.value, now) <= 0) return null;
    expiresAtUtcMs = UtcEpochMs.plusMs(after.value, -1);
  }
  return {
    ...conditions(cmd),
    ...VoucherLifecycle.active(),
    id: s.voucherId,
    code,
    issuedAtUtcMs: now,
    expiresAtUtcMs,
    balanceCents: cmd.initialValueCents,
    issuedToCustomerId: s.customer.id,
    holderUserId: s.customer.userId,
  };
}
function drawer(locationId: PrepaidCall.Conditions['prepaidLocationId']) {
  return [C.TillShifts, locationId, Subcollections.TillDrawers, Currency.EUR];
}
function change(cmd: Change, s: Snapshot): Plan {
  const {
    existing,
    sale,
    operation,
    actor,
    voucherId,
    entryId,
    customer,
    now,
  } = s;
  if (
    !PrepaidCall.accepts(cmd) ||
    cmd.customerId !== customer.id ||
    !customer.userId ||
    (operation !== null && operation !== entryId)
  )
    return invalid();
  if (existing && (existing.id !== voucherId || !valid(existing, customer)))
    return invalid();
  if (
    sale &&
    (!existing ||
      sale.prepaidAction !== A.Sell ||
      sale.voucherId !== voucherId ||
      !equal(sale, existing))
  )
    return invalid();
  const refund = cmd.prepaidAction === A.Refund;
  if (
    refund &&
    (cmd.voucherId !== voucherId || !sale || !existing || entryId === voucherId)
  )
    return invalid();
  const prior = refund ? s.refund : sale;
  if (prior) {
    if (
      !existing ||
      prior.id !== entryId ||
      prior.prepaidAction !== cmd.prepaidAction ||
      prior.recordedBy !== actor ||
      prior.voucherId !== voucherId ||
      !equal(prior, existing) ||
      (!refund && !equal(cmd, existing)) ||
      (refund && !VoucherLifecycle.isVoid(existing))
    )
      return invalid();
    return wallet([existing], customer, false, now);
  }
  if (operation || (!refund && existing)) return invalid();
  let voucher: PrepaidVoucher | null;
  if (refund) {
    if (
      !existing ||
      VoucherLifecycle.isVoid(existing) ||
      existing.balanceCents !== existing.initialValueCents
    )
      return invalid();
    voucher = {
      ...existing,
      ...VoucherLifecycle.voided(now, 'REFUNDED_EXTERNALLY'),
      balanceCents: PriceCents.ZERO,
    };
  } else voucher = issue(cmd, s);
  if (!voucher) return invalid();
  const shift = TillShiftSystem.externalTender(
    s.drawer,
    { locationId: voucher.prepaidLocationId, currency: voucher.currency },
    voucher.prepaidTender,
    voucher.initialValueCents,
    refund,
    now,
  );
  if (!shift) return invalid();
  const entry = {
    ...conditions(voucher),
    prepaidAction: cmd.prepaidAction,
    voucherId,
    recordedBy: actor,
    recordedAtUtcMs: now,
    drawerRevision: shift.revision,
    operationId: cmd.operationId,
  };
  const { id, ...body } = voucher;
  return Result.ok({
    answer: { items: [item(voucher, false, now)], more: false },
    writes: [
      WriteOp.create([C.PrepaidOperations, cmd.operationId], { entryId }),
      WriteOp.create([C.PrepaidMovements, entryId], entry),
      refund
        ? WriteOp.set([C.PrepaidVouchers, id], body)
        : WriteOp.create([C.PrepaidVouchers, id], body),
      WriteOp.set(drawer(voucher.prepaidLocationId), shift),
    ],
  });
}
function marked(v: GiftVoucher): v is PrepaidVoucher {
  return (
    'prepaidProduct' in v &&
    PrepaidCall.terms(v) &&
    'prepaidLocationId' in v &&
    'prepaidTender' in v
  );
}

function paidId(id: GiftVoucherId): boolean {
  return VoucherSystem.collectionOf(id) === C.PrepaidVouchers;
}
function serves(v: GiftVoucher, seats: readonly Seat[]): boolean {
  return (
    !!v.holderUserId &&
    !!v.issuedToCustomerId &&
    seats.length > 0 &&
    seats.every(
      (seat) =>
        seat.seatSubject === SeatSubject.Account &&
        seat.subjectUserId === v.holderUserId &&
        seat.subjectCustomerId === v.issuedToCustomerId &&
        seat.attendanceState !== AttendanceState.Cancelled &&
        seat.attendanceState !== AttendanceState.NoShow,
    )
  );
}
function resolve(
  v: PrepaidVoucher,
  customer: Customer,
  seats: readonly Seat[],
  now: UtcEpochMs,
): Plan {
  if (
    !valid(v, customer) ||
    !serves(v, seats) ||
    VoucherSystem.refusal(v, now) !== null
  )
    return invalid();
  return wallet([v], customer, false, now);
}
/** Only the existing visit's live line can reuse its private voucher by id.
 * This reference is not accepted as a code for a new draw. */
function alias(id: GiftVoucherId): VoucherCode {
  return VoucherCode.of('HELD-' + id.slice(-16).toUpperCase());
}
function forBill(
  vouchers: readonly GiftVoucher[],
  lines: readonly VoucherRedemption[],
): readonly GiftVoucher[] {
  return vouchers.map((v) =>
    paidId(v.id) &&
    lines.some((l) => VoucherRedemption.isLive(l) && l.voucherId === v.id)
      ? { ...v, code: alias(v.id) }
      : v,
  );
}
function mask(
  lines: readonly VoucherRedemption[],
): readonly VoucherRedemption[] {
  return lines.map((line) =>
    paidId(line.voucherId) ? { ...line, code: alias(line.voucherId) } : line,
  );
}
function recheck(
  v: GiftVoucher,
  seats: readonly Seat[],
  token: readonly string[],
  staff: User | null,
  customer: Customer | null,
  holder: User | null,
  now: UtcEpochMs,
  returning = false,
): boolean {
  return (
    marked(v) &&
    serves(v, seats) &&
    !!v.issuedToCustomerId &&
    linked(customer, holder, v.issuedToCustomerId, now) &&
    valid(v, customer) &&
    admitted(staff, now) &&
    staff.id !== v.holderUserId &&
    desk(token, false) &&
    desk(staff.roles, false) &&
    // Staff may reverse a previous payment, even on a spent or expired
    // card. Automatic cancellation restoration goes through restorePlan.
    (returning
      ? !VoucherLifecycle.isVoid(v)
      : VoucherSystem.refusal(v, now) === null)
  );
}

/** Never let a pooled bill, a swapped seat or stacked concessions drain a
 * holder's package. Legacy paper gifts retain their bearer semantics. */
function applies(
  vouchers: readonly GiftVoucher[],
  lines: readonly VoucherRedemption[],
  seats: readonly Seat[],
  location: PrepaidCall.Conditions['prepaidLocationId'],
  discounted: boolean,
): boolean {
  const live = lines.filter(VoucherRedemption.isLive);
  const seen = new Set<GiftVoucherId>();
  for (const line of live) {
    if (seen.has(line.voucherId)) return false;
    seen.add(line.voucherId);
    const v = vouchers.find((item) => item.id === line.voucherId);
    if (!v) return false;
    if (!paidId(v.id) && !('prepaidProduct' in v)) continue;
    if (
      !marked(v) ||
      !paidId(v.id) ||
      v.code !== line.code ||
      v.currency !== line.currency ||
      !serves(v, seats)
    )
      return false;
    if (v.prepaidProduct === P.Package) {
      const seat = seats[0];
      if (
        !seat ||
        seats.length !== 1 ||
        live.length !== 1 ||
        discounted ||
        v.prepaidLocationId !== location ||
        seat.serviceId !== v.prepaidServiceId ||
        seat.priceCents !== line.amountCents ||
        !v.prepaidUnits ||
        line.amountCents !== v.initialValueCents / v.prepaidUnits ||
        v.balanceCents % line.amountCents !== 0
      )
        return false;
    }
  }
  return true;
}
export const PrepaidSystem = {
  paidId,
  recheck,
  resolve,
  alias,
  forBill,
  mask,
  applies,
  authorizes,
  linked,
  change,
  wallet,
  drawer,
} as const;
