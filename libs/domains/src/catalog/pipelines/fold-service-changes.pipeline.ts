import { Actor, SystemSource } from '@creativo/domains/identity/components';
import {
  type LocalDate,
  OperationId,
  Result,
  type ServiceId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type { Service } from '@creativo/domains/catalog/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  IdPorts,
  LogPorts,
} from '@creativo/domains/contracts/ports';
import {
  type ServiceFold,
  ServiceFoldSystem,
} from '@creativo/domains/catalog/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  TEAM_LOCATIONS,
  TEAM_SERVICES,
} from '@creativo/domains/team/pipelines';

/**
 * `foldServiceChanges` — the daily fold of scheduled changes
 * (`docs/designs/catalogue-editor.md` «Drafts and scheduled changes»):
 * every service whose change is due is rewritten as it stands on the
 * change's day — the eight own fields from the `scheduled*` slice, the
 * slice emptied — and every upcoming service whose launch day has come is
 * listed (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`),
 * in ONE commit (Law 4: the transaction is the sandwich):
 *
 * 1. **Read** every service and every shop.
 * 2. **Decide** (`ServiceFoldSystem.foldPlan`): «today» is each shop's
 *    own, from the clock and its zone, read once here (Law 7); a change is
 *    due once EVERY shop's today has reached its date — a shop whose clock
 *    is behind keeps pricing its visits by the change
 *    (`ServiceScheduleSystem.asOf`) until then, so the hour the fold runs
 *    never moves a price. Each folded service is stamped with the run's
 *    operation and gets one audit row credited to the job
 *    (`SCHEDULED_JOB`), in the same commit.
 * 3. **Write** the plan; nothing at all when nothing is due, so a second
 *    run on the same day, or a retry, writes nothing.
 *
 * The run takes no command: the tick carries nothing the fold reads.
 */

/** What a run folded and launched, by service. */
export type FoldServiceChangesAnswer = {
  readonly foldedServiceIds: readonly ServiceId[];
  readonly launchedServiceIds: readonly ServiceId[];
};

export type FoldServiceChangesPorts = CommitPorts &
  ClockPorts &
  IdPorts &
  HashPorts &
  LogPorts;

/**
 * Today on each shop's own wall clock — the ingestion boundary's one zone
 * read (Law 7): what a scheduled change must come after
 * (`editCatalog`), and what it is folded on.
 */
export function shopDaysOf(
  locations: readonly ShopLocation[],
  nowUtcMs: UtcEpochMs,
): readonly LocalDate[] {
  const days: LocalDate[] = [];
  for (const location of locations) {
    days.push(ZonedTimeSystem.shopNow(nowUtcMs, location.timeZone).localDate);
  }
  return days;
}

type Snapshot = {
  readonly services: readonly Service[];
  readonly locations: readonly ShopLocation[];
};

export const foldServiceChanges =
  (ports: FoldServiceChangesPorts) =>
  async (): Promise<Result<FoldServiceChangesAnswer, RepositoryError>> => {
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    const operationId = OperationId.of(ports.nextId());
    const actor = Actor.system(SystemSource.ScheduledJob);
    const committed = await ports.commit(
      async (tx): Promise<Snapshot> => {
        const [services, locations] = await Promise.all([
          tx.query<Service>(TEAM_SERVICES),
          tx.query<ShopLocation>(TEAM_LOCATIONS),
        ]);
        return { services, locations };
      },
      ({ services, locations }): Result<ServiceFold, never> =>
        Result.ok(
          ServiceFoldSystem.foldPlan(
            services,
            shopDaysOf(locations, nowUtcMs),
            { operationId, actor, nowUtcMs },
            ports.hash,
          ),
        ),
    );
    if (!committed.ok) return committed;
    const { foldedServiceIds, launchedServiceIds } = committed.value;
    if (foldedServiceIds.length > 0 || launchedServiceIds.length > 0) {
      ports.log('info', LogEvent.CatalogServiceChangesFolded, {
        operationId,
        foldedServiceIds,
        launchedServiceIds,
      });
    }
    return Result.ok({ foldedServiceIds, launchedServiceIds });
  };
