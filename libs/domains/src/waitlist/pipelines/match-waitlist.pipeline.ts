import {
  type BarberId,
  type LocalDate,
  NotificationId,
  Result,
  type WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import {
  RepositoryError,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import type { BookingPolicy } from '@creativo/domains/booking/components';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import type { RosterWindow } from '@creativo/domains/scheduling/components';
import type { ShopNow } from '@creativo/domains/foundation/components';
import {
  WaitlistDeliveryOutcome,
  WaitlistLifecycle,
} from '@creativo/domains/waitlist/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import type { Barber } from '@creativo/domains/team/entities';
import type {
  BarberSchedule,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type {
  WaitlistOutcome,
  WaitlistRequest,
} from '@creativo/domains/waitlist/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  LogPorts,
} from '@creativo/domains/contracts/ports';
import type {
  DefaultLocationPorts,
  ListedCatalogPorts,
  LocationLoadPorts,
} from '@creativo/domains/catalog/ports';
import type {
  OpenWaitlistReadPorts,
  PolicyReadPorts,
  ShopDayReadPorts,
} from '@creativo/domains/scheduling/ports';
import type { RecentNotificationPorts } from '@creativo/domains/notifications/ports';
import {
  type AttemptFailure,
  TriggerAttemptSystem,
} from '@creativo/domains/governance/systems';
import {
  AvailabilitySystem,
  SharedResourceSystem,
  RosterSystem,
} from '@creativo/domains/scheduling/systems';
import {
  type CartBarberDay,
  PartyAdmissionSystem,
} from '@creativo/domains/booking/systems';
import { ServiceScheduleSystem } from '@creativo/domains/catalog/systems';
import {
  type WaitlistMatch,
  type WaitlistOpening,
  WaitlistSystem,
  WaitlistOfferSystem,
  WaitlistOutcomeSystem,
} from '@creativo/domains/waitlist/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  readBookingSet,
  readResourceDays,
  readPlacementSet,
} from '@creativo/domains/booking/pipelines';
import { readShopZone } from '@creativo/domains/scheduling/zone';

/**
 * `matchWaitlist` — watch the public busy projection; when a shop day frees
 * up, tell whoever asked (`match-waitlist.ts`, blueprint §4.1). It fires on
 * every busy write, bookings included: most writes take time away and find
 * no match, which is cheaper than diffing what shrank.
 *
 * - A PAST day frees nothing anyone can book (the lead-time floor of a day
 *   gone by is the whole day), so it reads only the requests still `OPEN`
 *   on it and retires the ones whose every day has passed — no policy read,
 *   no snapshot (a TTL purge of a dead busy day, 30 days on, finds none:
 *   the requests themselves are purged 7 days after their last day).
 * - Outside any transaction, and only when somebody watches the day: the
 *   requests still `OPEN` on it (#14); the day's snapshot, loaded ONCE and
 *   shared by every request — every ACTIVE service, every barber rostered
 *   that day at a LISTED shop with their busy padded by their turnaround
 *   (the grid's own read, fail-closed); the 6 h cooldown probe (#15).
 * - Per request, on its own (one failure never costs the others theirs): a
 *   request whose every day has passed is EXPIRED; otherwise the grid's own
 *   question (`WaitlistSystem.match`) with the request's windows as the
 *   mask, behind the commit's admission of the bag. A match is ONE plan in
 *   a transaction that re-reads the request and requires it still `OPEN`:
 *   the notification `Create` under the deterministic id
 *   `hash('wl_match' + requestId + localDate)` and the `MATCHED` transition
 *   — so two overlapping deliveries can never both notify (the second meets
 *   either a non-`OPEN` request or its own notification, `ALREADY_EXISTS`).
 *
 * Matching reserves every assigned chair for one round. The booking commit
 * rechecks the owner, expiry and exact seats under the same busy keys.
 *
 * **Retried (edge-hardening D-5).** The trigger deploys `retry: true`. Each
 * request's failure (a rejection or a refusal of its settle) is logged and
 * collected, the others still settled, and the attempt's verdict over them
 * is the edge's (`attemptFailure`, `TriggerAttemptSystem.decisiveFailure`):
 * transient when any one is — the redelivery re-runs every request, safe
 * because a match re-reads its request and requires it `OPEN` under the
 * deterministic notification id, so a request the first delivery told is
 * `MATCHED` and never told twice — else the first, logged and dropped. A
 * barber whose busy day is MALFORMED (refused at read time,
 * `REPOSITORY_MALFORMED`) is skipped, fail-closed: none of their time is
 * offered, the skip is logged, the other barbers are matched (DEP-13).
 */

/**
 * The shop day a busy write touched. Whose "now" decides past days, lead
 * times and lapses is the default location's (F-4: a busy day spans every
 * shop its barber works at), read once per invocation; a zone that cannot
 * be read is the match's store failure.
 */
export type MatchWaitlistCommand =
  | { readonly localDate: LocalDate }
  | ({ readonly localDate: LocalDate } & WaitlistOpening);

export type MatchWaitlistAnswer = {
  /** Requests told about the day, in the order they were read. */
  readonly notifiedRequestIds: readonly WaitlistRequestId[];
  /** Requests whose every day had passed, moved to `EXPIRED`. */
  readonly expiredRequestIds: readonly WaitlistRequestId[];
  /** One per request whose settle failed — a refusal or a rejection, in the order read. */
  readonly failures: readonly unknown[];
  /** The attempt's verdict over them (`TriggerAttemptSystem.decisiveFailure`); `null` when none. */
  readonly attemptFailure: AttemptFailure | null;
};

export type MatchWaitlistPorts = CommitPorts &
  HashPorts &
  ClockPorts &
  ShopDayReadPorts &
  OpenWaitlistReadPorts &
  PolicyReadPorts &
  RecentNotificationPorts &
  LogPorts &
  ListedCatalogPorts &
  LocationLoadPorts &
  DefaultLocationPorts;

/** What a freed day offers every request watching it, read once. */
type MatchDay = {
  readonly services: readonly Service[];
  readonly barbers: readonly CartBarberDay[];
};

const EMPTY_DAY: MatchDay = { services: [], barbers: [] };

/** The deterministic id of the notification a match on `localDate` sends for `requestId`. */
export function waitlistMatchNotificationId(
  requestId: WaitlistRequestId,
  localDate: LocalDate,
  hash: (input: string) => string,
  round = '',
): NotificationId {
  return NotificationId.of(hash(`wl_match${requestId}${localDate}${round}`));
}

/** One request's plan and how it would leave the request (`WaitlistDeliveryOutcome`, a component). */
type OutcomePlan = {
  readonly waitlistDeliveryOutcome: WaitlistDeliveryOutcome;
  readonly writes: readonly WriteOp[];
};

export const matchWaitlist = (ports: MatchWaitlistPorts) => {
  /**
   * The day's snapshot — loaded ONCE for every request that named it. A day
   * with nothing to search is EMPTY, never missing: each request still has
   * its lapse read. Fail-closed: an absent roster reads as "nobody works",
   * and a barber whose busy day is malformed is left out (none of their
   * time offered, the skip logged — DEP-13); any other failed read is the
   * whole match's.
   */
  async function loadDay(
    localDate: LocalDate,
  ): Promise<Result<MatchDay, RepositoryError>> {
    const listed = await ports.loadListedCatalog(localDate);
    if (!listed.ok) return listed;
    // The catalogue as it stands on the freed day: a change scheduled from
    // it on is what a match there offers (`ServiceScheduleSystem.asOf`).
    const services = ServiceScheduleSystem.asOfEach(
      listed.value.services,
      localDate,
    );
    if (services.length === 0) return Result.ok(EMPTY_DAY);

    // Every LISTED shop's hours for the day, shared by every barber.
    const listedLocations: ShopLocation[] = [];
    for (const location of listed.value.locations) {
      if (PartyAdmissionSystem.shopListed(location)) {
        listedLocations.push(location);
      }
    }
    if (listedLocations.length === 0) {
      return Result.ok({ services, barbers: [] });
    }
    const shopHours = RosterSystem.shopHoursOn(listedLocations, localDate);

    // Rosters AND exceptions, every candidate at once — an exception can
    // close the day, so it is known before the windows are built.
    const candidates: BarberId[] = [];
    for (const barber of listed.value.barbers) candidates.push(barber.id);
    const reads = await Promise.all(
      candidates.map((barberId) =>
        Promise.all([
          ports.loadSchedule(barberId),
          ports.loadScheduleException(BusyKey.of(barberId, localDate)),
        ]),
      ),
    );
    const rostered: {
      readonly barberId: BarberId;
      readonly record: Barber;
      readonly schedule: BarberSchedule;
      readonly windows: readonly RosterWindow[];
    }[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const barberId = candidates[i] as BarberId;
      const [schedule, exception] = reads[i] as readonly [
        Result<BarberSchedule | null, RepositoryError>,
        Result<ScheduleException | null, RepositoryError>,
      ];
      if (!schedule.ok) return schedule;
      if (!exception.ok) return exception;
      if (schedule.value === null) continue;
      // Only windows at a shop the searched set holds
      // (`RosterSystem.offeredWindows`); none: not on the day.
      const windows = RosterSystem.offeredWindows({
        barberId,
        localDate,
        versions: schedule.value.versions,
        exceptions: exception.value === null ? [] : [exception.value],
        shopHours,
      });
      if (windows.length > 0) {
        rostered.push({
          barberId,
          record: listed.value.barbers[i] as Barber,
          schedule: schedule.value,
          windows,
        });
      }
    }
    if (rostered.length === 0) return Result.ok({ services, barbers: [] });

    const busyDays = await Promise.all(
      rostered.map((entry) =>
        ports.loadBusyDay(BusyKey.of(entry.barberId, localDate)),
      ),
    );
    const barbers: CartBarberDay[] = [];
    for (let i = 0; i < rostered.length; i++) {
      const entry = rostered[i] as (typeof rostered)[number];
      const busy = busyDays[i] as Awaited<(typeof busyDays)[number]>;
      if (!busy.ok) {
        if (!RepositoryError.is(busy.error, RepositoryErrorCode.Malformed)) {
          return busy;
        }
        // Fail-closed per barber: time that cannot be read is never offered.
        ports.log('error', LogEvent.WaitlistBarberSkipped, {
          key: BusyKey.of(entry.barberId, localDate),
          error: busy.error,
        });
        continue;
      }
      barbers.push({
        barberId: entry.barberId,
        windows: entry.windows,
        // The pool and the working period (team onboarding D3): a freed
        // chair is offered only where the commit would book it.
        barberJoinsAnyPool: entry.record.barberJoinsAnyPool,
        barberStartsLocalDate: entry.record.barberStartsLocalDate,
        barberLastWorkingLocalDate: entry.record.barberLastWorkingLocalDate,
        // PADDED by the barber's turnaround — the one rule the grid and the
        // commit both apply; nothing is released (a request is a new booking).
        busy: AvailabilitySystem.paddedBusy(
          entry.barberId,
          busy.value,
          entry.schedule,
          [],
        ),
      });
    }
    return Result.ok({ services, barbers });
  }

  /** A request whose every day has passed stops being watched (re-read in its own transaction). */
  async function expire(
    request: WaitlistRequest,
    now: ShopNow,
  ): Promise<Result<WaitlistDeliveryOutcome, RepositoryError>> {
    const path = [Collections.WaitlistRequests, request.id];
    const committed = await ports.commit(
      (tx) => tx.get<WaitlistRequest>(path),
      (stored): Result<OutcomePlan, never> => {
        const expired =
          stored === null
            ? null
            : WaitlistLifecycle.transition(
                stored,
                WaitlistStatus.Expired,
                now.utcEpochMs,
              );
        return expired === null || !expired.ok
          ? Result.ok({
              waitlistDeliveryOutcome: WaitlistDeliveryOutcome.None,
              writes: [],
            })
          : Result.ok({
              waitlistDeliveryOutcome: WaitlistDeliveryOutcome.Expired,
              writes: [WriteOp.update(path, expired.value)],
            });
      },
    );
    return committed.ok
      ? Result.ok(committed.value.waitlistDeliveryOutcome)
      : committed;
  }

  /**
   * One match's plan — the notification and the `MATCHED` transition
   * together, conditioned on the request still being `OPEN` in the same
   * transaction. A lost race on the deterministic id is the replay: told
   * already, nothing more to do.
   */
  async function notify(
    request: WaitlistRequest,
    found: WaitlistMatch,
    policy: BookingPolicy,
    day: MatchDay,
    opening: WaitlistOpening | null,
  ): Promise<Result<WaitlistDeliveryOutcome, RepositoryError>> {
    const path = [Collections.WaitlistRequests, request.id];
    const barberIds = day.barbers.map((barber) => barber.barberId);
    const serviceIds = request.cartSeats.flatMap((seat) =>
      seat.lines.map((line) => line.serviceId),
    );
    const committed = await ports.commit(
      async (tx) => {
        const [stored, set, placement, history] = await Promise.all([
          tx.get<WaitlistRequest>(path),
          readBookingSet(tx, {
            locationId: found.locationId,
            closureDate: found.localDate,
            barberIds,
            serviceIds,
            customerIds: [],
          }),
          readPlacementSet(
            tx,
            barberIds.map((id) => BusyKey.of(id, found.localDate)),
          ),
          tx.get<WaitlistOutcome>(WaitlistOutcomeSystem.path(request.id)),
        ]);
        const days = await readResourceDays(tx, set.location, found.localDate);
        return { stored, set, placement, history, days, at: ports.nowUtcMs() };
      },
      ({
        stored,
        set,
        placement,
        history,
        days,
        at,
      }): Result<OutcomePlan, never> => {
        const none = Result.ok({
          waitlistDeliveryOutcome: WaitlistDeliveryOutcome.None,
          writes: [],
        });
        if (
          !stored ||
          stored.waitlistStatus !== WaitlistStatus.Open ||
          stored.waitlistStatusAtUtcMs !== request.waitlistStatusAtUtcMs ||
          set.closure ||
          !set.location ||
          !PartyAdmissionSystem.shopListed(set.location)
        )
          return none;
        const now = ZonedTimeSystem.shopNow(at, set.location.timeZone);
        const services = ServiceScheduleSystem.asOfEach(
          PartyAdmissionSystem.bookableServices(set.services),
          found.localDate,
        );
        const shopHours = RosterSystem.shopHoursOn(
          [set.location],
          found.localDate,
        );
        const barbers: CartBarberDay[] = [];
        for (const record of set.barbers) {
          const barberId = record.id;
          const schedule = set.schedules.find((s) => s.id === barberId);
          if (!schedule) continue;
          const windows = RosterSystem.offeredWindows({
            barberId,
            localDate: found.localDate,
            versions: schedule.versions,
            exceptions: placement.exceptions,
            shopHours,
          });
          const busy =
            placement.busy.find((d) => d.barberId === barberId) ?? null;
          barbers.push({
            barberId,
            windows,
            barberJoinsAnyPool: record.barberJoinsAnyPool,
            barberStartsLocalDate: record.barberStartsLocalDate,
            barberLastWorkingLocalDate: record.barberLastWorkingLocalDate,
            busy: AvailabilitySystem.paddedBusy(barberId, busy, schedule, []),
          });
        }
        const fresh = WaitlistSystem.match(
          stored,
          found.localDate,
          { services, barbers },
          {
            now,
            policy,
            admissible: PartyAdmissionSystem.admitCart(
              stored,
              services,
              policy,
              stored.locationId,
            ).ok,
          },
          opening,
          days.map((day) => ({
            shop: day.shop,
            blocks: SharedResourceSystem.blocksOf(day, null),
          })),
        );
        if (!fresh)
          return Result.ok({
            waitlistDeliveryOutcome: WaitlistDeliveryOutcome.None,
            writes: WaitlistOutcomeSystem.matched(
              history,
              stored,
              found,
              at,
              null,
            ),
          });
        const notificationId = waitlistMatchNotificationId(
          stored.id,
          fresh.localDate,
          ports.hash,
          stored.waitlistStatusAtUtcMs === stored.createdAtUtcMs
            ? ''
            : String(stored.waitlistStatusAtUtcMs),
        );
        const notice = WaitlistSystem.planMatchNotice(
          stored,
          fresh,
          now,
          () => notificationId,
        );
        const reserve = WaitlistOfferSystem.reserve(
          stored,
          fresh,
          services,
          placement.busy,
          at,
          ZonedTimeSystem.startOfLocalDay(
            fresh.localDate,
            set.location.timeZone,
          ),
          days,
        );
        if (!notice.ok || !reserve) return none;
        return Result.ok({
          waitlistDeliveryOutcome: WaitlistDeliveryOutcome.Notified,
          writes: [
            notice.value,
            ...reserve,
            ...WaitlistOutcomeSystem.matched(
              history,
              stored,
              fresh,
              at,
              WaitlistOfferSystem.deadline(at),
            ),
          ],
        });
      },
    );
    if (committed.ok) return Result.ok(committed.value.waitlistDeliveryOutcome);
    return committed.error.errorCode === RepositoryErrorCode.AlreadyExists
      ? Result.ok(WaitlistDeliveryOutcome.None)
      : committed;
  }

  async function settle(
    request: WaitlistRequest,
    day: MatchDay,
    localDate: LocalDate,
    now: ShopNow,
    policy: BookingPolicy,
    opening: WaitlistOpening | null,
  ): Promise<Result<WaitlistDeliveryOutcome, RepositoryError>> {
    // A request whose days have all passed is retired, not re-evaluated forever.
    if (WaitlistSystem.hasLapsed(request, now.localDate)) {
      return expire(request, now);
    }
    const found = WaitlistSystem.match(
      request,
      localDate,
      day,
      {
        now,
        policy,
        // Catalogue drift since the request is never a promise.
        admissible: PartyAdmissionSystem.admitCart(
          request,
          day.services,
          policy,
          request.locationId,
        ).ok,
      },
      opening,
    );
    if (found === null) return Result.ok(WaitlistDeliveryOutcome.None);
    // The cross-day cooldown: one afternoon of rescheduling must not send
    // the same person a dozen identical messages.
    const recent = await ports.hasRecentNotification(
      request.ownerUserId,
      NotificationTopic.WaitlistMatch,
      request.id,
      WaitlistSystem.cooldownSinceUtcMs(now.utcEpochMs),
    );
    if (!recent.ok) return recent;
    if (recent.value) return Result.ok(WaitlistDeliveryOutcome.None);
    return notify(request, found, policy, day, opening);
  }

  /**
   * A day gone by: nothing on it can be offered (the lead-time floor of a
   * past day is the whole day), so only the requests watching it whose
   * every day has passed are retired — the policy and the day's snapshot are
   * never read.
   */
  async function retireLapsed(
    localDate: LocalDate,
    now: ShopNow,
  ): Promise<Result<MatchWaitlistAnswer, RepositoryError>> {
    const watching = await ports.loadOpenWaitlist(localDate);
    if (!watching.ok) return watching;
    const expiredRequestIds: WaitlistRequestId[] = [];
    const failures: unknown[] = [];
    for (const request of WaitlistOfferSystem.queue(watching.value)) {
      if (!WaitlistSystem.hasLapsed(request, now.localDate)) continue;
      let expired: Result<WaitlistDeliveryOutcome, RepositoryError>;
      try {
        expired = await expire(request, now);
      } catch (error) {
        ports.log('error', LogEvent.WaitlistMatchFailed, {
          requestId: request.id,
          error: String(error),
        });
        failures.push(error);
        continue;
      }
      if (!expired.ok) {
        ports.log('error', LogEvent.WaitlistMatchFailed, {
          requestId: request.id,
          error: expired.error,
        });
        failures.push(expired.error);
        continue;
      }
      if (expired.value === WaitlistDeliveryOutcome.Expired) {
        expiredRequestIds.push(request.id);
      }
    }
    return Result.ok({
      notifiedRequestIds: [],
      expiredRequestIds,
      failures,
      attemptFailure: TriggerAttemptSystem.decisiveFailure(failures),
    });
  }

  return async (
    cmd: MatchWaitlistCommand,
  ): Promise<Result<MatchWaitlistAnswer, RepositoryError>> => {
    const zone = await readShopZone(ports)(null);
    if (!zone.ok) return zone;
    const now = ZonedTimeSystem.shopNow(ports.nowUtcMs(), zone.value);
    const none: MatchWaitlistAnswer = {
      notifiedRequestIds: [],
      expiredRequestIds: [],
      failures: [],
      attemptFailure: null,
    };
    if (cmd.localDate < now.localDate) return retireLapsed(cmd.localDate, now);

    const policy = await ports.loadPolicy();
    if (!policy.ok) return policy;
    const watching = await ports.loadOpenWaitlist(cmd.localDate);
    if (!watching.ok) return watching;
    if (watching.value.length === 0) return Result.ok(none);

    const day = await loadDay(cmd.localDate);
    if (!day.ok) return day;

    const notifiedRequestIds: WaitlistRequestId[] = [];
    const expiredRequestIds: WaitlistRequestId[] = [];
    const failures: unknown[] = [];
    for (const request of WaitlistOfferSystem.queue(watching.value)) {
      // Independent promises to different people: one request's failure is
      // logged, collected for the verdict, and never costs the others their
      // notification.
      let settled: Result<WaitlistDeliveryOutcome, RepositoryError>;
      try {
        settled = await settle(
          request,
          day.value,
          cmd.localDate,
          now,
          policy.value,
          'released' in cmd ? cmd : null,
        );
      } catch (error) {
        ports.log('error', LogEvent.WaitlistMatchFailed, {
          requestId: request.id,
          error: String(error),
        });
        failures.push(error);
        continue;
      }
      if (!settled.ok) {
        ports.log('error', LogEvent.WaitlistMatchFailed, {
          requestId: request.id,
          error: settled.error,
        });
        failures.push(settled.error);
        continue;
      }
      if (settled.value === WaitlistDeliveryOutcome.Notified) {
        notifiedRequestIds.push(request.id);
      }
      if (settled.value === WaitlistDeliveryOutcome.Expired) {
        expiredRequestIds.push(request.id);
      }
    }
    return Result.ok({
      notifiedRequestIds,
      expiredRequestIds,
      failures,
      attemptFailure: TriggerAttemptSystem.decisiveFailure(failures),
    });
  };
};
