import { TillMonthCall } from '@creativo/domains/analytics/components';
import { AnalyticsError } from '@creativo/domains/analytics/errors';
import { TillMonthSystem } from '@creativo/domains/analytics/systems';
import { TillCall } from '@creativo/domains/booking/components';
import type {
  Appointment,
  DepositRecord,
  TillRecord,
} from '@creativo/domains/booking/entities';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { DepositSystem, TillSystem } from '@creativo/domains/booking/systems';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
} from '@creativo/domains/contracts/ports';
import {
  LocalDate,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { Role } from '@creativo/domains/identity/components';
import { AccessError } from '@creativo/domains/identity/errors';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { StaffTarget } from '@creativo/domains/team/components';
import { readStaffCaller } from '@creativo/domains/team/pipelines';
import { StaffCapability } from '@creativo/domains/team/primitives';
import { StaffAccessSystem } from '@creativo/domains/team/systems';

export type ReadTillMonthCommand = TillMonthCall & {
  readonly callerUserId: UserId;
};
type Refusal = AccessError | AnalyticsError;

export const readTillMonth =
  (ports: ClockPorts & CommitPorts) =>
  async (
    cmd: ReadTillMonthCommand,
  ): Promise<Result<TillMonthCall.Report, Refusal | RepositoryError>> => {
    const { monthStart, locationId, callerUserId } = cmd;
    const read = await ports.commit(
      async (tx) => {
        const admitted = StaffAccessSystem.admit({
          ...(await readStaffCaller(tx, callerUserId)),
          nowUtcMs: ports.nowUtcMs(),
          staffCapability: StaffCapability.Analytics,
          staffTarget: StaffTarget.SHOP,
        });
        if (
          !admitted.ok ||
          !admitted.value.roles.includes(Role.Admin) ||
          admitted.value.roles.includes(Role.Sysadmin)
        )
          return Result.err(AccessError.denied(StaffCapability.Analytics));
        const shop = await tx.get<ShopLocation>([
          Collections.Locations,
          locationId,
        ]);
        if (!shop)
          return Result.err(AnalyticsError.locationUnknown(locationId));
        const today = ZonedTimeSystem.shopNow(
          ports.nowUtcMs(),
          shop.timeZone,
        ).localDate;
        if (!TillMonthCall.months(today).includes(monthStart))
          return Result.err(AnalyticsError.periodOutOfRange(monthStart));
        const plan = {
          where: [
            { field: 'locationId', op: QueryOp.Eq, value: locationId },
            { field: 'localDate', op: QueryOp.Gte, value: monthStart },
            {
              field: 'localDate',
              op: QueryOp.Lt,
              value: LocalDate.addMonths(monthStart, 1),
            },
          ],
          orderBy: [{ field: 'localDate', descending: false }],
          limit: TillMonthSystem.MAX + 1,
        };
        const [visits, marks] = await Promise.all([
          tx.query<Appointment>({
            ...plan,
            collection: [Collections.Appointments],
          }),
          tx.query<TillRecord>({
            ...plan,
            collection: [Collections.TillRecords],
          }),
        ]);
        if (
          visits.length > TillMonthSystem.MAX ||
          marks.length > TillMonthSystem.MAX
        )
          return Result.err(AnalyticsError.invalidInput('monthStart'));
        // Only settled service dates can contribute to the expected tender.
        // Read their current credit in the same snapshot as the head marks.
        const completed = visits.filter(
          (visit) => visit.bookingStatus === BookingStatus.Completed,
        );
        const deposits: (DepositRecord | null)[] = [];
        for (let i = 0; i < completed.length; i += TillCall.MAX) {
          const batch = completed.slice(i, i + TillCall.MAX);
          deposits.push(
            ...(await tx.getAll<DepositRecord>(
              batch.map((visit) => [Collections.Deposits, visit.id]),
            )),
          );
        }
        return Result.ok({ visits, marks, completed, deposits });
      },
      (
        snapshot,
      ): Result<
        { readonly report: TillMonthCall.Report; readonly writes: readonly [] },
        Refusal
      > => {
        if (!snapshot.ok) return snapshot;
        const { visits, marks, completed, deposits } = snapshot.value;
        const credits: TillCall.Credit[] = [];
        for (const [index, visit] of completed.entries()) {
          const record = deposits.at(index);
          if (record === undefined || (record && record.id !== visit.id))
            return Result.err(AnalyticsError.invalidInput('monthStart'));
          credits.push(
            TillSystem.credit(visit, DepositSystem.credit(visit, record)),
          );
        }
        const report = TillMonthSystem.report(cmd, visits, marks, credits);
        return report
          ? Result.ok({ report, writes: [] })
          : Result.err(AnalyticsError.invalidInput('monthStart'));
      },
    );
    return read.ok ? Result.ok(read.value.report) : read;
  };
