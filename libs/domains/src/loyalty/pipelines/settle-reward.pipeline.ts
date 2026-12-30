import type {
  DefaultLocationPorts,
  LocationLoadPorts,
} from '@creativo/domains/catalog/ports';
import { FlagName } from '@creativo/domains/contracts/components';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  FlagsPorts,
  HashPorts,
  ReadTx,
} from '@creativo/domains/contracts/ports';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  type CouponGrantId,
  type CustomerId,
  JournalEntryId,
  Result,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import type { User } from '@creativo/domains/identity/entities';
import {
  JournalEffect,
  JournalVisibility,
  RedemptionOp,
} from '@creativo/domains/loyalty/components';
import type {
  Coupon,
  CouponGrant,
  JournalEntry,
  LoyaltyAccount,
  RewardCatalogItem,
} from '@creativo/domains/loyalty/entities';
import {
  RewardSettlementSystem,
  type RewardReads,
  type RewardRequest,
  type RewardResult,
  type RewardFailure,
} from '@creativo/domains/loyalty/systems';
import { readShopZone } from '@creativo/domains/scheduling/zone';

export type SettlementPorts = ClockPorts &
  CommitPorts &
  HashPorts &
  FlagsPorts &
  LocationLoadPorts &
  DefaultLocationPorts;

/** The existing per-customer journal index ends in descending sequence. */
export async function purchaseHistory(
  tx: ReadTx,
  customerId: CustomerId,
): Promise<readonly JournalEntry[]> {
  return tx.query<JournalEntry>({
    collection: [Collections.ClientJournal],
    where: [
      { field: 'customerId', op: QueryOp.Eq, value: customerId },
      {
        field: 'journalVisibility',
        op: QueryOp.Eq,
        value: JournalVisibility.Client,
      },
      {
        field: 'journalEffect',
        op: QueryOp.Eq,
        value: JournalEffect.Redemption,
      },
    ],
    orderBy: [{ field: 'seq', descending: true }],
    limit: RewardSettlementSystem.HISTORY_LIMIT + 1,
  });
}

async function readOrder(
  tx: ReadTx,
  cmd: RewardRequest,
  grantId: CouponGrantId,
): Promise<RewardReads> {
  const { customerId, redemptionOp, beforeSeq } = cmd;
  const [customer, caller, account, grant, reward, coupon, debit, receipt] =
    await Promise.all([
      tx.get<Customer>([Collections.Customers, customerId]),
      redemptionOp === RedemptionOp.Expired
        ? null
        : tx.get<User>([Collections.Users, cmd.callerUserId]),
      tx.get<LoyaltyAccount>([Collections.LoyaltyAccounts, customerId]),
      tx.get<CouponGrant>([Collections.CouponGrants, grantId]),
      redemptionOp === RedemptionOp.Expired
        ? null
        : tx.get<RewardCatalogItem>([Collections.RewardsCatalog, cmd.rewardId]),
      redemptionOp === RedemptionOp.Redeemed
        ? tx.get<Coupon>([Collections.Coupons, cmd.couponId])
        : null,
      tx.get<JournalEntry>([
        Collections.ClientJournal,
        JournalEntryId.forEntry(customerId, beforeSeq + 1),
      ]),
      tx.get<JournalEntry>([
        Collections.ClientJournal,
        JournalEntryId.forEntry(customerId, beforeSeq + 2),
      ]),
    ]);
  // Only a limited catalogue item needs a history read. Existing feed
  // index #21 has this prefix. Never count from a truncated history.
  const history =
    redemptionOp === RedemptionOp.Redeemed &&
    !grant &&
    reward?.perClientLimitCount
      ? await purchaseHistory(tx, customerId)
      : [];
  return {
    customer,
    caller,
    account,
    grant,
    reward,
    coupon,
    debit,
    receipt,
    history,
  };
}

/**
 * The caller identity and shop-admin roles are verified by
 * the trusted boundary. Expiry is a worker action. No callable accepts this
 * union from a client. Keep issuance off if pauses lack a live read model.
 */
export const settleReward =
  (ports: SettlementPorts, acceptedTerms: string | null = null) =>
  async (cmd: RewardRequest): Promise<Result<RewardResult, RewardFailure>> => {
    if (
      !ports.flagOn(FlagName.LoyaltyPoints) ||
      !ports.flagOn(FlagName.DiscountsGrants) ||
      (cmd.redemptionOp === RedemptionOp.Redeemed &&
        (!ports.flagOn(FlagName.LoyaltySelfView) ||
          ports.flagOn(FlagName.ClientPause)))
    ) {
      return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
    }
    const zone = await readShopZone(ports)(null);
    if (!zone.ok) return zone;
    const { utcEpochMs, localDate } = ZonedTimeSystem.shopNow(
      ports.nowUtcMs(),
      zone.value,
    );
    const moment = { nowUtcMs: utcEpochMs, localDate };
    const id = RewardSettlementSystem.grantId(cmd, ports.hash);
    const attempt = () =>
      ports.commit<RewardReads, RewardResult, RewardFailure>(
        (tx) => readOrder(tx, cmd, id),
        (snapshot) =>
          RewardSettlementSystem.decide(
            cmd,
            id,
            snapshot,
            moment,
            acceptedTerms,
          ),
      );
    // A competing creation can surface outside the SDK's transaction
    // retries. Read its receipt once. Only the matching intent can replay.
    const result = await attempt();
    return !result.ok &&
      result.error.errorCode === RepositoryErrorCode.AlreadyExists
      ? attempt()
      : result;
  };
