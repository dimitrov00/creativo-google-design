import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type { DepositAttempt, DepositRecord } from './deposit-record.entity';

type IsNever<T> = [T] extends [never] ? true : false;
export const recordExists: IsNever<DepositRecord> = false;
export const recordFlat: AllTrue<NoNested<DepositRecord>> = true;
export const attemptExists: IsNever<DepositAttempt> = false;
export const attemptFlat: AllTrue<NoNested<DepositAttempt>> = true;
