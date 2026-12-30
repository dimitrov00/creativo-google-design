import {
  TillAction,
  TillShift,
  TillCall,
} from '@creativo/domains/booking/components';
import type {
  Appointment,
  DepositRecord,
  TillRecord,
} from '@creativo/domains/booking/entities';
import { BookingError, StaffEditError } from '@creativo/domains/booking/errors';
import {
  DepositSystem,
  TillShiftSystem,
  TillSystem,
} from '@creativo/domains/booking/systems';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type {
  CommitPorts,
  ClockPorts,
} from '@creativo/domains/contracts/ports';
import {
  Result,
  type ClientOperationId,
  type Currency,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { Roles } from '@creativo/domains/identity/components';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { readAppointment } from './booking-read-set.pipeline';
import { readTillAccess } from './till-access.pipeline';

export type ReviewTillCommand = {
  readonly input: TillCall;
  readonly callerUserId: UserId | null;
  readonly callerRoles: readonly string[];
};

type Decision = TillCall.Answer & { readonly writes: readonly WriteOp[] };
type Failure =
  ReturnType<typeof StaffEditError.forbidden> | BookingError.InvalidInput;

/** The head and immutable operation are committed together. Two desks
 * comparing the same head cannot both settle or undo the same bill. */
export const reviewTill =
  (ports: CommitPorts & ClockPorts) =>
  async ({ input, callerUserId, callerRoles }: ReviewTillCommand) => {
    if (!callerUserId || !Roles.mayReconcile(callerRoles))
      return Result.err(StaffEditError.forbidden());
    const now = ports.nowUtcMs();
    const shiftRequest =
      input.tillAction === TillAction.Move ||
      input.tillAction === TillAction.Inspect ||
      input.tillAction === TillAction.Close;
    const ids =
      input.tillAction === TillAction.Check
        ? input.appointmentIds
        : shiftRequest
          ? []
          : [input.appointmentId];
    const drawer =
      input.tillAction === TillAction.Check ||
      input.tillAction === TillAction.History
        ? null
        : [
            Collections.TillShifts,
            input.locationId,
            Subcollections.TillDrawers,
            input.currency,
          ];
    const committed = await ports.commit(
      async (tx) => {
        const capability = TillSystem.capability(input.tillAction);
        if (
          !(await readTillAccess(
            tx,
            callerUserId,
            ports.nowUtcMs(),
            capability,
          ))
        )
          return null;
        if (input.tillAction === TillAction.Move) {
          const shop = await tx.get<ShopLocation>([
            Collections.Locations,
            input.locationId,
          ]);
          if (shop?.locationStatus !== LocationStatus.Active) return null;
        }
        const checking = input.tillAction === TillAction.Check;
        const [heads, visits, deposits] = await Promise.all([
          ids.length
            ? tx.getAll<TillRecord>(
                ids.map((id) => [Collections.TillRecords, id]),
              )
            : [],
          checking
            ? tx.getAll<Appointment>(
                ids.map((id) => [Collections.Appointments, id]),
              )
            : [],
          checking
            ? tx.getAll<DepositRecord>(
                ids.map((id) => [Collections.Deposits, id]),
              )
            : [],
        ]);
        const events =
          input.tillAction === TillAction.History
            ? await tx.query<
                TillCall.Entry & { readonly id: ClientOperationId }
              >({
                collection: [
                  Collections.TillRecords,
                  input.appointmentId,
                  Subcollections.TillChanges,
                ],
                where: [],
                orderBy: [],
                limit: TillCall.MAX + 1,
              })
            : [];
        const [visit, deposit] =
          checking || input.tillAction === TillAction.History || shiftRequest
            ? ([null, null] as const)
            : await Promise.all([
                readAppointment(tx, input.appointmentId),
                tx.get<DepositRecord>([
                  Collections.Deposits,
                  input.appointmentId,
                ]),
              ]);
        const live = drawer
          ? await tx.get<TillShift & { readonly id: Currency }>(drawer)
          : null;
        const receiptId =
          input.tillAction === TillAction.Close
            ? input.operationId
            : shiftRequest && TillShift.is(live)
              ? live.lastCloseId
              : null;
        const receipt =
          receiptId && drawer
            ? await tx.get<
                TillShift.Closed & { readonly id: ClientOperationId }
              >([...drawer, Subcollections.TillClosings, receiptId])
            : null;
        return {
          heads,
          events,
          visit,
          visits,
          deposit,
          deposits,
          live,
          receiptId,
          receipt,
        };
      },
      (snapshot): Result<Decision, Failure> => {
        if (!snapshot) return Result.err(StaffEditError.forbidden());
        const { visit, heads } = snapshot;
        const invalid = Result.err(BookingError.invalidInput('till'));
        for (const [index, head] of heads.entries()) {
          if (
            head &&
            (!TillCall.entry(head) ||
              head.id !== ids.at(index) ||
              head.appointmentId !== head.id)
          )
            return invalid;
        }
        if (input.tillAction === TillAction.History) {
          const entries = TillSystem.history(
            input.appointmentId,
            heads[0] ?? null,
            snapshot.events,
          );
          return entries
            ? Result.ok({
                entries,
                credits: [],
                shift: null,
                closed: null,
                writes: [],
              })
            : invalid;
        }
        if (input.tillAction === TillAction.Check) {
          const entries: TillCall.Entry[] = [];
          const credits: TillCall.Credit[] = [];
          if (
            snapshot.visits.length !== ids.length ||
            snapshot.deposits.length !== ids.length
          )
            return invalid;
          for (const [index, item] of snapshot.visits.entries()) {
            const record = snapshot.deposits.at(index);
            if (
              !item ||
              item.id !== ids.at(index) ||
              record === undefined ||
              (record && record.id !== item.id)
            )
              return invalid;
            credits.push(
              TillSystem.credit(item, DepositSystem.credit(item, record)),
            );
          }
          for (const head of heads) {
            if (head) {
              const { id: _id, ...entry } = head;
              entries.push(entry);
            }
          }
          return Result.ok({
            entries,
            credits,
            shift: null,
            closed: null,
            writes: [],
          });
        }
        const { live, receiptId, receipt } = snapshot;
        if (
          !drawer ||
          (live &&
            (!TillShift.is(live) || !TillShiftSystem.matches(live, input)))
        )
          return invalid;
        if (shiftRequest) {
          if (
            receipt &&
            (!TillShift.closed(receipt) ||
              receipt.operationId !== receiptId ||
              !TillShiftSystem.matches(receipt, input))
          )
            return invalid;
          const shift = live && withoutId(live);
          const closed = receipt && withoutId(receipt);
          if (input.tillAction === TillAction.Move) {
            if (receiptId && !closed) return invalid;
            const update = TillShiftSystem.move(
              shift,
              input,
              callerUserId,
              now,
            );
            if (!update) return invalid;
            return Result.ok({
              entries: [],
              credits: [],
              shift: update.shift,
              closed,
              writes: update.replay ? [] : [WriteOp.set(drawer, update.shift)],
            });
          }
          if (input.tillAction === TillAction.Inspect) {
            if (receiptId && !closed) return invalid;
            return Result.ok({
              entries: [],
              credits: [],
              shift,
              closed,
              writes: [],
            });
          }
          if (closed) {
            if (!TillShiftSystem.isReplay(closed, input, callerUserId))
              return invalid;
            return Result.ok({
              entries: [],
              credits: [],
              shift,
              closed,
              writes: [],
            });
          }
          const plan =
            shift && TillShiftSystem.close(shift, input, callerUserId, now);
          if (!plan) return invalid;
          return Result.ok({
            entries: [],
            credits: [],
            shift: plan.next,
            closed: plan.closed,
            writes: [
              WriteOp.create(
                [...drawer, Subcollections.TillClosings, input.operationId],
                plan.closed,
              ),
              WriteOp.set(drawer, plan.next),
            ],
          });
        }
        const previous = heads[0] ?? null;
        if (
          !visit ||
          visit.id !== input.appointmentId ||
          (snapshot.deposit && snapshot.deposit.id !== visit.id)
        )
          return invalid;
        const funded = DepositSystem.credit(visit, snapshot.deposit);
        const credits = [TillSystem.credit(visit, funded)];
        if (previous?.operationId === input.operationId) {
          if (!TillSystem.isReplay(previous, input, callerUserId))
            return Result.err(BookingError.invalidInput('till'));
          const { id: _id, ...entry } = previous;
          return Result.ok({
            entries: [entry],
            credits,
            shift: null,
            closed: null,
            writes: [],
          });
        }
        const mark = TillSystem.decide(
          visit,
          previous,
          input,
          callerUserId,
          now,
          funded,
        );
        if (!mark) return Result.err(BookingError.invalidInput('till'));
        const updated = TillShiftSystem.apply(live, previous, mark);
        if (!updated) return invalid;
        const path = [Collections.TillRecords, mark.appointmentId];
        return Result.ok({
          entries: [mark],
          credits,
          shift: null,
          closed: null,
          writes: [
            WriteOp.create(
              [...path, Subcollections.TillChanges, mark.operationId],
              {
                ...mark,
                drawerRevision: updated.revision,
              },
            ),
            WriteOp.set(drawer, updated),
            WriteOp.set(path, mark),
          ],
        });
      },
    );
    if (!committed.ok) return committed;
    const { entries, credits, shift, closed } = committed.value;
    return Result.ok({ entries, credits, shift, closed });
  };

function withoutId<T extends { readonly id: string }>({ id: _id, ...body }: T) {
  return body;
}
