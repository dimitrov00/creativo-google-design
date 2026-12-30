import type { Customer } from '@creativo/domains/customers/entities';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import type { Email } from '@creativo/domains/foundation/components';
import { Result, UtcEpochMs } from '@creativo/domains/foundation/primitives';
import { ContactTransfer } from '@creativo/domains/identity/components';
import type { ContactOtp, User } from '@creativo/domains/identity/entities';
import { IdentityError } from '@creativo/domains/identity/errors';
import { StaffInviteStatus } from '@creativo/domains/team/components';
import type { StaffInvite } from '@creativo/domains/team/entities';
import { ContactProofSystem, type ContactProof } from './contact-proof.system';

/** Only the consumed current-inbox receipt records a transfer outcome. */
export type TransferReceipt = ContactOtp & {
  readonly contactTransfer: ContactTransfer;
};

export type TransferSnapshot = {
  readonly owner: User | null;
  readonly customer: Customer | null;
  readonly holders: readonly User[];
  readonly reservationMatches: boolean;
  readonly invitations: readonly StaffInvite[];
  readonly pendingUploads: boolean;
};

export const ContactTransferSystem = {
  ownsAddress(
    account: {
      readonly email: Email | null;
      readonly verified: boolean;
      readonly disabled: boolean;
    },
    address: Email,
  ): boolean {
    return !account.disabled && account.verified && account.email === address;
  },

  decide(
    snapshot: TransferSnapshot,
    proof: ContactProof,
    now: UtcEpochMs,
  ): Result<User, IdentityError> {
    const owner = ContactProofSystem.recheck(snapshot.owner, proof, now);
    if (!owner.ok) return owner;
    if (
      snapshot.pendingUploads ||
      !ContactProofSystem.permitsContact(snapshot.customer, proof) ||
      snapshot.holders.length !== 1 ||
      snapshot.holders[0]?.id !== proof.userId ||
      !snapshot.reservationMatches
    ) {
      return Result.err(IdentityError.otpAccountConflict());
    }
    for (const invite of snapshot.invitations) {
      if (
        invite.staffInviteStatus === StaffInviteStatus.Pending &&
        UtcEpochMs.compare(now, invite.expiresAtUtcMs) <= 0
      ) {
        return Result.err(IdentityError.otpAccountConflict());
      }
    }
    return owner;
  },

  change(owner: User, proof: ContactProof, now: UtcEpochMs) {
    return {
      email: proof.replacementEmail,
      sessionRevision: proof.currentId,
      profileEditedAtUtcMs: now,
      ...SearchFieldsSystem.searchFields(
        owner.firstName,
        owner.lastName,
        owner.phone,
        proof.replacementEmail,
      ),
    };
  },
} as const;
