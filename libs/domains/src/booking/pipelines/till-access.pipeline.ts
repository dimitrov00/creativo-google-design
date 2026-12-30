import { Collections } from '@creativo/domains/contracts/entities';
import type { ReadTx } from '@creativo/domains/contracts/ports';
import type {
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Roles } from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import { StaffTarget } from '@creativo/domains/team/components';
import { readStaffCaller } from '@creativo/domains/team/pipelines';
import { StaffCapability } from '@creativo/domains/team/primitives';
import { StaffAccessSystem } from '@creativo/domains/team/systems';

/** Always check the live operator role before reading a receipt or returning a
 * retry. Scoped changes also read owner and personal grants in this transaction. */
export async function readTillAccess(
  tx: ReadTx,
  callerUserId: UserId,
  nowUtcMs: UtcEpochMs,
  staffCapability: StaffCapability | null,
  stockOnly = false,
): Promise<boolean> {
  if (stockOnly && staffCapability !== StaffCapability.Inventory) return false;
  const staff =
    staffCapability === null
      ? StaffAccessSystem.shopStaffOf(
          await tx.get<User>([Collections.Users, callerUserId]),
          nowUtcMs,
        )
      : StaffAccessSystem.admit({
          ...(await readStaffCaller(tx, callerUserId)),
          staffCapability,
          staffTarget: StaffTarget.SHOP,
          nowUtcMs,
        });
  return (
    staff.ok &&
    (stockOnly
      ? Roles.stockOnly(staff.value.roles)
      : Roles.mayReconcile(staff.value.roles))
  );
}
