import { type Signal, signal } from '@angular/core';
import {
  type BookingCall,
  type VisitEditWrite,
  VisitEditWriteOutcome,
} from '@creativo/domains/booking/components';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  type SaveVisitEditCommand,
  saveVisitEdit,
} from '@creativo/domains/booking/pipelines';
import { Callables, type IdPorts } from '@creativo/domains/contracts/ports';
import type { GatewayPorts } from '@creativo/domains/scheduling/ports';
import {
  type AppointmentId,
  ClientOperationId,
  OperationId,
} from '@creativo/domains/foundation/primitives';
import {
  type LandedRevision,
  StaffIntentSystem,
  type UnsettledName,
} from '@creativo/domains/booking/systems';
import { invalidCommand } from './staff-day-geometry';

export interface StaffDayPenDeps {
  readonly gateway: GatewayPorts;
  readonly ids: IdPorts;
  readonly invalidateSearchWindow: () => void;
  readonly sendStaffEdit: (
    intent: BookingCall.StaffEditIntent,
  ) => Promise<boolean>;
  readonly saveTeamNote: (
    appointmentId: AppointmentId,
    text: string | null,
  ) => Promise<boolean>;
  readonly sendSeatTip: (intent: BookingCall.TipIntent) => Promise<boolean>;
}

export interface StaffDayPen {
  readonly pending: Signal<ReadonlySet<AppointmentId>>;
  readonly creating: Signal<boolean>;
  readonly createError: Signal<PipelineError | null>;
  readonly isPending: (appointmentId: AppointmentId) => boolean;
  readonly errorFor: (appointmentId: AppointmentId) => PipelineError | null;
  readonly refuse: (appointmentId: AppointmentId, error: PipelineError) => void;
  readonly createBooking: (
    request: Omit<BookingCall, 'attemptId'>,
    draft: object,
  ) => Promise<boolean>;
  readonly markArrived: (appointmentId: AppointmentId) => Promise<boolean>;
  readonly clearArrival: (appointmentId: AppointmentId) => Promise<boolean>;
  readonly staffEdit: (intent: BookingCall.StaffEditIntent) => Promise<boolean>;
  readonly recordTip: (intent: BookingCall.TipIntent) => Promise<boolean>;
  readonly saveVisit: (
    command: SaveVisitEditCommand,
  ) => Promise<VisitEditWrite>;
  readonly transition: (
    intent: BookingCall.TransitionIntent,
  ) => Promise<boolean>;
}

/**
 * Appointment booking creation, arrival stamps, transitions, tips, and
 * versioned staff-edit queue/idempotency pen for `StaffDayStore`.
 */
export function createStaffDayPen(deps: StaffDayPenDeps): StaffDayPen {
  /**
   * The appointments whose transition round-trips are in flight — a SET.
   *
   * It was one id, and the template disabled every button in the shop while
   * it was held. On a Saturday that means a receptionist marking one arrival
   * freezes four other chairs for the length of a callable round trip, and a
   * barber whose tap does nothing taps again. Concurrency is the operating
   * mode of a shop with four phones over one book; the only write that must
   * not overlap is a second one on the SAME appointment.
   */
  const _pending = signal<ReadonlySet<AppointmentId>>(new Set());

  const isPending = (appointmentId: AppointmentId): boolean =>
    _pending().has(appointmentId);

  /**
   * The last refusal, KEYED BY APPOINTMENT — it renders in the row that
   * earned it, never as a page banner three screens away from the tap.
   */
  const _errors = signal<ReadonlyMap<AppointmentId, PipelineError>>(new Map());

  const errorFor = (appointmentId: AppointmentId): PipelineError | null =>
    _errors().get(appointmentId) ?? null;

  /**
   * A refusal decided on THIS side of the wire — an intent the call cannot
   * carry (`invalidCommand`) — filed on its row like the server's own, so
   * the row and the toast say it the same way.
   */
  const refuse = (appointmentId: AppointmentId, error: PipelineError): void => {
    _errors.update((map) => new Map(map).set(appointmentId, error));
  };

  /**
   * A fresh name for ONE act on the visit (WS-4.1) — an arrival, its
   * undo, a transition, a tip: each call is a new act, so a second tap
   * mints a new name (no unsettled-name memory for these verbs, unlike
   * `staffEdit`'s). A minted name the wire cannot carry is refused here as
   * the server refuses a malformed call — on the row, before anything goes
   * out (`createBooking`'s discipline) — and answers `null`.
   */
  const mintFor = (appointmentId: AppointmentId): ClientOperationId | null => {
    const minted = ClientOperationId.parse(deps.ids.nextId());
    if (minted.ok) return minted.value;
    _errors.update((map) =>
      new Map(map).set(
        appointmentId,
        PipelineError.bare(PipelineErrorCode.InvalidRequest),
      ),
    );
    return null;
  };

  /* ── Creating a booking from the desk ─────────────────────────── */

  // A dropped reply leaves Save available. Keep the same attempt for
  // an unchanged request in this sheet, even if the user retries manually.
  // Never reuse it in a different sheet or persist contact data on disk.
  const retries = new WeakMap<object, { key: string; id: ClientOperationId }>();
  const _creating = signal(false);
  const _createError = signal<PipelineError | null>(null);

  /**
   * The shop placing its own book — `commitBooking` with `onBehalfOfUserId`
   * set (a client's id, or `null` for a walk-in). The lane's live listener
   * draws the new visit; nothing is written locally. `attemptId` is the
   * store's own (`ID_PORTS`): the caller hands the call without one.
   */
  const createBooking = async (
    request: Omit<BookingCall, 'attemptId'>,
    draft: object,
  ): Promise<boolean> => {
    if (_creating()) return false;
    const key = JSON.stringify(request);
    let intent = retries.get(draft);
    if (!intent || intent.key !== key) {
      const minted = ClientOperationId.parse(deps.ids.nextId());
      if (!minted.ok) {
        _createError.set(PipelineError.bare(PipelineErrorCode.InvalidRequest));
        return false;
      }
      intent = { key, id: minted.value };
      retries.set(draft, intent);
    }
    _creating.set(true);
    _createError.set(null);
    try {
      const result = await deps.gateway.callableClient(Callables.CommitBooking)(
        { ...request, attemptId: intent.id },
      );
      if (!result.ok) {
        _createError.set(result.error);
        return false;
      }
      retries.delete(draft);
      deps.invalidateSearchWindow();
      return true;
    } finally {
      _creating.set(false);
    }
  };

  /**
   * Stamp the arrival. Same in-flight and error handling as a transition,
   * because from the row's point of view it is the same kind of act — a
   * server write it must not pretend succeeded.
   */
  const markArrived = async (
    appointmentId: AppointmentId,
  ): Promise<boolean> => {
    const id = appointmentId;
    if (_pending().has(id)) return false;
    const operationId = mintFor(id);
    if (operationId === null) return false;

    _pending.update((set) => new Set(set).add(id));
    _errors.update((map) => {
      const next = new Map(map);
      next.delete(id);
      return next;
    });

    try {
      const result = await deps.gateway.callableClient(Callables.MarkArrived)({
        appointmentId: id,
        operationId,
      });
      if (!result.ok) {
        _errors.update((map) => new Map(map).set(id, result.error));
        return false;
      }
      return true;
    } finally {
      _pending.update((set) => {
        const next = new Set(set);
        next.delete(id);
        return next;
      });
    }
  };

  /** The stamp taken back — the undo behind `markArrived`, same discipline. */
  const clearArrival = async (
    appointmentId: AppointmentId,
  ): Promise<boolean> => {
    const id = appointmentId;
    if (_pending().has(id)) return false;
    const operationId = mintFor(id);
    if (operationId === null) return false;

    _pending.update((set) => new Set(set).add(id));
    _errors.update((map) => {
      const next = new Map(map);
      next.delete(id);
      return next;
    });

    try {
      const result = await deps.gateway.callableClient(Callables.ClearArrival)({
        appointmentId: id,
        operationId,
      });
      if (!result.ok) {
        _errors.update((map) => new Map(map).set(id, result.error));
        return false;
      }
      return true;
    } finally {
      _pending.update((set) => {
        const next = new Set(set);
        next.delete(id);
        return next;
      });
    }
  };

  /**
   * The newest edit per appointment that arrived while one was in flight.
   *
   * At most ONE per id: a drag produces a stream of positions and only the
   * last is meaningful, so a newer request overwrites the queued one rather
   * than joining a line of stale ones behind it.
   */
  const queuedEdits = new Map<AppointmentId, BookingCall.StaffEditIntent>();

  /**
   * THIS DEVICE'S OWN LANDED INTENTS, per visit: the revision each was made
   * on → the revision it stamped. At most `LANDED_PER_VISIT`, oldest
   * dropped.
   */
  const landed = new Map<AppointmentId, readonly LandedRevision[]>();

  /**
   * The claim an intent goes out with: the revision it was made on, carried
   * forward across every intent of THIS device that landed on it since.
   *
   * A sheet's draft is drawn once, at open; the save it sends lands at the
   * next revision, and the undo of that save — or a second save, or a drop
   * queued behind the first — was made on the same screen. Claiming the
   * drawn revision would have the server refuse them as stale against the
   * device's own write. Only a revision somebody ELSE stamped is left
   * unexplained, and that is exactly the save that must not be
   * overwritten. `null` claims nothing and stays so.
   */
  const claimFor = (
    appointmentId: AppointmentId,
    drawn: number | null,
  ): number | null =>
    StaffIntentSystem.claimFor(landed.get(appointmentId) ?? [], drawn);

  /** An intent of this device landed: `from` → `to`, kept for `claimFor`. */
  const recordLanded = (
    appointmentId: AppointmentId,
    from: number | null,
    to: number,
  ): void => {
    // A claim of nothing, or a stamp that does not climb, is not recorded
    // (`StaffIntentSystem.recordLanded` hands the chain back unchanged).
    const chain = landed.get(appointmentId) ?? [];
    const next = StaffIntentSystem.recordLanded(chain, from, to);
    if (next !== chain) landed.set(appointmentId, next);
  };

  /**
   * THE INTENTS THAT DID NOT LAND, per appointment — each keyed by the
   * intent itself (`StaffIntentSystem.intentBasis`), with the name it went
   * out under.
   */
  const unsettledOperations = new Map<
    AppointmentId,
    readonly UnsettledName[]
  >();

  /**
   * The name this send goes out under — see `unsettledOperations` — or
   * `null` for a freshly minted one the wire cannot carry.
   */
  const operationIdFor = (
    request: BookingCall.StaffEditIntent,
    intent: string,
  ): ClientOperationId | null => {
    const kept = StaffIntentSystem.operationIdFor(
      unsettledOperations.get(request.appointmentId) ?? [],
      intent,
    );
    const name = ClientOperationId.parse(kept ?? deps.ids.nextId());
    return name.ok ? name.value : null;
  };

  /** A send that failed: its name kept under its intent, newest last. */
  const rememberUnsettled = (
    appointmentId: AppointmentId,
    intent: string,
    operationId: ClientOperationId,
  ): void => {
    unsettledOperations.set(
      appointmentId,
      StaffIntentSystem.rememberUnsettled(
        unsettledOperations.get(appointmentId) ?? [],
        intent,
        OperationId.of(operationId),
      ),
    );
  };

  /** A send that landed: THAT intent is settled; every other keeps its name. */
  const settle = (appointmentId: AppointmentId, intent: string): void => {
    const intents = unsettledOperations.get(appointmentId);
    if (intents === undefined) return;
    const left = StaffIntentSystem.settle(intents, intent);
    if (left.length === 0) unsettledOperations.delete(appointmentId);
    else unsettledOperations.set(appointmentId, left);
  };

  /**
   * Move, resize, re-price, re-time or re-chair the visit.
   *
   * Same shape as `transition` and `markArrived`, and same discipline: NO
   * optimistic mutation. The live listener is what redraws the lane, so the
   * block moves when the server says it moved and never before — which is the
   * only version of this that cannot show a barber a booking at a time it is
   * not at. The refusals matter more here than anywhere else on this surface:
   * `PIPELINE_SLOT_UNAVAILABLE` naming `BOOKING_STAFF_EDIT_OVERLAPS` is an
   * OFFER (re-send with `acknowledgedOverlap`), and it is the row's error
   * signal that carries it, so the offer renders in the visit that earned it
   * rather than as a banner three screens away.
   *
   * ### Every send goes out NAMED (2026-09-25)
   * Each intent — a save, an undo, a queued drop — carries an `operationId`
   * minted here, the one funnel every staff edit passes through, and the
   * SAME intent sent again after a failure carries the same one — whatever
   * landed in between (see `unsettledOperations`).
   *
   * ### Every send states the revision it was made on (round 5)
   * `expectedVersion` is required by the call (`BookingCall.StaffEditIntent`).
   */
  const staffEdit = async (
    intent: BookingCall.StaffEditIntent,
  ): Promise<boolean> => {
    const id = intent.appointmentId;

    /*
     * ⚠ A SECOND EDIT SUPERSEDES THE FIRST — IT IS NOT DISCARDED.
     * (fixed 2026-09-04)
     */
    if (_pending().has(id)) {
      queuedEdits.set(id, intent);
      return true;
    }

    _pending.update((set) => new Set(set).add(id));
    _errors.update((map) => {
      const next = new Map(map);
      next.delete(id);
      return next;
    });

    const request: BookingCall.StaffEditIntent = {
      ...intent,
      expectedVersion: claimFor(id, intent.expectedVersion),
    };
    // Keyed by the request AS SENT (the claim rebased — `claimFor`), so a
    // re-send is recognised by what the wire carried.
    const key = StaffIntentSystem.intentBasis(request);
    const operationId = operationIdFor(request, key);
    try {
      if (operationId === null) {
        // A minted name the wire cannot carry is refused as the server
        // refuses one — before anything goes out, so nothing can land.
        _errors.update((map) =>
          new Map(map).set(id, invalidCommand('operationId')),
        );
        return false;
      }
      const result = await deps.gateway.callableClient(
        Callables.StaffEditAppointment,
      )({ ...request, operationId });
      if (!result.ok) {
        // Refused, or LOST — the two look the same from here, so the same
        // intent sent again goes under the same name.
        rememberUnsettled(id, key, operationId);
        _errors.update((map) => new Map(map).set(id, result.error));
        return false;
      }
      settle(id, key);
      recordLanded(id, request.expectedVersion, result.value.revision);
      deps.invalidateSearchWindow();
      return true;
    } finally {
      _pending.update((set) => {
        const next = new Set(set);
        next.delete(id);
        return next;
      });
      // Whatever arrived while this was in flight, sent now — including
      // after a FAILURE, because the queued position is still what the user
      // last asked for and re-sending it is their best chance of it landing.
      const next = queuedEdits.get(id);
      if (next !== undefined) {
        queuedEdits.delete(id);
        void staffEdit(next);
      }
    }
  };

  /**
   * Record — or clear — what one seat was tipped.
   *
   * No pending guard and no coalescing: a tip is entered once, by hand, on a
   * visit that is already over. Each call is its own act under a fresh name
   * (`mintFor`).
   */
  const recordTip = async (intent: BookingCall.TipIntent): Promise<boolean> => {
    const id = intent.appointmentId;
    const operationId = mintFor(id);
    if (operationId === null) return false;
    _errors.update((map) => {
      const next = new Map(map);
      next.delete(id);
      return next;
    });
    const result = await deps.gateway.callableClient(Callables.RecordSeatTip)({
      ...intent,
      operationId,
    });
    if (!result.ok) {
      _errors.update((map) => new Map(map).set(id, result.error));
      return false;
    }
    return true;
  };

  /**
   * ONE WRITE OF THE VISIT SHEET — «Запази», and the receipt's «Отмени»
   * (OR-4): `saveVisitEdit` (`@creativo/domains/<owner>/pipelines`) over this store's own
   * writers — the batch through `staffEdit`, so the queue, the revision
   * claim and the intent's name stay here, then the team note
   * (`saveTeamNote`) and the tip (`recordTip`), each only once the batch
   * landed. Every writer keeps its refusal on the visit's row; a refusal
   * the plan earned before anything went out (a placement the call cannot
   * carry) is filed there too, so the sheet says either the same way. The
   * outcome goes back as it is, for the sheet's saved mark, its toast and
   * its undo.
   */
  const saveVisit = async (
    command: SaveVisitEditCommand,
  ): Promise<VisitEditWrite> => {
    const write = await saveVisitEdit({
      sendStaffEdit: (intent) => deps.sendStaffEdit(intent),
      saveTeamNoteText: (appointmentId, text) =>
        deps.saveTeamNote(appointmentId, text),
      sendSeatTip: (request) => deps.sendSeatTip(request),
    })(command);
    if (
      write.visitEditWriteOutcome === VisitEditWriteOutcome.BatchRefused &&
      write.batchRefusal !== null
    ) {
      refuse(command.appointmentId, write.batchRefusal);
    }
    return write;
  };

  /** `true` on success — the caller closes whatever asked for the reason. */
  const transition = async (
    intent: BookingCall.TransitionIntent,
  ): Promise<boolean> => {
    const id = intent.appointmentId;
    if (_pending().has(id)) return false;
    const operationId = mintFor(id);
    if (operationId === null) return false;

    _pending.update((set) => new Set(set).add(id));
    _errors.update((map) => {
      const next = new Map(map);
      next.delete(id);
      return next;
    });

    try {
      const result = await deps.gateway.callableClient(
        Callables.TransitionAppointment,
      )({ ...intent, operationId });
      if (!result.ok) {
        _errors.update((map) => new Map(map).set(id, result.error));
        return false;
      }
      deps.invalidateSearchWindow();
      return true;
    } finally {
      _pending.update((set) => {
        const next = new Set(set);
        next.delete(id);
        return next;
      });
    }
  };

  return {
    pending: _pending.asReadonly(),
    creating: _creating.asReadonly(),
    createError: _createError.asReadonly(),
    isPending,
    errorFor,
    refuse,
    createBooking,
    markArrived,
    clearArrival,
    staffEdit,
    recordTip,
    saveVisit,
    transition,
  };
}
