import { RebookTrial } from '@creativo/domains/analytics/components';
import type { RebookTrialRecord } from '@creativo/domains/analytics/entities';
import type { AnalyticsError } from '@creativo/domains/analytics/errors';
import { RebookTrialSystem as S } from '@creativo/domains/analytics/systems';
import type { Appointment } from '@creativo/domains/booking/entities';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  ReadTx,
} from '@creativo/domains/contracts/ports';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  CustomerId,
  Result,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import { AccessError } from '@creativo/domains/identity/errors';
import { StaffTarget } from '@creativo/domains/team/components';
import { readStaffCaller } from '@creativo/domains/team/pipelines';
import { StaffCapability } from '@creativo/domains/team/primitives';
import { StaffAccessSystem } from '@creativo/domains/team/systems';

type Caller = { readonly callerUserId: UserId };
export type RebookCommand = RebookTrial.Request & Caller;
type Ports = CommitPorts & ClockPorts;

function history(tx: ReadTx, id: CustomerId, start: UtcEpochMs | null) {
  return tx.query<Appointment>({
    collection: [Collections.Appointments],
    where: [
      { field: 'subjectCustomerIds', op: QueryOp.ArrayContains, value: id },
      ...(start === null
        ? []
        : [
            { field: 'utcEpochMs', op: QueryOp.Gte, value: start },
            {
              field: 'utcEpochMs',
              op: QueryOp.Lt,
              value: UtcEpochMs.plusDays(start, RebookTrial.DAYS),
            },
          ]),
    ],
    orderBy: [{ field: 'utcEpochMs', descending: true }],
    limit: start === null ? RebookTrial.HISTORY : RebookTrial.HISTORY + 1,
  });
}

export const rebookReminder =
  (ports: Ports & HashPorts) =>
  async (
    cmd: RebookCommand,
  ): Promise<Result<RebookTrial.State, AnalyticsError | RepositoryError>> => {
    const customerId = CustomerId.forUser(cmd.callerUserId, ports.hash);
    const delayed = S.delayed(ports.hash('rebook/v1:' + customerId));
    const result = await ports.commit(async (tx) => {
      const [account, customer, trial] = await Promise.all([
        tx.get<User>([Collections.Users, cmd.callerUserId]),
        tx.get<Customer>([Collections.Customers, customerId]),
        tx.get<RebookTrialRecord>([Collections.RebookTrials, customerId]),
      ]);
      const visits = S.needsHistory(trial, cmd.rebookAction)
        ? await history(tx, customerId, null)
        : [];
      return {
        ...cmd,
        account,
        customer,
        trial,
        visits,
        customerId,
        now: ports.nowUtcMs(),
        delayed,
      };
    }, S.decide);
    if (!result.ok) return result;
    const { reminderEnabled, revision, offer, finished } = result.value;
    return Result.ok({ reminderEnabled, revision, offer, finished });
  };

export const readRebookReport =
  (ports: Ports) =>
  async (
    cmd: Caller,
  ): Promise<Result<RebookTrial.Report, AccessError | RepositoryError>> => {
    const result = await ports.commit(
      async (tx) => {
        const now = ports.nowUtcMs();
        const admitted = StaffAccessSystem.admit({
          ...(await readStaffCaller(tx, cmd.callerUserId)),
          nowUtcMs: now,
          staffCapability: StaffCapability.Analytics,
          staffTarget: StaffTarget.SHOP,
        });
        if (
          !admitted.ok ||
          !admitted.value.roles.includes(Role.Admin) ||
          admitted.value.roles.includes(Role.Sysadmin)
        )
          return null;
        const trials = await tx.query<RebookTrialRecord>({
          collection: [Collections.RebookTrials],
          where: [{ field: 'enrolledAtUtcMs', op: QueryOp.Lte, value: now }],
          orderBy: [{ field: 'enrolledAtUtcMs', descending: true }],
          limit: RebookTrial.SAMPLE + 1,
        });
        const samples = await Promise.all(
          trials.slice(0, RebookTrial.SAMPLE).map(async (trial) => ({
            trial,
            visits:
              trial.reminderEnabled &&
              trial.enrolledAtUtcMs !== null &&
              UtcEpochMs.compare(
                now,
                UtcEpochMs.plusDays(trial.enrolledAtUtcMs, RebookTrial.DAYS),
              ) >= 0
                ? await history(tx, trial.id, trial.enrolledAtUtcMs)
                : [],
          })),
        );
        return { samples, now, limited: trials.length > RebookTrial.SAMPLE };
      },
      (snapshot) =>
        snapshot === null
          ? Result.err(AccessError.denied(StaffCapability.Analytics))
          : Result.ok({
              report: S.report(
                snapshot.samples,
                snapshot.now,
                snapshot.limited,
              ),
              writes: [],
            }),
    );
    return result.ok ? Result.ok(result.value.report) : result;
  };
