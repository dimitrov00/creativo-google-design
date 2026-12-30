import { CallAnswer } from '@creativo/domains/contracts/components';
import {
  ClientOperationId,
  CouponGrantId,
  CustomerId,
  JournalEntryId,
} from '@creativo/domains/foundation/primitives';
import { RedeemRewardCall } from './redeem-reward-call.data';

/** Select an existing purchase. Only its immutable receipt supplies the refund amount. */
export type ReverseRewardCall = {
  readonly operationId: ClientOperationId;
  readonly customerId: CustomerId;
  readonly grantId: CouponGrantId;
  readonly receiptId: JournalEntryId;
};

export const ReverseRewardCall = {
  accepts(raw: unknown): raw is ReverseRewardCall {
    const row = CallAnswer.read(raw);
    return (
      !!row &&
      Object.keys(row).length === 4 &&
      ClientOperationId.is(row['operationId']) &&
      CustomerId.is(row['customerId']) &&
      CouponGrantId.is(row['grantId']) &&
      JournalEntryId.is(row['receiptId'])
    );
  },
  decode: RedeemRewardCall.decode,
} as const;

export namespace ReverseRewardCall {
  export type Answer = RedeemRewardCall.Answer;
}
