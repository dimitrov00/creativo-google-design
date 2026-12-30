import type {
  DepositCall,
  DepositCheckout,
  DepositProvider,
} from '@creativo/domains/booking/components';
import type {
  AppointmentId,
  ClientOperationId,
  CustomerId,
  LocationId,
  OperationId,
  PriceCents,
  ServiceId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/** One server-only head per visit. Never persist the bearer Checkout URL.
 * The current operation is durable before any external request is sent. */
export type DepositRecord = DepositCheckout & {
  readonly id: AppointmentId;
  readonly revision: number;
  readonly depositProvider: DepositProvider;
  readonly depositState: DepositCall.State;
  readonly locationId: LocationId;
  readonly holderCustomerId: CustomerId;
  readonly serviceId: ServiceId;
  readonly principalCents: PriceCents;
  readonly sessionId: OperationId | null;
  readonly paidCents: PriceCents;
  readonly refundedCents: PriceCents;
  readonly refundTargetCents: PriceCents;
  readonly paidAtUtcMs: UtcEpochMs | null;
  readonly updatedAtUtcMs: UtcEpochMs;
  readonly pendingAction: DepositCall.Action | null;
  readonly requestId: ClientOperationId;
  readonly requestedAction: DepositCall.Action;
  readonly requestedRefundCents: PriceCents | null;
  readonly requestedBy: UserId | null;
};

/** The provider sees only an opaque attempt key. It never chooses a visit. */
export type DepositAttempt = {
  readonly id: ClientOperationId;
  readonly appointmentId: AppointmentId;
};
