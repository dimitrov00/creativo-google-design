import {
  DepositCall,
  type DepositObservation,
} from '@creativo/domains/booking/components';
import type {
  DepositAttempt,
  DepositRecord,
  TillRecord,
} from '@creativo/domains/booking/entities';
import {
  type BookingError,
  type StaffEditError,
} from '@creativo/domains/booking/errors';
import type { DepositProviderPorts } from '@creativo/domains/booking/ports';
import {
  type DepositCaller,
  type DepositContext,
  DepositSettlementSystem as S,
  type DepositStep,
} from '@creativo/domains/booking/systems';
import { Collections as C } from '@creativo/domains/contracts/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  IdPorts,
  ReadTx,
} from '@creativo/domains/contracts/ports';
import {
  AppointmentId,
  ClientOperationId,
  Result,
} from '@creativo/domains/foundation/primitives';
import type { User } from '@creativo/domains/identity/entities';
import { readAppointment } from './booking-read-set.pipeline';

export type ManageDepositCommand = DepositCaller & {
  readonly input: DepositCall;
};
type Ports = CommitPorts & ClockPorts & IdPorts & DepositProviderPorts;
type Failure =
  | BookingError.InvalidInput
  | ReturnType<typeof StaffEditError.forbidden>
  | RepositoryError;
type Answer = Result<DepositCall.Answer, Failure>;

async function context(
  ports: Ports,
  tx: ReadTx,
  appointmentId: AppointmentId,
  actor: DepositCaller | null,
): Promise<DepositContext> {
  const [record, caller] = await Promise.all([
    tx.get<DepositRecord>([C.Deposits, appointmentId]),
    actor && tx.get<User>([C.Users, actor.callerUserId]),
  ]);
  const [visit, till] =
    !actor && !record
      ? [null, null]
      : await Promise.all([
          readAppointment(tx, appointmentId),
          tx.get<TillRecord>([C.TillRecords, appointmentId]),
        ]);
  return {
    appointmentId,
    caller,
    visit,
    till,
    record,
    provider: ports.depositProvider,
    now: ports.nowUtcMs(),
  };
}

function observe(
  ports: DepositProviderPorts,
  r: DepositRecord,
): Promise<Result<DepositObservation, RepositoryError>> {
  const {
    attemptId,
    amountCents,
    currency,
    expiresAtUtcMs,
    depositProvider,
    sessionId,
  } = r;
  const checkout = { attemptId, amountCents, currency, expiresAtUtcMs };
  if (sessionId === null) return ports.createDepositCheckout(checkout);
  const lookup = { ...checkout, depositProvider, sessionId };
  switch (r.pendingAction) {
    case DepositCall.action.Abandon:
      return ports.expireDepositCheckout(lookup);
    case DepositCall.action.Refund:
      return ports.refundDeposit(
        lookup,
        r.refundTargetCents,
        r.depositState === DepositCall.state.RefundFailed &&
          r.requestedAction === DepositCall.action.Refund
          ? r.revision
          : null,
      );
    case DepositCall.action.Resolve:
    case DepositCall.action.Dispute:
    case DepositCall.action.Pay:
    case DepositCall.action.Expire:
      return ports.simulateDeposit(lookup, r.pendingAction);
    default:
      return ports.readDepositCheckout(lookup);
  }
}

/** Reserve intent in Firestore, perform I/O OUTSIDE its retry callback,
 * compare-and-set the observation. Lost replies resume the same durable
 * operation. A late capture after cancellation can require a second pass. */
async function run(
  ports: Ports,
  id: AppointmentId,
  actor: ManageDepositCommand | null,
  expectedAttempt: ClientOperationId | null,
): Promise<Answer> {
  const attempt =
    actor?.input.depositAction === DepositCall.action.Start
      ? ClientOperationId.parse(ports.nextId())
      : null;
  if (attempt && !attempt.ok) return Result.err(RepositoryError.unavailable());
  const read = (tx: ReadTx) => context(ports, tx, id, actor);
  const initial = await ports.commit<DepositContext, DepositStep, Failure>(
    read,
    (c) =>
      expectedAttempt && c.record?.attemptId !== expectedAttempt
        ? S.superseded(c)
        : S.prepare(c, actor, actor?.input ?? null, attempt?.value ?? null),
  );
  if (!initial.ok) return initial;
  let step = initial.value;
  for (let pass = 0; pass < 4; pass++) {
    const before = step.dispatch;
    if (!before) return Result.ok(step.view);
    const result = await observe(ports, before);
    if (!result.ok) return result;
    const updated = await ports.commit<DepositContext, DepositStep, Failure>(
      read,
      (c) => S.settle(c, actor, before, result.value),
    );
    if (!updated.ok) return updated;
    step = updated.value;
  }
  return step.dispatch
    ? Result.err(RepositoryError.unavailable())
    : Result.ok(step.view);
}

export const manageDeposit = (ports: Ports) => (cmd: ManageDepositCommand) =>
  run(ports, cmd.input.appointmentId, cmd, null);

export const reconcileVisitDeposit = (ports: Ports) => (id: AppointmentId) =>
  run(ports, id, null, null);

/** Superseded, definitively expired sessions cannot update a replacement.
 * Duplicate events re-read the same provider; unchanged facts write nothing. */
export const reconcileDepositEvent =
  (ports: Ports) => async (attemptId: ClientOperationId) => {
    const source = await ports.commit(
      async (tx) => {
        const ref = await tx.get<DepositAttempt>([
          C.DepositAttempts,
          attemptId,
        ]);
        return ref && AppointmentId.is(ref.appointmentId)
          ? tx.get<DepositRecord>([C.Deposits, ref.appointmentId])
          : null;
      },
      (row) =>
        Result.ok({
          appointmentId: row?.attemptId === attemptId ? row.id : null,
          writes: [],
        }),
    );
    if (!source.ok || !source.value.appointmentId) return source;
    return run(ports, source.value.appointmentId, null, attemptId);
  };
