import {
  type ResourceSnapshot,
  SharedResourceSystem,
} from '@creativo/domains/scheduling/systems';
import { readResourceDays } from './resource-read.pipeline';
import type { Customer } from '@creativo/domains/customers/entities';
import type { Actor } from '@creativo/domains/identity/components';
import { AuditContext } from '@creativo/domains/governance/components';
import {
  BillPending,
  BookingPolicy,
  BookingReadSnapshot,
  DiscountSource,
  EditCallOutcome,
  PlacementPolicy,
  type Seat,
  StoodSeatPairs,
  SubjectRelationship,
  SeatSubject,
  EditCommand,
  RequestedSubjectRole,
  ResizeEdge,
  type BookingCall,
} from '@creativo/domains/booking/components';
import type { ChairTime } from '@creativo/domains/scheduling/components';
import {
  CustomerOrigin,
  LedgerVerdict,
} from '@creativo/domains/customers/components';
import {
  VoucherCode,
  VoucherRedemption,
} from '@creativo/domains/loyalty/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  Result,
  type AppointmentId,
  AuditResourceId,
  type BarberId,
  CouponGrantId,
  CouponId,
  LocationClosureId,
  LocationId,
  MinuteDelta,
  type OperationId,
  type SeatId,
  type ServiceId,
  type TimeZone,
  type UserId,
  type LocalDate,
  MinuteOfDay,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import {
  BookingError,
  BookingErrorCode,
  type EditAppointmentError,
  ShopUnavailableReason,
  StaffEditError,
  type StaffEditInvalidCommand,
} from '@creativo/domains/booking/errors';
import type { TimeError } from '@creativo/domains/foundation/errors';
import type { AccountContact, User } from '@creativo/domains/identity/entities';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  BarberBusyDay,
  LocationClosure,
} from '@creativo/domains/scheduling/entities';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type {
  Coupon,
  CouponGrant,
  GiftVoucher,
} from '@creativo/domains/loyalty/entities';
import type { AccountContactPorts } from '@creativo/domains/identity/ports';
import type { CouponLookupPorts } from '@creativo/domains/loyalty/ports';
import type {
  HashPorts,
  ReadTx,
  TelemetryPorts,
  TxPorts,
  WalkInKeyPorts,
} from '@creativo/domains/contracts/ports';
import type { PolicyReadPorts } from '@creativo/domains/scheduling/ports';
import {
  PhoneSystem,
  ZonedTimeSystem,
} from '@creativo/domains/foundation/systems';
import {
  AppointmentAccessSystem,
  AppointmentEditSystem,
  RepeatVisitSystem,
  AuditDeltaSystem,
  BillingSystem,
  PrepaidSystem,
  BookingDecisionSystem,
  type DecideBookingInput,
  DecisionInputSystem,
  type DecisionStandingSeat,
  type EditCommandRequest,
  type EditDraft,
  MoveSystem,
  type SeatedSpan,
  SeatingRuleSystem,
} from '@creativo/domains/booking/systems';
import { AppointmentIndexSystem } from '@creativo/domains/booking/indexing';
import {
  type AuditFact,
  AuditSystem,
} from '@creativo/domains/governance/audit';
import { ClientErasureSystem } from '@creativo/domains/governance/systems';
import {
  CouponGrantSystem,
  DiscountSystem,
  type ResolvedCode,
  type ResolvedGrant,
  VoucherSystem,
} from '@creativo/domains/loyalty/redemption';
import {
  CustomerRecordSystem,
  type WalkInGuest,
} from '@creativo/domains/customers/records';
import {
  appointmentPath,
  type BookingReadSet,
  bookingSnapshotOf,
  busyMergeWrites,
  logUnaudited,
  type PlacementSet,
  placementFields,
  placementKeysOf,
  readStaffAppointment,
  readBookingSet,
  readPlacementSet,
  readRedemptionVouchers,
  zoneOf,
} from './booking-read-set.pipeline';
import { frameWallClock, slotRefusalOf } from './book-appointment.pipeline';
import {
  customerIdsFor,
  customerIdsOf,
  runWithCustomerRetry,
} from '@creativo/domains/customers/pipelines';

/**
 * `editAppointment` — the SHOP moving its own book (blueprint §4.1, flip 1
 * §3.2). Not the client's reschedule with a role check: the cancellation
 * window, the ownership check, the rostered window and the refusal to touch
 * a party mid-service are all client rules, and none applies here. A batch
 * of commands (a gesture, or a «Запази» of the day, the start, the minutes
 * and any repriced leg) is FOLDED over the stored seats in the caller's
 * order and decided ONCE, so the whole save lands or none of it does.
 *
 * - **Outside, before the transaction:** the policy, and every typed coupon
 *   code through `findCouponByCode` (`code ==`, `couponStatus == ENABLED`) —
 *   a code is a lookup, as today.
 * - **In the transaction, before any write:** the appointment (a re-sent
 *   named intent is ANSWERED, not applied — before the revision check its
 *   own first send moved on); the grants the batch AND the stored bill name
 *   (`tx.get` each), then ONE `getAll` of their coupons (the receipt's label,
 *   the coupon's own combinability; a coupon that is gone labels the promise
 *   by `couponId || grantId`, not exclusive); the vouchers by id (the live
 *   lines), then `giftVouchers where code == normalized limit 1` for each
 *   code the batch names that the id reads did not resolve; the booking
 *   read set of the target shop (its zone is the clock every wire instant,
 *   and every chair of the folded visit, is read on — a gap start is
 *   `DST_GAP_INVALID_TIME`), with the client records of the walk-ins the
 *   batch adds in the same `getAll` (each guest the desk took a phone or an
 *   e-mail for, its record's id derived from the contact under the server's
 *   key — `CustomerRecordSystem.addedWalkIns` over `walkInHash`, OR-26);
 *   and the busy days, exceptions and added accounts' client records of the
 *   folded placement in one `getAll`.
 * - **The decision:** `AppointmentEditSystem` folds and guards (a visit
 *   that never happened is history; nothing may end before its arrival);
 *   `BookingDecisionSystem` re-decides under the shop's rules (outside the
 *   roster, any service mix, an overlap only when acknowledged — a
 *   collision is answered as the acknowledgeable `overlaps`), with the
 *   stored ids, terms, outcomes and tips carried back — and every walk-in
 *   seated `WALK_IN`: an added one by the record resolved for it, a stored
 *   one by its own (`CustomerRecordSystem.seatedWalkIns`); `BillingSystem`
 *   refuses the shop's money to a role that does not handle it — a seat's
 *   new price (`repriceRefusal`) and a new manual figure alike, `FORBIDDEN` —
 *   and settles the bill's discounts (a grant that no longer applies — spent,
 *   expired, another client's — is refused as `grant`), and
 *   `CouponGrantSystem.settleBill` moves the grants the bill's lines name
 *   (OR-13, the voucher semantics, DEP-F10): a grant line NEW on the bill
 *   is burned, one that LEFT it restored, one kept writes nothing — on the
 *   grants this transaction already read, so no read is added and a double
 *   spend cannot land; then the vouchers against the bill as the batch
 *   leaves it.
 * - **One plan:** the appointment `Update` (the revision stamped, a named
 *   intent recorded, the pairs this save broke remembered for its undo),
 *   the busy `Set`s merged onto what this attempt read, each settled
 *   voucher's balance, each moved grant's lifecycle transition, a
 *   `customers` `Create` for an added account with no record, and one for
 *   each added walk-in whose record was absent (`STAFF_WALK_IN`) — and,
 *   LAST, the act's rows (WS-1: `operation:<operationId>` — every intent is
 *   named, WS-4.1; one row per client record with every touched delta, L3),
 *   `Create`d in the SAME plan so they land with the edit or not at all. A
 *   replayed intent and the contacts-first pass plan none — a replay never
 *   meets its own row.
 * - **A refusal logs what the decision read** (WS-4.2, RU-25):
 *   `booking.staff_edit_rejected` with the `errorCode` and
 *   `DecisionInputSystem.slotFacts` of the LAST snapshot (the target day's
 *   busy days, the stored visit's revision, the visit's own chairs the
 *   decision handed back — on its own day only — so they are never named,
 *   and on another day the block holding those minutes is) — captured in
 *   the impure read callback, never inside the pure `decide` (Law 4) —
 *   never in the error (OR-12).
 */

/**
 * The staff edit as the edge decoded it — the call component
 * `BookingCall.StaffEdit` (each command's placement on the shop's wall
 * clock: a `MOVE`'s day and start, a `RESIZE`'s day and the minute its
 * handle lands on, an `ADD_SEAT`'s day and start — the pipeline places them
 * on the target shop's zone, Law 7.3) & the verified roles and actor.
 */
export type EditAppointmentCommand = BookingCall.SeriesReview & {
  readonly appointmentId: AppointmentId;
  /** The VERIFIED token's roles — a seat's new price or a new manual discount needs one that handles money. */
  readonly actorRoles: readonly string[];
  readonly commands: readonly BookingCall.EditCommand[];
  /** «Запази въпреки застъпването» — the ONLY thing that turns the collision check off. */
  readonly acknowledgedOverlap: boolean;
  /** The client's name for this ONE intent — REQUIRED (WS-4.1; the web always minted it). */
  readonly operationId: OperationId;
  readonly actor: Actor | null;
};

export type EditAppointmentAnswer = {
  readonly appointmentId: AppointmentId;
  /** What the sheet sends as `expectedVersion` next — on a replay, the original's. */
  readonly revision: number;
  /** The intent had already been applied: nothing written. */
  readonly replayed: boolean;
};

export type EditAppointmentPorts = TxPorts &
  WalkInKeyPorts &
  PolicyReadPorts &
  CouponLookupPorts &
  AccountContactPorts &
  TelemetryPorts;

type CouponsByCode = ReadonlyMap<VoucherCode, Coupon | null>;

type Operation = { readonly id: OperationId; readonly digest: string };

type Loaded = {
  readonly bookingReadSnapshot: typeof BookingReadSnapshot.Loaded;
  readonly stored: Appointment;
  readonly zone: TimeZone;
  readonly resources: readonly ResourceSnapshot[];
  readonly set: BookingReadSet;
  readonly placement: PlacementSet;
  readonly draft: EditDraft;
  /** The folded envelope's instant on the target shop's zone — computed ONCE, by the fold. */
  readonly startUtcMs: UtcEpochMs;
  readonly requests: readonly EditCommandRequest[];
  readonly targetLocationId: LocationId;
  readonly freshSeatIds: readonly SeatId[];
  /** The decision's subject of each fresh `SELF` seat — the owner, whoever the fold placed. */
  readonly freshSubjects: ReadonlyMap<SeatId, BookingCall.SubjectInput>;
  readonly addedAccounts: readonly UserId[];
  /** The walk-ins the batch adds (OR-26) — their records read in phase one, `set.customers`. */
  readonly addedWalkIns: readonly WalkInGuest[];
  readonly grants: readonly CouponGrant[];
  readonly staff: User;
  readonly coupons: ReadonlyMap<CouponId, Coupon | null>;
  readonly prepaidCustomer: Customer | null;
  readonly prepaidHolder: User | null;
  readonly vouchers: readonly GiftVoucher[];
};

type Snapshot =
  | {
      readonly bookingReadSnapshot: typeof BookingReadSnapshot.Refused;
      readonly error: EditAppointmentError;
    }
  | {
      readonly bookingReadSnapshot: typeof BookingReadSnapshot.Replay;
      readonly stored: Appointment;
      readonly revision: number;
    }
  | Loaded;

type Decided = {
  /** How the call ended (`EditCallOutcome`, a component). */
  readonly editCallOutcome: EditCallOutcome;
  readonly revision: number;
  readonly needsContacts: readonly UserId[];
  /** The facts no row was planned for: no verified actor. */
  readonly unaudited: readonly AuditFact[];
  readonly writes: readonly WriteOp[];
};

export const editAppointment = (ports: EditAppointmentPorts) =>
  evaluateEdit(ports, false);

export const previewStaffEdit =
  (ports: EditAppointmentPorts) => async (cmd: EditAppointmentCommand) =>
    Result.map(await evaluateEdit(ports, true)(cmd), (answer) => ({
      available: !answer.replayed,
    }));

const evaluateEdit =
  (ports: EditAppointmentPorts, preview: boolean) =>
  async (
    cmd: EditAppointmentCommand,
  ): Promise<Result<EditAppointmentAnswer, EditAppointmentError>> => {
    const policy = await ports.loadPolicy();
    if (!policy.ok) return policy;

    // THE TYPED CODES, outside the transaction — a code is a lookup.
    const couponsByCode = new Map<VoucherCode, Coupon | null>();
    for (const request of AppointmentEditSystem.lastDiscounts(cmd.commands) ??
      []) {
      if (request.discountSource !== DiscountSource.Code) continue;
      if (couponsByCode.has(request.code)) continue;
      const found = await ports.findCouponByCode(request.code);
      if (!found.ok) return found;
      couponsByCode.set(request.code, found.value);
    }
    const operation: Operation = {
      id: cmd.operationId,
      digest: AppointmentEditSystem.digestOf(
        ports.hash(AppointmentEditSystem.digestBasis(cmd.commands, cmd)),
      ),
    };
    // Read before the transaction: a contention re-run of `decide` derives
    // the same plan, row ids included.
    const nowUtcMs = ports.nowUtcMs();

    // The decision's input, kept by the IMPURE read (Law 4): the snapshot
    // the last attempt read is exactly what a refusing `decide` saw.
    let lastRead: Snapshot | null = null;
    const run = (contacts: ReadonlyMap<UserId, AccountContact>) =>
      runWithCustomerRetry(() =>
        ports.commit(
          (tx) => {
            lastRead = null;
            return readEdit(tx, cmd, operation, nowUtcMs, {
              hash: ports.hash,
              walkInHash: ports.walkInHash,
            }).then((snapshot) => {
              lastRead = snapshot;
              // A series may straddle a start time during contention.
              return {
                ...snapshot,
                at:
                  cmd.repeatSeriesId ||
                  (snapshot.bookingReadSnapshot ===
                    BookingReadSnapshot.Loaded &&
                    snapshot.prepaidCustomer)
                    ? ports.nowUtcMs()
                    : nowUtcMs,
              };
            });
          },
          (snapshot) => {
            const decision = decideEdit(snapshot, {
              cmd,
              operation,
              policy: policy.value,
              couponsByCode,
              contacts,
              nowUtcMs: snapshot.at,
              hash: ports.hash,
            });
            if (!preview || !decision.ok) return decision;
            return Result.ok({ ...decision.value, writes: [] });
          },
        ),
      );
    let committed = await run(new Map());
    if (
      committed.ok &&
      committed.value.editCallOutcome === EditCallOutcome.NeedsContacts
    ) {
      // An account the batch adds has no client record: its contact
      // snapshot is read OUTSIDE any transaction, then the edit runs again.
      const contacts = await ports.loadAccountContacts(
        committed.value.needsContacts,
      );
      if (!contacts.ok) return contacts;
      committed = await run(contacts.value);
    }
    if (!committed.ok) {
      ports.log('warn', LogEvent.BookingStaffEditRejected, {
        errorCode: committed.error.errorCode,
        ...DecisionInputSystem.slotFacts(
          busyRead(lastRead),
          slotRefusalOf(committed.error),
          revisionRead(lastRead),
          releaseRead(lastRead),
        ),
      });
      return committed;
    }
    const { editCallOutcome, revision, unaudited } = committed.value;
    if (!preview) logUnaudited(ports, unaudited);
    return Result.ok({
      appointmentId: cmd.appointmentId,
      revision,
      replayed: editCallOutcome === EditCallOutcome.Replayed,
    });
  };

/** The busy days an edit's snapshot read — the target day's, once its placement was read. */
function busyRead(snapshot: Snapshot | null): readonly BarberBusyDay[] {
  return snapshot !== null &&
    snapshot.bookingReadSnapshot === BookingReadSnapshot.Loaded
    ? snapshot.placement.busy
    : [];
}

/** The stored visit's revision, when the snapshot holds the visit. */
function revisionRead(snapshot: Snapshot | null): number | null {
  return snapshot === null ||
    snapshot.bookingReadSnapshot === BookingReadSnapshot.Refused
    ? null
    : snapshot.stored.revision;
}

/**
 * The chairs the edit's decision is handed back: the stored visit's own, on
 * its OWN shop day — none once the fold has taken the visit to another day,
 * where the same minutes are somebody else's (`MoveSystem.releaseOn`).
 */
function releaseOf(loaded: Loaded): readonly ChairTime[] {
  return MoveSystem.releaseOn(
    MoveSystem.release(loaded.stored),
    loaded.stored.localDate,
    loaded.draft.localDate,
  );
}

/** The chairs the edit's decision was handed back ({@link releaseOf}), once loaded. */
function releaseRead(snapshot: Snapshot | null): readonly ChairTime[] {
  return snapshot !== null &&
    snapshot.bookingReadSnapshot === BookingReadSnapshot.Loaded
    ? releaseOf(snapshot)
    : [];
}

/**
 * A wall-clock minute the shop's zone shows — the ingestion boundary's ONE
 * check (Law 7.3, Phase 4a 4A-2 (a)): a time inside the spring-forward gap
 * is refused `DST_GAP_INVALID_TIME`, never shifted; a fall-back repeat
 * reads the earlier offset. An exclusive end of `1440` is the next day's
 * first instant, which every zone shows.
 */
function onTheClock(
  localDate: LocalDate,
  minute: number,
  zone: TimeZone,
): Result<UtcEpochMs | null, TimeError> {
  const start = MinuteOfDay.of(minute);
  return start.ok
    ? ZonedTimeSystem.toUtc(localDate, start.value, zone)
    : Result.ok(null);
}

/**
 * ONE command on the running draft's clock — the fold's resolver
 * (`AppointmentEditSystem.foldCommands`), the boundary's one zone-dependent
 * step (Law 7.3): every wall clock a command names must be one the shop's
 * zone shows, and an added seat's end is placed on the absolute timeline
 * here. The rest is the system's: a resize end measured from the running
 * day (`resizeEndOf`), the added seat's occupant (`addedOccupantOf`). A
 * resize start must stay on the running day (`atMinutes`); an added seat
 * must start on it (`startMinutes`).
 */
function requestOf(
  command: BookingCall.EditCommand,
  day: LocalDate,
  zone: TimeZone,
  owner: UserId | null,
): Result<EditCommandRequest, StaffEditInvalidCommand | TimeError> {
  switch (command.editCommand) {
    case EditCommand.Move: {
      const shown = onTheClock(command.localDate, command.startMinutes, zone);
      return shown.ok ? Result.ok(command) : shown;
    }
    case EditCommand.Resize: {
      const shown = onTheClock(command.localDate, command.atMinutes, zone);
      if (!shown.ok) return shown;
      if (command.resizeEdge === ResizeEdge.End) {
        const end = AppointmentEditSystem.resizeEndOf(
          day,
          command.localDate,
          command.atMinutes,
        );
        if (!end.ok) return end;
        return Result.ok({
          editCommand: EditCommand.Resize,
          resizeEdge: ResizeEdge.End,
          atMinutes: end.value,
          seatIds: command.seatIds,
        });
      }
      if (command.localDate !== day) {
        return Result.err(StaffEditError.invalidCommand('atMinutes'));
      }
      return Result.ok({
        editCommand: EditCommand.Resize,
        resizeEdge: ResizeEdge.Start,
        atMinutes: command.atMinutes,
        seatIds: command.seatIds,
      });
    }
    case EditCommand.AddSeat: {
      if (command.localDate !== day) {
        return Result.err(StaffEditError.invalidCommand('startMinutes'));
      }
      const shown = ZonedTimeSystem.toUtc(
        command.localDate,
        command.startMinutes,
        zone,
      );
      if (!shown.ok) return shown;
      return Result.ok({
        editCommand: EditCommand.AddSeat,
        seatId: command.seatId,
        serviceId: command.serviceId,
        variantId: command.variantId,
        barberId: command.barberId,
        startMinutes: command.startMinutes,
        durationMinutes: command.durationMinutes,
        // The instant the seat ends, on the absolute timeline (its stamp on a finished visit).
        workedAtUtcMs: UtcEpochMs.plusMinutes(
          shown.value,
          MinuteDelta.fromDuration(command.durationMinutes),
        ),
        ...AppointmentEditSystem.addedOccupantOf(
          command.addedSubject,
          owner,
          command.seatId,
        ),
      });
    }
    case EditCommand.Reprice:
    case EditCommand.Redurate:
    case EditCommand.Restaff:
    case EditCommand.RemoveSeat:
    case EditCommand.Relocate:
      return Result.ok(command);
    case EditCommand.Discounts:
      return Result.ok({ editCommand: EditCommand.Discounts });
    case EditCommand.Vouchers:
      return Result.ok({ editCommand: EditCommand.Vouchers });
  }
}

/**
 * The transaction's read half — see {@link editAppointment}. Two digests:
 * the plain `hash` derives the added accounts' record ids, the keyed
 * `walkInHash` the added walk-ins' (a person's contact is its input, OR-26).
 */
async function readEdit(
  tx: ReadTx,
  cmd: EditAppointmentCommand,
  operation: Operation,
  nowUtcMs: UtcEpochMs,
  { hash, walkInHash }: HashPorts & WalkInKeyPorts,
): Promise<Snapshot> {
  const { appointment: stored, staff } = await readStaffAppointment(
    tx,
    cmd,
    nowUtcMs,
  );
  if (stored === null) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Refused,
      error: BookingError.invalidInput('appointmentId'),
    };
  }
  if (staff === null) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Refused,
      error: StaffEditError.forbidden(),
    };
  }
  // An authorised replay acknowledges its original revision without applying the act twice.
  const verdict = AppointmentEditSystem.ledgerVerdict(
    stored.appliedOperations,
    operation.id,
    operation.digest,
  );
  if (verdict.ledgerVerdict === LedgerVerdict.Mismatch) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Refused,
      error: StaffEditError.invalidCommand('operationId'),
    };
  }
  if (verdict.ledgerVerdict === LedgerVerdict.Replay) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Replay,
      stored,
      revision: verdict.applied.revision,
    };
  }
  const fresh = AppointmentEditSystem.checkRevision(
    stored,
    cmd.expectedVersion,
  );
  if (!fresh.ok) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Refused,
      error: fresh.error,
    };
  }

  // The promises the bill names: the grants of the batch and of the stored
  // discounts, then their coupons in ONE getAll.
  const grantIds: CouponGrantId[] = [];
  for (const request of AppointmentEditSystem.lastDiscounts(cmd.commands) ??
    []) {
    if (
      request.discountSource === DiscountSource.Grant &&
      CouponGrantId.is(request.grantId)
    ) {
      if (!grantIds.includes(request.grantId)) grantIds.push(request.grantId);
    }
  }
  for (const discount of stored.discounts) {
    if (discount.discountSource !== DiscountSource.Grant) continue;
    const grantId = discount.discountGrantId;
    if (CouponGrantId.is(grantId) && !grantIds.includes(grantId))
      grantIds.push(grantId);
  }
  const grantDocs =
    grantIds.length === 0
      ? []
      : await tx.getAll<CouponGrant>(
          grantIds.map((id) => [Collections.CouponGrants, id]),
        );
  const grants: CouponGrant[] = [];
  for (const grant of grantDocs) if (grant !== null) grants.push(grant);
  const couponIds: CouponId[] = [];
  for (const grant of grants) {
    if (CouponId.is(grant.couponId) && !couponIds.includes(grant.couponId)) {
      couponIds.push(grant.couponId);
    }
  }
  const couponDocs =
    couponIds.length === 0
      ? []
      : await tx.getAll<Coupon>(
          couponIds.map((id) => [Collections.Coupons, id]),
        );
  const coupons = new Map<CouponId, Coupon | null>();
  for (let i = 0; i < couponIds.length; i++) {
    coupons.set(couponIds[i] as CouponId, couponDocs[i] ?? null);
  }

  // The vouchers: by id (the live lines), then by code for each code the
  // batch names that the ids did not resolve — every one of them in the
  // conflict set, so two counters drawing on one voucher serialise.
  const vouchers: GiftVoucher[] = [
    ...(await readRedemptionVouchers(tx, stored.voucherRedemptions)),
  ];
  const pending = AppointmentEditSystem.pendingVouchers(cmd.commands);
  const codes =
    pending.billPending === BillPending.Set
      ? pending.codes
      : stored.voucherRedemptions
          .filter(VoucherRedemption.isLive)
          .map((line) => line.code);
  for (const raw of codes) {
    const code = VoucherCode.normalize(raw);
    if (
      vouchers.some(
        (voucher) =>
          voucher.code === code ||
          (PrepaidSystem.paidId(voucher.id) &&
            PrepaidSystem.alias(voucher.id) === code),
      )
    )
      continue;
    const prepaid = VoucherCode.prepaid(code);
    const hits = await tx.query<GiftVoucher>({
      collection: [
        prepaid ? Collections.PrepaidVouchers : Collections.GiftVouchers,
      ],
      where: [{ field: 'code', op: QueryOp.Eq, value: code }],
      orderBy: [],
      limit: prepaid ? 2 : 1,
    });
    const hit = hits[0];
    if (
      hit !== undefined &&
      hits.length === 1 &&
      prepaid === PrepaidSystem.paidId(hit.id)
    )
      vouchers.push(hit);
  }
  // A holder-only draw needs its own live role and account snapshot. One
  // account per bill, even if a customer combines several gift balances.
  const paid = vouchers.find((v) => PrepaidSystem.paidId(v.id));
  const [prepaidCustomer, prepaidHolder] = paid
    ? await Promise.all([
        paid.issuedToCustomerId
          ? tx.get<Customer>([Collections.Customers, paid.issuedToCustomerId])
          : null,
        paid.holderUserId
          ? tx.get<User>([Collections.Users, paid.holderUserId])
          : null,
      ])
    : [null, null];
  // The target shop and its clock.
  const targetLocationId =
    AppointmentEditSystem.relocatedTo(cmd.commands) ?? stored.locationId;
  const serviceIds: ServiceId[] = stored.seats.map((seat) => seat.serviceId);
  const barberIds: BarberId[] = stored.seats.map((seat) => seat.barberId);
  for (const command of cmd.commands) {
    if (command.editCommand === EditCommand.AddSeat) {
      serviceIds.push(command.serviceId);
      barberIds.push(command.barberId);
    }
    if (command.editCommand === EditCommand.Restaff)
      barberIds.push(command.barberId);
  }
  // THE WALK-INS the batch adds: their records' ids derive from the
  // contacts, under the server's key, so they ride phase one (OR-26).
  const addedWalkIns = CustomerRecordSystem.addedWalkIns(
    cmd.commands,
    walkInHash,
  );
  const set = LocationId.is(targetLocationId)
    ? await readBookingSet(tx, {
        locationId: targetLocationId,
        closureDate: null, // The target day is known only after folding the batch.
        serviceIds,
        barberIds,
        customerIds: addedWalkIns.map((walkIn) => walkIn.customerId),
      })
    : null;
  const zone =
    set === null || set.location === null ? null : zoneOf(set.location);
  if (set === null || zone === null) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Refused,
      error: BookingError.shopUnavailable(
        targetLocationId,
        ShopUnavailableReason.NotFound,
      ),
    };
  }
  const addedAccounts = AppointmentEditSystem.addedAccounts(
    cmd.commands,
    stored.ownerUserId,
  );
  const customerIds = customerIdsFor(addedAccounts, hash);
  // THE BATCH FOLDED over the stored seats in the caller's order, each
  // command resolved on the clock of the draft the one before it left.
  const folded = AppointmentEditSystem.foldCommands(
    stored,
    cmd.commands,
    customerIds,
    (command, day) => requestOf(command, day, zone, stored.ownerUserId),
  );
  if (!folded.ok) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Refused,
      error: folded.error,
    };
  }
  // Then EVERY CHAIR OF THE FOLDED VISIT is read on the target shop's zone,
  // as the booking's frame reads a new party (Law 7.3): a relocated visit
  // lands on another zone's clock, and a seat no command named moves too —
  // the rest of a party shifted as one, the seat that becomes the
  // envelope's start once the first is removed. A start the zone never
  // shows is refused `DST_GAP_INVALID_TIME`, never shifted and never
  // answered with the stored instant; the envelope's instant is computed
  // here, ONCE.
  const draft: EditDraft = {
    localDate: folded.value.localDate,
    seats: folded.value.seats,
  };
  // Keep the existing visit editable. Bringing a visit into a paused
  // location/day or adding a new seat there consumes new capacity.
  const entering =
    draft.localDate !== stored.localDate ||
    targetLocationId !== stored.locationId ||
    folded.value.freshSeatIds.length > 0;
  const closure = entering
    ? await tx.get<LocationClosure>([
        Collections.LocationClosures,
        LocationClosureId.forDay(targetLocationId, draft.localDate),
      ])
    : null;
  const framed = frameWallClock(
    draft.localDate,
    draft.seats.map((seat) => seat.startMinutes),
    zone,
  );
  if (!framed.ok) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Refused,
      error: framed.error,
    };
  }
  const startUtcMs = framed.value.startUtcMs;
  if (startUtcMs === null) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Refused,
      error: StaffEditError.invalidCommand('seats'),
    };
  }
  const freshSubjects = new Map<SeatId, BookingCall.SubjectInput>();
  for (const command of cmd.commands) {
    if (
      command.editCommand === EditCommand.AddSeat &&
      command.addedSubject.requestedSubjectRole === RequestedSubjectRole.Self
    ) {
      freshSubjects.set(command.seatId, {
        requestedSubjectRole: RequestedSubjectRole.Self,
      });
    }
  }
  const placement = await readPlacementSet(
    tx,
    placementKeysOf(draft.seats, draft.localDate),
    customerIdsOf(customerIds),
  );
  return {
    bookingReadSnapshot: BookingReadSnapshot.Loaded,
    stored,
    zone,
    set: { ...set, closure },
    resources: await readResourceDays(
      tx,
      set.location,
      draft.localDate,
      stored,
    ),
    placement,
    draft,
    startUtcMs,
    requests: folded.value.requests,
    targetLocationId,
    freshSeatIds: folded.value.freshSeatIds,
    freshSubjects,
    addedAccounts,
    addedWalkIns,
    grants,
    staff,
    prepaidCustomer,
    prepaidHolder,
    coupons,
    vouchers,
  };
}

/**
 * A stored seat's person as the decision's request — a `CLIENT` account
 * cannot be re-decided. A guest is their label (a walk-in's record rides
 * beside, as the decision's `walkIns`, never on the request).
 */
function subjectOfSeat(seat: Seat): BookingCall.SubjectInput | null {
  if (seat.seatSubject !== SeatSubject.Account) {
    return {
      requestedSubjectRole: RequestedSubjectRole.Guest,
      label: seat.guestLabel,
      guestKey: null,
      contact: null,
    };
  }
  switch (seat.subjectRelationship) {
    case SubjectRelationship.Self:
      return { requestedSubjectRole: RequestedSubjectRole.Self };
    case SubjectRelationship.Companion:
      return {
        requestedSubjectRole: RequestedSubjectRole.Companion,
        companionUserId: seat.subjectUserId,
      };
    default:
      return null;
  }
}

type DecideContext = {
  readonly cmd: EditAppointmentCommand;
  readonly operation: Operation;
  readonly policy: BookingPolicy;
  readonly couponsByCode: CouponsByCode;
  readonly contacts: ReadonlyMap<UserId, AccountContact>;
  readonly nowUtcMs: UtcEpochMs;
  readonly hash: (input: string) => string;
};

/** The pure half — the decision and its one write plan. */
function decideEdit(
  snapshot: Snapshot,
  context: DecideContext,
): Result<Decided, EditAppointmentError> {
  if (snapshot.bookingReadSnapshot === BookingReadSnapshot.Refused) {
    return Result.err(snapshot.error);
  }
  // A replayed intent plans NO row: its rows landed with its first send.
  if (snapshot.bookingReadSnapshot === BookingReadSnapshot.Replay) {
    return Result.ok({
      editCallOutcome: EditCallOutcome.Replayed,
      revision: snapshot.revision,
      needsContacts: [],
      unaudited: [],
      writes: [],
    });
  }
  const loaded = snapshot;
  const { stored, draft, zone } = loaded;
  const cmd = context.cmd;
  const nowUtcMs = context.nowUtcMs;
  if (
    cmd.repeatSeriesId &&
    (!RepeatVisitSystem.editable(stored, cmd.repeatSeriesId, nowUtcMs) ||
      cmd.expectedVersion === null ||
      cmd.acknowledgedOverlap ||
      cmd.commands.length !== 1 ||
      cmd.commands[0]?.editCommand !== EditCommand.Move ||
      cmd.commands[0].seatIds !== null ||
      UtcEpochMs.compare(loaded.startUtcMs, nowUtcMs) <= 0)
  )
    return Result.err(StaffEditError.invalidCommand('repeatSeriesId'));
  const first = stored.seats[0] as Seat;

  // 0. THE SHOP'S MONEY, before anything is settled: a seat's new price
  //    needs a role that handles money, as a new manual figure does below.
  const moneyRoles = AppointmentAccessSystem.moneyRoles(
    cmd.actorRoles,
    loaded.staff,
  );
  const repriceRefusal = BillingSystem.repriceRefusal(
    cmd.commands,
    stored.seats,
    moneyRoles,
  );
  if (repriceRefusal !== null) return Result.err(repriceRefusal);

  // 1. The bill's discounts after the batch (refused before the placement):
  //    each grant as its coupon labels it, each typed code as its coupon.
  const resolvedGrants: ResolvedGrant[] = [];
  for (const grant of loaded.grants) {
    resolvedGrants.push(
      CouponGrantSystem.resolved(
        grant,
        loaded.coupons.get(grant.couponId) ?? null,
        nowUtcMs,
      ),
    );
  }
  const resolvedCodes: ResolvedCode[] = [];
  for (const [code, coupon] of context.couponsByCode) {
    if (coupon !== null)
      resolvedCodes.push(DiscountSystem.resolvedCode(coupon, code));
  }
  const settledDiscounts = BillingSystem.settleDiscounts(
    BillingSystem.pendingDiscounts(
      AppointmentEditSystem.lastDiscounts(cmd.commands),
      resolvedGrants,
      resolvedCodes,
      first.currency,
    ),
    stored.discounts,
    stored.ownerCustomerId,
    moneyRoles,
    first.currency,
    nowUtcMs,
  );
  if (!settledDiscounts.ok) return settledDiscounts;
  const discounts = settledDiscounts.value;
  if (
    !BillingSystem.canMovePurchases(
      loaded.grants,
      stored.discounts,
      discounts,
      cmd.actor,
      cmd.actorRoles,
      loaded.staff,
      nowUtcMs,
    )
  )
    return Result.err(StaffEditError.forbidden());
  // …and the grants they name, burned or restored by the bill's delta. A
  // burn the grant refuses is the same answer as the settle's: it no longer
  // applies.
  const grantWrites = CouponGrantSystem.settleBill(
    stored.discounts,
    discounts,
    loaded.grants,
    stored.id,
    nowUtcMs,
  );
  if (!grantWrites.ok) {
    return Result.err(StaffEditError.invalidCommand('grant'));
  }

  // 2. May the folded visit be written at all?
  const refusal = AppointmentEditSystem.guard(
    stored.bookingStatus,
    draft.localDate,
    draft.seats,
    stored.arrivedAtUtcMs === null
      ? null
      : ZonedTimeSystem.toLocal(stored.arrivedAtUtcMs, zone),
  );
  if (refusal !== null) return Result.err(refusal);

  // 3. A fresh seat must name a chair this shop rosters.
  if (
    !AppointmentEditSystem.freshSeatsRostered(
      draft.seats,
      loaded.freshSeatIds,
      loaded.set.schedules,
    )
  ) {
    return Result.err(StaffEditError.invalidCommand('barberId'));
  }

  // 3b. THE ERASURE GUARD (P3-RU-20): the batch seats no record under
  //     erasure — each id read in the map that holds it: an added account's
  //     record in the placement getAll, an added walk-in's in phase one. The
  //     stored seats' records are carried back untouched (no personal value
  //     is written for them).
  const added = customerIdsFor(loaded.addedAccounts, context.hash);
  const erased = [
    ...ClientErasureSystem.underErasureAmong(
      added.values(),
      loaded.placement.customers,
    ),
    ...ClientErasureSystem.underErasureAmong(
      loaded.addedWalkIns.map((walkIn) => walkIn.customerId),
      loaded.set.customers,
    ),
  ];
  if (erased.length > 0) return Result.err(BookingError.clientErased());

  // 4. The decision, under the shop's rules, with the stored ids and terms.
  const lines: BookingCall.SeatInput[] = [];
  for (const seat of draft.seats) {
    const subject =
      loaded.freshSubjects.get(seat.seatId) ?? subjectOfSeat(seat);
    if (subject === null) return Result.err(BookingError.invalidInput('seats'));
    lines.push({
      lineId: seat.seatId,
      serviceId: seat.serviceId,
      variantId: seat.variantId,
      barberId: seat.barberId,
      barberPreference: seat.barberPreference,
      startMinutes: seat.startMinutes,
      subject,
    });
  }
  const standing: DecisionStandingSeat[] = [];
  const before: SeatedSpan[] = [];
  for (const seat of stored.seats) {
    const subject = subjectOfSeat(seat);
    if (subject === null) return Result.err(BookingError.invalidInput('seats'));
    standing.push({
      seatId: seat.seatId,
      subject,
      barberId: seat.barberId,
      localDate: stored.localDate,
      startMinutes: seat.startMinutes,
      durationMinutes: seat.durationMinutes,
    });
    before.push(SeatingRuleSystem.spanOf(seat, subject));
  }
  const ids = draft.seats.map((seat) => seat.seatId);
  let cursor = 0;
  const owner = stored.ownerUserId;
  const input: DecideBookingInput = {
    locationId: loaded.targetLocationId,
    localDate: draft.localDate,
    seats: lines,
    attemptId: stored.id,
    bookedFromAppointmentId: null,
    contact: null,
    placement: stored.placement,
  };
  const decided = BookingDecisionSystem.decide(
    input,
    bookingSnapshotOf(loaded.set, loaded.placement),
    context.policy,
    PlacementPolicy.withOverlap(
      PlacementPolicy.staffPlacement(),
      cmd.acknowledgedOverlap,
    ),
    releaseOf(loaded),
    {
      now: ZonedTimeSystem.shopNow(nowUtcMs, zone),
      startUtcMs: loaded.startUtcMs,
      nextId: () => ids[cursor++] ?? '',
      ownerUserId: owner,
      customerIds: customerIdsFor(
        BookingDecisionSystem.accountSubjects(lines, owner),
        context.hash,
      ),
      // A move is not a re-sale: every stored seat's terms ride forward; a
      // fresh seat is priced by the catalogue.
      termsOverrides: AppointmentEditSystem.termsOverridesOf(
        draft.seats,
        loaded.freshSeatIds,
      ),
      standing,
      stood: StoodSeatPairs.liveAt(stored, stored.revision),
      parsePhone: PhoneSystem.parseContactPhone,
      // Every walk-in of the folded visit: the stored ones keep their
      // records, an added one takes the record resolved for it (OR-26).
      walkIns: [
        ...CustomerRecordSystem.seatedWalkIns(draft.seats),
        ...loaded.addedWalkIns,
      ],
    },
    stored,
  );
  if (!decided.ok) {
    if (decided.error.errorCode !== BookingErrorCode.SlotUnavailable)
      return decided;
    // With the window off for staff, `slot_unavailable` can mean nothing but
    // a collision — the acknowledgeable overlap.
    return Result.err(
      AppointmentEditSystem.overlapOf(decided.error, cmd.commands),
    );
  }

  // 5. The decided seats with the stored outcomes and tips carried back.
  const { seats, keepSharedDraw } = AppointmentAccessSystem.preservePeers(
    stored,
    cmd,
    AppointmentEditSystem.carryBack(
      decided.value.appointment.seats,
      draft.seats,
    ),
  );

  // 6. The vouchers, settled LAST against the bill as the batch leaves it.
  const subtotal = BillingSystem.subtotalOf(seats);
  if (!subtotal.ok) return Result.err(StaffEditError.invalidCommand('seats'));
  if (!BillingSystem.grantLinesContribute(subtotal.value, discounts))
    return Result.err(StaffEditError.invalidCommand('grant'));
  const billVouchers = PrepaidSystem.forBill(
    loaded.vouchers,
    stored.voucherRedemptions,
  );
  const paid = keepSharedDraw
    ? Result.ok({ voucherRedemptions: stored.voucherRedemptions, touched: [] })
    : BillingSystem.settleVouchers(
        AppointmentEditSystem.pendingVouchers(cmd.commands),
        stored.voucherRedemptions,
        BillingSystem.totalOf(subtotal.value, discounts),
        billVouchers,
        nowUtcMs,
      );
  if (!paid.ok) return paid;
  for (const updated of paid.value.touched) {
    if (!PrepaidSystem.paidId(updated.id)) continue;
    const before = loaded.vouchers.find((v) => v.id === updated.id);
    if (
      !before ||
      (updated.balanceCents !== before.balanceCents &&
        !PrepaidSystem.recheck(
          before,
          stored.seats,
          cmd.actorRoles,
          loaded.staff,
          loaded.prepaidCustomer,
          loaded.prepaidHolder,
          nowUtcMs,
          updated.balanceCents > before.balanceCents,
        ))
    )
      return Result.err(StaffEditError.invalidCommand('vouchers'));
  }
  if (
    !PrepaidSystem.applies(
      billVouchers,
      paid.value.voucherRedemptions,
      seats,
      loaded.targetLocationId,
      discounts.length > 0,
    )
  )
    return Result.err(StaffEditError.invalidCommand('vouchers'));

  // 7. The client records of added accounts: a missing one needs its
  //    contact snapshot first (read outside, then the edit runs again).
  const missing = CustomerRecordSystem.missingContacts(
    added,
    loaded.placement.customers,
    context.contacts,
  );
  if (missing.length > 0) {
    // Nothing written on this pass, so no row either: the edit runs again.
    return Result.ok({
      editCallOutcome: EditCallOutcome.NeedsContacts,
      revision: stored.revision,
      needsContacts: missing,
      unaudited: [],
      writes: [],
    });
  }

  const revision = stored.revision + 1;
  const after = AppointmentIndexSystem.withQueryKeys({
    ...stored,
    locationId: loaded.targetLocationId,
    localDate: draft.localDate,
    // The envelope's instant, read ONCE by the fold on the target shop's zone.
    utcEpochMs: loaded.startUtcMs,
    reminderDueUtcMs: BookingPolicy.reminderDueUtcMs(
      stored.agreedCancellationWindowHours,
      loaded.startUtcMs,
    ),
    seats,
    discounts,
    voucherRedemptions: PrepaidSystem.mask(paid.value.voucherRedemptions),
    revision,
    appliedOperations: AppointmentEditSystem.record(
      stored.appliedOperations,
      context.operation.id,
      revision,
      context.operation.digest,
    ),
    // The call that wrote it last (WS-4.3) — the join key to its rows.
    writeOperationId: cmd.operationId,
    // THE PAIRS THIS SAVE BROKE, remembered for its undo under the revision
    // it stamps (none: whatever an older save remembered is dropped).
    ...StoodSeatPairs.remember(
      revision,
      SeatingRuleSystem.brokenBy(
        SeatingRuleSystem.standingOf(before),
        SeatingRuleSystem.standingOf(
          draft.seats.flatMap((seat) => {
            const subject =
              loaded.freshSubjects.get(seat.seatId) ?? subjectOfSeat(seat);
            return subject === null
              ? []
              : [SeatingRuleSystem.spanOf(seat, subject)];
          }),
        ),
      ),
    ),
  });
  // The desk can consent to a barber overlap, never to a missing room.
  const resources = SharedResourceSystem.plan(loaded.resources, after);
  if (!resources.ok) return resources;
  const voucherWrites: WriteOp[] = [];
  for (const settled of paid.value.touched) {
    const was = loaded.vouchers.find((voucher) => voucher.id === settled.id);
    if (was !== undefined)
      voucherWrites.push(VoucherSystem.transitionWrite(was, settled));
  }
  const audit = AuditSystem.commitWrites(
    [
      {
        resourceId: AuditResourceId.forAppointment(stored.id),
        // Everyone the visit had before — plus the owner a batch seats.
        subjects: AuditSystem.staffEditSubjects(
          AuditSystem.subjectsOf(stored),
          stored.ownerCustomerId,
          loaded.requests,
        ),
        changeKey: AuditSystem.changeKey.staffEdit(cmd.operationId),
        operationId: cmd.operationId,
        // What the save changed — stored against saved, every command of
        // the batch folded into one delta (WS-2, L3).
        context: AuditContext.staffEdit(
          AppointmentEditSystem.auditVerb(cmd.commands),
          revision,
          AuditDeltaSystem.staffEdit(stored, after),
        ),
      },
    ],
    cmd.actor,
    nowUtcMs,
    context.hash,
  );
  return Result.ok({
    editCallOutcome: EditCallOutcome.Edited,
    revision,
    needsContacts: [],
    unaudited: audit.unaudited,
    writes: [
      WriteOp.update(appointmentPath(stored.id), {
        ...placementFields(after),
        discounts: after.discounts,
        voucherRedemptions: after.voucherRedemptions,
        stoodSeatPairsRevision: after.stoodSeatPairsRevision,
        stoodSeatPairs: after.stoodSeatPairs,
      }),
      ...busyMergeWrites(loaded.placement, decided.value.busyWrites, zone),
      ...resources.value,
      ...voucherWrites,
      ...grantWrites.value,
      ...CustomerRecordSystem.createsFor(
        added,
        loaded.placement.customers,
        context.contacts,
        CustomerOrigin.FirstBooking,
        nowUtcMs,
        cmd.operationId,
      ),
      ...CustomerRecordSystem.walkInCreates(
        loaded.addedWalkIns,
        loaded.set.customers,
        nowUtcMs,
        cmd.operationId,
      ),
      ...audit.writes,
    ],
  });
}
