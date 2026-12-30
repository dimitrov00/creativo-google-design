import {
  BlockKind,
  MinuteBlock,
  type MinuteRange,
} from '@creativo/domains/foundation/components';
import { readStaffCaller } from '@creativo/domains/team/pipelines';
import type { User } from '@creativo/domains/identity/entities';
import { DiscountProvenance } from '@creativo/domains/booking/components';
import { VoucherRedemption } from '@creativo/domains/loyalty/components';
import {
  WriteAction,
  WriteOp,
  type DocBody,
  type DocPath,
} from '@creativo/domains/contracts/components';
import {
  BarberId,
  type AppointmentId,
  CouponGrantId,
  CustomerId,
  type GiftVoucherId,
  type LocationId,
  LocationClosureId,
  ServiceId,
  type LocalDate,
  type MinuteOfDay,
  TimeZone,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  BarberBusyDay,
  BarberSchedule,
  LocationClosure,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import type { Barber } from '@creativo/domains/team/entities';
import type {
  CouponGrant,
  GiftVoucher,
} from '@creativo/domains/loyalty/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { LogPorts, ReadTx } from '@creativo/domains/contracts/ports';
import type { AuditFact } from '@creativo/domains/governance/audit';
import {
  AppointmentAccessSystem,
  type AppointmentStaffAct,
  type BookingSnapshot,
  type BusyWrite,
  PartyAdmissionSystem,
} from '@creativo/domains/booking/systems';
import {
  BusySystem,
  LocationClosuresSystem,
} from '@creativo/domains/scheduling/systems';
import {
  CouponGrantSystem,
  VoucherSystem,
} from '@creativo/domains/loyalty/redemption';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { customerPath } from '@creativo/domains/customers/pipelines';

/**
 * THE BOOKING READ SET (flip 1 §3.2) — the transactional reads every
 * placing pipeline shares (`bookAppointment`, `rescheduleAppointment`,
 * `editAppointment`), batched before any write, in two phases:
 *
 * 1. {@link readBookingSet} — ONE `getAll` of everything whose id is
 *    derivable before a read: the location, the catalogue services, the
 *    barbers' schedules and the client records — the account subjects'
 *    `customers/{id}` (F1-5) and the walk-ins' (OR-26: the id derives from
 *    the contact, `CustomerId.forWalkIn`) — riding the phase-one read, no
 *    extra round trip;
 * 2. {@link readPlacementSet} — ONE `getAll` of `barberBusy` AND
 *    `scheduleExceptions` for every `BusyKey` of the placement, read even
 *    when absent: an empty read still enters the conflict set, so two
 *    clients racing for a barber's first booking of the day serialise, and
 *    a commit racing a just-declared day off loses honestly. A move and a
 *    staff edit read it as a SECOND round trip: their keys come from the
 *    stored visit (the seats a move carries, the draft an edit folds),
 *    which only the first read gives.
 *
 * A NEW booking waits for neither: every key it reads is its command's own
 * — the attempt id, the ids phase one names, and its busy keys (each seat's
 * barber on the shop day AS SENT; the shop's zone places that day on the
 * absolute timeline, it never names it) — so {@link readBookingAttempt}
 * reads the attempt's own document and BOTH phases in ONE `getAll`.
 *
 * A `ReadTx` helper, no ports. Plus the glue the three pipelines share:
 * the decision's snapshot over the read set ({@link bookingSnapshotOf}),
 * the busy `Set`s merged onto the EXACT busy bodies this attempt read
 * ({@link busyMergeWrites} — merging onto anything else would drop every
 * other booking already in that document) and the contact phone parser
 * the decision is handed. (The call's wall clock is framed on the shop's
 * zone by `frameWallClock`, `book-appointment.pipeline.ts`.)
 */

/** Everything phase one reads by id (duplicates are read once). */
export type BookingReadRequest = {
  readonly locationId: LocationId;
  readonly closureDate: LocalDate | null;
  readonly serviceIds: readonly ServiceId[];
  readonly barberIds: readonly BarberId[];
  readonly customerIds: readonly CustomerId[];
};

/** What phase one found — absent documents are absent from the lists. */
export type BookingReadSet = {
  readonly location: ShopLocation | null;
  readonly closure: LocationClosure | null;
  /** Every service read, whatever its status ({@link bookingSnapshotOf} keeps the bookable ones). */
  readonly services: readonly Service[];
  readonly schedules: readonly BarberSchedule[];
  /**
   * Every barber record read, whatever its status (team onboarding D3) —
   * the decision judges who may be booked from these.
   */
  readonly barbers: readonly Barber[];
  /**
   * Every client record asked for, `null` when absent (F1-5: an account's
   * absent → a `FIRST_BOOKING` create; OR-26: a walk-in's → `STAFF_WALK_IN`).
   */
  readonly customers: ReadonlyMap<CustomerId, Customer | null>;
};

/** What phase two found, and the keys it read (absent included). */
export type PlacementSet = {
  readonly keys: readonly BusyKey[];
  readonly busy: readonly BarberBusyDay[];
  readonly exceptions: readonly ScheduleException[];
  /** The client records asked for in the same round trip, `null` when absent. */
  readonly customers: ReadonlyMap<CustomerId, Customer | null>;
};

/** The empty placement — a request whose seats name no readable day. */
export const NO_PLACEMENT: PlacementSet = {
  keys: [],
  busy: [],
  exceptions: [],
  customers: new Map(),
};

/**
 * The ids of `ids` that could name a Firestore document, each once — `is`
 * is the brand's own door (`XId.is`, OR-44): the SDK throws on an empty id
 * or a `/` as the reference is built and the server refuses a reserved name
 * (`.`, `..`, `__…__`), so an id the door refuses — a blank one too — is
 * never read: it names nothing.
 */
function distinctReadable<T extends string>(
  ids: readonly T[],
  is: (raw: unknown) => raw is T,
): readonly T[] {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i] as T;
    if (is(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/** `appointments/{id}`. */
export function appointmentPath(id: AppointmentId): DocPath {
  return [Collections.Appointments, id];
}

/** One appointment inside the transaction — the entity, or `null`. */
export function readAppointment(
  tx: ReadTx,
  id: AppointmentId,
): Promise<Appointment | null> {
  return tx.get<Appointment>(appointmentPath(id));
}

/**
 * Staff writes and previews read the visit, account, shop permissions and
 * individual overrides together. A transaction retry rechecks all four
 * before ledger replay, collision checks or contact lookup.
 */
export async function readStaffAppointment(
  tx: ReadTx,
  cmd: AppointmentStaffAct & { readonly appointmentId: AppointmentId },
  nowUtcMs: UtcEpochMs,
): Promise<{
  readonly appointment: Appointment | null;
  readonly staff: User | null;
}> {
  const id = AppointmentAccessSystem.callerId(cmd.actor);
  const [appointment, facts] = await Promise.all([
    readAppointment(tx, cmd.appointmentId),
    id === null ? null : readStaffCaller(tx, id),
  ]);
  const staff =
    appointment && facts
      ? AppointmentAccessSystem.admit(cmd, appointment, facts, nowUtcMs)
      : null;
  return { appointment, staff };
}

/** Phase one's request as it is read: each id once, each one a document could bear. */
function readableRequest(request: BookingReadRequest): BookingReadRequest {
  return {
    locationId: request.locationId,
    closureDate: request.closureDate ?? null,
    serviceIds: distinctReadable(request.serviceIds, ServiceId.is),
    barberIds: distinctReadable(request.barberIds, BarberId.is),
    customerIds: distinctReadable(request.customerIds, CustomerId.is),
  };
}

/**
 * Phase one's paths — the location, the services, the schedules, the barber
 * records and the client records, in that order — of a
 * {@link readableRequest}.
 */
function bookingSetPaths(request: BookingReadRequest): DocPath[] {
  const paths: DocPath[] = [[Collections.Locations, request.locationId]];
  for (const id of request.serviceIds) paths.push([Collections.Services, id]);
  for (const id of request.barberIds) {
    paths.push([Collections.BarberSchedules, id]);
  }
  for (const id of request.barberIds) paths.push([Collections.Barbers, id]);
  for (const id of request.customerIds) paths.push(customerPath(id));
  // Read absent days too so a holiday declared concurrently conflicts.
  if (request.closureDate) {
    paths.push([
      Collections.LocationClosures,
      LocationClosureId.forDay(request.locationId, request.closureDate),
    ]);
  }
  return paths;
}

/**
 * Phase one as read back: `docs` are the documents at
 * {@link bookingSetPaths} of the same request, in its order.
 */
function bookingSetOf(
  request: BookingReadRequest,
  docs: readonly unknown[],
): BookingReadSet {
  const { serviceIds, barberIds, customerIds } = request;
  const services: Service[] = [];
  for (let i = 0; i < serviceIds.length; i++) {
    const doc = docs[1 + i] as Service | null;
    if (doc !== null) services.push(doc);
  }
  const schedules: BarberSchedule[] = [];
  const offset = 1 + serviceIds.length;
  for (let i = 0; i < barberIds.length; i++) {
    const doc = docs[offset + i] as BarberSchedule | null;
    if (doc !== null) schedules.push(doc);
  }
  const barbers: Barber[] = [];
  const barberOffset = offset + barberIds.length;
  for (let i = 0; i < barberIds.length; i++) {
    const doc = docs[barberOffset + i] as Barber | null;
    if (doc !== null) barbers.push(doc);
  }
  const customers = new Map<CustomerId, Customer | null>();
  const customerOffset = barberOffset + barberIds.length;
  for (const [i, id] of customerIds.entries()) {
    customers.set(id, (docs[customerOffset + i] as Customer | null) ?? null);
  }
  return {
    closure: request.closureDate
      ? ((docs[
          customerOffset + customerIds.length
        ] as LocationClosure | null) ?? null)
      : null,
    location: (docs[0] as ShopLocation | null) ?? null,
    services,
    schedules,
    barbers,
    customers,
  };
}

/** The keys of a placement, each once, in the order given. */
function distinctKeys(keys: readonly BusyKey[]): readonly BusyKey[] {
  const distinct: BusyKey[] = [];
  for (const key of keys) if (!distinct.includes(key)) distinct.push(key);
  return distinct;
}

/**
 * Phase two's paths — the busy day of every key, the exception of every
 * key, then the client records, in that order — of distinct keys and
 * readable records.
 */
function placementPaths(
  keys: readonly BusyKey[],
  records: readonly CustomerId[],
): DocPath[] {
  const paths: DocPath[] = [];
  for (const key of keys) paths.push([Collections.BarberBusy, key]);
  for (const key of keys) {
    paths.push([Collections.ScheduleExceptions, key]);
  }
  for (const id of records) paths.push(customerPath(id));
  return paths;
}

/**
 * Phase two as read back: `docs` are the documents at
 * {@link placementPaths} of the same keys and records, in its order.
 */
function placementSetOf(
  keys: readonly BusyKey[],
  records: readonly CustomerId[],
  docs: readonly unknown[],
): PlacementSet {
  const busy: BarberBusyDay[] = [];
  const exceptions: ScheduleException[] = [];
  for (let i = 0; i < keys.length; i++) {
    const day = docs[i] as BarberBusyDay | null;
    if (day !== null) busy.push(day);
    const exception = docs[keys.length + i] as ScheduleException | null;
    if (exception !== null) exceptions.push(exception);
  }
  const customers = new Map<CustomerId, Customer | null>();
  for (const [i, id] of records.entries()) {
    customers.set(id, (docs[2 * keys.length + i] as Customer | null) ?? null);
  }
  return { keys, busy, exceptions, customers };
}

/**
 * Phase one: ONE `getAll` of the location, the services, the schedules, the
 * barber records and the client records — in that order.
 */
export async function readBookingSet(
  tx: ReadTx,
  request: BookingReadRequest,
): Promise<BookingReadSet> {
  const readable = readableRequest(request);
  const docs = await tx.getAll<unknown>(bookingSetPaths(readable));
  return bookingSetOf(readable, docs);
}

/**
 * Phase two: ONE `getAll` of the busy days AND the exceptions of every key,
 * absent ones read too — and, in the same round trip, the client records a
 * caller could only name once it knew the placement (an edit's added
 * accounts).
 */
export async function readPlacementSet(
  tx: ReadTx,
  keys: readonly BusyKey[],
  customerIds: readonly CustomerId[] = [],
): Promise<PlacementSet> {
  const distinct = distinctKeys(keys);
  const records = distinctReadable(customerIds, CustomerId.is);
  if (distinct.length === 0 && records.length === 0) return NO_PLACEMENT;
  const docs = await tx.getAll<unknown>(placementPaths(distinct, records));
  return placementSetOf(distinct, records, docs);
}

/** What {@link readBookingAttempt} found: the attempt's own document beside both phases. */
export type BookingAttemptRead = {
  /** `appointments/{attemptId}` — the booking this attempt already committed, or `null`. */
  readonly existing: Appointment | null;
  readonly set: BookingReadSet;
  /** {@link NO_PLACEMENT} when no key was asked for — as {@link readPlacementSet} answers. */
  readonly placement: PlacementSet;
};

/**
 * A NEW booking's whole transactional read in ONE `getAll` — one round
 * trip where the attempt probe, phase one and phase two were three: the
 * attempt's own document, then the paths of {@link readBookingSet}, then
 * those of {@link readPlacementSet} (busy days and exceptions, absent ones
 * read too), in that order. Each phase is read back from its own stretch
 * of the batch by the code its own reader runs, so the decision is handed
 * the same sets.
 *
 * Only for a caller whose keys are ALL known before any read (the header):
 * it asks for everything at once, so an attempt that already committed, or
 * a request the read half then refuses, has read documents its answer
 * never needed.
 */
export async function readBookingAttempt(
  tx: ReadTx,
  attemptId: AppointmentId,
  request: BookingReadRequest,
  keys: readonly BusyKey[],
): Promise<BookingAttemptRead> {
  const readable = readableRequest(request);
  const distinct = distinctKeys(keys);
  const setPaths = bookingSetPaths(readable);
  const docs = await tx.getAll<unknown>([
    appointmentPath(attemptId),
    ...setPaths,
    ...placementPaths(distinct, []),
  ]);
  const placementFrom = 1 + setPaths.length;
  return {
    existing: (docs[0] as Appointment | null) ?? null,
    set: bookingSetOf(readable, docs.slice(1, placementFrom)),
    placement:
      distinct.length === 0
        ? NO_PLACEMENT
        : placementSetOf(distinct, [], docs.slice(placementFrom)),
  };
}

/**
 * The busy keys a placement touches: each seat's barber (an id
 * `BarberId.parse` takes — never a reserved name, OR-44) on the visit's ONE
 * shop day (T7), distinct, sorted. A seat with no placed start touches no
 * document — the decision refuses it.
 */
export function placementKeysOf(
  seats: readonly {
    readonly barberId: string;
    readonly startMinutes: MinuteOfDay | null;
  }[],
  localDate: LocalDate | null,
): readonly BusyKey[] {
  if (localDate === null) return [];
  const keys: BusyKey[] = [];
  for (const seat of seats) {
    const barber = BarberId.parse(seat.barberId);
    if (!barber.ok || seat.startMinutes === null) continue;
    const key = BusyKey.of(barber.value, localDate);
    if (!keys.includes(key)) keys.push(key);
  }
  return keys.sort();
}

/**
 * The decision's snapshot over what this attempt read: the shop's week,
 * the BOOKABLE services (`PartyAdmissionSystem.bookableServices` — a
 * retired one is absent, so the decision refuses it as unknown rather than
 * guessing at terms nobody authored), and the schedules, busy days and
 * published exceptions exactly as read (the decision reads the stored
 * slices: no inbound mapping).
 */
export function bookingSnapshotOf(
  set: BookingReadSet,
  placement: PlacementSet,
): BookingSnapshot {
  return {
    bookingPaused: set.closure !== null,
    shopHours: LocationClosuresSystem.placementWeek(set.location, set.closure),
    services: PartyAdmissionSystem.bookableServices(set.services),
    barbers: set.barbers,
    schedules: set.schedules,
    busy: placement.busy,
    exceptions: placement.exceptions,
  };
}

/** The stored blocks of one key, or none when the day held nothing. */
function storedSpans(
  placement: PlacementSet,
  key: BusyKey,
): readonly MinuteRange[] {
  for (const day of placement.busy) {
    if (BusyKey.of(day.barberId, day.localDate) === key) return day.blocks;
  }
  return [];
}

/**
 * The busy `Set`s of a decision — one per (barber, shop day) document,
 * merged onto the EXACT body this attempt read (`BusySystem.mergeBusy`:
 * normalized, so a visitor learns density, never client count). Two seats
 * for one barber on one day are ONE write: issuing two would have the
 * second overwrite the first's merge with a stale base. The day's
 * `utcEpochMs` is its first instant in the location's zone; `purgeAt` is the
 * adapter's (F1-7). Every key written is a key this attempt read
 * ({@link readPlacementSet}; {@link readBookingAttempt} for a new booking).
 */
export function busyMergeWrites(
  placement: PlacementSet,
  busyWrites: readonly BusyWrite[],
  timeZone: TimeZone,
): readonly WriteOp[] {
  const keys: BusyKey[] = [];
  const adds: MinuteRange[][] = [];
  const owners: BusyWrite[] = [];
  for (const write of busyWrites) {
    const key = BusyKey.of(write.barberId, write.localDate);
    let at = keys.indexOf(key);
    if (at < 0) {
      at = keys.length;
      keys.push(key);
      adds.push([]);
      owners.push(write);
    }
    (adds[at] as MinuteRange[]).push({
      startMinutes: write.startMinutes,
      endMinutes: write.endMinutes,
    });
  }
  const writes: WriteOp[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i] as BusyKey;
    const owner = owners[i] as BusyWrite;
    const merged = BusySystem.mergeBusy(
      storedSpans(placement, key),
      adds[i] as MinuteRange[],
      [],
    );
    const blocks: MinuteBlock[] = [];
    for (const span of merged) {
      blocks.push(
        MinuteBlock.of(span.startMinutes, span.endMinutes, BlockKind.Busy),
      );
    }
    const holds = placement.busy.find(
      (day) =>
        day.barberId === owner.barberId && day.localDate === owner.localDate,
    )?.holds;
    const body: Omit<BarberBusyDay, 'id'> = {
      holds: holds ?? [],
      barberId: owner.barberId,
      localDate: owner.localDate,
      utcEpochMs: ZonedTimeSystem.startOfLocalDay(owner.localDate, timeZone),
      blocks,
    };
    writes.push(WriteOp.set([Collections.BarberBusy, key], body));
  }
  return writes;
}

/**
 * A call's starts on the shop's clock (the ingestion boundary, Law 7.3, as
 * `frameWallClock` frames them): the visit's ONE shop day; each start's
 * minute of THAT day — `null` for a start the decision refuses — and the
 * envelope's instant, the earliest start placed on the day.
 */
export type ShopDayFrame = {
  readonly localDate: LocalDate | null;
  readonly startMinutes: readonly (MinuteOfDay | null)[];
  readonly startUtcMs: UtcEpochMs | null;
};

/** The location's zone, or `null` when its stored zone is not one the runtime knows. */
export function zoneOf(location: ShopLocation): TimeZone | null {
  const zone = ZonedTimeSystem.checkZone(location.timeZone);
  return zone.ok ? zone.value : null;
}

/**
 * After a landed commit, the facts its decide step could not audit for
 * want of a verified actor (`AuditSystem.commitWrites`' `unaudited`): the
 * act committed without rows (unchanged behaviour — unreachable over the
 * wire, every decoder refuses an anonymous caller first), so each fact is
 * logged loudly, one `LogEvent.AuditActorMissing` error line per fact. The
 * rows themselves are never written here: they are `WriteOp.create`
 * entries of the act's own commit plan (WS-1).
 */
export function logUnaudited(
  ports: LogPorts,
  unaudited: readonly AuditFact[],
): void {
  for (const fact of unaudited) {
    ports.log('error', LogEvent.AuditActorMissing, {
      action: fact.context.auditAction,
      resourceId: fact.resourceId,
    });
  }
}

/** Existing bearer vouchers and holder-only prepaid balances use distinct roots. */
export function voucherPath(id: GiftVoucherId): DocPath {
  return [VoucherSystem.collectionOf(id), id];
}

/**
 * The vouchers a visit's LIVE redemption lines name, in ONE `getAll`
 * (absent read too) — what a cancellation gives back, read before any write
 * so the restore settles against the balance this attempt read.
 */
export async function readRedemptionVouchers(
  tx: ReadTx,
  redemptions: readonly VoucherRedemption[],
): Promise<readonly GiftVoucher[]> {
  const ids: GiftVoucherId[] = [];
  for (const line of redemptions) {
    if (VoucherRedemption.isLive(line) && !ids.includes(line.voucherId)) {
      ids.push(line.voucherId);
    }
  }
  if (ids.length === 0) return [];
  const docs = await tx.getAll<GiftVoucher>(ids.map(voucherPath));
  const found: GiftVoucher[] = [];
  for (const doc of docs) if (doc !== null) found.push(doc);
  return found;
}

/** `couponGrants/{id}`. */
export function grantPath(id: CouponGrantId): DocPath {
  return [Collections.CouponGrants, id];
}

/**
 * The coupon grants a bill's GRANT lines name, in ONE `getAll` (each once,
 * absent read too) — what a cancel or a no-show gives back (OR-13), read
 * before any write so the restore settles against the grant this attempt
 * read. A bill with no grant line — nearly every one — reads nothing; an
 * id the brand's door refuses names nothing and is never read.
 */
export async function readDiscountGrants(
  tx: ReadTx,
  discounts: readonly DiscountProvenance[],
): Promise<readonly CouponGrant[]> {
  const named: CouponGrantId[] = [];
  for (const discount of discounts) {
    const grantId = DiscountProvenance.grantIdOf(discount);
    if (grantId !== null) named.push(grantId);
  }
  const ids = distinctReadable(named, CouponGrantId.is);
  if (ids.length === 0) return [];
  const docs = await tx.getAll<CouponGrant>(ids.map(grantPath));
  const found: CouponGrant[] = [];
  for (const doc of docs) if (doc !== null) found.push(doc);
  return found;
}

/**
 * `op` with more root fields set — the same path, the same deletions — so a
 * write the plan already holds absorbs a field instead of a second write of
 * one document. Only an `Update`/`Set` carries fields; anything else is
 * returned as is.
 */
export function withMoreFields(op: WriteOp, extra: DocBody): WriteOp {
  switch (op.writeAction) {
    case WriteAction.Update:
      return WriteOp.transition(
        op.path,
        { ...op.fields, ...extra },
        op.deleteFields,
      );
    case WriteAction.Set:
      return WriteOp.set(op.path, { ...op.body, ...extra });
    default:
      return op;
  }
}

/**
 * What a visit whose move releases its holdings
 * (`BillingSystem.releasesHoldings` — it ends cancelled or no-show, OR-13,
 * DEP-F10b) gives back to the gift vouchers it drew on (2026-09-10), in the
 * SAME plan: `VoucherSystem.restorePlan` — each live line reversed at
 * `nowUtcMs`, each voucher's balance restored — folded into the
 * appointment's own write (its `voucherRedemptions`) beside one balance
 * `Update` per voucher. `appointmentWrites` unchanged when the visit paid
 * with no live line (nearly always).
 */
export function voucherRestoreWrites(
  appointmentWrites: readonly WriteOp[],
  redemptions: readonly VoucherRedemption[],
  vouchers: readonly GiftVoucher[],
  nowUtcMs: UtcEpochMs,
): readonly WriteOp[] {
  const plan = VoucherSystem.restorePlan(redemptions, vouchers, nowUtcMs);
  if (plan === null) return appointmentWrites;
  const writes: WriteOp[] = [];
  for (let i = 0; i < appointmentWrites.length; i++) {
    const op = appointmentWrites[i] as WriteOp;
    writes.push(
      i === 0
        ? withMoreFields(op, { voucherRedemptions: plan.voucherRedemptions })
        : op,
    );
  }
  for (const after of plan.vouchers) {
    let before: GiftVoucher | null = null;
    for (const voucher of vouchers) {
      if (voucher.id === after.id) before = voucher;
    }
    if (before !== null)
      writes.push(VoucherSystem.transitionWrite(before, after));
  }
  return writes;
}

/**
 * What the same release gives back of the coupon grants the bill honoured
 * (OR-13, DEP-F10b), in the SAME plan: `CouponGrantSystem.releasePlan` —
 * every grant line dropped from the appointment's root `discounts`, folded
 * into its own write, and each grant they named restored against the
 * `grants` this attempt read (one the restore refuses, or one not read, is
 * skipped: the move still lands). A reopen re-burns nothing — the barber
 * re-adds the reward. `appointmentWrites` unchanged when the bill names no
 * grant (nearly always).
 */
export function grantReleaseWrites<D extends DiscountProvenance>(
  appointmentWrites: readonly WriteOp[],
  discounts: readonly D[],
  grants: readonly CouponGrant[],
  appointmentId: AppointmentId,
): readonly WriteOp[] {
  const plan = CouponGrantSystem.releasePlan(discounts, grants, appointmentId);
  if (plan.discounts === discounts) return appointmentWrites;
  const writes: WriteOp[] = [];
  for (let i = 0; i < appointmentWrites.length; i++) {
    const op = appointmentWrites[i] as WriteOp;
    writes.push(
      i === 0 ? withMoreFields(op, { discounts: plan.discounts }) : op,
    );
  }
  writes.push(...plan.writes);
  return writes;
}

/**
 * The root fields a placing write sets — the geometry, the query mirrors
 * (`AppointmentIndexSystem.withQueryKeys`), the edit ledger and the writing
 * call's `writeOperationId` (WS-4.3): what a move or a staff edit changes
 * about a visit that stays the same document.
 */
export function placementFields(after: Appointment): DocBody {
  return {
    locationId: after.locationId,
    seats: after.seats,
    localDate: after.localDate,
    startMinutes: after.startMinutes,
    endMinutes: after.endMinutes,
    utcEpochMs: after.utcEpochMs,
    reminderDueUtcMs: after.reminderDueUtcMs,
    ownerUserId: after.ownerUserId,
    subjectUserIds: after.subjectUserIds,
    ownerCustomerId: after.ownerCustomerId,
    subjectCustomerIds: after.subjectCustomerIds,
    barberIds: after.barberIds,
    busyKeys: after.busyKeys,
    revision: after.revision,
    appliedOperations: after.appliedOperations,
    writeOperationId: after.writeOperationId,
  };
}
