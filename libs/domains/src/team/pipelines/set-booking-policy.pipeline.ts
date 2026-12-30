import { BookingPolicy } from '@creativo/domains/booking/components';
import type { BookingPolicySettings } from '@creativo/domains/booking/entities';
import {
  WriteOp,
  WriteProvenance,
} from '@creativo/domains/contracts/components';
import {
  BOOKING_POLICY_DOC,
  Collections,
} from '@creativo/domains/contracts/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
} from '@creativo/domains/contracts/ports';
import {
  type OperationId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import {
  AuditSystem,
  GovernedChangeSystem,
} from '@creativo/domains/governance/audit';
import type { GovernanceError } from '@creativo/domains/governance/errors';
import { Actor, type Role } from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import type { SchedulingError } from '@creativo/domains/scheduling/errors';
import type { BookingPolicyCall } from '@creativo/domains/team/components';
import {
  BookingPolicyEditSystem,
  StaffPermissionsEditSystem,
} from '@creativo/domains/team/systems';
import { admitPermissionsCaller } from './set-staff-permissions.pipeline';

export type SetBookingPolicyCommand = BookingPolicyCall & {
  readonly adminUserId: UserId | null;
  readonly adminRoles: readonly Role[];
  readonly operationId: OperationId;
};

type Decision = BookingPolicyCall.Saved & {
  readonly writes: readonly WriteOp[];
};
const PATH = [Collections.Settings, BOOKING_POLICY_DOC] as const;

/** Check both the verified claims and the stored owner on every transaction
 * retry. Never write appointments, old cancellation terms or a stale draft.
 */
export const setBookingPolicy =
  (ports: CommitPorts & ClockPorts & HashPorts) =>
  async (cmd: SetBookingPolicyCommand) => {
    const admitted = admitPermissionsCaller(cmd.adminUserId, cmd.adminRoles);
    if (!admitted.ok) return admitted;
    const ownerUserId = admitted.value;
    const now = ports.nowUtcMs();
    const committed = await ports.commit(
      (tx) =>
        Promise.all([
          tx.get<User>([Collections.Users, ownerUserId]),
          tx.get<BookingPolicySettings>(PATH),
        ]),
      ([caller, stored]): Result<
        Decision,
        GovernanceError | SchedulingError
      > => {
        const owner = StaffPermissionsEditSystem.admit(
          ownerUserId,
          caller,
          now,
        );
        if (!owner.ok) return owner;
        const edit = BookingPolicyEditSystem.plan(
          BookingPolicy.withDefaults(stored),
          cmd,
        );
        if (!edit.ok) return edit;
        const { stale, fields, policy } = edit.value;
        if (stale || fields.length === 0)
          return Result.ok({ stale, writes: [] });
        const body: Omit<BookingPolicySettings, 'id'> = {
          ...policy,
          ...WriteProvenance.of(cmd.operationId),
        };
        const row = GovernedChangeSystem.policyEdit(
          fields,
          stored !== null,
          Actor.forCaller(ownerUserId, owner.value.roles),
          now,
          cmd.operationId,
        );
        return Result.ok({
          stale: false,
          writes: [
            WriteOp.set(PATH, body),
            ...AuditSystem.createsOf([row], ports.hash),
          ],
        });
      },
    );
    return committed.ok
      ? Result.ok({ stale: committed.value.stale })
      : committed;
  };
