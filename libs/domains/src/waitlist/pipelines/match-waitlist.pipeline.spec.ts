import { describe, expect, it } from 'vitest';
import {
  cancelWaitlist,
  expireWaitlistOffers,
} from './cancel-waitlist.pipeline';
import { recordWaitlistDelivery } from './record-waitlist-delivery.pipeline';
import {
  AttemptOutcome,
  type DocBody,
  WriteOp,
} from '@creativo/domains/contracts/components';
import {
  BlockKind,
  MinuteBlock,
  MinuteRange,
} from '@creativo/domains/foundation/components';
import {
  BookingPolicy,
  type BookingCart,
} from '@creativo/domains/booking/components';
import {
  DayWindows,
  LocationStatus,
  ScheduleVersion,
  ShiftSegment,
} from '@creativo/domains/scheduling/components';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import { WaitlistLifecycle } from '@creativo/domains/waitlist/components';
import {
  BarberBusyDayId,
  BarberId,
  CartLineId,
  LocationId,
  NotificationId,
  Result,
  ScheduleExceptionId,
  SeatKeyText,
  UserId,
  UtcEpochMs,
  WaitlistRequestId,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import type { Barber } from '@creativo/domains/team/entities';
import type {
  BarberBusyDay,
  BarberSchedule,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  bodyOf,
  endMinute,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  fixtureHash,
  localDate,
  memoryReadTx,
  memoryStore,
  memoryTxPorts,
  unwrapOk,
  minute,
  recordingTelemetry,
} from '@creativo/domains/contracts/testing';
import {
  barberFixture,
  barberScheduleFixture,
  locationFixture,
  memoryLoadBusyDay,
  minuteCount,
  scheduleExceptionFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import {
  matchWaitlist,
  waitlistMatchNotificationId,
} from './match-waitlist.pipeline';

/*
 * The waitlist matcher (`match-waitlist.ts`, `load-day-availability.ts`):
 * a freed shop day is searched ONCE for every request watching it — every
 * barber rostered that day at a LISTED shop, busy padded by their own
 * turnaround — and a match is ONE plan, re-read and conditioned on the
 * request still being `OPEN`: the notification under its deterministic id
 * and the `MATCHED` transition. The search itself is `WaitlistSystem.match`'s
 * spec; this one asserts what the pipeline reads, the snapshot it searches
 * (through what it sends) and every plan that reached the commit.
 */

const IVAN = FIXTURE_IDS.barber;
const NIKO = BarberId.of('b-niko');
const PETAR = BarberId.of('b-petar');
const CENTRE = FIXTURE_IDS.location;
const MLADOST = LocationId.of('loc-mladost');
const OWNER = FIXTURE_IDS.client;
/** Tuesday — a day ahead of the pinned Monday 09:00, clear of the lead time. */
const DAY = localDate('2026-09-29');
const EARLIER = UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -86_400_000);

const CART: BookingCart = {
  cartSeats: [
    {
      seatKey: SeatKeyText.of('self'),
      lines: [
        {
          lineId: CartLineId.of('line-1'),
          seatKey: SeatKeyText.of('self'),
          serviceId: FIXTURE_IDS.service,
          variantId: null,
          barberId: null,
          locationId: null,
        },
      ],
    },
  ],
  cartNextSequence: 1,
};

function requestFixture(
  id: string,
  overrides: Partial<WaitlistRequest> = {},
): WaitlistRequest {
  return {
    id: WaitlistRequestId.of(id),
    ownerUserId: OWNER,
    locationId: null,
    localDates: [DAY],
    utcEpochMs: ZonedTimeSystem.startOfLocalDay(DAY, FIXTURE_TIME_ZONE),
    createdAtUtcMs: EARLIER,
    offerLocationId: null,
    offerLocalDate: null,
    offerExpiresAtUtcMs: null,
    offerSeats: [],
    ...CART,
    flexibleDays: [
      DayWindows.of(DAY, [MinuteRange.of(minute(600), endMinute(720))]),
    ],
    ...WaitlistLifecycle.open(EARLIER),
    ...overrides,
  };
}

/** A Tuesday roster at the given segments. */
function tuesdayRoster(
  barberId: BarberId,
  segments: readonly ShiftSegment[],
  turnaround = 0,
): BarberSchedule {
  const version: ScheduleVersion = {
    seq: 1,
    effectiveFromLocalDate: localDate('2026-01-01'),
    effectiveToLocalDate: null,
    segments,
    breaks: [],
  };
  return {
    id: barberId,
    turnaroundMinutes: minuteCount(turnaround),
    versions: [version],
    writeOperationId: null,
  };
}

const segment = (locationId: LocationId, from: number, to: number) =>
  ShiftSegment.of(Weekday.Tue, locationId, minute(from), endMinute(to));

function busyBlocks(barberId: BarberId, ...spans: [number, number][]) {
  const day: BarberBusyDay = {
    id: BarberBusyDayId.of(BusyKey.of(barberId, DAY)),
    barberId,
    localDate: DAY,
    utcEpochMs: ZonedTimeSystem.startOfLocalDay(DAY, FIXTURE_TIME_ZONE),
    holds: [],
    blocks: spans.map(([from, to]) =>
      MinuteBlock.of(minute(from), endMinute(to), BlockKind.Busy),
    ),
  };
  return { path: [Collections.BarberBusy, day.id], body: bodyOf(day) };
}

type World = {
  readonly watching: readonly WaitlistRequest[];
  readonly at?: UtcEpochMs;
  /** The requests as the transaction reads them — the watched ones unless said. */
  readonly stored?: readonly WaitlistRequest[];
  readonly locations?: readonly ShopLocation[];
  readonly barbers?: readonly Barber[];
  readonly schedules?: readonly BarberSchedule[];
  readonly exceptions?: readonly ScheduleException[];
  readonly busy?: readonly {
    readonly path: readonly string[];
    readonly body: DocBody;
  }[];
  readonly extra?: readonly {
    readonly path: readonly string[];
    readonly body: DocBody;
  }[];
  readonly recent?: (
    requestId: WaitlistRequestId,
  ) => Result<boolean, RepositoryError>;
  /** A busy day's read as scripted — `null`: as stored. */
  readonly busyDay?: (
    key: BusyKey,
  ) => Result<BarberBusyDay | null, RepositoryError> | null;
  /** The nth commit (from 1) as scripted — `null`: the store's own transaction. */
  readonly commitAttempt?: (
    attempt: number,
  ) => Promise<Result<never, RepositoryError>> | null;
};

/**
 * Whose "now" decides past days, lead times and lapses (Law 7.2, F-4): the
 * default location's — the fixture shop, on `FIXTURE_TIME_ZONE`.
 */
const ZONE_PORTS = {
  ...memoryLocationLoadPorts(
    memoryProgramsWorld({ locations: [locationFixture()] }),
  ),
  ...memoryDefaultLocationPorts(),
};

function rig(world: World) {
  const store = memoryStore([
    ...(world.stored ?? world.watching).map((request) => ({
      path: [Collections.WaitlistRequests, request.id],
      body: bodyOf(request),
    })),
    ...(world.locations ?? [locationFixture()]).map((doc) => ({
      path: [Collections.Locations, doc.id],
      body: bodyOf(doc),
    })),
    ...(world.schedules ?? [barberScheduleFixture()]).map((doc) => ({
      path: [Collections.BarberSchedules, doc.id],
      body: bodyOf(doc),
    })),
    ...(world.exceptions ?? []).map((doc) => ({
      path: [Collections.ScheduleExceptions, doc.id],
      body: bodyOf(doc),
    })),
    ...(world.barbers ?? [barberFixture()]).map((doc) => ({
      path: [Collections.Barbers, doc.id],
      body: bodyOf(doc),
    })),
    ...[serviceFixture({ offerings: [], locationIds: [] })].map((doc) => ({
      path: [Collections.Services, doc.id],
      body: bodyOf(doc),
    })),
    ...(world.busy ?? []),
    ...(world.extra ?? []),
  ]);
  const tx = memoryTxPorts(store, {
    hash: fixtureHash,
    nowUtcMs: () => world.at ?? FIXTURE_NOW_UTC_MS,
  });
  const telemetry = recordingTelemetry();
  const calls = { policy: 0, open: 0, catalogue: 0, cooldown: 0 };
  const schedules = new Map(
    (world.schedules ?? [barberScheduleFixture()]).map((s) => [s.id, s]),
  );
  const exceptions = new Map(
    (world.exceptions ?? []).map((e) => [String(e.id), e]),
  );
  const storedBusyDay = memoryLoadBusyDay(store);
  let commits = 0;
  const run = matchWaitlist({
    ...tx,
    ...telemetry,
    ...ZONE_PORTS,
    commit: (read, decide) => {
      commits += 1;
      return world.commitAttempt?.(commits) ?? tx.commit(read, decide);
    },
    loadPolicy: async () => {
      calls.policy += 1;
      return Result.ok(BookingPolicy.DEFAULT);
    },
    loadOpenWaitlist: async (day) => {
      calls.open += 1;
      return Result.ok(
        world.watching.filter((request) => request.localDates.includes(day)),
      );
    },
    loadListedCatalog: async () => {
      calls.catalogue += 1;
      return Result.ok({
        services: [serviceFixture({ offerings: [], locationIds: [] })],
        locations: world.locations ?? [locationFixture()],
        barbers: world.barbers ?? [barberFixture()],
      });
    },
    loadSchedule: async (barberId) =>
      Result.ok(schedules.get(barberId) ?? null),
    loadScheduleException: async (key) =>
      Result.ok(exceptions.get(key) ?? null),
    loadBusyDay: async (key) => world.busyDay?.(key) ?? storedBusyDay(key),
    hasRecentNotification: async (_user, _topic, requestId) => {
      calls.cooldown += 1;
      return world.recent?.(requestId) ?? Result.ok(false);
    },
  });
  return { store, tx, telemetry, calls, run };
}

const command = { localDate: DAY };

/** An answer nothing failed in. */
const NO_FAILURE = { failures: [], attemptFailure: null } as const;

/** The plan a match on `DAY` at `startMinutes` writes for `request`. */
function matchPlan(request: WaitlistRequest, startMinutes: number) {
  const notificationId = waitlistMatchNotificationId(
    request.id,
    DAY,
    fixtureHash,
  );
  return [
    WriteOp.create(
      [
        Collections.Users,
        request.ownerUserId,
        Subcollections.Notifications,
        notificationId,
      ],
      {
        sentAtUtcMs: FIXTURE_NOW_UTC_MS,
        readAtUtcMs: null,
        notificationTopic: NotificationTopic.WaitlistMatch,
        waitlistRequestId: request.id,
        localDate: DAY,
        startMinutes: minute(startMinutes),
      },
    ),
    expect.objectContaining({
      path: [Collections.BarberBusy, expect.any(String)],
      body: expect.objectContaining({
        holds: expect.arrayContaining([
          expect.objectContaining({
            startMinutes: minute(startMinutes),
            expiresAtUtcMs: FIXTURE_NOW_UTC_MS + 300000,
          }),
        ]),
      }),
    }),
    expect.objectContaining({
      path: [Collections.WaitlistRequests, request.id],
      fields: expect.objectContaining({
        waitlistStatus: WaitlistStatus.Matched,
        waitlistStatusAtUtcMs: FIXTURE_NOW_UTC_MS,
        offerLocalDate: DAY,
        offerExpiresAtUtcMs: FIXTURE_NOW_UTC_MS + 300000,
        offerSeats: expect.arrayContaining([
          expect.objectContaining({ startMinutes: minute(startMinutes) }),
        ]),
      }),
    }),
    expect.objectContaining({
      path: [Collections.WaitlistOutcomes, request.id],
      body: expect.objectContaining({
        rounds: [
          expect.objectContaining({ offeredAtUtcMs: FIXTURE_NOW_UTC_MS }),
        ],
      }),
    }),
  ];
}

/** The start each sent notification names, by request. */
function sentStarts(tx: ReturnType<typeof rig>['tx']): readonly number[] {
  const starts: number[] = [];
  for (const plan of tx.plans) {
    for (const write of plan) {
      if (write.writeAction === 'CREATE') {
        starts.push(Number(write.body['startMinutes']));
      }
    }
  }
  return starts;
}

describe('matchWaitlist — one plan per match', () => {
  it.each([299_999, 300_000])(
    'uses the winning cancellation attempt when a hold intervenes and the retry lands %i ms after the offer',
    async (offset) => {
      const request = requestFixture('wl_1');
      const { run, tx, store } = rig({ watching: [request] });
      const offeredAtUtcMs = FIXTURE_NOW_UTC_MS;
      const closedAtUtcMs = UtcEpochMs.plusMs(offeredAtUtcMs, offset);
      let clock = UtcEpochMs.plusMs(offeredAtUtcMs, -1);
      const cancel = cancelWaitlist({
        nowUtcMs: () => clock,
        commit: async (read, decide) => {
          // The first attempt saw OPEN. Discard its plan as Firestore would
          // when a concurrent matcher commits a hold before the owner writes.
          expect(decide(await read(memoryReadTx(store))).ok).toBe(true);
          expect(unwrapOk(await run(command)).notifiedRequestIds).toEqual([
            request.id,
          ]);
          clock = closedAtUtcMs;
          return tx.commit(read, decide);
        },
      });
      const cmd = { ownerUserId: request.ownerUserId, requestId: request.id };
      expect(unwrapOk(await cancel(cmd))).toEqual({ requestId: request.id });
      const history = store.get(
        Collections.WaitlistOutcomes + '/' + request.id,
      );
      expect(history?.['rounds']).toMatchObject([
        {
          offeredAtUtcMs,
          closedAtUtcMs,
          appointmentId: null,
          expiresAtUtcMs: UtcEpochMs.plusMs(offeredAtUtcMs, 300_000),
        },
      ]);
      const guard = StoredDocumentSystem.guardOf(Collections.WaitlistOutcomes);
      expect(guard?.({ id: request.id, ...history }).ok).toBe(true);
      expect(
        store.get(Collections.WaitlistRequests + '/' + request.id),
      ).toMatchObject({
        waitlistStatus: WaitlistStatus.Cancelled,
        waitlistStatusAtUtcMs: closedAtUtcMs,
      });
      expect(
        store.get(Collections.BarberBusy + '/' + BusyKey.of(IVAN, DAY)),
      ).toMatchObject({ holds: [] });
    },
  );

  it('records only the exact delivery, never revives erased evidence or downgrades an accepted push', async () => {
    const request = requestFixture('wl_1');
    const { run, tx, store } = rig({ watching: [request] });
    expect(unwrapOk(await run(command)).notifiedRequestIds).toEqual([
      request.id,
    ]);
    const path = Collections.WaitlistOutcomes + '/' + request.id;
    const notice = {
      id: NotificationId.of(
        waitlistMatchNotificationId(request.id, DAY, fixtureHash),
      ),
      sentAtUtcMs: FIXTURE_NOW_UTC_MS,
      readAtUtcMs: null,
      notificationTopic: NotificationTopic.WaitlistMatch,
      waitlistRequestId: request.id,
      localDate: DAY,
      startMinutes: minute(600),
    };
    const record = recordWaitlistDelivery(tx);
    const none = { pushed: 0, gone: 0, failed: 0 };
    const rejected = { ...none, failed: 1 };
    const accepted = { ...rejected, pushed: 1 };
    const owner = request.ownerUserId;
    await record(owner, notice, none);
    await record(UserId.of('another'), notice, accepted);
    await record(
      owner,
      { ...notice, sentAtUtcMs: UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -1) },
      accepted,
    );
    expect(store.get(path)?.['rounds']).toMatchObject([{ pushAccepted: null }]);
    await record(owner, notice, rejected);
    expect(store.get(path)?.['rounds']).toMatchObject([
      { pushAccepted: false },
    ]);
    await record(owner, notice, accepted);
    await record(owner, notice, rejected);
    expect(store.get(path)?.['rounds']).toMatchObject([{ pushAccepted: true }]);
    store.delete(path);
    await record(owner, notice, accepted);
    expect(store.has(path)).toBe(false);
  });

  it('tells the owner in ONE plan: the notification under its deterministic id and the MATCHED transition, conditioned on an OPEN re-read', async () => {
    const request = requestFixture('wl_1');
    const { tx, run } = rig({ watching: [request] });
    expect(await run(command)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [request.id],
        expiredRequestIds: [],
        ...NO_FAILURE,
      },
    });
    expect(tx.plans).toEqual([matchPlan(request, 600)]);
    expect(tx.transactions[0]?.reads).toEqual(
      expect.arrayContaining([
        [Collections.WaitlistRequests, request.id],
        [Collections.BarberBusy, BusyKey.of(IVAN, DAY)],
        [Collections.ScheduleExceptions, BusyKey.of(IVAN, DAY)],
      ]),
    );
    expect(waitlistMatchNotificationId(request.id, DAY, fixtureHash)).toBe(
      fixtureHash(`wl_match${request.id}${DAY}`),
    );
  });

  it('releases other chairs after a failed transaction and retries only the outstanding request', async () => {
    const { run, tx, store } = rig({
      watching: [
        requestFixture('wl_1'),
        requestFixture('wl_2', { ownerUserId: UserId.of('next-owner') }),
      ],
    });
    expect(unwrapOk(await run(command)).notifiedRequestIds).toHaveLength(2);
    const failed = RepositoryError.readFailed(
      'waitlistRequests',
      'unavailable',
    );
    const nowUtcMs = () => UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 300_000);
    let commits = 0;
    const result = await expireWaitlistOffers({
      nowUtcMs,
      commit: (read, decide) =>
        ++commits === 2
          ? Promise.resolve(Result.err(failed))
          : tx.commit(read, decide),
    })();
    expect(result).toEqual(Result.err(failed));
    const key = [Collections.BarberBusy, BusyKey.of(IVAN, DAY)].join('/');
    expect(store.get(key)?.['holds']).toHaveLength(1);
    expect((await expireWaitlistOffers({ ...tx, nowUtcMs })()).ok).toBe(true);
    expect(store.get(key)?.['holds']).toEqual([]);
  });

  it('recovers after a missed sweep and hands the chair to the next client exactly once', async () => {
    const first = requestFixture('wl_1');
    const second = requestFixture('wl_2', {
      ownerUserId: UserId.of('next-owner'),
    });
    const { run, tx, store } = rig({ watching: [first] });
    expect(unwrapOk(await run(command)).notifiedRequestIds).toEqual([first.id]);
    const key = [Collections.BarberBusy, BusyKey.of(IVAN, DAY)];
    const request = [Collections.WaitlistRequests, first.id].join('/');
    const sweep = (ms: number) =>
      expireWaitlistOffers({
        ...tx,
        nowUtcMs: () => UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, ms),
      })();
    expect((await sweep(299_999)).ok).toBe(true);
    expect(store.get(request)?.['waitlistStatus']).toBe(WaitlistStatus.Matched);
    // Miss several one-minute runs. The first catch-up clears the original hold.
    const late = UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 900_000);
    expect((await sweep(900_000)).ok).toBe(true);
    expect(store.get(request)).toMatchObject({
      waitlistStatus: WaitlistStatus.Open,
      offerSeats: [],
      offerExpiresAtUtcMs: null,
    });
    const reopened = store.get(key.join('/'));
    expect(reopened).toMatchObject({ holds: [] });
    expect((await sweep(960_000)).ok).toBe(true);
    expect(store.get(key.join('/'))).toEqual(reopened);
    const next = rig({
      watching: [
        requestFixture('wl_1', { waitlistStatusAtUtcMs: late }),
        second,
      ],
      at: late,
      recent: (id) => Result.ok(id === first.id),
      busy: [{ path: key, body: reopened! }],
    });
    expect(unwrapOk(await next.run(command)).notifiedRequestIds).toEqual([
      second.id,
    ]);
    expect(unwrapOk(await next.run(command)).notifiedRequestIds).toEqual([]);
    expect(next.store.get(key.join('/'))?.['holds']).toHaveLength(1);
  });

  it('plans nothing when the request is no longer OPEN in the transaction', async () => {
    const request = requestFixture('wl_1');
    const { tx, run } = rig({
      watching: [request],
      stored: [{ ...request, waitlistStatus: WaitlistStatus.Matched }],
    });
    expect(await run(command)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [],
        expiredRequestIds: [],
        ...NO_FAILURE,
      },
    });
    expect(tx.plans).toEqual([[]]);
  });

  it('notifies once across two overlapping deliveries of one freed day', async () => {
    const request = requestFixture('wl_1');
    const { tx, store, run } = rig({ watching: [request] });
    await run(command);
    await run(command);
    expect(tx.plans).toEqual([matchPlan(request, 600), []]);
    const inbox = [...store.keys()].filter((path) =>
      path.startsWith(`${Collections.Users}/${OWNER}/`),
    );
    expect(inbox).toHaveLength(1);
  });

  it('reads a notification already there as told — the deterministic id’s replay, never a second message', async () => {
    const request = requestFixture('wl_1');
    const told = matchPlan(request, 600)[0] as WriteOp.Create;
    const { tx, telemetry, run } = rig({
      watching: [request],
      extra: [{ path: told.path, body: told.body }],
    });
    expect(await run(command)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [],
        expiredRequestIds: [],
        ...NO_FAILURE,
      },
    });
    expect(tx.plans).toEqual([]);
    expect(telemetry.lines).toEqual([]);
  });

  it('keeps the cross-day cooldown: a person told within six hours is not told again', async () => {
    const { tx, calls, run } = rig({
      watching: [requestFixture('wl_1')],
      recent: () => Result.ok(true),
    });
    await run(command);
    expect(calls.cooldown).toBe(1);
    expect(tx.transactions).toEqual([]);
  });

  it('asks nobody about a day nothing fits — no cooldown probe, no transaction', async () => {
    const { tx, calls, run } = rig({
      watching: [requestFixture('wl_1')],
      busy: [busyBlocks(IVAN, [540, 1080])],
    });
    await run(command);
    expect(calls.cooldown).toBe(0);
    expect(tx.transactions).toEqual([]);
  });

  it('reads nothing past the open requests when nobody watches the day', async () => {
    const { calls, run } = rig({ watching: [] });
    await run(command);
    expect(calls).toEqual({ policy: 1, open: 1, catalogue: 0, cooldown: 0 });
  });

  it('loads the day ONCE for every request watching it, and one request’s failure costs the others nothing', async () => {
    const first = requestFixture('wl_1');
    const second = requestFixture('wl_2', {
      ownerUserId: UserId.of('u-other'),
    });
    const failure = RepositoryError.readFailed(
      'users/x/notifications',
      'unavailable',
    );
    const { tx, telemetry, calls, run } = rig({
      watching: [first, second],
      recent: (id) =>
        id === first.id ? Result.err(failure) : Result.ok(false),
    });
    expect(await run(command)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [second.id],
        expiredRequestIds: [],
        failures: [failure],
        attemptFailure: {
          error: failure,
          failureCode: 'unavailable',
          attemptOutcome: AttemptOutcome.Transient,
        },
      },
    });
    expect(calls.catalogue).toBe(1);
    expect(tx.plans).toEqual([matchPlan(second, 600)]);
    expect(telemetry.lines).toEqual([
      {
        level: 'error',
        msg: 'waitlist match failed',
        fields: { requestId: first.id, error: failure },
      },
    ]);
  });

  it('answers a zone it cannot read as its store failure, before reading anything else (4A-2 (e))', async () => {
    const failed = RepositoryError.readFailed('locations/loc-center', 'down');
    const tx = memoryTxPorts(memoryStore());
    const run = matchWaitlist({
      ...tx,
      ...recordingTelemetry(),
      ...memoryDefaultLocationPorts(),
      loadLocation: async () => Result.err(failed),
      loadPolicy: async () => {
        throw new Error('nothing past the zone is read');
      },
      loadOpenWaitlist: async () => {
        throw new Error('nothing past the zone is read');
      },
      loadListedCatalog: async () =>
        Result.ok({ services: [], locations: [], barbers: [] }),
      loadSchedule: async () => Result.ok(null),
      loadScheduleException: async () => Result.ok(null),
      loadBusyDay: async () => Result.ok(null),
      hasRecentNotification: async () => Result.ok(false),
    });
    expect(await run(command)).toEqual(Result.err(failed));
    expect(tx.transactions).toEqual([]);
  });

  it('answers a policy it cannot read before loading anything else', async () => {
    const failure = RepositoryError.readFailed(
      'settings/bookingPolicy',
      'unavailable',
    );
    const tx = memoryTxPorts(memoryStore());
    const run = matchWaitlist({
      ...tx,
      ...recordingTelemetry(),
      ...ZONE_PORTS,
      loadPolicy: async () => Result.err(failure),
      loadOpenWaitlist: async () => {
        throw new Error('nothing past the policy is read');
      },
      loadListedCatalog: async () =>
        Result.ok({ services: [], locations: [], barbers: [] }),
      loadSchedule: async () => Result.ok(null),
      loadScheduleException: async () => Result.ok(null),
      loadBusyDay: async () => Result.ok(null),
      hasRecentNotification: async () => Result.ok(false),
    });
    expect(await run(command)).toEqual({ ok: false, error: failure });
  });
});

describe('matchWaitlist — the busy the grid sees', () => {
  it('pads each barber by their OWN turnaround before searching', async () => {
    const padded = rig({
      watching: [requestFixture('wl_1')],
      schedules: [tuesdayRoster(IVAN, [segment(CENTRE, 600, 720)], 10)],
      busy: [busyBlocks(IVAN, [600, 630])],
    });
    await padded.run(command);
    // 10:00–10:30 busy, 10 minutes reset after it: the first start is 10:40.
    expect(sentStarts(padded.tx)).toEqual([640]);

    const unpadded = rig({
      watching: [requestFixture('wl_1')],
      schedules: [tuesdayRoster(IVAN, [segment(CENTRE, 600, 720)], 0)],
      busy: [busyBlocks(IVAN, [600, 630])],
    });
    await unpadded.run(command);
    expect(sentStarts(unpadded.tx)).toEqual([630]);
  });

  it('reads a published exception before building the windows — a closed day offers nothing', async () => {
    const { tx, run } = rig({
      watching: [requestFixture('wl_1')],
      exceptions: [
        scheduleExceptionFixture({
          id: ScheduleExceptionId.of(BusyKey.of(IVAN, DAY)),
          localDate: DAY,
        }),
      ],
    });
    await run(command);
    expect(tx.transactions).toEqual([]);
  });
});

describe('matchWaitlist — only the shops the public surface lists', () => {
  const hidden = locationFixture({
    id: MLADOST,
    locationStatus: LocationStatus.Hidden,
  });

  it('drops a split day’s hours at a hidden shop and keeps the listed one’s', async () => {
    const split = [segment(CENTRE, 540, 600), segment(MLADOST, 600, 720)];
    const asked = requestFixture('wl_1', {
      flexibleDays: [
        DayWindows.of(DAY, [MinuteRange.of(minute(600), endMinute(720))]),
      ],
    });
    const listedOnly = rig({
      watching: [asked],
      locations: [locationFixture(), hidden],
      schedules: [tuesdayRoster(IVAN, split)],
    });
    await listedOnly.run(command);
    expect(listedOnly.tx.transactions).toEqual([]);

    const bothListed = rig({
      watching: [asked],
      locations: [
        locationFixture(),
        { ...hidden, locationStatus: LocationStatus.Active },
      ],
      schedules: [tuesdayRoster(IVAN, split)],
    });
    await bothListed.run(command);
    expect(sentStarts(bothListed.tx)).toEqual([600]);
  });

  it('leaves out a barber who works only at a hidden shop that day, and a roster naming a shop that is not there', async () => {
    const { tx, run } = rig({
      watching: [requestFixture('wl_1')],
      locations: [locationFixture(), hidden],
      barbers: [barberFixture({ id: NIKO }), barberFixture({ id: PETAR })],
      schedules: [
        tuesdayRoster(NIKO, [segment(MLADOST, 540, 1080)]),
        tuesdayRoster(PETAR, [segment(LocationId.of('loc-typo'), 360, 1380)]),
      ],
    });
    await run(command);
    expect(tx.transactions).toEqual([]);
  });

  it('reads a day whose every shop is hidden as an empty day — nothing sent, the lapses still read', async () => {
    const lapsed = requestFixture('wl_old', {
      localDates: [localDate('2026-09-25'), DAY],
      flexibleDays: [
        DayWindows.of(localDate('2026-09-25'), [
          MinuteRange.of(minute(600), endMinute(720)),
        ]),
      ],
    });
    const { tx, run } = rig({
      watching: [requestFixture('wl_1'), lapsed],
      locations: [hidden],
    });
    expect(await run(command)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [],
        expiredRequestIds: [lapsed.id],
        ...NO_FAILURE,
      },
    });
    expect(tx.plans).toEqual([
      [
        WriteOp.update([Collections.WaitlistRequests, lapsed.id], {
          waitlistStatus: WaitlistStatus.Expired,
          waitlistStatusAtUtcMs: FIXTURE_NOW_UTC_MS,
        }),
      ],
    ]);
  });

  it('reads a day nobody is rostered on as an empty day too', async () => {
    const { tx, run } = rig({
      watching: [requestFixture('wl_1')],
      schedules: [],
    });
    await run(command);
    expect(tx.transactions).toEqual([]);
  });
});

describe('matchWaitlist — a day gone by', () => {
  const PAST = localDate('2026-09-25');
  const pastCommand = { localDate: PAST };
  const lapsed = requestFixture('wl_old', {
    localDates: [PAST],
    flexibleDays: [
      DayWindows.of(PAST, [MinuteRange.of(minute(600), endMinute(720))]),
    ],
  });

  it('retires the requests whose every day has passed, re-read in their own transaction — no policy read, no snapshot', async () => {
    const { tx, calls, run } = rig({ watching: [lapsed] });
    expect(await run(pastCommand)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [],
        expiredRequestIds: [lapsed.id],
        ...NO_FAILURE,
      },
    });
    expect(calls).toEqual({ policy: 0, open: 1, catalogue: 0, cooldown: 0 });
    expect(tx.plans).toEqual([
      [
        WriteOp.update([Collections.WaitlistRequests, lapsed.id], {
          waitlistStatus: WaitlistStatus.Expired,
          waitlistStatusAtUtcMs: FIXTURE_NOW_UTC_MS,
        }),
      ],
    ]);
  });

  it('leaves a request with a day still ahead watching', async () => {
    const live = requestFixture('wl_live', {
      localDates: [PAST, DAY],
      flexibleDays: [
        DayWindows.of(PAST, [MinuteRange.of(minute(600), endMinute(720))]),
        DayWindows.of(DAY, [MinuteRange.of(minute(600), endMinute(720))]),
      ],
    });
    const { tx, run } = rig({ watching: [live] });
    await run(pastCommand);
    expect(tx.transactions).toEqual([]);
  });

  it('expires nothing a re-read finds already concluded', async () => {
    const { tx, run } = rig({
      watching: [lapsed],
      stored: [{ ...lapsed, waitlistStatus: WaitlistStatus.Cancelled }],
    });
    expect(await run(pastCommand)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [],
        expiredRequestIds: [],
        ...NO_FAILURE,
      },
    });
    expect(tx.plans).toEqual([[]]);
  });
});

describe('matchWaitlist — retried (edge-hardening D-5)', () => {
  const first = requestFixture('wl_1');
  const second = requestFixture('wl_2', {
    ownerUserId: UserId.of('u-other'),
  });

  it('settles every request past one whose commit rejected, and answers the verdict TRANSIENT — a redelivery is earned', async () => {
    const outage = Object.assign(new Error('14 UNAVAILABLE'), { code: 14 });
    const { tx, telemetry, run } = rig({
      watching: [first, second],
      commitAttempt: (attempt) =>
        attempt === 1 ? Promise.reject(outage) : null,
    });
    expect(await run(command)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [second.id],
        expiredRequestIds: [],
        failures: [outage],
        attemptFailure: {
          error: outage,
          failureCode: 'unavailable',
          attemptOutcome: AttemptOutcome.Transient,
        },
      },
    });
    expect(tx.plans).toEqual([matchPlan(second, 600)]);
    expect(telemetry.lines).toEqual([
      {
        level: 'error',
        msg: 'waitlist match failed',
        fields: { requestId: first.id, error: String(outage) },
      },
    ]);
  });

  it('answers a request’s permanent refusal as the PERMANENT verdict — logged, never redelivered', async () => {
    const denied = RepositoryError.writeFailed(
      `${Collections.WaitlistRequests}/${first.id}`,
      'permission-denied',
    );
    const { run } = rig({
      watching: [first, second],
      commitAttempt: (attempt) =>
        attempt === 1 ? Promise.resolve(Result.err(denied)) : null,
    });
    expect(await run(command)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [second.id],
        expiredRequestIds: [],
        failures: [denied],
        attemptFailure: {
          error: denied,
          failureCode: 'permission-denied',
          attemptOutcome: AttemptOutcome.Permanent,
        },
      },
    });
  });

  it('is a no-op for whoever the first delivery told: the redelivery tells the failed request once and nobody twice', async () => {
    const outage = Object.assign(new Error('10 ABORTED'), { code: 10 });
    const { tx, store, run } = rig({
      watching: [first, second],
      commitAttempt: (attempt) =>
        attempt === 1 ? Promise.reject(outage) : null,
    });
    await run(command);
    const again = await run(command);
    expect(again).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [first.id],
        expiredRequestIds: [],
        ...NO_FAILURE,
      },
    });
    // Delivery 1: the second told. Delivery 2: the first told, the second
    // re-read as MATCHED — an empty plan.
    expect(tx.plans).toEqual([
      matchPlan(second, 600),
      matchPlan(first, 630),
      [],
    ]);
    const told = (owner: UserId) =>
      [...store.keys()].filter((path) =>
        path.startsWith(`${Collections.Users}/${owner}/`),
      );
    expect(told(first.ownerUserId)).toHaveLength(1);
    expect(told(second.ownerUserId)).toHaveLength(1);
    const third = await run(command);
    expect(third).toEqual({
      ok: true,
      value: { notifiedRequestIds: [], expiredRequestIds: [], ...NO_FAILURE },
    });
  });
});

describe('matchWaitlist — a malformed busy day skips only its barber (edge-hardening DEP-13)', () => {
  /** Ivan works 10:00–11:00, Niko 15:00–16:00 — each request fits only one of them. */
  const world = {
    barbers: [barberFixture({ id: IVAN }), barberFixture({ id: NIKO })],
    schedules: [
      tuesdayRoster(IVAN, [segment(CENTRE, 600, 660)]),
      tuesdayRoster(NIKO, [segment(CENTRE, 900, 960)]),
    ],
  };
  const morning = requestFixture('wl_ivan', {
    flexibleDays: [
      DayWindows.of(DAY, [MinuteRange.of(minute(600), endMinute(660))]),
    ],
  });
  const afternoon = requestFixture('wl_niko', {
    ownerUserId: UserId.of('u-other'),
    flexibleDays: [
      DayWindows.of(DAY, [MinuteRange.of(minute(900), endMinute(960))]),
    ],
  });
  const IVAN_KEY = BusyKey.of(IVAN, DAY);

  it('matches each request to its own barber when both busy days read', async () => {
    const { tx, run } = rig({ ...world, watching: [morning, afternoon] });
    expect(await run(command)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [morning.id, afternoon.id],
        expiredRequestIds: [],
        ...NO_FAILURE,
      },
    });
    expect(sentStarts(tx)).toEqual([600, 900]);
  });

  it('offers none of the refused barber’s time, matches the other barber, logs the skip — no attempt failure', async () => {
    const malformed = RepositoryError.malformed(
      `${Collections.BarberBusy}/${IVAN_KEY}`,
      'blocks[0].startMinutes',
    );
    const { tx, telemetry, run } = rig({
      ...world,
      watching: [morning, afternoon],
      busyDay: (key) => (key === IVAN_KEY ? Result.err(malformed) : null),
    });
    expect(await run(command)).toEqual({
      ok: true,
      value: {
        notifiedRequestIds: [afternoon.id],
        expiredRequestIds: [],
        ...NO_FAILURE,
      },
    });
    expect(tx.plans).toEqual([matchPlan(afternoon, 900)]);
    expect(telemetry.lines).toEqual([
      {
        level: 'error',
        msg: 'waitlist barber skipped',
        fields: { key: IVAN_KEY, error: malformed },
      },
    ]);
  });

  it('still answers any other busy-day refusal as the match’s store failure — judged by its reason at the edge', async () => {
    const unavailable = RepositoryError.readFailed(
      `${Collections.BarberBusy}/${IVAN_KEY}`,
      'unavailable',
    );
    const { tx, run } = rig({
      ...world,
      watching: [morning, afternoon],
      busyDay: (key) => (key === IVAN_KEY ? Result.err(unavailable) : null),
    });
    expect(await run(command)).toEqual(Result.err(unavailable));
    expect(tx.transactions).toEqual([]);
  });
});
