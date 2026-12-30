import {
  PrepaidAction as A,
  PrepaidCall,
} from '@creativo/domains/booking/components';
import { BookingError, StaffEditError } from '@creativo/domains/booking/errors';
import type { ManagePrepaidCommand } from '@creativo/domains/booking/pipelines';
import { Result } from '@creativo/domains/foundation/primitives';
import type { EdgeError } from '../edge';
import { callerKnownRoles, callerUserId } from '../lib/booking/caller-roles';
import { payloadOf, type WireRequest } from './wire-read';

export function decodeManagePrepaid(
  request: WireRequest,
): Result<ManagePrepaidCommand, EdgeError> {
  const uid = callerUserId(request);
  if (!uid) return Result.err(StaffEditError.forbidden());
  const data = payloadOf(request);
  if (!PrepaidCall.accepts(data))
    return Result.err(BookingError.invalidInput('prepaid'));
  const fields = ['prepaidAction', 'customerId', 'operationId'];
  switch (data.prepaidAction) {
    case A.Resolve:
      fields.push('appointmentId', 'code');
      break;
    case A.Wallet:
      fields.push('afterStamp', 'afterId');
      break;
    case A.Sell:
      fields.push(
        'receipt',
        'recordedExternally',
        'prepaidProduct',
        'prepaidTender',
        'prepaidLocationId',
        'prepaidUnits',
        'prepaidServiceId',
        'initialValueCents',
        'currency',
        'expiresLocalDate',
      );
      break;
    case A.Refund:
      fields.push(
        'receipt',
        'recordedExternally',
        'voucherId',
        'refundReceipt',
      );
      break;
  }
  if (Object.keys(data).some((k) => !fields.includes(k)))
    return Result.err(BookingError.invalidInput('prepaid'));
  return Result.ok({
    input: data,
    callerUserId: uid,
    callerRoles: callerKnownRoles(request),
  });
}
