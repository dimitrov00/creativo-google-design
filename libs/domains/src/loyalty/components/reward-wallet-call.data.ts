import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  CustomerId,
  LocalDate,
  Result,
  RewardId,
} from '@creativo/domains/foundation/primitives';
import { RedemptionOp } from './journal-effect.data';
import { Points } from './points.data';
import type { RedemptionRecord } from './reward-redemption.data';

/** The account holder sees reward activity without staff, visit or journal identifiers. */
export type RewardWalletCall = { readonly customerId: CustomerId };

export const RewardWalletCall = {
  accepts(raw: unknown): raw is RewardWalletCall {
    const row = CallAnswer.read(raw);
    return (
      !!row &&
      CustomerId.is(row['customerId']) &&
      Object.keys(row).every(
        (key) => key === 'customerId' || key === 'operationId',
      )
    );
  },
  decode(raw: unknown): Result<RewardWalletCall.Answer, PipelineError> {
    const row = CallAnswer.read(raw);
    if (!row) return CallAnswer.unusable();
    const seq = row['seq'];
    const pointsPerVisit = row['pointsPerVisit'];
    const entries = row['activity'];
    const purchases = row['purchases'];
    if (
      typeof seq !== 'number' ||
      !Number.isSafeInteger(seq) ||
      seq < 0 ||
      (pointsPerVisit !== null &&
        (typeof pointsPerVisit !== 'number' ||
          !Number.isSafeInteger(pointsPerVisit) ||
          pointsPerVisit <= 0)) ||
      !Array.isArray(entries) ||
      entries.length > 10 ||
      (purchases !== null && !Array.isArray(purchases))
    )
      return CallAnswer.unusable();
    const activity: RewardWalletCall.Activity[] = [];
    for (const rawEntry of entries) {
      const item = CallAnswer.read(rawEntry);
      if (!item) return CallAnswer.unusable();
      const redemptionOp = item['redemptionOp'];
      const cost = item['cost'];
      const localDate = item['localDate'];
      const rewardId = item['rewardId'];
      const balanceAfter = item['balanceAfter'];
      if (
        (redemptionOp !== RedemptionOp.Redeemed &&
          redemptionOp !== RedemptionOp.Reversed &&
          redemptionOp !== RedemptionOp.Expired) ||
        !LocalDate.is(localDate) ||
        !RewardId.is(rewardId) ||
        typeof cost !== 'number' ||
        !Number.isSafeInteger(cost) ||
        cost <= 0 ||
        typeof balanceAfter !== 'number' ||
        !Number.isSafeInteger(balanceAfter)
      )
        return CallAnswer.unusable();
      activity.push({
        redemptionOp,
        localDate,
        rewardId,
        cost: Points.of(cost),
        balanceAfter,
      });
    }
    const recent: RedemptionRecord[] = [];
    for (const rawPurchase of purchases ?? []) {
      const item = CallAnswer.read(rawPurchase);
      if (!item) return CallAnswer.unusable();
      const rewardId = item['rewardId'];
      const on = item['on'];
      if (!RewardId.is(rewardId) || !LocalDate.is(on))
        return CallAnswer.unusable();
      recent.push({ rewardId, on });
    }
    return Result.ok({
      seq,
      pointsPerVisit:
        pointsPerVisit === null ? null : Points.of(pointsPerVisit),
      activity,
      purchases: purchases === null ? null : recent,
    });
  },
} as const;

export namespace RewardWalletCall {
  export type Activity = {
    readonly rewardId: RewardId;
    readonly redemptionOp: RedemptionOp;
    readonly localDate: LocalDate;
    readonly cost: Points;
    readonly balanceAfter: number;
  };
  export type Answer = {
    readonly seq: number;
    /** Positive points for a qualifying visit today, or null if no rate is in force. */
    readonly pointsPerVisit: Points | null;
    /** A truncated history cannot prove eligibility for capped offers. */
    readonly purchases: readonly RedemptionRecord[] | null;
    readonly activity: readonly Activity[];
  };
}
