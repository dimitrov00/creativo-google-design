import type { Actor } from '@creativo/domains/identity/components';
import { AuditContext } from '@creativo/domains/governance/components';
import type { BookingCall } from '@creativo/domains/booking/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  Result,
  type AppointmentId,
  AuditResourceId,
  type OperationId,
  type PriceCents,
  type SeatId,
} from '@creativo/domains/foundation/primitives';
import {
  BookingError,
  BookingErrorCode,
  type RecordSeatTipError,
} from '@creativo/domains/booking/errors';
import type {
  TelemetryPorts,
  TxPorts,
} from '@creativo/domains/contracts/ports';
import {
  AuditDeltaSystem,
  BillingSystem,
} from '@creativo/domains/booking/systems';
import {
  type AuditFact,
  AuditSystem,
} from '@creativo/domains/governance/audit';
import {
  appointmentPath,
  logUnaudited,
  readStaffAppointment,
} from './booking-read-set.pipeline';

/**
 * `recordSeatTip` — what was left for whoever did the work, on ONE seat
 * (the tip's one home: a party can be two barbers). `null` clears it. The
 * same figure again is not a change: a retried call or a second tap on
 * «Запази» writes nothing and logs nothing. Otherwise the stored seats are
 * rewritten with that one field changed — inside the transaction, so the
 * read is what the write is conditioned on, the visit stamped with the
 * act's operation id (`writeOperationId`, WS-4.3) — and the act's row (the
 * act AND the amount, before and after, in the seat's currency — WS-2) is
 * `Create`d in the SAME plan (WS-1), keyed by the act's operation id and
 * the seat (`tip:<operationId>:<seatId>`) and naming that seat's person.
 * An unchanged figure plans no row, so a replay never meets its own.
 */

export type RecordSeatTipCommand = {
  readonly appointmentId: AppointmentId;
  readonly seatId: SeatId;
  /** In the seat's own currency; `null` clears ("not recorded" — never zero). */
  readonly tipCents: PriceCents | null;
  /** The act's operation id — the client-minted name of this ONE act, REQUIRED (WS-4.1). */
  readonly operationId: OperationId;
  readonly actor: Actor | null;
};

export type RecordSeatTipPorts = TxPorts & TelemetryPorts;

/** The decision: whether anything changes and the facts it could not audit, with the plan beside it. */
type Decided = {
  readonly unaudited: readonly AuditFact[];
  readonly unchanged: boolean;
  readonly writes: readonly WriteOp[];
};

export const recordSeatTip =
  (ports: RecordSeatTipPorts) =>
  async (
    cmd: RecordSeatTipCommand,
  ): Promise<Result<BookingCall.TipRecorded, RecordSeatTipError>> => {
    // Read before the transaction: a contention re-run of `decide` derives
    // the same plan, row ids included.
    const recordedAtUtcMs = ports.nowUtcMs();
    const committed = await ports.commit(
      (tx) => readStaffAppointment(tx, cmd, recordedAtUtcMs),
      ({ appointment, staff }): Result<Decided, RecordSeatTipError> => {
        if (appointment === null) {
          return Result.err(BookingError.invalidInput('appointmentId'));
        }
        if (staff === null) {
          return Result.err(BookingError.bare(BookingErrorCode.TipForbidden));
        }
        const tip = BillingSystem.recordTip(
          appointment,
          cmd.seatId,
          cmd.tipCents,
        );
        if (!tip.ok) return tip;
        if (tip.value === null) {
          return Result.ok({ unaudited: [], unchanged: true, writes: [] });
        }
        const audit = AuditSystem.commitWrites(
          [
            {
              resourceId: AuditResourceId.forAppointment(appointment.id),
              subjects: AuditSystem.subjectsOfSeats(
                appointment.seats,
                cmd.seatId,
              ),
              changeKey: AuditSystem.changeKey.tip(cmd.operationId, cmd.seatId),
              operationId: cmd.operationId,
              context: AuditContext.tip(
                tip.value.auditAction,
                cmd.seatId,
                AuditDeltaSystem.tipOnSeat(
                  appointment.seats,
                  tip.value.seats,
                  cmd.seatId,
                ),
              ),
            },
          ],
          cmd.actor,
          recordedAtUtcMs,
          ports.hash,
        );
        return Result.ok({
          unaudited: audit.unaudited,
          unchanged: false,
          writes: [
            WriteOp.update(appointmentPath(appointment.id), {
              seats: tip.value.seats,
              writeOperationId: cmd.operationId,
            }),
            ...audit.writes,
          ],
        });
      },
    );
    if (!committed.ok) return committed;
    logUnaudited(ports, committed.value.unaudited);
    return Result.ok({
      appointmentId: cmd.appointmentId,
      seatId: cmd.seatId,
      unchanged: committed.value.unchanged,
    });
  };
