import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type { OtpId, UserId } from '@creativo/domains/foundation/primitives';
import type { ContactLock } from './contact-lock.entity';

type IsNever<T> = [T] extends [never] ? true : false;
export const contactLockExists: IsNever<ContactLock> = false;
export const contactLockFlat: AllTrue<NoNested<ContactLock>> = true;
declare const lock: ContactLock;
export const owner: UserId = lock.id;
export const pair: OtpId = lock.currentId;
// @ts-expect-error a challenge is not an account
export const wrongOwner: UserId = lock.currentId;
