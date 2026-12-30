import { FlagName } from '@creativo/domains/contracts/components';
import {
  Collections,
  VISIT_POINTS_DOC,
} from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import type { Customer } from '@creativo/domains/customers/entities';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import type { User } from '@creativo/domains/identity/entities';
import type { RewardWalletCall } from '@creativo/domains/loyalty/components';
import type { LoyaltyAccount } from '@creativo/domains/loyalty/entities';
import {
  RewardSettlementSystem,
  VisitPointsSystem,
  type RewardFailure,
  type VisitPointsPolicy,
} from '@creativo/domains/loyalty/systems';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import {
  purchaseHistory,
  type SettlementPorts,
} from './settle-reward.pipeline';

export type RewardWalletCommand = RewardWalletCall & {
  readonly callerUserId: UserId;
};

/** Serve the owner's receipt summary and today's rate. Never send the policy document. */
export const loadRewardWallet =
  (ports: SettlementPorts) =>
  async (
    cmd: RewardWalletCommand,
  ): Promise<Result<RewardWalletCall.Answer, RewardFailure>> => {
    if (
      !ports.flagOn(FlagName.LoyaltySelfView) ||
      !ports.flagOn(FlagName.LoyaltyPoints) ||
      !ports.flagOn(FlagName.DiscountsGrants)
    )
      return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
    const now = ports.nowUtcMs();
    return ports.commit(
      async (tx) => {
        const [customer, caller, account] = await Promise.all([
          tx.get<Customer>([Collections.Customers, cmd.customerId]),
          tx.get<User>([Collections.Users, cmd.callerUserId]),
          tx.get<LoyaltyAccount>([Collections.LoyaltyAccounts, cmd.customerId]),
        ]);
        if (
          !RewardSettlementSystem.ownsWallet(
            cmd.customerId,
            cmd.callerUserId,
            customer,
            caller,
            account,
            now,
          )
        )
          return null;
        const [history, policy] = await Promise.all([
          purchaseHistory(tx, cmd.customerId),
          tx.get<VisitPointsPolicy>([
            Collections.LoyaltyPolicies,
            VISIT_POINTS_DOC,
          ]),
        ]);
        const location = policy
          ? await tx.get<ShopLocation>([
              Collections.Locations,
              ports.defaultLocationId,
            ])
          : null;
        return { account, history, policy, location };
      },
      (read) => {
        if (read === null)
          return Result.err(
            PipelineError.bare(PipelineErrorCode.Unauthenticated),
          );
        const zone =
          read.location && ZonedTimeSystem.checkZone(read.location.timeZone);
        const today = zone?.ok
          ? ZonedTimeSystem.shopNow(now, zone.value).localDate
          : null;
        const rate = VisitPointsSystem.rateOn(read.policy, today);
        return Result.ok({
          ...RewardSettlementSystem.wallet(read.account, read.history, rate),
          writes: [],
        });
      },
    );
  };
