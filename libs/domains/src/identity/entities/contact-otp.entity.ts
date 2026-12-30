import type { OtpId, UserId } from '@creativo/domains/foundation/primitives';
import type { OtpPurpose } from '@creativo/domains/identity/components';
import type { Otp } from './otp.entity';

/** Two challenges, one operation. Both carry the authenticated account
 * and its original session revision. The current id names the pair. */
export type ContactOtp = Otp & {
  readonly otpPurpose:
    typeof OtpPurpose.ContactCurrent | typeof OtpPurpose.ContactReplacement;
  readonly contactUserId: UserId;
  readonly contactCurrentId: OtpId;
  readonly sessionRevision: OtpId | null;
};
