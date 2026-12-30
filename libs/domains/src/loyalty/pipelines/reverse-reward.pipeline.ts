import { FlagName } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  RedemptionOp,
  type ReverseRewardCall,
} from '@creativo/domains/loyalty/components';
import type {
  JournalEntry,
  PurchasedCouponGrant,
} from '@creativo/domains/loyalty/entities';
import {
  RewardSettlementSystem,
  type RewardFailure,
  type RewardOrder,
  type RewardResult,
} from '@creativo/domains/loyalty/systems';
import { settleReward, type SettlementPorts } from './settle-reward.pipeline';

export type ReverseRewardCommand = ReverseRewardCall & {
  readonly callerUserId: UserId;
  readonly callerRoles: readonly Role[];
};

type PurchaseProof = {
  readonly grant: PurchasedCouponGrant | null;
  readonly receipt: JournalEntry | null;
};

/** Resolve the selected receipt, then settle under a fresh transaction. The
 * latter rechecks the owner, current administrator, debit and grant use.
 * The original purchase is the idempotency key even across different desks. */
export const reverseReward =
  (ports: SettlementPorts) =>
  async (
    cmd: ReverseRewardCommand,
  ): Promise<Result<RewardResult, RewardFailure>> => {
    if (!cmd.callerRoles.includes(Role.Admin))
      return Result.err(PipelineError.bare(PipelineErrorCode.Unauthenticated));
    if (
      !ports.flagOn(FlagName.LoyaltyPoints) ||
      !ports.flagOn(FlagName.DiscountsGrants)
    )
      return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
    const purchase = await ports.commit<
      PurchaseProof,
      RewardOrder,
      PipelineError
    >(
      async (tx) => {
        const [grant, receipt] = await Promise.all([
          tx.get<PurchasedCouponGrant>([Collections.CouponGrants, cmd.grantId]),
          tx.get<JournalEntry>([Collections.ClientJournal, cmd.receiptId]),
        ]);
        return { grant, receipt };
      },
      ({ grant, receipt }) => {
        const order =
          grant && grant.customerId === cmd.customerId
            ? RewardSettlementSystem.purchaseOrder(grant, receipt, ports.hash)
            : null;
        return order
          ? Result.ok({ ...order, writes: [] })
          : Result.err(PipelineError.bare(PipelineErrorCode.CatalogChanged));
      },
    );
    if (!purchase.ok) return purchase;
    return settleReward(ports)({
      ...purchase.value,
      redemptionOp: RedemptionOp.Reversed,
      callerUserId: cmd.callerUserId,
      callerRoles: cmd.callerRoles,
    });
  };
