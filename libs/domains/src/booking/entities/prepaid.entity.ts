import type {
  PrepaidCall,
  PrepaidAction,
} from '@creativo/domains/booking/components';
import type {
  ClientOperationId,
  GiftVoucherId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { GiftVoucher } from '@creativo/domains/loyalty/entities';

/** A holder-only gift or package. One full unit maps to one fixed-price visit. */
export type PrepaidVoucher = GiftVoucher & PrepaidCall.Conditions;
/** Immutable external-till evidence. Keys are hashes of normalized receipt references. */
export type PrepaidMovement = PrepaidCall.Conditions & {
  readonly id: GiftVoucherId;
  readonly prepaidAction:
    typeof PrepaidAction.Sell | typeof PrepaidAction.Refund;
  readonly voucherId: GiftVoucherId;
  readonly recordedBy: UserId;
  readonly operationId: ClientOperationId;
  readonly recordedAtUtcMs: UtcEpochMs;
  readonly drawerRevision: number;
};
