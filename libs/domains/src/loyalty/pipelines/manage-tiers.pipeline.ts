import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  DefaultLocationPorts,
  LocationLoadPorts,
} from '@creativo/domains/catalog/ports';
import { FlagName } from '@creativo/domains/contracts/components';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
  type RepositoryError,
} from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  FlagsPorts,
} from '@creativo/domains/contracts/ports';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  Result,
  TierRevisionId,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import type { User } from '@creativo/domains/identity/entities';
import {
  TierAction,
  type TierRulesCall,
} from '@creativo/domains/loyalty/components';
import type {
  TierRevision,
  TierDefinition,
} from '@creativo/domains/loyalty/entities';
import {
  TierRulesSystem,
  type TierCommand,
} from '@creativo/domains/loyalty/systems';
import { readShopZone } from '@creativo/domains/scheduling/zone';

export type TierRulePorts = CommitPorts &
  ClockPorts &
  FlagsPorts &
  LocationLoadPorts &
  DefaultLocationPorts;

type Snapshot = {
  readonly head: TierRevision | null;
  readonly previous: TierRevision | null;
  readonly tiers: readonly TierDefinition[];
  readonly history: readonly Appointment[];
};

/** A progress read returns just a count and thresholds. Only admins may schedule a revision. */
export const manageTiers =
  (ports: TierRulePorts) =>
  async (
    cmd: TierCommand,
  ): Promise<Result<TierRulesCall.Answer, PipelineError | RepositoryError>> => {
    if (!ports.flagOn(FlagName.LoyaltyTiers))
      return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
    const zone = await readShopZone(ports)(null);
    if (!zone.ok) return zone;
    const now = ports.nowUtcMs();
    const today = ZonedTimeSystem.shopNow(now, zone.value).localDate;
    const self = ports.flagOn(FlagName.LoyaltySelfView);
    return ports.commit<Snapshot | null, TierRulesCall.Answer, PipelineError>(
      async (tx) => {
        const [caller, customer] = await Promise.all([
          tx.get<User>([Collections.Users, cmd.callerUserId]),
          cmd.tierAction === TierAction.Progress
            ? tx.get<Customer>([Collections.Customers, cmd.customerId])
            : null,
        ]);
        if (!TierRulesSystem.allowed(cmd, caller, customer, self, now))
          return null;
        const [head, tiers, history] = await Promise.all([
          tx.get<TierRevision>([
            Collections.LoyaltyPolicies,
            TierRevisionId.HEAD,
          ]),
          tx.query<TierDefinition>({
            collection: [Collections.TierDefinitions],
            where: [],
            orderBy: [],
            limit: 5,
          }),
          cmd.tierAction === TierAction.Progress
            ? tx.query<Appointment>({
                collection: [Collections.Appointments],
                where: [
                  {
                    field: 'subjectCustomerIds',
                    op: QueryOp.ArrayContains,
                    value: cmd.customerId,
                  },
                  {
                    field: 'localDate',
                    op: QueryOp.Gte,
                    value: TierRulesSystem.firstDay(today),
                  },
                  { field: 'localDate', op: QueryOp.Lte, value: today },
                ],
                orderBy: [{ field: 'localDate', descending: false }],
                limit: TierRulesSystem.HISTORY_LIMIT + 1,
              })
            : [],
        ]);
        const prior = TierRulesSystem.priorVersion(head, today);
        const previous =
          prior === null
            ? null
            : await tx.get<TierRevision>([
                Collections.LoyaltyPolicies,
                TierRevisionId.revision(prior),
              ]);
        return { head, previous, tiers, history };
      },
      (read) =>
        read === null
          ? Result.err(PipelineError.bare(PipelineErrorCode.Unauthenticated))
          : TierRulesSystem.decide(
              cmd,
              today,
              now,
              read.tiers,
              read.head,
              read.previous,
              read.history,
            ),
    );
  };
