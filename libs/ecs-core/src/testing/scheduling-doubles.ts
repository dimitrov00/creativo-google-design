import {
  BarberStatus,
  BookingLifecycle,
  BookingPolicy,
  LocationStatus,
  PageStep,
  ServiceStatus,
  StaffPermissions,
} from '@core/components';
import {
  BusyKey,
  type CustomerId,
  type OperationId,
  Result,
  UtcEpochMs,
} from '@core/primitives';
import type {
  Appointment,
  AuditEntry,
  Barber,
  BarberBusyDay,
  BarberSchedule,
  CapacityMonth,
  ClientMoneyRecord,
  ClientStatsRecord,
  ScheduleException,
  Service,
  ServiceCategory,
  ShopLocation,
  WaitlistRequest,
} from '@core/entities';
import type {
  AppointmentReadPorts,
  AuditReadPorts,
  AuditTimelinePage,
  CatalogReadPorts,
  ClientStatsReadPorts,
  ScheduleExceptionPorts,
  SchedulingReadPorts,
  StaffPermissionsStreamPorts,
  WaitlistReadPorts,
} from '@core/ports';
import { AuditSystem, PagingSystem } from '@core/systems';
import { bySortOrder, byString, stream } from './port-double-helpers';

/** The `BusyKey` a day-keyed document is stored under — its barber's on its shop day. */
function keyOf(day: Pick<BarberBusyDay, 'barberId' | 'localDate'>): BusyKey {
  return BusyKey.of(day.barberId, day.localDate);
}

// ── Scheduling ───────────────────────────────────────────────────────────

/** What `memorySchedulingReadPorts` reads; every collection empty, the policy the default, when omitted. */
export type SchedulingReadState = {
  readonly busyDays: readonly BarberBusyDay[];
  readonly exceptions: readonly ScheduleException[];
  readonly schedules: readonly BarberSchedule[];
  readonly locations: readonly ShopLocation[];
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
  return { observeStaffPermissions: () => stream(() => permissions) };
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

/** `WAITLIST_READ_PORTS` — an account's own requests, newest first (`createdAtUtcMs desc`). */
export function memoryWaitlistReadPorts(
  requests: readonly WaitlistRequest[],
): WaitlistReadPorts {
  return {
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
 * `restricted/money` (matched by the body's `customerId`), and the
 * document-id pages: one record more than asked is read and never handed
 * over, the cursor the page's last id while somebody is left.
 */
export function memoryClientStatsReadPorts(
  state: Partial<ClientStatsReadState> = {},
): ClientStatsReadPorts {
  return {
    loadClientStats: async (customerId) =>
      Result.ok(
        (state.stats ?? []).find((entry) => entry.id === customerId) ?? null,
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

// ── Audit trail ──────────────────────────────────────────────────────────

/** Newest first, a tie by id descending — the order `recordedAtUtcMs desc` reads in. */
function newestRowFirst(a: AuditEntry, b: AuditEntry): number {
  return (
    UtcEpochMs.compare(b.recordedAtUtcMs, a.recordedAtUtcMs) ||
    byString(b.id, a.id)
  );
}

/**
 * `AUDIT_READ_PORTS` (audit-hardening WS-7) over the given rows, as an
 * admin reads them: each timeline the rows whose `field` equals the key,
 * strictly older than the cursor, newest first, one row more than the page
 * read to know whether anything older is left, the same-instant boundary
 * kept by `PagingSystem` (an act's fan-out rows share its instant); one
 * operation's rows (`auditOperationId ==`, at most 50) in
 * `AuditSystem.chronological` order.
 */
export function memoryAuditReadPorts(
  rows: readonly AuditEntry[],
): AuditReadPorts {
  const timeline =
    (matches: (row: AuditEntry, key: string) => boolean) =>
    async (
      key: string,
      beforeRecordedAtUtcMs: UtcEpochMs | null,
      limit: number,
    ): Promise<Result.Ok<AuditTimelinePage>> => {
      const newestFirst = rows
        .filter(
          (row) =>
            matches(row, key) &&
            (beforeRecordedAtUtcMs === null ||
              row.recordedAtUtcMs < beforeRecordedAtUtcMs),
        )
        .sort(newestRowFirst);
      const size = PagingSystem.pageSizeOf(limit);
      const step = PagingSystem.nextCursor(
        newestFirst.slice(0, size + 1),
        size,
        (row: AuditEntry): UtcEpochMs => row.recordedAtUtcMs,
      );
      if (step.pageStep === PageStep.Page) {
        return Result.ok({ rows: step.rows, cursor: step.cursor });
      }
      return Result.ok(
        PagingSystem.sameInstantBoundary(
          step.newer,
          newestFirst.filter((row) => row.recordedAtUtcMs === step.boundary),
          (row) => row.id,
          newestFirst.some((row) => row.recordedAtUtcMs < step.boundary),
          step.boundary,
        ),
      );
    };
  return {
    // A field equality, as the store reads it: a row whose variant has no
    // such field never matches.
    pageAuditByTargetCustomer: timeline(
      (row, key) => 'targetCustomerId' in row && row.targetCustomerId === key,
    ),
    pageAuditByTargetUser: timeline(
      (row, key) => 'targetUserId' in row && row.targetUserId === key,
    ),
    pageAuditByResource: timeline((row, key) => row.resourceId === key),
    pageAuditByActorUser: timeline(
      (row, key) => 'actorUserId' in row && row.actorUserId === key,
    ),
    pageAuditByActorAdmin: timeline(
      (row, key) => 'actorAdminUserId' in row && row.actorAdminUserId === key,
    ),
    auditRowsForOperation: async (operationId: OperationId) =>
      Result.ok(
        AuditSystem.chronological(
          rows.filter((row) => row.auditOperationId === operationId),
        ).slice(0, 50),
      ),
  };
}

// ── Catalogue ────────────────────────────────────────────────────────────

/** What `memoryCatalogReadPorts` reads; every collection empty when omitted. */
export type CatalogReadState = {
  readonly services: readonly Service[];
  readonly barbers: readonly Barber[];
  readonly categories: readonly ServiceCategory[];
  readonly locations: readonly ShopLocation[];
};

/**
 * `CATALOG_PORTS` — the four live streams: ACTIVE services, PUBLIC barbers,
 * every category, ACTIVE shops — each by `sortOrder`.
 */
export function memoryCatalogReadPorts(
  state: Partial<CatalogReadState> = {},
): CatalogReadPorts {
  return {
    observeServices: () =>
      stream(() =>
        (state.services ?? [])
          .filter((entry) => entry.serviceStatus === ServiceStatus.Active)
          .sort(bySortOrder),
      ),
    observeBarbers: () =>
      stream(() =>
        (state.barbers ?? [])
          .filter((entry) => entry.barberStatus === BarberStatus.Public)
          .sort(bySortOrder),
      ),
    observeCategories: () =>
      stream(() => [...(state.categories ?? [])].sort(bySortOrder)),
    observeLocations: () =>
      stream(() =>
        (state.locations ?? [])
          .filter((entry) => entry.locationStatus === LocationStatus.Active)
          .sort(bySortOrder),
      ),
  };
}
