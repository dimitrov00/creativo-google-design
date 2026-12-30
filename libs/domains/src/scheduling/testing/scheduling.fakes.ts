import {
  BookingLifecycle,
  BookingPolicy,
} from '@creativo/domains/booking/components';
import {
  type DayExceptionsCall,
  DayExceptionsEdit,
  DayExceptionsRequest,
} from '@creativo/domains/scheduling/components';
import { PageStep } from '@creativo/domains/foundation/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import { WaitlistLifecycle } from '@creativo/domains/waitlist/components';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import {
  type CustomerId,
  Result,
  Tag,
  type TimeZone,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  BarberBusyDay,
  BarberSchedule,
  CapacityMonth,
  LocationClosure,
  ResourceDay,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import type {
  ClientMoneyRecord,
  ClientStatsRecord,
} from '@creativo/domains/customers/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import type {
  AppointmentReadPorts,
  CallableClient,
  ClientStatsReadPorts,
  GatewayPorts,
  ScheduleExceptionPorts,
  SchedulingReadPorts,
  ShopDayReadPorts,
  StaffPermissionsReadPorts,
  StaffPermissionsStreamPorts,
  ScheduleWaitlistPorts,
  WaitlistReadPorts,
} from '@creativo/domains/scheduling/ports';
import type {
  CallableName,
  CallableWire,
} from '@creativo/domains/contracts/ports';
import { PagingSystem } from '@creativo/domains/foundation/systems';
import { applyDayExceptions } from '@creativo/domains/scheduling/pipelines';
import {
  byString,
  stream,
  FIXTURE_TIME_ZONE,
} from '@creativo/domains/contracts/testing';

/** The `BusyKey` a day-keyed document is stored under — its barber's on its shop day. */
function keyOf(day: Pick<BarberBusyDay, 'barberId' | 'localDate'>): BusyKey {
  return BusyKey.of(day.barberId, day.localDate);
}

/** What `memorySchedulingReadPorts` reads; every collection empty, the policy the default, when omitted. */
export type SchedulingReadState = {
  readonly busyDays: readonly BarberBusyDay[];
  readonly exceptions: readonly ScheduleException[];
  readonly schedules: readonly BarberSchedule[];
  readonly locations: readonly ShopLocation[];
  readonly resourceDays: readonly ResourceDay[];
  readonly closures: readonly LocationClosure[];
  readonly policy: BookingPolicy;
  readonly capacityMonths: readonly CapacityMonth[];
};

/**
 * `SCHEDULING_READ_PORTS` — the booking store's raw entity streams: a day's
 * busy blocks and exception by `BusyKey`, a roster by barber, a shop, the
 * policy (`BookingPolicy.DEFAULT` unless given) and a capacity month.
 */
export function memorySchedulingReadPorts(
  state: Partial<SchedulingReadState> = {},
): SchedulingReadPorts {
  return {
    observeBusyDay: (key) =>
      stream(
        () => (state.busyDays ?? []).find((day) => keyOf(day) === key) ?? null,
      ),
    observeExceptions: (key) =>
      stream(
        () =>
          (state.exceptions ?? []).find((entry) => keyOf(entry) === key) ??
          null,
      ),
    observeSchedule: (barberId) =>
      stream(
        () =>
          (state.schedules ?? []).find((entry) => entry.id === barberId) ??
          null,
      ),
    observeResourceDay: (id) =>
      stream(
        () => state.resourceDays?.find((entry) => entry.id === id) ?? null,
      ),
    observeLocationClosure: (id) =>
      stream(() => state.closures?.find((entry) => entry.id === id) ?? null),
    observeLocation: (locationId) =>
      stream(
        () =>
          (state.locations ?? []).find((entry) => entry.id === locationId) ??
          null,
      ),
    observePolicy: () => stream(() => state.policy ?? BookingPolicy.DEFAULT),
    observeCapacityMonth: (month) =>
      stream(
        () =>
          (state.capacityMonths ?? []).find((entry) => entry.id === month) ??
          null,
      ),
  };
}

/**
 * `STAFF_PERMISSIONS_PORTS` — the owner's cells, live: one answer, the
 * cells given (every default when omitted). A spec that changes the cells
 * mid-session drives a stream of its own.
 */
export function memoryStaffPermissionsStreamPorts(
  permissions: StaffPermissions = StaffPermissions.UNSET,
): StaffPermissionsStreamPorts {
  return {
    observeStaffPermissions: () => stream(() => permissions),
    observeStaffDirectory: () => stream(() => null),
  };
}

/**
 * `StaffPermissionsReadPorts` — the owner's cells as the settings adapter
 * answers them; every cell at its default when none are given (no
 * document).
 */
export function memoryStaffPermissionsPorts(
  permissions: StaffPermissions = StaffPermissions.UNSET,
): StaffPermissionsReadPorts {
  return { loadStaffPermissions: async () => Result.ok(permissions) };
}

/** `ShopDayReadPorts` over the rosters given — no busy day, no single-day exception. */
export function memoryShopDayReadPorts(
  schedules: readonly BarberSchedule[],
): ShopDayReadPorts {
  return {
    loadSchedule: async (barberId) =>
      Result.ok(schedules.find((schedule) => schedule.id === barberId) ?? null),
    loadBusyDay: async () => Result.ok(null),
    loadScheduleException: async () => Result.ok(null),
  };
}

/**
 * `SCHEDULE_EXCEPTION_PORTS` — the staff command over `exceptions`, written
 * IN PLACE: the stored body of every key (positions preserved, `null` when
 * absent) goes to `merge`; its answer replaces each key's document — `null`
 * deletes it — or its refusal writes nothing.
 */
export function memoryScheduleExceptionPorts(
  exceptions: ScheduleException[],
): ScheduleExceptionPorts {
  return {
    writeScheduleException: async (keys, merge) => {
      const stored = keys.map(
        (key) => exceptions.find((entry) => keyOf(entry) === key) ?? null,
      );
      const merged = merge(stored);
      if (!merged.ok) return merged;
      merged.value.forEach((next, i) => {
        const key = keys.at(i);
        const at = exceptions.findIndex((entry) => keyOf(entry) === key);
        if (next === null) {
          if (at >= 0) exceptions.splice(at, 1);
        } else if (at >= 0) {
          exceptions.splice(at, 1, next);
        } else {
          exceptions.push(next);
        }
      });
      return Result.ok(undefined);
    },
  };
}

/**
 * `setDayExceptions` as a spec's gateway script answers it
 * (`scriptedGatewayPorts`, under `Callables.SetDayExceptions`): the request
 * run as the pen it names through the SAME mapping the server callable
 * uses (`applyDayExceptions`), over an exception writer the spec owns —
 * `memoryScheduleExceptionPorts(exceptions)`, so a screen's block lands in
 * the array its read fake streams back. Every day is read in `zone`.
 *
 * What it leaves out is the server's own: who may (the stored account),
 * the barber records and the audit rows — `set-day-exceptions.pipeline`
 * and its spec. A pen's refusal answers as the callable's does: an invalid
 * request whose `serverErrorCode` is the refusal's code; a store failure
 * answers `PIPELINE_UNAVAILABLE`.
 */
export function memoryDayExceptionsCallable(
  ports: ScheduleExceptionPorts,
  zone: TimeZone = FIXTURE_TIME_ZONE,
): (
  input: DayExceptionsCall,
) => Promise<Result<DayExceptionsCall.Saved, PipelineError>> {
  return async (input) => {
    // Calendar replacement needs the ownership and busy documents, only available
    // to the full memoryTxPorts fake used by setDayExceptions and the showcase.
    if (input.dayExceptionsEdit === DayExceptionsEdit.Calendar) {
      return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
    }
    const written = await applyDayExceptions(ports)(input, () => zone);
    if (written.ok) {
      return Result.ok({ barberIds: DayExceptionsRequest.barberIds(input) });
    }
    const error = written.error;
    return Result.err(
      Tag.has(RepositoryErrorCode, error.errorCode)
        ? PipelineError.bare(PipelineErrorCode.Unavailable)
        : PipelineError.of(
            PipelineErrorCode.InvalidRequest,
            error.errorCode,
            null,
            null,
          ),
    );
  };
}

/** A visit's start instant, oldest first. */
function earliestFirst(a: Appointment, b: Appointment): number {
  return UtcEpochMs.compare(a.utcEpochMs, b.utcEpochMs) || byString(a.id, b.id);
}

/** What `memoryAppointmentReadPorts` adds to the visits it reads — nothing unreadable unless given. */
export type AppointmentReadScript = {
  /**
   * Per barber day, how many stored visits the read-time guard dropped —
   * the day's `unreadableCount` (OR-2); `0` for a key it does not name.
   */
  readonly unreadable: ReadonlyMap<BusyKey, number>;
};

/**
 * `APPOINTMENT_READ_PORTS` — the appointment readers over `appointments`:
 * one visit; a barber's day (`busyKeys` contains, every status, with the
 * script's `unreadableCount` for it — `0` unless given); an account's live
 * visits by start and its newest `limit` (`ownerUserId`); a client record's
 * history pages (`subjectCustomerIds` contains, newest first, the
 * same-instant boundary kept by `PagingSystem`); and the staff search
 * window — the `limitPerSide` nearest each side of `nowUtcMs`, merged
 * oldest first.
 */
export function memoryAppointmentReadPorts(
  appointments: readonly Appointment[],
  script: Partial<AppointmentReadScript> = {},
): AppointmentReadPorts {
  return {
    loadAppointment: async (id) =>
      Result.ok(appointments.find((entry) => entry.id === id) ?? null),
    observeAppointment: (id) =>
      stream(() => appointments.find((entry) => entry.id === id) ?? null),
    observeBarberDay: (key) =>
      stream(() => ({
        appointments: appointments.filter((entry) =>
          entry.busyKeys.includes(key),
        ),
        unreadableCount: script.unreadable?.get(key) ?? 0,
      })),
    observeUpcoming: (ownerUserId) =>
      stream(() =>
        appointments
          .filter(
            (entry) =>
              entry.ownerUserId === ownerUserId &&
              BookingLifecycle.isLive(entry),
          )
          .sort(earliestFirst),
      ),
    observeHistory: (ownerUserId, limit) =>
      stream(() =>
        appointments
          .filter((entry) => entry.ownerUserId === ownerUserId)
          .sort((a, b) => earliestFirst(b, a))
          .slice(0, PagingSystem.pageSize(limit)),
      ),
    pageClientHistory: async (subjectCustomerId, beforeUtcMs, limit) => {
      const newestFirst = appointments
        .filter(
          (entry) =>
            entry.subjectCustomerIds.includes(subjectCustomerId) &&
            (beforeUtcMs === null || entry.utcEpochMs < beforeUtcMs),
        )
        .sort((a, b) => earliestFirst(b, a));
      const size = PagingSystem.pageSize(limit);
      const step = PagingSystem.nextCursor(
        newestFirst.slice(0, size + 1),
        size,
        (entry: Appointment): UtcEpochMs => entry.utcEpochMs,
      );
      if (step.pageStep === PageStep.Page) {
        return Result.ok({
          appointments: step.rows,
          nextBeforeUtcMs: step.cursor,
        });
      }
      const page = PagingSystem.sameInstantBoundary(
        step.newer,
        newestFirst.filter((entry) => entry.utcEpochMs === step.boundary),
        (entry) => entry.id,
        newestFirst.some((entry) => entry.utcEpochMs < step.boundary),
        step.boundary,
      );
      return Result.ok({
        appointments: page.rows,
        nextBeforeUtcMs: page.cursor,
      });
    },
    searchAppointmentWindow: async (
      fromUtcMs,
      toUtcMs,
      nowUtcMs,
      capPerSide,
    ) => {
      const inRange = appointments.filter(
        (entry) => entry.utcEpochMs >= fromUtcMs && entry.utcEpochMs <= toUtcMs,
      );
      const pastAll = inRange
        .filter((entry) => entry.utcEpochMs < nowUtcMs)
        .sort((a, b) => earliestFirst(b, a));
      const upcomingAll = inRange
        .filter((entry) => entry.utcEpochMs >= nowUtcMs)
        .sort(earliestFirst);
      return Result.ok({
        appointments: [
          ...pastAll.slice(0, capPerSide),
          ...upcomingAll.slice(0, capPerSide),
        ].sort(earliestFirst),
        capped: pastAll.length > capPerSide || upcomingAll.length > capPerSide,
      });
    },
  };
}

/** The schedule date query returns each active request once, even across a week. */
export function memoryScheduleWaitlistPorts(
  requests: readonly WaitlistRequest[],
): ScheduleWaitlistPorts {
  return {
    observeScheduleWaitlist: (days) =>
      stream(() =>
        requests.filter(
          (request) =>
            WaitlistLifecycle.isWatching(request) &&
            request.localDates.some((day) => days.includes(day)),
        ),
      ),
  };
}

/** `WAITLIST_READ_PORTS` — an account's own requests, newest first (`createdAtUtcMs desc`). */
export function memoryWaitlistReadPorts(
  requests: readonly WaitlistRequest[],
): WaitlistReadPorts {
  return {
    loadWaitlistRequest: async (id) =>
      Result.ok(requests.find((entry) => entry.id === id) ?? null),
    observeMyWaitlistRequests: (ownerUserId) =>
      stream(() =>
        requests
          .filter((entry) => entry.ownerUserId === ownerUserId)
          .sort(
            (a, b) =>
              UtcEpochMs.compare(b.createdAtUtcMs, a.createdAtUtcMs) ||
              byString(b.id, a.id),
          ),
      ),
  };
}

/** What `memoryClientStatsReadPorts` reads — the stats pairs, keyed by their client record. */
export type ClientStatsReadState = {
  readonly stats: readonly ClientStatsRecord[];
  readonly money: readonly ClientMoneyRecord[];
};

/**
 * `CLIENT_STATS_READ_PORTS` — `clientStats/{customerId}`, its
 * `restricted/money` (matched by the body's `customerId`), the records of
 * one screenful by id, and the document-id pages: one record more than asked
 * is read and never handed over, the cursor the page's last id while somebody
 * is left.
 */
export function memoryClientStatsReadPorts(
  state: Partial<ClientStatsReadState> = {},
): ClientStatsReadPorts {
  return {
    loadClientStats: async (customerId) =>
      Result.ok(
        (state.stats ?? []).find((entry) => entry.id === customerId) ?? null,
      ),
    listClientStats: async (customerIds) =>
      Result.ok(
        (state.stats ?? []).filter((entry) => customerIds.includes(entry.id)),
      ),
    loadClientMoney: async (customerId) =>
      Result.ok(
        (state.money ?? []).find((entry) => entry.customerId === customerId) ??
          null,
      ),
    pageClientStats: async (afterCustomerId, limit) => {
      const size = PagingSystem.pageSize(limit);
      const read = [...(state.stats ?? [])]
        .sort((a, b) => byString(a.id, b.id))
        .filter(
          (entry) => afterCustomerId === null || entry.id > afterCustomerId,
        )
        .slice(0, size + 1);
      const step = PagingSystem.nextCursor(
        read,
        size,
        (entry): CustomerId => entry.id,
      );
      return Result.ok(
        step.pageStep === PageStep.Page
          ? { records: step.rows, nextAfterCustomerId: step.cursor }
          : { records: read.slice(0, size), nextAfterCustomerId: null },
      );
    },
  };
}

/** One callable `scriptedGatewayPorts` was dialled with, in order. */
export type GatewayCall = {
  readonly callable: CallableName;
  readonly input: unknown;
};

/** Per callable, its answer to an input — a callable the script names nothing for is `PIPELINE_UNKNOWN`. */
export type GatewayScript = {
  readonly [N in CallableName]?: (
    input: CallableWire[N]['input'],
  ) =>
    | Result<CallableWire[N]['answer'], PipelineError>
    | Promise<Result<CallableWire[N]['answer'], PipelineError>>;
};

/**
 * `GATEWAY_PORTS` — the typed `callableClient` over a script, recording
 * every call (name and input) in the spec's `calls` array. A callable the
 * script does not answer fails `PIPELINE_UNKNOWN` (recorded too).
 */
export function scriptedGatewayPorts(
  script: GatewayScript = {},
  calls: GatewayCall[] = [],
): GatewayPorts {
  const answerOf = (
    callable: CallableName,
    input: unknown,
  ): Promise<Result<unknown, PipelineError>> => {
    calls.push({ callable, input });
    const handler = script[callable] as
      | ((
          input: unknown,
        ) =>
          | Result<unknown, PipelineError>
          | Promise<Result<unknown, PipelineError>>)
      | undefined;
    return handler === undefined
      ? Promise.resolve(
          Result.err(PipelineError.bare(PipelineErrorCode.Unknown)),
        )
      : Promise.resolve(handler(input));
  };
  const callableClient = (<N extends CallableName>(name: N) =>
    (input: CallableWire[N]['input']) =>
      answerOf(name, input) as Promise<
        Result<CallableWire[N]['answer'], PipelineError>
      >) as CallableClient;
  return { callableClient };
}
