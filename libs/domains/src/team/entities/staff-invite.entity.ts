import type {
  BarberId,
  OperationId,
  StaffInviteId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { Email } from '@creativo/domains/foundation/components';
import type { Role } from '@creativo/domains/identity/components';
import type {
  StaffInviteDispatch,
  StaffInviteLifecycle,
} from '@creativo/domains/team/components';

/** Private staff offer. A resend replaces the offer and its operation id. */
export type StaffInviteMeta = {
  readonly id: StaffInviteId;
  readonly inviteeEmail: Email;
  readonly inviteeFirstName: string;
  readonly grantedRoles: readonly Role[];
  readonly barberId: BarberId | null;
  readonly inviterUserId: UserId;
  readonly inviterFirstName: string;
  readonly createdAtUtcMs: UtcEpochMs;
  readonly expiresAtUtcMs: UtcEpochMs;
  readonly writeOperationId: OperationId;
};

export type StaffInvite = StaffInviteMeta &
  StaffInviteLifecycle &
  StaffInviteDispatch;
