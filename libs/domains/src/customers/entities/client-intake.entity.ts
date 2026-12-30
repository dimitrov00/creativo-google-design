import type { ClientIntakeReceipt } from '@creativo/domains/customers/components';
import type {
  CustomerId,
  OperationId,
} from '@creativo/domains/foundation/primitives';

/** Existing private receipt retained solely for privacy exports and erasure. */
export type ClientIntake = ClientIntakeReceipt & {
  readonly id: CustomerId;
  readonly writeOperationId: OperationId;
};
