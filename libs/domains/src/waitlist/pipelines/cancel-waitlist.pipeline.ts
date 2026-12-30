import { readOfferedDays } from '@creativo/domains/booking/pipelines';
import type { WriteOp } from '@creativo/domains/contracts/components';
import type { WaitlistCall } from '@creativo/domains/waitlist/components';
import {
  Result,
  type UserId,
  type WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import type { CancelWaitlistRefusal } from '@creativo/domains/waitlist/errors';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type { BarberBusyDay } from '@creativo/domains/scheduling/entities';
import type {
  WaitlistOutcome,
  WaitlistRequest,
} from '@creativo/domains/waitlist/entities';
import type {
  ClockPorts,
  CommitPorts,
} from '@creativo/domains/contracts/ports';
import {
  WaitlistSystem,
  WaitlistOfferSystem,
  WaitlistOutcomeSystem,
} from '@creativo/domains/waitlist/systems';

/**
 * `cancelWaitlist` — withdraw a waitlist request (`cancel-waitlist.ts`,
 * blueprint §4.1): one transaction reads the request, and
 * `WaitlistSystem.cancel` decides — its `CANCELLED` transition, nothing for
 * a request already cancelled (idempotent on purpose), not-found and
 * not-yours alike, and a request the matcher concluded refused.
 *
 * The two input refusals (no caller, no request id) are the edge decoder's
 * (`waitlist.wire.ts`, F1-3): this pipeline only ever sees a verified owner
 * and a request id.
 */

export type CancelWaitlistCommand = {
  /** The verified caller — only the owner may withdraw. */
  readonly ownerUserId: UserId;
  readonly requestId: WaitlistRequestId;
};

export type CancelWaitlistPorts = CommitPorts & ClockPorts;

export const cancelWaitlist =
  (ports: CancelWaitlistPorts) =>
  async (
    cmd: CancelWaitlistCommand,
  ): Promise<
    Result<WaitlistCall.Requested, CancelWaitlistRefusal | RepositoryError>
  > => {
    const path = [Collections.WaitlistRequests, cmd.requestId];
    const committed = await ports.commit(
      async (tx) => {
        const request = await tx.get<WaitlistRequest>(path);
        const keys =
          request && request.ownerUserId === cmd.ownerUserId
            ? WaitlistOfferSystem.keys(request)
            : [];
        const days = keys.length
          ? await tx.getAll<BarberBusyDay>(
              keys.map((key) => [Collections.BarberBusy, key]),
            )
          : [];
        const history = keys.length
          ? await tx.get<WaitlistOutcome>(
              WaitlistOutcomeSystem.path(cmd.requestId),
            )
          : null;
        // A matcher may have won the previous attempt, or the hold may have
        // expired while waiting for the reads. Stamp this snapshot only.
        const resources =
          request && keys.length ? await readOfferedDays(tx, [request]) : [];
        return { request, days, history, resources, atUtcMs: ports.nowUtcMs() };
      },
      ({ request, days, history, resources, atUtcMs }) => {
        const plan = WaitlistSystem.cancel(request, cmd.ownerUserId, atUtcMs);
        if (!plan.ok || !request?.offerSeats?.length) return plan;
        return Result.ok({
          writes: [
            ...WaitlistOfferSystem.surrender(
              request,
              days,
              atUtcMs,
              WaitlistStatus.Cancelled,
              resources,
            ),
            ...WaitlistOutcomeSystem.close(history, request, atUtcMs, null),
          ],
        });
      },
    );
    return committed.ok ? Result.ok({ requestId: cmd.requestId }) : committed;
  };

/** Bounded, indexed sweep. A round can be claimed or returned, never both.
 * Each release writes the busy projection, waking the next eligible watcher. */
export const expireWaitlistOffers =
  (ports: CancelWaitlistPorts) => async () => {
    const now = ports.nowUtcMs();
    const due = await ports.commit(
      (tx) =>
        tx.query<WaitlistRequest>({
          collection: [Collections.WaitlistRequests],
          where: [
            { field: 'offerExpiresAtUtcMs', op: QueryOp.Gt, value: 0 },
            { field: 'offerExpiresAtUtcMs', op: QueryOp.Lte, value: now },
          ],
          orderBy: [],
          limit: 100,
        }),
      (requests) => Result.ok({ requests, writes: [] }),
    );
    if (!due.ok) return due;
    // Each hold has its own transaction. One failed release must not
    // cost everyone else another sweep. Report it after the other holds.
    let firstFailure: RepositoryError | null = null;
    for (const candidate of due.value.requests) {
      const released = await ports.commit(
        async (tx) => {
          const request = await tx.get<WaitlistRequest>([
            Collections.WaitlistRequests,
            candidate.id,
          ]);
          const keys = request ? WaitlistOfferSystem.keys(request) : [];
          const days = keys.length
            ? await tx.getAll<BarberBusyDay>(
                keys.map((key) => [Collections.BarberBusy, key]),
              )
            : [];
          return {
            request,
            days,
            resources:
              request && keys.length
                ? await readOfferedDays(tx, [request])
                : [],
          };
        },
        ({
          request,
          days,
          resources,
        }): Result<{ readonly writes: readonly WriteOp[] }, never> =>
          Result.ok({
            writes: request
              ? WaitlistOfferSystem.surrender(
                  request,
                  days,
                  now,
                  WaitlistStatus.Open,
                  resources,
                )
              : [],
          }),
      );
      if (!released.ok) firstFailure ??= released.error;
    }
    return firstFailure ? Result.err(firstFailure) : Result.ok(null);
  };
