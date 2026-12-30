import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type { PrepaidMovement, PrepaidVoucher } from './prepaid.entity';

type IsNever<T> = [T] extends [never] ? true : false;
export const movementExists: IsNever<PrepaidMovement> = false;
export const movementFlat: AllTrue<NoNested<PrepaidMovement>> = true;
export const voucherExists: IsNever<PrepaidVoucher> = false;
export const voucherFlat: AllTrue<NoNested<PrepaidVoucher>> = true;
