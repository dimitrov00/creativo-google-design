import { MinuteRange } from '@creativo/domains/foundation/components';
import {
  type BarberId,
  LocalDate,
  Result,
  ScheduleExceptionId,
  type TimeZone,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  DayExceptionsCall,
  DayExceptionsEdit,
  type DayExceptionsRequest,
} from '@creativo/domains/scheduling/components';
import type {
  BarberBusyDay,
  CalendarImport,
  ScheduleException,
} from '@creativo/domains/scheduling/entities';
import { SchedulingError } from '@creativo/domains/scheduling/errors';
import {
  BusyKey,
  ExceptionEffect,
} from '@creativo/domains/scheduling/primitives';
import { ScheduleExceptionSystem } from './schedule-exception.system';

type Row = DayExceptionsRequest.CalendarRange;
type Day = ScheduleException | null;

type ImportPlan = {
  readonly saved: DayExceptionsCall.Saved;
  /** A preview never has a write plan. */
  readonly merged: readonly Day[] | null;
};

function matches(range: MinuteRange, other: MinuteRange): boolean {
  return (
    range.startMinutes === other.startMinutes &&
    range.endMinutes === other.endMinutes
  );
}

function owns(day: Day, row: Row): boolean {
  return (
    day?.exceptionEffect === ExceptionEffect.Blocked &&
    day.exceptionRanges.some((range) => matches(range, row))
  );
}

function calendarWrite(id: BarberId, calendarRanges: readonly Row[]): WriteOp {
  const path = [Collections.CalendarImports, id];
  return calendarRanges.length
    ? WriteOp.set(path, { calendarRanges })
    : WriteOp.remove(path);
}

function occupied(
  day: Day,
  busy: BarberBusyDay | null,
  add: readonly MinuteRange[],
  now: UtcEpochMs,
) {
  if (
    day?.exceptionEffect === ExceptionEffect.Closed ||
    day?.exceptionEffect === ExceptionEffect.Hours
  )
    return true;
  return add.some(
    (range) =>
      // The public geometry merges touching blocks. Do not lose the manual boundary.
      (day?.exceptionEffect === ExceptionEffect.Blocked &&
        day.exceptionRanges.some(
          (other) =>
            range.startMinutes <= other.endMinutes &&
            other.startMinutes <= range.endMinutes,
        )) ||
      busy?.blocks.some((other) => MinuteRange.overlaps(range, other)) ||
      busy?.holds.some(
        (other) =>
          UtcEpochMs.compare(now, other.expiresAtUtcMs) < 0 &&
          MinuteRange.overlaps(range, other),
      ),
  );
}

export const CalendarImportSystem = {
  same(a: readonly Row[], b: readonly Row[]): boolean {
    return (
      a.length === b.length &&
      a.every((row, i) => {
        const other = b[i];
        return (
          other !== undefined &&
          other.localDate === row.localDate &&
          matches(row, other)
        );
      })
    );
  },

  keys(
    barberId: BarberId,
    before: readonly Row[],
    after: readonly Row[],
    today: LocalDate,
  ): BusyKey[] {
    const keys = new Set<BusyKey>();
    for (const list of [before, after]) {
      for (const row of list) {
        if (row.localDate >= today)
          keys.add(BusyKey.of(barberId, row.localDate));
      }
    }
    return [...keys].sort();
  },

  /** A manual change owns its whole public block after coalescing. Even an
   * added range inside an imported one can leave every public edge unchanged. */
  manualWrites(
    request: DayExceptionsRequest,
    sources: readonly (CalendarImport | null)[],
    keys: readonly BusyKey[],
    merged: readonly Day[],
  ): WriteOp[] {
    const additions =
      request.dayExceptionsEdit === DayExceptionsEdit.Block
        ? [request]
        : request.dayExceptionsEdit === DayExceptionsEdit.Move
          ? request.writes
          : [];
    const changes: WriteOp[] = [];
    for (const source of sources) {
      if (!source) continue;
      const keep = source.calendarRanges.filter((row) => {
        const at = keys.indexOf(BusyKey.of(source.id, row.localDate));
        if (at === -1) return true;
        if (!owns(merged[at] ?? null, row)) return false;
        return !additions.some(
          (addition) =>
            addition.barberId === source.id &&
            addition.localDates.includes(row.localDate) &&
            addition.ranges.some((span) => MinuteRange.overlaps(span, row)),
        );
      });
      if (keep.length !== source.calendarRanges.length)
        changes.push(calendarWrite(source.id, keep));
    }
    return changes;
  },

  replace(
    id: BarberId,
    before: readonly Row[],
    after: readonly Row[],
  ): readonly WriteOp[] {
    return CalendarImportSystem.same(before, after)
      ? []
      : [calendarWrite(id, after)];
  },

  plan(input: {
    readonly request: DayExceptionsRequest.Calendar;
    readonly before: readonly Row[];
    readonly keys: readonly BusyKey[];
    readonly stored: readonly Day[];
    readonly busy: readonly (BarberBusyDay | null)[];
    readonly nowUtcMs: UtcEpochMs;
    readonly zone: TimeZone;
    readonly today: LocalDate;
  }): Result<ImportPlan, SchedulingError> {
    const { request, before, keys, today, zone } = input;
    const { barberId, locationId, calendarRanges, previousRanges } = request;
    const until = LocalDate.addDays(today, DayExceptionsCall.calendarDays);
    if (
      !DayExceptionsCall.calendarRanges(calendarRanges) ||
      calendarRanges.some(
        (row) => row.localDate < today || row.localDate >= until,
      )
    ) {
      return Result.err(SchedulingError.rosterInvalidInput('calendarRanges'));
    }
    const currentRanges = before.filter((row) => row.localDate >= today);
    const saved = { barberIds: [barberId] };
    if (
      previousRanges !== null &&
      !CalendarImportSystem.same(currentRanges, previousRanges)
    ) {
      // A retry after a lost response may find that its snapshot already landed.
      return CalendarImportSystem.same(currentRanges, calendarRanges)
        ? Result.ok({ saved, merged: null })
        : Result.err(SchedulingError.rosterInvalidInput('previousRanges'));
    }
    const conflictDays: LocalDate[] = [];
    const merged: Day[] = [];
    for (const [i, key] of keys.entries()) {
      const { localDate } = BusyKey.split(key);
      let day = input.stored[i] ?? null;
      for (const row of currentRanges) {
        if (row.localDate !== localDate || !owns(day, row)) continue;
        const lifted = ScheduleExceptionSystem.unblock(day, row);
        if (!lifted.ok) return lifted;
        day = lifted.value;
      }
      const add: MinuteRange[] = [];
      for (const row of calendarRanges) {
        if (row.localDate === localDate)
          add.push(MinuteRange.of(row.startMinutes, row.endMinutes));
      }
      if (add.length > 0) {
        if (
          (day && day.locationId !== locationId) ||
          occupied(day, input.busy[i] ?? null, add, input.nowUtcMs)
        ) {
          conflictDays.push(localDate);
        } else {
          const placed = ScheduleExceptionSystem.block(day, add, {
            id: ScheduleExceptionId.of(key),
            barberId,
            locationId,
            localDate,
            utcEpochMs: ZonedTimeSystem.startOfLocalDay(localDate, zone),
          });
          if (!placed.ok) return placed;
          day = placed.value;
        }
      }
      merged.push(day);
    }
    if (previousRanges === null) {
      return Result.ok({
        saved: { ...saved, currentRanges, conflictDays },
        merged: null,
      });
    }
    return conflictDays.length
      ? Result.err(SchedulingError.rosterInvalidInput('conflictDays'))
      : Result.ok({ saved, merged });
  },
} as const;
