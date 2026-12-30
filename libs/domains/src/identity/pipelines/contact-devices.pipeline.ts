import { WriteOp } from '@creativo/domains/contracts/components';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { ReadTx } from '@creativo/domains/contracts/ports';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import { IdentityError } from '@creativo/domains/identity/errors';
import type { PushDevice } from '@creativo/domains/notifications/entities';

// Keep the final transfer transaction bounded. An extra row refuses the
// entire change, so no previous device can silently keep receiving notices.
const DEVICE_LIMIT = 100;

export function readContactDevices(
  tx: ReadTx,
  uid: UserId,
): Promise<readonly PushDevice[]> {
  return tx.query<PushDevice>({
    collection: [Collections.Users, uid, Subcollections.PushDevices],
    where: [],
    orderBy: [],
    limit: DEVICE_LIMIT + 1,
  });
}

/** Signing out with an old revision cannot remove its push registration.
 * Forget all of this account's registrations in the transfer commit. */
export function forgetContactDevices(
  uid: UserId,
  devices: readonly PushDevice[],
): Result<readonly WriteOp[], IdentityError> {
  if (devices.length > DEVICE_LIMIT)
    return Result.err(IdentityError.otpAccountConflict());
  return Result.ok(
    devices.map(({ id }) =>
      WriteOp.remove([Collections.Users, uid, Subcollections.PushDevices, id]),
    ),
  );
}
