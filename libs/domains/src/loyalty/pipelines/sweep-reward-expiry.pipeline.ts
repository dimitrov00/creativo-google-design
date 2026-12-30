import { FlagName, type WriteOp } from '@creativo/domains/contracts/components';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import {
  RepositoryError,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  JournalEntryId,
  Result,
} from '@creativo/domains/foundation/primitives';
import type {
  ExpiringCouponPurchase,
  JournalEntry,
} from '@creativo/domains/loyalty/entities';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import { RewardSettlementSystem } from '@creativo/domains/loyalty/systems';
import { type SettlementPorts, settleReward } from './settle-reward.pipeline';

type Candidates = {
  readonly grants: readonly ExpiringCouponPurchase[];
  readonly receipts: readonly (JournalEntry | null)[];
};
type Sweep = {
  readonly examined: number;
  readonly expired: number;
  readonly deferred: number;
};

/** One indexed page per tick. The candidates are hints. Each mutation
 * verifies the purchase, debit and grant again in its own transaction. */
export const sweepRewardExpiry =
  (ports: SettlementPorts) =>
  async (): Promise<Result<Sweep, RepositoryError>> => {
    if (
      !ports.flagOn(FlagName.LoyaltyPoints) ||
      !ports.flagOn(FlagName.DiscountsGrants)
    )
      return Result.ok({ examined: 0, expired: 0, deferred: 0 });
    const now = ports.nowUtcMs();
    const read = await ports.commit<Candidates, Candidates, never>(
      async (tx) => {
        const grants = await tx.query<ExpiringCouponPurchase>({
          collection: [Collections.CouponGrants],
          where: [
            { field: 'grantStatus', op: QueryOp.Eq, value: GrantStatus.Active },
            { field: 'rewardCheckAtUtcMs', op: QueryOp.Lt, value: now },
          ],
          orderBy: [{ field: 'rewardCheckAtUtcMs', descending: false }],
          limit: RewardSettlementSystem.EXPIRY_BATCH,
        });
        const paths: string[][] = [];
        for (const grant of grants) {
          if (JournalEntryId.is(grant.rewardReceiptId))
            paths.push([Collections.ClientJournal, grant.rewardReceiptId]);
        }
        const receipts = paths.length
          ? await tx.getAll<JournalEntry>(paths)
          : [];
        return { grants, receipts };
      },
      (snapshot) => Result.ok({ ...snapshot, writes: [] }),
    );
    if (!read.ok) return read;
    const receipts = new Map<JournalEntryId, JournalEntry>();
    for (const row of read.value.receipts) if (row) receipts.set(row.id, row);
    const settle = settleReward(ports);
    let expired = 0;
    let deferred = 0;
    for (const grant of read.value.grants) {
      const row = grant.rewardReceiptId
        ? receipts.get(grant.rewardReceiptId)
        : null;
      const request = RewardSettlementSystem.expiryRequest(
        grant,
        row ?? null,
        now,
        ports.hash,
      );
      if (request) {
        const result = await settle(request);
        if (result.ok) {
          if (!result.value.replay) expired++;
          continue;
        }
        // A transport failure should retry promptly. A broken order must
        // leave room for the next page without changing its validity.
        if (
          RepositoryError.guard(result.error) &&
          result.error.errorCode !== RepositoryErrorCode.Malformed
        )
          return Result.err(result.error);
      }
      const delayed = await ports.commit(
        (tx) =>
          tx.get<ExpiringCouponPurchase>([Collections.CouponGrants, grant.id]),
        (
          fresh,
        ): Result<
          { readonly changed: boolean; readonly writes: readonly WriteOp[] },
          never
        > => {
          const writes = RewardSettlementSystem.retryExpiryWrites(
            grant,
            fresh,
            now,
          );
          return Result.ok({ changed: writes.length > 0, writes });
        },
      );
      if (!delayed.ok) return delayed;
      if (delayed.value.changed) deferred++;
    }
    return Result.ok({ examined: read.value.grants.length, expired, deferred });
  };
