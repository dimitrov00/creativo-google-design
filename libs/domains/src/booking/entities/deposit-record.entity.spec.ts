import { expectTypeOf, it } from 'vitest';
import type {
  AppointmentId,
  ClientOperationId,
  CustomerId,
  PriceCents,
} from '@creativo/domains/foundation/primitives';
import type { DepositRecord, DepositAttempt } from './deposit-record.entity';

it('keeps the visit, holder, provider attempt and monetary units distinct', () => {
  expectTypeOf<DepositRecord>().not.toBeNever();
  expectTypeOf<DepositRecord['id']>().toEqualTypeOf<AppointmentId>();
  expectTypeOf<DepositRecord['holderCustomerId']>().toEqualTypeOf<CustomerId>();
  expectTypeOf<DepositRecord['attemptId']>().toEqualTypeOf<ClientOperationId>();
  expectTypeOf<DepositAttempt['id']>().toEqualTypeOf<
    DepositRecord['attemptId']
  >();
  expectTypeOf<DepositRecord['paidCents']>().toEqualTypeOf<PriceCents>();
  expectTypeOf<DepositRecord>().not.toHaveProperty('checkoutUrl');
});
