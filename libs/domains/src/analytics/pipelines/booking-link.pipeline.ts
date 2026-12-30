import {
  BookingLinkCall,
  BookingLinkEvent,
} from '@creativo/domains/analytics/components';
import type {
  BookingLinkAttempt,
  BookingLinkCredit,
  BookingLinkDay,
} from '@creativo/domains/analytics/entities';
import { AnalyticsError } from '@creativo/domains/analytics/errors';
import { BookingLinkSystem as S } from '@creativo/domains/analytics/systems';
import type { Appointment } from '@creativo/domains/booking/entities';
import { ServiceStatus } from '@creativo/domains/catalog/components';
import type { Service } from '@creativo/domains/catalog/entities';
import type {
  DefaultLocationPorts,
  LocationLoadPorts,
} from '@creativo/domains/catalog/ports';
import type { WriteOp } from '@creativo/domains/contracts/components';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  ReadTx,
} from '@creativo/domains/contracts/ports';
import {
  BookingLinkKey,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { Role } from '@creativo/domains/identity/components';
import { AccessError } from '@creativo/domains/identity/errors';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { readShopZone } from '@creativo/domains/scheduling/zone';
import { BarberStatus, StaffTarget } from '@creativo/domains/team/components';
import type { Barber } from '@creativo/domains/team/entities';
import { readStaffCaller } from '@creativo/domains/team/pipelines';
import { StaffCapability } from '@creativo/domains/team/primitives';
import { StaffAccessSystem } from '@creativo/domains/team/systems';

type Ports = ClockPorts &
  CommitPorts &
  DefaultLocationPorts &
  LocationLoadPorts;
export type TrackBookingLinkCommand = BookingLinkCall & {
  readonly callerUserId: UserId | null;
};
export type ReadBookingLinkReportCommand = BookingLinkCall.Period & {
  readonly callerUserId: UserId;
};

/** A pair reads just the named service and barber. A missing side reads
 * only the public alternatives, bounded and never treated as complete on overflow. */
async function candidates<T>(
  tx: ReadTx,
  collection: string,
  id: string | null,
  field: string,
  value: string,
  cap: number,
): Promise<readonly T[] | null> {
  if (id !== null) {
    const row = await tx.get<T>([collection, id]);
    return row === null ? [] : [row];
  }
  const rows = await tx.query<T>({
    collection: [collection],
    where: [{ field, op: QueryOp.Eq, value }],
    orderBy: [],
    limit: cap + 1,
  });
  return rows.length > cap ? null : rows;
}

export const trackBookingLink =
  (ports: Ports & HashPorts) =>
  async (
    cmd: TrackBookingLinkCommand,
  ): Promise<
    Result<BookingLinkCall.Tracked, AnalyticsError | RepositoryError>
  > => {
    const { serviceId, barberId, attemptId, appointmentId } = cmd;
    const channel = BookingLinkCall.channel(serviceId, barberId);
    if (
      !channel ||
      (cmd.event === BookingLinkEvent.Confirmed) !== (appointmentId !== null)
    ) {
      return Result.err(AnalyticsError.invalidInput('event'));
    }
    if (appointmentId !== null && !cmd.callerUserId)
      return Result.err(AnalyticsError.unauthenticated());
    const keys = {
      channel,
      attemptKey: BookingLinkKey.of(ports.hash('attempt:' + attemptId)),
      linkDigest: ports.hash(JSON.stringify([attemptId, serviceId, barberId])),
      creditKey:
        appointmentId === null
          ? null
          : BookingLinkKey.of(ports.hash('credit:' + appointmentId)),
      retryDigest: ports.hash(JSON.stringify([attemptId, appointmentId])),
    };
    const path = [Collections.BookingLinkAttempts, keys.attemptKey];
    if (appointmentId !== null && keys.creditKey !== null) {
      const creditPath = [Collections.BookingLinkCredits, keys.creditKey];
      const saved = await ports.commit(
        async (tx) => {
          const attempt = await tx.get<BookingLinkAttempt>(path);
          if (
            !attempt ||
            attempt.stale ||
            attempt.linkDigest !== keys.linkDigest
          )
            return null;
          const [credit, visit, day] = await Promise.all([
            tx.get<BookingLinkCredit>(creditPath),
            tx.get<Appointment>([Collections.Appointments, appointmentId]),
            tx.get<BookingLinkDay>(S.dayPath(attempt.localDate, channel)),
          ]);
          return { attempt, credit, visit, day, now: ports.nowUtcMs() };
        },
        (
          snapshot,
        ): Result<
          BookingLinkCall.Tracked & { readonly writes: readonly WriteOp[] },
          never
        > =>
          Result.ok(
            snapshot
              ? S.credit(
                  cmd,
                  keys,
                  snapshot.attempt,
                  snapshot.day,
                  snapshot.credit,
                  snapshot.visit,
                  snapshot.now,
                )
              : { accepted: false, writes: [] },
          ),
      );
      return saved.ok ? Result.ok({ accepted: saved.value.accepted }) : saved;
    }
    const zone = await readShopZone(ports)(null);
    if (!zone.ok) return zone;
    const saved = await ports.commit(
      async (tx) => {
        const attempt = await tx.get<BookingLinkAttempt>(path);
        const now = ports.nowUtcMs();
        const date = ZonedTimeSystem.shopNow(now, zone.value).localDate;
        if (attempt) return { attempt, date, now, day: null, available: false };
        const [services, barbers, shops, day] = await Promise.all([
          candidates<Service>(
            tx,
            Collections.Services,
            serviceId,
            'serviceStatus',
            ServiceStatus.Active,
            200,
          ),
          candidates<Barber>(
            tx,
            Collections.Barbers,
            barberId,
            'barberStatus',
            BarberStatus.Public,
            64,
          ),
          candidates<ShopLocation>(
            tx,
            Collections.Locations,
            null,
            'locationStatus',
            LocationStatus.Active,
            32,
          ),
          tx.get<BookingLinkDay>(S.dayPath(date, channel)),
        ]);
        if (!services || !barbers || !shops) return null;
        return {
          attempt,
          date,
          now,
          day,
          available: S.listed(cmd, services, barbers, shops),
        };
      },
      (
        snapshot,
      ): Result<
        BookingLinkCall.Tracked & { readonly writes: readonly WriteOp[] },
        never
      > =>
        Result.ok(
          snapshot
            ? S.land(
                cmd,
                keys,
                snapshot.attempt,
                snapshot.day,
                snapshot.available,
                snapshot.date,
                snapshot.now,
              )
            : { accepted: false, writes: [] },
        ),
    );
    return saved.ok ? Result.ok({ accepted: saved.value.accepted }) : saved;
  };

export const readBookingLinkReport =
  (ports: Ports) =>
  async (
    cmd: ReadBookingLinkReportCommand,
  ): Promise<
    Result<
      BookingLinkCall.Report,
      AccessError | AnalyticsError | RepositoryError
    >
  > => {
    const zone = await readShopZone(ports)(null);
    if (!zone.ok) return zone;
    const paths = S.reportPaths(
      cmd,
      ZonedTimeSystem.shopNow(ports.nowUtcMs(), zone.value).localDate,
    );
    if (!paths)
      return Result.err(AnalyticsError.periodOutOfRange(cmd.startDate));
    return ports.commit(
      async (tx) => {
        const admitted = StaffAccessSystem.admit({
          ...(await readStaffCaller(tx, cmd.callerUserId)),
          nowUtcMs: ports.nowUtcMs(),
          staffCapability: StaffCapability.Analytics,
          staffTarget: StaffTarget.SHOP,
        });
        if (!admitted.ok || !admitted.value.roles.includes(Role.Admin))
          return null;
        return tx.getAll<BookingLinkDay>(paths);
      },
      (days) =>
        days === null
          ? Result.err(AccessError.denied(StaffCapability.Analytics))
          : Result.ok({ ...S.report(days), writes: [] }),
    );
  };
