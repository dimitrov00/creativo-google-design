import type {
  DayExceptionsCall,
  DayExceptionsRequest,
} from '@creativo/domains/scheduling/components';
import type {
  BarberBusyDay,
  CalendarImport,
  ScheduleException,
} from '@creativo/domains/scheduling/entities';
import {
  CalendarImportSystem,
  DayExceptionWriteSystem,
} from '@creativo/domains/scheduling/systems';
import { StaffTarget } from '@creativo/domains/team/components';
import { StaffCapability } from '@creativo/domains/team/primitives';
import type { Barber } from '@creativo/domains/team/entities';
import {
  RosterAccessSystem,
  StaffAccessSystem,
} from '@creativo/domains/team/systems';
import { readStaffCaller, teamActor } from '@creativo/domains/team/pipelines';
import { Collections } from '@creativo/domains/contracts/entities';
import type { WriteOp } from '@creativo/domains/contracts/components';
import type { AccessError } from '@creativo/domains/identity/errors';
import type { SchedulingError } from '@creativo/domains/scheduling/errors';
import {
  Result,
  type TimeZone,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import type {
  SetDayExceptionsCommand,
  SetDayExceptionsPorts,
} from './set-day-exceptions.pipeline';

/**
 * Both review and commit read the same chair, permissions, source and occupancy.
 * An arriving booking writes barberBusy and reads scheduleExceptions on this key.
 * The two transactions cannot both win the same minutes.
 */
export const importCalendar =
  (ports: SetDayExceptionsPorts) =>
  async (
    cmd: SetDayExceptionsCommand & DayExceptionsRequest.Calendar,
    zone: TimeZone,
    nowUtcMs: UtcEpochMs,
  ) => {
    const { barberId, locationId, calendarRanges } = cmd;
    const today = ZonedTimeSystem.toLocal(nowUtcMs, zone).localDate;
    const committed = await ports.commit(
      async (tx) => {
        const [facts, barber, source] = await Promise.all([
          readStaffCaller(tx, cmd.callerUserId),
          tx.get<Barber>([Collections.Barbers, barberId]),
          tx.get<CalendarImport>([Collections.CalendarImports, barberId]),
        ]);
        const before = source?.calendarRanges ?? [];
        const keys = CalendarImportSystem.keys(
          barberId,
          before,
          calendarRanges,
          today,
        );
        const [stored, busy] = await Promise.all([
          tx.getAll<ScheduleException>(
            keys.map((key) => [Collections.ScheduleExceptions, key]),
          ),
          tx.getAll<BarberBusyDay>(
            keys.map((key) => [Collections.BarberBusy, key]),
          ),
        ]);
        return { ...facts, barber, before, keys, stored, busy };
      },
      ({
        caller,
        permissions,
        barber,
        before,
        keys,
        stored,
        busy,
      }): Result<
        {
          readonly writes: readonly WriteOp[];
          readonly saved: DayExceptionsCall.Saved;
        },
        AccessError | SchedulingError
      > => {
        const admitted = StaffAccessSystem.admit({
          staffCapability: StaffCapability.TimeOff,
          staffTarget: StaffTarget.barbers([barberId]),
          caller,
          permissions,
          nowUtcMs,
        });
        if (!admitted.ok) return admitted;
        const placed = RosterAccessSystem.placedDays(barber ? [barber] : [], [
          { barberId, locationId },
        ]);
        if (!placed.ok) return placed;
        const plan = CalendarImportSystem.plan({
          request: cmd,
          before,
          keys,
          stored,
          busy,
          today,
          zone,
          nowUtcMs,
        });
        if (!plan.ok) return plan;
        const { saved, merged } = plan.value;
        if (!merged) return Result.ok({ saved, writes: [] });
        return Result.ok({
          saved,
          writes: [
            ...DayExceptionWriteSystem.writesOf(
              {
                edit: cmd.dayExceptionsEdit,
                keys,
                stored,
                merged,
                nowUtcMs,
                operationId: cmd.operationId,
                actor: teamActor(cmd.callerUserId, admitted.value),
              },
              ports.hash,
            ),
            ...CalendarImportSystem.replace(barberId, before, calendarRanges),
          ],
        });
      },
    );
    return committed.ok ? Result.ok(committed.value.saved) : committed;
  };
