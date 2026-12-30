import type { KeyedHash } from '@creativo/domains/contracts/ports';
import type {
  StaffInviteAnswer,
  StaffInviteCall,
} from '@creativo/domains/team/components';
import type { StaffInvite } from '@creativo/domains/team/entities';
import type { Callable } from '@creativo/domains/scheduling/ports';

/** A separate server-held secret from the walk-in record key. */
export type StaffInviteKeyPorts = {
  readonly staffInviteHash: KeyedHash;
};

/** A provider refusal is a failed delivery. No provider text is persisted. */
export type SendStaffInvite = (invite: StaffInvite) => Promise<boolean>;
export type StaffInviteDeliveryPorts = {
  readonly sendStaffInvite: SendStaffInvite;
};

export type StaffInviteResult =
  | StaffInviteCall.None
  | StaffInviteCall.Offer
  | {
      readonly staffInviteAnswer: typeof StaffInviteAnswer.Accepted;
    };
export type StaffInviteCallPorts = {
  readonly staffInvite: Callable<StaffInviteCall, StaffInviteResult>;
};
