import type { ReadTx } from '@creativo/domains/contracts/ports';
import type { UserId } from '@creativo/domains/foundation/primitives';
import type {
  StaffPermissions,
  StaffPolicy,
} from '@creativo/domains/team/components';
import { RoleAssignmentSystem } from '@creativo/domains/team/systems';

/** Read the directory and its projection in the same commit as the
 * account. A concurrent assignment must retry against the new roles. */
export async function readRolePolicy(tx: ReadTx, id: UserId | null) {
  if (id === null) return { staffPolicy: null, hasMemberScopes: false };
  const [staffPolicy, scopes] = await Promise.all([
    tx.get<StaffPolicy>(RoleAssignmentSystem.policyPath),
    tx.get<StaffPermissions>(RoleAssignmentSystem.scopesPath(id)),
  ]);
  return { staffPolicy, hasMemberScopes: scopes !== null };
}
