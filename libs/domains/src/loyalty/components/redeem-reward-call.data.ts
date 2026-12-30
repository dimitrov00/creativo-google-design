import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  ClientOperationId,
  CouponGrantId,
  CouponId,
  CustomerId,
  Result,
  RewardId,
} from '@creativo/domains/foundation/primitives';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import { Points } from './points.data';

/** The signed-in client may only request a purchase. Neither returns nor
 * expiry, identity or an account balance come from this wire. */
export type RedeemRewardCall = {
  readonly operationId: ClientOperationId;
  readonly customerId: CustomerId;
  readonly beforeSeq: number;
  readonly rewardId: RewardId;
  readonly couponId: CouponId;
  readonly cost: Points;
  readonly terms: string;
};

export const RedeemRewardCall = {
  accepts(raw: unknown): raw is RedeemRewardCall {
    const row = CallAnswer.read(raw);
    if (!row || Object.keys(row).length !== 7) return false;
    const cost = row['cost'];
    const seq = row['beforeSeq'];
    const terms = row['terms'];
    return (
      ClientOperationId.is(row['operationId']) &&
      CustomerId.is(row['customerId']) &&
      RewardId.is(row['rewardId']) &&
      CouponId.is(row['couponId']) &&
      typeof cost === 'number' &&
      Number.isSafeInteger(cost) &&
      cost > 0 &&
      Points.parse(cost).ok &&
      typeof seq === 'number' &&
      Number.isSafeInteger(seq) &&
      seq >= 0 &&
      typeof terms === 'string' &&
      terms.length > 0 &&
      terms.length <= 2048
    );
  },
  decode(raw: unknown): Result<RedeemRewardCall.Answer, PipelineError> {
    const row = CallAnswer.read(raw);
    if (!row) return CallAnswer.unusable();
    const grantStatus = row['grantStatus'];
    const grantId = row['grantId'];
    const balance = row['balance'];
    const replay = row['replay'];
    if (
      !CouponGrantId.is(grantId) ||
      typeof replay !== 'boolean' ||
      typeof balance !== 'number' ||
      !Number.isSafeInteger(balance) ||
      (grantStatus !== GrantStatus.Active &&
        grantStatus !== GrantStatus.Expired &&
        grantStatus !== GrantStatus.Used &&
        grantStatus !== GrantStatus.Revoked)
    )
      return CallAnswer.unusable();
    return Result.ok({ grantStatus, grantId, balance, replay });
  },
} as const;

export namespace RedeemRewardCall {
  export type Answer = {
    readonly grantId: CouponGrantId;
    readonly grantStatus: GrantStatus;
    readonly balance: number;
    readonly replay: boolean;
  };
}
