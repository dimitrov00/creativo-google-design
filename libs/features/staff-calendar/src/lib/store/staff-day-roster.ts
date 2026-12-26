import { type Signal, signal } from '@angular/core';
import {
  DayExceptionsEdit,
  type DayExceptionsRequest,
  type RosterCall,
} from '@creativo/domains/scheduling/components';
import type { MinuteRange } from '@creativo/domains/foundation/components';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  SchedulingError,
  type StaffBlockFailure,
} from '@creativo/domains/scheduling/errors';
import { Callables, type IdPorts } from '@creativo/domains/contracts/ports';
import type {
  GatewayPorts,
  ObserveSchedule,
  SchedulingReadPorts,
} from '@creativo/domains/scheduling/ports';
import {
  type BarberId,
  ClientOperationId,
  type LocalDate,
  type LocationId,
  type Result,
} from '@creativo/domains/foundation/primitives';
import type {
  BlockLift,
  BlockSavePlan,
  BlockWrite,
} from '@creativo/domains/scheduling/systems';

export interface StaffDayRosterDeps {
  readonly scheduling: SchedulingReadPorts;
  readonly gateway: GatewayPorts;
  readonly ids: IdPorts;
}

export interface StaffDayRoster {
  readonly absencePending: Signal<boolean>;
  readonly absenceError: Signal<StaffBlockFailure | null>;
  readonly blockTime: (
    barberId: BarberId,
    locationId: LocationId,
    ranges: readonly MinuteRange[],
    day: LocalDate,
  ) => Promise<boolean>;
  readonly blockSeries: (
    barberId: BarberId,
    locationId: LocationId,
    ranges: readonly MinuteRange[],
    days: readonly LocalDate[],
  ) => Promise<boolean>;
  readonly saveBlocks: (plan: BlockSavePlan) => Promise<boolean>;
  readonly clearBlock: (
    barberId: BarberId,
    range: MinuteRange | null,
    day: LocalDate,
  ) => Promise<boolean>;
  readonly setDayBreaks: (
    barberId: BarberId,
    locationId: LocationId,
    localDate: LocalDate,
    ranges: readonly MinuteRange[] | null,
  ) => Promise<boolean>;
  readonly amendBreaks: (change: RosterCall.BreaksChange) => Promise<boolean>;
  readonly rosterOf: (barberId: BarberId) => ReturnType<ObserveSchedule>;
  readonly setRosterWeek: (week: RosterCall.WeekChange) => Promise<boolean>;
}

/**
 * Chair blocks, day breaks, standing roster breaks, and weekly roster
 * writes for `StaffDayStore`.
 */
export function createStaffDayRoster(deps: StaffDayRosterDeps): StaffDayRoster {
  const _absencePending = signal(false);
  /**
   * Why the last block or roster write did not land — the struct, never a
   * word (Law 7.5): the callable's own failure (`setDayExceptions`,
   * `amendRosterBreaks`, `setRosterWeek` — its refusal's code rides
   * `serverErrorCode`), or the chair the block sheet found no shop to file
   * at. The sheet words it as one line (`staff.day.blockFailed`); `null`
   * while nothing has failed.
   */
  const _absenceError = signal<StaffBlockFailure | null>(null);

  /** A roster or day-exceptions callable, named and in flight once — its refusal kept for the sheet. */
  const rosterWrite = async (
    dial: (
      operationId: ClientOperationId,
    ) => Promise<Result<unknown, PipelineError>>,
  ): Promise<boolean> => {
    if (_absencePending()) return false;
    const operationId = ClientOperationId.parse(deps.ids.nextId());
    if (!operationId.ok) {
      _absenceError.set(PipelineError.bare(PipelineErrorCode.InvalidRequest));
      return false;
    }
    _absencePending.set(true);
    _absenceError.set(null);
    try {
      const result = await dial(operationId.value);
      if (!result.ok) {
        _absenceError.set(result.error);
        return false;
      }
      return true;
    } finally {
      _absencePending.set(false);
    }
  };

  /**
   * A barber's days changed — `setDayExceptions`, ONE act on the server
   * (`scheduleExceptions` has no client writer): it judges whose days the
   * caller may change and writes them. The exceptions' listener redraws
   * every day it reaches.
   */
  const dayExceptionsWrite = (
    request: DayExceptionsRequest,
  ): Promise<boolean> =>
    rosterWrite((operationId) =>
      deps.gateway.callableClient(Callables.SetDayExceptions)({
        ...request,
        operationId,
      }),
    );

  /**
   * The one exception write behind `blockTime` and `blockSeries` —
   * `setDayExceptions`' `BLOCK`: per day, a whole-day stand-down REPLACES
   * what the day held (`CLOSED`), and a range MERGES into its stored blocks
   * (a day already off whole stays off, never demoted to a partial block).
   * The server reads each day's first instant in its shop's zone.
   */
  const writeBlocks = (
    barberId: BarberId,
    locationId: LocationId,
    ranges: readonly MinuteRange[],
    days: readonly LocalDate[],
  ): Promise<boolean> =>
    dayExceptionsWrite({
      dayExceptionsEdit: DayExceptionsEdit.Block,
      barberId,
      locationId,
      ranges,
      localDates: days,
    });

  /**
   * An edited block's ONE write: the old range lifted and each chair's new
   * days written in one `setDayExceptions` act, so a refused write never
   * loses the old block.
   */
  const moveBlock = (
    lift: BlockLift,
    writes: readonly BlockWrite[],
  ): Promise<boolean> =>
    dayExceptionsWrite({
      dayExceptionsEdit: DayExceptionsEdit.Move,
      liftBarberId: lift.barberId,
      liftLocalDate: lift.localDate,
      liftRange: lift.range,
      writes: writes.map(({ barberId, locationId, ranges, days }) => ({
        barberId,
        locationId,
        ranges,
        localDates: days,
      })),
    });

  /**
   * Stand a chair down for the day, or block a range inside it.
   *
   * `ranges` empty means the whole day; otherwise the given spans are carved
   * out of an otherwise ordinary roster. Either way what reaches Firestore is
   * the sanitized public EFFECT (`ExceptionEffectRule` — `CLOSED` or
   * `BLOCKED`); a reason has no field to ride in. THE DAY IS A PARAMETER
   * (2026-09-09): the block sheet steps its frame off the shown day, and a
   * series is written day by day. The chair and the shop are the
   * catalogue's own ids, read off its entities by the caller.
   */
  const blockTime = async (
    barberId: BarberId,
    locationId: LocationId,
    ranges: readonly MinuteRange[],
    day: LocalDate,
  ): Promise<boolean> => {
    if (_absencePending()) return false;
    // A RANGE ACCUMULATES; a whole day REPLACES (2026-09-08). One document
    // per barber-day made a second lunch overwrite the first; the merge
    // reads the day inside the write and adds to it instead.
    return writeBlocks(barberId, locationId, ranges, [day]);
  };

  /**
   * A SERIES — the same block on many days of one chair, as ONE write
   * (2026-09-24): every day is read and merged inside one transaction,
   * where a day-by-day `blockTime` loop was two round trips a day — a year
   * of lunches, a minute of spinner. `ranges` empty stands each day down
   * whole. Same pending and error signals as `blockTime`: from the sheet's
   * side it is the same act.
   */
  const blockSeries = async (
    barberId: BarberId,
    locationId: LocationId,
    ranges: readonly MinuteRange[],
    days: readonly LocalDate[],
  ): Promise<boolean> => {
    if (_absencePending()) return false;
    return writeBlocks(barberId, locationId, ranges, days);
  };

  /**
   * «Запази» on the block sheet, as `ScheduleExceptionSystem.blockSavePlan`
   * decided it, and whether it all landed. A chair with no shop to file it at
   * refuses the whole save, by name. An EDITED range (`lift`) moves in ONE write
   * (`moveScheduleBlock`), so a refused write never loses the old block. A
   * new block is one pass per chair.
   */
  const saveBlocks = async (plan: BlockSavePlan): Promise<boolean> => {
    if (plan.chairWithoutHome !== null) {
      _absenceError.set(
        SchedulingError.blockChairWithoutHome(plan.chairWithoutHome),
      );
      return false;
    }
    if (plan.writes === null) return false;
    if (plan.lift !== null) return moveBlock(plan.lift, plan.writes);
    for (const {
      barberId,
      locationId,
      ranges,
      localDate,
      days,
    } of plan.writes) {
      const done =
        localDate !== null
          ? await blockTime(barberId, locationId, ranges, localDate)
          : await blockSeries(barberId, locationId, ranges, days);
      if (!done) return false;
    }
    return true;
  };

  /**
   * Lift ONE block when a range is given, or the whole day when it is not —
   * the day-wide form is the armed, destructive path the sheet names as such.
   * A day off WHOLE has no ranges to lift one from: the range form refuses
   * it, and the day-wide clear is the honest path.
   */
  const clearBlock = (
    barberId: BarberId,
    range: MinuteRange | null,
    day: LocalDate,
  ): Promise<boolean> =>
    // `setDayExceptions`' `CLEAR`: the day's stored body goes through
    // `ScheduleExceptionSystem.unblock` inside the server's write.
    dayExceptionsWrite({
      dayExceptionsEdit: DayExceptionsEdit.Clear,
      barberId,
      localDate: day,
      range,
    });

  /**
   * A chair's breaks said for ONE day alone (owner, 2026-11-06: «Само този
   * ден» — "no lunch breaks for some specific days, removed day by day"):
   * `ranges` instead of the roster's (`[]`: none that day), `null` hands the
   * day back to the roster. One exception document (`setDayExceptions`'
   * `DAY_BREAKS`); the day's blocks stay.
   */
  const setDayBreaks = (
    barberId: BarberId,
    locationId: LocationId,
    localDate: LocalDate,
    ranges: readonly MinuteRange[] | null,
  ): Promise<boolean> =>
    dayExceptionsWrite({
      dayExceptionsEdit: DayExceptionsEdit.DayBreaks,
      barberId,
      locationId,
      localDate,
      ranges,
    });

  /**
   * A chair's standing breaks changed «from this day on» — `amendRosterBreaks`,
   * ONE roster write on the server (the roster has no client writer). The
   * roster's listener redraws every day it reaches.
   */
  const amendBreaks = async (
    change: RosterCall.BreaksChange,
  ): Promise<boolean> =>
    rosterWrite((operationId) =>
      deps.gateway.callableClient(Callables.AmendRosterBreaks)({
        ...change,
        operationId,
      }),
    );

  /** A chair's roster, live — the hours sheet's source, whichever chair it opens on. */
  const rosterOf = (barberId: BarberId): ReturnType<ObserveSchedule> =>
    deps.scheduling.observeSchedule(barberId);

  /**
   * The hours sheet's save: a chair's whole week, shifts and breaks, from a
   * day on — `setRosterWeek`, ONE roster write on the server.
   */
  const setRosterWeek = async (week: RosterCall.WeekChange): Promise<boolean> =>
    rosterWrite((operationId) =>
      deps.gateway.callableClient(Callables.SetRosterWeek)({
        ...week,
        operationId,
      }),
    );

  return {
    absencePending: _absencePending.asReadonly(),
    absenceError: _absenceError.asReadonly(),
    blockTime,
    blockSeries,
    saveBlocks,
    clearBlock,
    setDayBreaks,
    amendBreaks,
    rosterOf,
    setRosterWeek,
  };
}
