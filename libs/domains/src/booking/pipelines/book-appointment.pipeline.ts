import {
  type ResourceSnapshot,
  SharedResourceSystem,
} from '@creativo/domains/scheduling/systems';
import { readResourceDays } from './resource-read.pipeline';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  WaitlistOutcome,
  WaitlistRequest,
} from '@creativo/domains/waitlist/entities';
import type { Actor } from '@creativo/domains/identity/components';
import {
  AuditContext,
  AuditAction,
} from '@creativo/domains/governance/components';
import {
  type BookingCall,
  type BookingContact,
  type BookingPolicy,
  BookingReadSnapshot,
  Placement,
  PlacementPolicy,
  WalkInCall,
} from '@creativo/domains/booking/components';
import { CustomerOrigin } from '@creativo/domains/customers/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  Result,
  type AppointmentId,
  AuditResourceId,
  BarberId,
  type CustomerId,
  LocalDate,
  LocationId,
  MinuteOfDay,
  type OperationId,
  ServiceId,
  TimeZone,
  type UserId,
  type UtcEpochMs,
  type WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import {
  type BookAppointmentError,
  BookingError,
  BookingErrorCode,
  BookingErrorField,
  type EditAppointmentError,
  type RescheduleAppointmentError,
  ShopUnavailableReason,
  StaffEditErrorCode,
} from '@creativo/domains/booking/errors';
import type { TimeError } from '@creativo/domains/foundation/errors';
import type { AccountContact, User } from '@creativo/domains/identity/entities';
import type {
  Appointment,
  WalkInQueue,
} from '@creativo/domains/booking/entities';
import type { BarberBusyDay } from '@creativo/domains/scheduling/entities';
import type { AccountContactPorts } from '@creativo/domains/identity/ports';
import type { PolicyReadPorts } from '@creativo/domains/scheduling/ports';
import type {
  ReadTx,
  TelemetryPorts,
  TxPorts,
  WalkInKeyPorts,
} from '@creativo/domains/contracts/ports';
import {
  PhoneSystem,
  ZonedTimeSystem,
} from '@creativo/domains/foundation/systems';
import {
  type AuditFact,
  AuditSystem,
} from '@creativo/domains/governance/audit';
import {
  BookingDecisionSystem,
  WalkInQueueSystem,
  RepeatVisitSystem,
  type DecideBookingInput,
  DecisionInputSystem,
  PartyAdmissionSystem,
  type SlotRefusal,
} from '@creativo/domains/booking/systems';
import {
  WaitlistOfferSystem,
  WaitlistOutcomeSystem,
} from '@creativo/domains/waitlist/systems';
import { ClientErasureSystem } from '@creativo/domains/governance/systems';
import {
  CustomerRecordSystem,
  type WalkInGuest,
} from '@creativo/domains/customers/records';
import {
  appointmentPath,
  logUnaudited,
  type BookingReadSet,
  bookingSnapshotOf,
  busyMergeWrites,
  NO_PLACEMENT,
  type PlacementSet,
  placementKeysOf,
  readAppointment,
  readBookingAttempt,
  type ShopDayFrame,
  zoneOf,
} from './booking-read-set.pipeline';
import {
  customerIdsFor,
  customerIdsOf,
  runWithCustomerRetry,
} from '@creativo/domains/customers/pipelines';

/**
 * `bookAppointment` — the ONLY way an appointment comes into existence
 * (blueprint §4.1, flip 1 §3.2). The client's grid is an offer computed from
 * a projection that may be seconds stale; this is the authority: it
 * re-derives the price, the duration, the roster and the collision set from
 * server state INSIDE one transaction, and the client's numbers are never
 * consulted (`BookingDecisionSystem`).
 *
 * THREE round trips, each asked for whole: the pre-reads together, the
 * transaction's one batched read, the commit.
 *
 * - **Outside, before the transaction:** the tenant policy (never widens
 *   the conflict set) and the FIRST_BOOKING contact snapshot of every
 *   account on the cart (`loadAccountContacts`, F1-5) — independent reads,
 *   asked TOGETHER, the policy's failure answered first — and, on the
 *   shop's own placement only, the walk-ins: each guest the desk took a
 *   phone or an e-mail for, its record's deterministic id derived from the
 *   contact under the server's key (`CustomerRecordSystem.walkInGuests`
 *   over `walkInHash`, OR-26). A client's cart files no guest's contact:
 *   whatever it sends there keeps no record.
 * - **In the transaction, ONE `getAll`** (`readBookingAttempt`): every key
 *   is the command's own, so nothing waits for another read —
 *   `appointments/{attemptId}`; the booking read set (the shop, the
 *   services, the schedules, the barber records and the subjects' and the
 *   walk-ins' `customers/{id}`); and the busy days and exceptions of every
 *   key (read even when absent), a key being a seat's barber on the shop
 *   day as sent. The attempt's document is JUDGED first: an attempt that
 *   already committed (response lost, client retried) answers its original
 *   booking and writes nothing, before anything about the request is
 *   judged. The price of the one round trip: a replay, and a request the
 *   read half refuses, has read documents its answer never needed. A
 *   booking ARRIVES at its shop: a client's only at a shop `/book` lists,
 *   the shop's own placement at any.
 * - **The wall clock, once (Law 7.3):** the call carries the shop day and
 *   each seat's minute (`localDate` + `startMinutes`), parsed before the
 *   read — they name the busy keys; having read the shop,
 *   `ZonedTimeSystem.frameShopDay` places them on ITS zone
 *   ({@link frameWallClock}) — a start the zone never shows (a
 *   spring-forward gap) is refused `DST_GAP_INVALID_TIME`, never shifted.
 * - **One plan:** the appointment `Create` (a walk-in's seat `WALK_IN`,
 *   its record beside its label), the busy `Set`s merged onto the exact
 *   busy bodies this attempt read, a `customers` `Create` for every
 *   account's record found absent (F1-5) and for every walk-in's
 *   (`STAFF_WALK_IN`, OR-26). A commit that meets a customer record created
 *   meanwhile (ALREADY_EXISTS) re-runs the whole transaction ONCE — it
 *   re-reads and finds the record — and is never answered as success; the
 *   same phone twice is one record, and a retried attempt is answered
 *   before anything is planned — and, LAST, the act's rows
 *   (`attempt:<attemptId>` — the attempt id is required, WS-4.1),
 *   `Create`d in the SAME plan (WS-1): they land with the booking or not at
 *   all. A replay plans none — it never meets its own row.
 * - **A refusal logs what the decision read** (WS-4.2, RU-25):
 *   `booking.rejected` with the `errorCode` and
 *   `DecisionInputSystem.slotFacts` of the LAST snapshot — captured in the
 *   impure read callback, never inside the pure `decide` (Law 4) — never
 *   in the error (OR-12).
 */

/**
 * The commit as the edge decoded it — the call component `BookingCall` in
 * its raw twin (`BookingCall.SeatInput`: the server parses what it reads,
 * in the decision's order) & the fields the server derives (the verified
 * owner, the placement, the actor).
 */
export type BookAppointmentCommand = BookingCall.Series & {
  /**
   * The shop as SENT — parsed by the decision (an id that names no
   * document is refused as a shop that is not there), so a replayed attempt
   * is answered before anything about the request is judged.
   */
  readonly locationId: string;
  /** The ONE shop day every seat is on, as sent (`YYYY-MM-DD`). */
  readonly localDate: string;
  /** Each seat's start a minute of that day (`null`: not one). */
  readonly seats: readonly BookingCall.SeatInput[];
  /**
   * The client's idempotency key — the new appointment's id, REQUIRED
   * (WS-4.1: the edge refuses a call without one; the web always minted it).
   */
  readonly attemptId: AppointmentId;
  /** The act's operation id — the attempt id's own text, parsed once at the edge (RU-20). */
  readonly operationId: OperationId;
  /** The rebooking edge — an analytics link, no authority. */
  readonly waitlistRequestId: WaitlistRequestId | null;
  readonly offerExpiresAtUtcMs: UtcEpochMs | null;
  readonly bookedFromAppointmentId: AppointmentId | null;
  readonly contact: BookingContact.Input | null;
  /**
   * The VERIFIED owner — the token's uid for a client; for the shop's own
   * placement the named client, or `null` for a walk-in of guests.
   */
  readonly ownerUserId: UserId | null;
  /** The shop placing its own book: outside the window, confirmed on creation. */
  readonly staffPlacement: boolean;
  readonly actor: Actor | null;
};

export type BookAppointmentAnswer = {
  readonly appointmentId: AppointmentId;
  /** This attempt had already committed — its original answer, nothing written. */
  readonly replayed: boolean;
};

export type BookAppointmentPorts = TxPorts &
  WalkInKeyPorts &
  PolicyReadPorts &
  AccountContactPorts &
  TelemetryPorts;

type Snapshot =
  | {
      readonly bookingReadSnapshot: typeof BookingReadSnapshot.Replay;
      readonly existing: Appointment;
    }
  | {
      readonly bookingReadSnapshot: typeof BookingReadSnapshot.Refused;
      readonly error: BookingError | TimeError;
    }
  | {
      readonly bookingReadSnapshot: typeof BookingReadSnapshot.Loaded;
      readonly resources: readonly ResourceSnapshot[];
      readonly set: BookingReadSet;
      readonly placement: PlacementSet;
      readonly frame: ShopDayFrame;
    };

type Decided = {
  readonly appointment: Appointment;
  readonly replayed: boolean;
  /** The facts no row was planned for: no verified actor. */
  readonly unaudited: readonly AuditFact[];
  readonly writes: readonly WriteOp[];
};

/**
 * The request's wall clock on the shop's zone — the ingestion boundary (Law
 * 7.3, Phase 4a 4A-2 (a)), shared by the commit, the reschedule and the
 * staff edit: it PARSES the ONE shop day as sent and each start as its
 * minute of that day (`null` for a start that is no minute — the decision
 * refuses it; every start `null` when the day is no day), and hands them to
 * `ZonedTimeSystem.frameShopDay`, which places them on the zone and answers
 * the envelope's instant, the earliest placed start, computed ONCE. A start
 * the zone never shows (a spring-forward gap) is refused
 * `DST_GAP_INVALID_TIME`, never shifted; a fall-back repeat reads the
 * earlier offset. A day that is no day frames nothing (the decision refuses
 * it, as a start).
 */
export function frameWallClock(
  localDate: string,
  starts: readonly (number | null)[],
  zone: TimeZone,
): Result<ShopDayFrame, TimeError> {
  return placeWallClock(parseWallClock(localDate, starts), zone);
}

/**
 * A call's wall clock as PARSED, on no zone yet — the first half of
 * {@link frameWallClock}: the ONE shop day as sent and each start as its
 * minute of that day (`null` for a start that is no minute; every start
 * `null` when the day is no day). The request's own text and nothing read:
 * what a new booking names its busy keys by, before its one read.
 */
type WallClock = {
  readonly localDate: LocalDate | null;
  readonly startMinutes: readonly (MinuteOfDay | null)[];
};

function parseWallClock(
  localDate: string,
  starts: readonly (number | null)[],
): WallClock {
  const parsed = LocalDate.parse(localDate);
  const day = parsed.ok ? parsed.value : null;
  const minutes: (MinuteOfDay | null)[] = [];
  for (const start of starts) {
    const minute =
      start === null || day === null ? null : MinuteOfDay.of(start);
    minutes.push(minute !== null && minute.ok ? minute.value : null);
  }
  return { localDate: day, startMinutes: minutes };
}

/**
 * The second half of {@link frameWallClock}: a parsed wall clock placed on
 * the shop's zone — the same day and minutes, and the envelope's instant
 * (`ZonedTimeSystem.frameShopDay`), or the zone's refusal of a start it
 * never shows.
 */
function placeWallClock(
  wall: WallClock,
  zone: TimeZone,
): Result<ShopDayFrame, TimeError> {
  const startUtcMs = ZonedTimeSystem.frameShopDay(
    wall.localDate,
    wall.startMinutes,
    zone,
  );
  if (!startUtcMs.ok) return startUtcMs;
  return Result.ok({
    localDate: wall.localDate,
    startMinutes: wall.startMinutes,
    startUtcMs: startUtcMs.value,
  });
}

/**
 * The refused seat's place when the refusal names one — a slot somebody
 * holds (`BOOKING_SLOT_UNAVAILABLE`) or a staff edit's overlap
 * (`BOOKING_STAFF_EDIT_OVERLAPS`) — the error itself, by structural typing
 * (Law 3: no mapping); `null` for every other refusal. Shared by the
 * commit, the reschedule and the staff edit, whose refused commits log
 * `DecisionInputSystem.slotFacts` (WS-4.2).
 */
export function slotRefusalOf(
  error:
    BookAppointmentError | RescheduleAppointmentError | EditAppointmentError,
): SlotRefusal | null {
  return error.errorCode === BookingErrorCode.SlotUnavailable ||
    error.errorCode === StaffEditErrorCode.Overlaps
    ? error
    : null;
}

/**
 * The busy days a booking's DECISION was handed — none for a replay or a
 * refused read: the one read fetched them, the decision never saw them.
 */
function busyRead(snapshot: Snapshot | null): readonly BarberBusyDay[] {
  return snapshot !== null &&
    snapshot.bookingReadSnapshot === BookingReadSnapshot.Loaded
    ? snapshot.placement.busy
    : [];
}

/**
 * The ids a request names that could be documents — the ones their brand's
 * `parse` takes (a reserved name refused with the rest, OR-44) are read; the
 * rest are refused by the decision.
 */
function parsedIds<T>(
  raws: readonly string[],
  parse: (raw: string) => Result<T, unknown>,
): readonly T[] {
  const out: T[] = [];
  for (const raw of raws) {
    const parsed = parse(raw);
    if (parsed.ok) out.push(parsed.value);
  }
  return out;
}

/** The operation is selected by the endpoint, never by the client payload. */
type QueuePlacement = {
  readonly input: WalkInCall.Place;
  readonly digest: string;
  readonly callerUserId: UserId;
};
const evaluateBooking =
  (
    ports: BookAppointmentPorts,
    preview: boolean,
    queued: QueuePlacement | null = null,
  ) =>
  async (
    cmd: BookAppointmentCommand,
  ): Promise<Result<BookAppointmentAnswer, BookAppointmentError>> => {
    // Somebody has to own a client's booking (anonymous until confirm).
    if (cmd.ownerUserId === null && !cmd.staffPlacement) {
      return Result.err(BookingError.unauthenticated());
    }
    const accounts = BookingDecisionSystem.accountSubjects(
      cmd.seats,
      cmd.ownerUserId,
    );
    // THE PRE-READS, TOGETHER: neither needs the other's answer, so the
    // request waits for the slower of the two, never for their sum. The
    // policy's failure is still the first answered.
    const [policy, contacts] = await Promise.all([
      ports.loadPolicy(),
      ports.loadAccountContacts(accounts),
    ]);
    if (!policy.ok) return policy;
    if (!contacts.ok) return contacts;
    const customerIds = customerIdsFor(accounts, ports.hash);
    // THE WALK-INS — the shop's own placement only: a client's cart keeps
    // no record for anybody it names (OR-25, OR-26).
    const walkIns = cmd.staffPlacement
      ? CustomerRecordSystem.walkInGuests(cmd.seats, ports.walkInHash)
      : [];
    // Read before the transaction: a contention re-run of `decide` derives
    // the same plan, row ids included.
    const nowUtcMs = ports.nowUtcMs();

    // The decision's input, kept by the IMPURE read (Law 4): the snapshot
    // the last attempt read is exactly what a refusing `decide` saw.
    let lastRead: Snapshot | null = null;
    const committed = await runWithCustomerRetry(() =>
      ports.commit(
        (tx) => {
          lastRead = null;
          return readBooking(tx, cmd, [
            ...customerIdsOf(customerIds),
            ...walkIns.map((walkIn) => walkIn.customerId),
          ]).then(async (snapshot) => {
            lastRead = snapshot;
            const [offer, history] =
              cmd.waitlistRequestId &&
              snapshot.bookingReadSnapshot === BookingReadSnapshot.Loaded
                ? await Promise.all([
                    tx.get<WaitlistRequest>([
                      Collections.WaitlistRequests,
                      cmd.waitlistRequestId,
                    ]),
                    tx.get<WaitlistOutcome>(
                      WaitlistOutcomeSystem.path(cmd.waitlistRequestId),
                    ),
                  ])
                : [null, null];
            return {
              ...snapshot,
              queue: queued
                ? await Promise.all([
                    tx.get<User>([Collections.Users, queued.callerUserId]),
                    tx.get<WalkInQueue>([
                      Collections.WalkInQueues,
                      queued.input.locationId,
                    ]),
                  ])
                : null,
              anchor:
                cmd.repeatSeriesId &&
                cmd.repeatSeriesId !== cmd.attemptId &&
                snapshot.bookingReadSnapshot === BookingReadSnapshot.Loaded
                  ? await readAppointment(tx, cmd.repeatSeriesId)
                  : null,
              offer,
              history,
              at: cmd.waitlistRequestId || queued ? ports.nowUtcMs() : nowUtcMs,
            };
          });
        },
        (snapshot) => {
          let queueWrites: readonly WriteOp[] = [];
          if (queued) {
            const { input, digest } = queued;
            const invalid = Result.err(BookingError.invalidInput('queue'));
            if (
              !cmd.staffPlacement ||
              !snapshot.queue ||
              !WalkInQueueSystem.authorized(snapshot.queue[0], snapshot.at) ||
              (input.queueAction === WalkInCall.action.Check) !== preview
            )
              return invalid;
            const zone =
              snapshot.bookingReadSnapshot === BookingReadSnapshot.Loaded &&
              snapshot.set.location
                ? zoneOf(snapshot.set.location)
                : null;
            const today = zone
              ? ZonedTimeSystem.shopNow(snapshot.at, zone).localDate
              : input.localDate;
            const plan = WalkInQueueSystem.decide(
              snapshot.queue[1],
              today,
              input,
              digest,
              snapshot.at,
            );
            if (!plan.ok) return plan;
            queueWrites = plan.value.writes;
            // A reused appointment id only succeeds if this exact queue intent
            // has already committed. A fresh request never consumes a ticket
            // on the strength of someone else's booking.
            const replay =
              snapshot.bookingReadSnapshot === BookingReadSnapshot.Replay;
            if (preview ? replay : replay !== (queueWrites.length === 0))
              return invalid;
          }
          const decision = decideBooking(
            snapshot,
            snapshot.anchor,
            snapshot.offer,
            snapshot.history,
            cmd,
            policy.value,
            customerIds,
            walkIns,
            contacts.value,
            snapshot.at,
            ports.nextId,
            ports.hash,
            queued !== null,
          );
          // Check every production invariant in the same transaction. A
          // preview reserves nothing, creates no walk-in and emits no audit.
          if (!decision.ok) return decision;
          if (!preview)
            return queueWrites.length
              ? Result.ok({
                  ...decision.value,
                  writes: [...decision.value.writes, ...queueWrites],
                })
              : decision;
          return Result.ok({ ...decision.value, writes: [] });
        },
      ),
    );
    if (!committed.ok) {
      ports.log('warn', LogEvent.BookingRejected, {
        errorCode: committed.error.errorCode,
        ...DecisionInputSystem.slotFacts(
          busyRead(lastRead),
          slotRefusalOf(committed.error),
          null,
          // A new booking hands no chair back (`decide`'s `release` is `[]`).
          [],
        ),
      });
      return committed;
    }
    const { appointment, replayed, unaudited } = committed.value;
    if (!preview) logUnaudited(ports, unaudited);
    return Result.ok({ appointmentId: appointment.id, replayed });
  };

/** Only the staff queue pipeline can supply the ticket guard. A client
 * cannot add queue metadata to a regular booking request. */
export const placeWalkInTicket = (
  ports: BookAppointmentPorts,
  queue: QueuePlacement,
) =>
  evaluateBooking(
    ports,
    queue.input.queueAction === WalkInCall.action.Check,
    queue,
  );

export const bookAppointment = (ports: BookAppointmentPorts) =>
  evaluateBooking(ports, false);

export const previewStaffBooking =
  (ports: BookAppointmentPorts) =>
  async (
    cmd: BookAppointmentCommand,
  ): Promise<
    Result<
      BookingCall.Preview,
      | BookAppointmentError
      | BookingError.BareCall<typeof BookingErrorCode.CommitForbidden>
    >
  > => {
    if (!cmd.staffPlacement) {
      return Result.err(BookingError.bare(BookingErrorCode.CommitForbidden));
    }
    const checked = await evaluateBooking(ports, true)(cmd);
    return Result.map(checked, ({ replayed }) => ({ available: !replayed }));
  };

/**
 * The transaction's read half — see {@link bookAppointment}: ONE round
 * trip, then the judgements in the order they always had — the replay, the
 * shop, the wall clock.
 */
async function readBooking(
  tx: ReadTx,
  cmd: BookAppointmentCommand,
  customerIds: readonly CustomerId[],
): Promise<Snapshot> {
  // A shop id `LocationId.parse` refuses — blank, a `/`, a reserved name
  // (OR-44) — is an invalid request, refused UNREAD (DEP-F31): no document
  // could ever bear it, so it is no "shop not found" and nothing of the
  // request is asked for. The attempt alone is read: a retried attempt is
  // answered before anything about the request is judged.
  const locationId = LocationId.parse(cmd.locationId);
  if (!locationId.ok) {
    const committed = await readAppointment(tx, cmd.attemptId);
    return committed !== null
      ? { bookingReadSnapshot: BookingReadSnapshot.Replay, existing: committed }
      : {
          bookingReadSnapshot: BookingReadSnapshot.Refused,
          error: BookingError.invalidInput(BookingErrorField.LocationId),
        };
  }
  // EVERY KEY IS THE COMMAND'S OWN, so the attempt, the booking set and the
  // placement are ONE read. A busy key is a seat's barber on the shop day
  // as sent: the parse names it; the zone, read below, only places it.
  const starts = cmd.seats.map((seat) => seat.startMinutes);
  const wall = parseWallClock(cmd.localDate, starts);
  const { existing, set, placement } = await readBookingAttempt(
    tx,
    cmd.attemptId,
    {
      locationId: locationId.value,
      closureDate: wall.localDate,
      serviceIds: parsedIds(
        cmd.seats.map((seat) => seat.serviceId),
        ServiceId.parse,
      ),
      barberIds: parsedIds(
        cmd.seats.map((seat) => seat.barberId),
        BarberId.parse,
      ),
      customerIds,
    },
    placementKeysOf(
      cmd.seats.map((seat, index) => ({
        barberId: seat.barberId,
        startMinutes: wall.startMinutes.at(index) ?? null,
      })),
      wall.localDate,
    ),
  );
  if (existing !== null) {
    return { bookingReadSnapshot: BookingReadSnapshot.Replay, existing };
  }
  if (set.location === null) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Refused,
      error: BookingError.shopUnavailable(
        cmd.locationId,
        ShopUnavailableReason.NotFound,
      ),
    };
  }
  const zone = zoneOf(set.location);
  if (zone === null) {
    // A stored zone the runtime does not know frames nothing — no day, no
    // start — so the decision is handed no placement either, whatever the
    // one read fetched (it refuses the start).
    return {
      bookingReadSnapshot: BookingReadSnapshot.Loaded,
      set,
      resources: [],
      placement: NO_PLACEMENT,
      frame: {
        localDate: null,
        startMinutes: starts.map(() => null),
        startUtcMs: null,
      },
    };
  }
  const framed = placeWallClock(wall, zone);
  if (!framed.ok) {
    return {
      bookingReadSnapshot: BookingReadSnapshot.Refused,
      error: framed.error,
    };
  }
  return {
    bookingReadSnapshot: BookingReadSnapshot.Loaded,
    set,
    placement,
    resources: await readResourceDays(tx, set.location, framed.value.localDate),
    frame: framed.value,
  };
}

/** The pure half — the decision and its one write plan. */
function decideBooking(
  snapshot: Snapshot,
  anchor: Appointment | null,
  offer: WaitlistRequest | null,
  history: WaitlistOutcome | null,
  cmd: BookAppointmentCommand,
  policy: BookingPolicy,
  customerIds: ReadonlyMap<UserId, CustomerId>,
  walkIns: readonly WalkInGuest[],
  contacts: ReadonlyMap<UserId, AccountContact>,
  nowUtcMs: UtcEpochMs,
  nextId: () => string,
  hash: (input: string) => string,
  queued: boolean,
): Result<Decided, BookingError | TimeError> {
  if (snapshot.bookingReadSnapshot === BookingReadSnapshot.Replay) {
    // A replay plans NO row: its rows landed with the first commit.
    return Result.ok({
      appointment: snapshot.existing,
      replayed: true,
      unaudited: [],
      writes: [],
    });
  }
  if (snapshot.bookingReadSnapshot === BookingReadSnapshot.Refused) {
    return Result.err(snapshot.error);
  }
  const { set, frame } = snapshot;
  if (
    cmd.waitlistRequestId &&
    (cmd.staffPlacement ||
      !WaitlistOfferSystem.claimable(
        offer,
        cmd.ownerUserId,
        cmd.offerExpiresAtUtcMs,
        nowUtcMs,
        snapshot.placement.busy,
      ))
  ) {
    const seat = cmd.seats[0];
    const barber = BarberId.parse(seat?.barberId ?? '');
    const start = frame.startMinutes[0];
    return Result.err(
      barber.ok && start !== undefined && start !== null && frame.localDate
        ? BookingError.slotUnavailable(barber.value, frame.localDate, start, 0)
        : BookingError.invalidInput('waitlistRequestId'),
    );
  }
  const placement = offer
    ? {
        ...snapshot.placement,
        busy: snapshot.placement.busy.map((day) =>
          WaitlistOfferSystem.release(day, offer),
        ),
      }
    : snapshot.placement;
  const location = set.location;
  if (location === null) {
    return Result.err(
      BookingError.shopUnavailable(
        cmd.locationId,
        ShopUnavailableReason.NotFound,
      ),
    );
  }
  // The desk can record ordinary staff visits at a hidden shop. A walk-in
  // queue must still have a listed location when the chair is claimed.
  if (
    (!cmd.staffPlacement || queued) &&
    !PartyAdmissionSystem.shopListed(location)
  ) {
    return Result.err(
      BookingError.shopUnavailable(
        cmd.locationId,
        ShopUnavailableReason.Unlisted,
      ),
    );
  }
  // THE ERASURE GUARD (P3-RU-20): no record under erasure is seated or
  // re-created — an account's record and a walk-in's alike, each read in the
  // one getAll this transaction already ran (`set.customers`).
  const erased = ClientErasureSystem.underErasureAmong(
    [...customerIds.values(), ...walkIns.map((walkIn) => walkIn.customerId)],
    set.customers,
  );
  if (erased.length > 0) return Result.err(BookingError.clientErased());
  const zone = zoneOf(location) ?? TimeZone.UTC;
  const input: DecideBookingInput = {
    locationId: cmd.locationId,
    localDate: frame.localDate ?? '',
    seats: cmd.seats.map((seat, index) => ({
      ...seat,
      startMinutes: frame.startMinutes.at(index) ?? null,
    })),
    attemptId: cmd.attemptId,
    bookedFromAppointmentId: cmd.bookedFromAppointmentId,
    contact: cmd.contact,
    placement: cmd.staffPlacement ? Placement.Staff : Placement.Self,
  };
  const decided = BookingDecisionSystem.decide(
    input,
    bookingSnapshotOf(set, placement),
    policy,
    // The shop placing its own book, or a client booking online.
    queued
      ? PlacementPolicy.queuePlacement()
      : cmd.staffPlacement
        ? PlacementPolicy.staffPlacement()
        : PlacementPolicy.clientDefault(),
    [],
    {
      now: ZonedTimeSystem.shopNow(nowUtcMs, zone),
      startUtcMs: frame.startUtcMs ?? nowUtcMs,
      nextId,
      ownerUserId: cmd.ownerUserId,
      customerIds,
      termsOverrides: [],
      standing: [],
      stood: [],
      parsePhone: PhoneSystem.parseContactPhone,
      walkIns,
    },
  );
  if (!decided.ok) return decided;
  // The decision drafts the visit; the CALL that writes it is stamped here
  // (WS-4.3) — a fact of the call, not of the decision.
  const appointment: Appointment = {
    ...decided.value.appointment,
    arrivedAtUtcMs: queued
      ? nowUtcMs
      : decided.value.appointment.arrivedAtUtcMs,
    repeatSeriesId: cmd.repeatSeriesId,
    repeatSlots: cmd.repeatSlots,
    repeatEveryWeeks: cmd.repeatEveryWeeks,
    writeOperationId: cmd.operationId,
  };
  if (!RepeatVisitSystem.validMember(appointment, anchor))
    return Result.err(BookingError.invalidInput('repeatSeriesId'));
  if (offer && !WaitlistOfferSystem.fits(offer, appointment))
    return Result.err(BookingError.invalidInput('waitlistRequestId'));
  const resources = SharedResourceSystem.plan(
    snapshot.resources,
    appointment,
    offer?.id ?? null,
  );
  if (!resources.ok) return resources;
  const { id, ...body } = appointment;
  const audit = AuditSystem.commitWrites(
    [
      {
        resourceId: AuditResourceId.forAppointment(id),
        subjects: AuditSystem.subjectsOf(appointment),
        changeKey: AuditSystem.changeKey.attempt(cmd.attemptId),
        operationId: cmd.operationId,
        context: AuditContext.placement(
          cmd.staffPlacement
            ? AuditAction.BookingStaffCreated
            : AuditAction.BookingCommitted,
          appointment.locationId,
        ),
      },
    ],
    cmd.actor,
    nowUtcMs,
    hash,
  );
  return Result.ok({
    appointment,
    replayed: false,
    unaudited: audit.unaudited,
    writes: [
      WriteOp.create(appointmentPath(id), body),
      ...resources.value,
      ...(offer
        ? [
            WaitlistOfferSystem.close(offer, WaitlistStatus.Booked, nowUtcMs),
            ...WaitlistOutcomeSystem.close(history, offer, nowUtcMs, id),
          ]
        : []),
      ...busyMergeWrites(placement, decided.value.busyWrites, zone),
      ...CustomerRecordSystem.createsFor(
        customerIds,
        set.customers,
        contacts,
        CustomerOrigin.FirstBooking,
        nowUtcMs,
        cmd.operationId,
      ),
      ...CustomerRecordSystem.walkInCreates(
        walkIns,
        set.customers,
        nowUtcMs,
        cmd.operationId,
      ),
      ...audit.writes,
    ],
  });
}
