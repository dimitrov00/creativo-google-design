import type { RosterCall } from '@creativo/domains/scheduling/components';
import { StaffTarget } from '@creativo/domains/team/components';
import {
  WriteOp,
  WriteProvenance,
} from '@creativo/domains/contracts/components';
import type { Barber } from '@creativo/domains/team/entities';
import type {
  BarberSchedule,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { AccessError } from '@creativo/domains/identity/errors';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { SchedulingError } from '@creativo/domains/scheduling/errors';
import type {
  ClockPorts,
  CommitPorts,
} from '@creativo/domains/contracts/ports';
import {
  type BarberId,
  type LocalDate,
  type LocationId,
  MinuteCount,
  type OperationId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { StaffCapability } from '@creativo/domains/team/primitives';
import {
  RosterAccessSystem,
  StaffAccessSystem,
} from '@creativo/domains/team/systems';
import {
  type RosterWeek,
  RosterWeekSystem,
} from '@creativo/domains/scheduling/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  readStaffCaller,
  type StaffCallerFacts,
} from '@creativo/domains/team/pipelines';

/**
 * `setRosterWeek` — the hours editor's save (owner, 2026-11-06: a weekly
 * hours editor with «＋ Почивка»): a chair's whole week, shifts and breaks,
 * standing from a day on. ONE transaction reads the caller's account and
 * the owner's permissions, the barber record, the roster and the shop
 * whose clock says what «today» is, and asks:
 *
 * - `StaffAccessSystem.admit` — who may (staff permissions P6): `HOURS`
 *   on the barber the call names, judged on the STORED roles, block and
 *   link against `settings/staffPermissions`. By default the front desk
 *   and the owners edit any barber's hours and a barber only their own;
 * - `RosterAccessSystem.recordOf` — an id with no record and a barber who
 *   has left are refused, after the caller is admitted;
 * - `RosterAccessSystem.withinShops` — every shift at a shop the barber
 *   works at;
 * - `RosterWeekSystem.setFrom` — the week itself, replacing the versions
 *   from the day on (earlier weeks are the record).
 *
 * The roster is written whole, stamped with the act (`writeOperationId`) —
 * a chair with none starts one, with no turnaround. The capacity rebuild
 * and the audit row ride the roster's own triggers; the row names the call
 * by the stamp.
 *
 * The token's refusals (no caller, no staff role, an unreadable field) are
 * the edge decoder's (`roster.wire.ts`).
 */

export type SetRosterWeekCommand = RosterWeek & {
  readonly barberId: BarberId;
  readonly locationId: LocationId;
  readonly fromLocalDate: LocalDate;
  /** The verified caller — the wire's token gate admitted them. */
  readonly callerUserId: UserId;
  /** The act's name (WS-4.1), stamped on the roster. */
  readonly operationId: OperationId;
};

export type SetRosterWeekPorts = CommitPorts & ClockPorts;

type Snapshot = StaffCallerFacts & {
  readonly barber: Barber | null;
  readonly schedule: BarberSchedule | null;
  readonly location: ShopLocation | null;
};

export const setRosterWeek =
  (ports: SetRosterWeekPorts) =>
  async (
    cmd: SetRosterWeekCommand,
  ): Promise<
    Result<RosterCall.Amended, SchedulingError | AccessError | RepositoryError>
  > => {
    const path = [Collections.BarberSchedules, cmd.barberId];
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    const committed = await ports.commit(
      async (tx): Promise<Snapshot> => {
        const [facts, barber, schedule, location] = await Promise.all([
          readStaffCaller(tx, cmd.callerUserId),
          tx.get<Barber>([Collections.Barbers, cmd.barberId]),
          tx.get<BarberSchedule>(path),
          tx.get<ShopLocation>([Collections.Locations, cmd.locationId]),
        ]);
        return { ...facts, barber, schedule, location };
      },
      ({
        caller,
        permissions,
        barber,
        schedule,
        location,
      }): Result<
        { readonly writes: readonly WriteOp[] },
        SchedulingError | AccessError
      > => {
        const admitted = StaffAccessSystem.admit({
          staffCapability: StaffCapability.Hours,
          staffTarget: StaffTarget.barbers([cmd.barberId]),
          caller,
          permissions,
          nowUtcMs,
        });
        if (!admitted.ok) return admitted;
        const record = RosterAccessSystem.recordOf(barber);
        if (!record.ok) return record;
        if (location === null) {
          return Result.err(SchedulingError.rosterInvalidInput('locationId'));
        }
        const placed = RosterAccessSystem.withinShops(
          record.value,
          cmd.segments,
        );
        if (!placed.ok) return placed;
        const today = ZonedTimeSystem.shopNow(
          nowUtcMs,
          location.timeZone,
        ).localDate;
        const versions = RosterWeekSystem.setFrom(
          schedule,
          cmd,
          cmd.fromLocalDate,
          today,
        );
        return versions.ok
          ? Result.ok({
              writes: [
                WriteOp.set(path, {
                  turnaroundMinutes:
                    schedule?.turnaroundMinutes ?? MinuteCount.ZERO,
                  versions: versions.value,
                  ...WriteProvenance.of(cmd.operationId),
                }),
              ],
            })
          : versions;
      },
    );
    return committed.ok ? Result.ok({ barberId: cmd.barberId }) : committed;
  };
