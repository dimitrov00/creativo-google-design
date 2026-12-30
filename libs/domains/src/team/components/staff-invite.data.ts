import type {
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { TeamErrorCode } from '@creativo/domains/team/errors';

/** Whether access was granted is independent of the delivery attempt. */
export const StaffInviteStatus = {
  Pending: 'PENDING',
  Accepted: 'ACCEPTED',
  Revoked: 'REVOKED',
} as const;
export type StaffInviteStatus =
  (typeof StaffInviteStatus)[keyof typeof StaffInviteStatus];

export type StaffInviteLifecycle =
  | StaffInviteLifecycle.Pending
  | StaffInviteLifecycle.Accepted
  | StaffInviteLifecycle.Revoked;

export const StaffInviteLifecycle = {
  pending(): StaffInviteLifecycle.Pending {
    return { staffInviteStatus: StaffInviteStatus.Pending };
  },
  accepted(
    acceptedByUserId: UserId,
    acceptedAtUtcMs: UtcEpochMs,
  ): StaffInviteLifecycle.Accepted {
    return {
      staffInviteStatus: StaffInviteStatus.Accepted,
      acceptedByUserId,
      acceptedAtUtcMs,
    };
  },
  revoked(revokedAtUtcMs: UtcEpochMs): StaffInviteLifecycle.Revoked {
    return { staffInviteStatus: StaffInviteStatus.Revoked, revokedAtUtcMs };
  },
} as const;

export namespace StaffInviteLifecycle {
  export type Pending = {
    readonly staffInviteStatus: typeof StaffInviteStatus.Pending;
  };
  export type Accepted = {
    readonly staffInviteStatus: typeof StaffInviteStatus.Accepted;
    readonly acceptedAtUtcMs: UtcEpochMs;
    readonly acceptedByUserId: UserId;
  };
  export type Revoked = {
    readonly staffInviteStatus: typeof StaffInviteStatus.Revoked;
    readonly revokedAtUtcMs: UtcEpochMs;
  };
}

export const StaffInviteDelivery = {
  NotSent: 'NOT_SENT',
  Sent: 'SENT',
  Failed: 'FAILED',
} as const;
export type StaffInviteDelivery =
  (typeof StaffInviteDelivery)[keyof typeof StaffInviteDelivery];

export type StaffInviteDispatch =
  | StaffInviteDispatch.NotSent
  | StaffInviteDispatch.Sent
  | StaffInviteDispatch.Failed;

export const StaffInviteDispatch = {
  notSent(): StaffInviteDispatch.NotSent {
    return { staffInviteDelivery: StaffInviteDelivery.NotSent };
  },
  sent(deliverySentAtUtcMs: UtcEpochMs): StaffInviteDispatch.Sent {
    return {
      staffInviteDelivery: StaffInviteDelivery.Sent,
      deliverySentAtUtcMs,
    };
  },
  failed(
    deliveryFailedAtUtcMs: UtcEpochMs,
    deliveryErrorCode: TeamErrorCode,
  ): StaffInviteDispatch.Failed {
    return {
      staffInviteDelivery: StaffInviteDelivery.Failed,
      deliveryFailedAtUtcMs,
      deliveryErrorCode,
    };
  },
} as const;

export namespace StaffInviteDispatch {
  export type NotSent = {
    readonly staffInviteDelivery: typeof StaffInviteDelivery.NotSent;
  };
  export type Sent = {
    readonly staffInviteDelivery: typeof StaffInviteDelivery.Sent;
    readonly deliverySentAtUtcMs: UtcEpochMs;
  };
  export type Failed = {
    readonly staffInviteDelivery: typeof StaffInviteDelivery.Failed;
    readonly deliveryFailedAtUtcMs: UtcEpochMs;
    readonly deliveryErrorCode: TeamErrorCode;
  };
}
