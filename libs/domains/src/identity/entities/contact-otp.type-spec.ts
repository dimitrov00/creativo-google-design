import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type { OtpId, UserId } from '@creativo/domains/foundation/primitives';
import { OtpPurpose } from '@creativo/domains/identity/components';
import type { ContactOtp } from './contact-otp.entity';
import type { Otp } from './otp.entity';

type IsNever<T> = [T] extends [never] ? true : false;
export const contactOtpNotNever: IsNever<ContactOtp> = false;
export const contactOtpFlat: AllTrue<NoNested<ContactOtp>> = true;
declare const contact: ContactOtp;
declare const ordinary: Otp;
export const stored: Otp = contact;
export const owner: UserId = contact.contactUserId;
export const pair: OtpId = contact.contactCurrentId;
export const revision: OtpId | null = contact.sessionRevision;
// @ts-expect-error a login challenge carries no account or pair binding
export const unbound: ContactOtp = ordinary;
// @ts-expect-error a login cannot prove either half of a replacement
export const login: ContactOtp['otpPurpose'] = OtpPurpose.Login;
