import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  UtcEpochMs,
  type AppointmentId,
  type LocalDate,
  type UserId,
  type WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import type {
  WaitlistOutcome,
  WaitlistRequest,
} from '@creativo/domains/waitlist/entities';
import type { WaitlistMatch } from './waitlist.system';

const path = (id: WaitlistRequestId) => [Collections.WaitlistOutcomes, id];

export const WaitlistOutcomeSystem = {
  path,
  /** A request can fit the released slot before the first hold wins the
   * transaction. Keep that eligibility even for the other candidates. */
  matched(
    previous: WaitlistOutcome | null,
    request: WaitlistRequest,
    match: WaitlistMatch,
    offeredAtUtcMs: UtcEpochMs,
    expiresAtUtcMs: UtcEpochMs | null,
  ): readonly WriteOp[] {
    const { id, ownerUserId, localDates } = request;
    if (
      previous &&
      (previous.id !== id || previous.ownerUserId !== ownerUserId)
    )
      return [];
    const { localDate, locationId } = match;
    const days = previous?.eligibleDays ?? [];
    const rounds = previous?.rounds ?? [];
    const seen = days.some(
      (day) => day.localDate === localDate && day.locationId === locationId,
    );
    if (seen && expiresAtUtcMs === null) return [];
    if (rounds.some((round) => round.expiresAtUtcMs === expiresAtUtcMs))
      return [];
    const eligibleDays = seen ? days : [...days, { localDate, locationId }];
    const issued =
      expiresAtUtcMs === null
        ? rounds
        : [
            ...rounds,
            {
              localDate,
              locationId,
              offeredAtUtcMs,
              expiresAtUtcMs,
              chairs: match.assignments.map(
                ({ barberId, startMinutes, endMinutes }) => ({
                  barberId,
                  startMinutes,
                  endMinutes,
                }),
              ),
              appointmentId: null,
              closedAtUtcMs: null,
              pushAccepted: null,
            },
          ];
    return [
      WriteOp.set(path(id), {
        ownerUserId,
        localDates,
        eligibleDays,
        rounds: issued,
      }),
    ];
  },

  /** Only the exact still-open round can be claimed or withdrawn. Natural
   * expiry needs no write. Its deadline remains authoritative after release. */
  close(
    history: WaitlistOutcome | null,
    request: WaitlistRequest,
    closedAtUtcMs: UtcEpochMs,
    appointmentId: AppointmentId | null,
  ): readonly WriteOp[] {
    if (
      !history ||
      history.ownerUserId !== request.ownerUserId ||
      history.id !== request.id
    )
      return [];
    const active = history.rounds.find(
      (row) =>
        row.expiresAtUtcMs === request.offerExpiresAtUtcMs &&
        row.closedAtUtcMs === null,
    );
    if (!active) return [];
    // Two workers can have slightly different clocks. The observed offer
    // precedes its closure even if the second worker's clock lags behind.
    const closed =
      UtcEpochMs.compare(closedAtUtcMs, active.offeredAtUtcMs) < 0
        ? active.offeredAtUtcMs
        : closedAtUtcMs;
    const rounds = history.rounds.map((row) =>
      row === active ? { ...row, closedAtUtcMs: closed, appointmentId } : row,
    );
    return [WriteOp.update(path(history.id), { rounds })];
  },

  /** Only record evidence for this exact offer, including a late callback.
   * Absent/off channels never count as failures. Any accepted device wins. */
  delivery(
    history: WaitlistOutcome | null,
    uid: UserId,
    localDate: LocalDate,
    sentAt: UtcEpochMs,
    result: {
      readonly pushed: number;
      readonly gone: number;
      readonly failed: number;
    },
  ): readonly WriteOp[] {
    if (!history || history.ownerUserId !== uid) return [];
    const pushAccepted = result.pushed > 0;
    if (!pushAccepted && result.gone + result.failed === 0) return [];
    const offered = history.rounds.find(
      (row) => row.offeredAtUtcMs === sentAt && row.localDate === localDate,
    );
    if (
      !offered ||
      offered.pushAccepted === true ||
      offered.pushAccepted === pushAccepted
    )
      return [];
    const rounds = history.rounds.map((row) =>
      row === offered ? { ...row, pushAccepted } : row,
    );
    return [WriteOp.update(path(history.id), { rounds })];
  },
} as const;
