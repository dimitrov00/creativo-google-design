import { AuditAction } from '@creativo/domains/governance/components';
import {
  StaffLink,
  StaffTarget,
  type TeamCall,
} from '@creativo/domains/team/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import { type BarberId, Result } from '@creativo/domains/foundation/primitives';
import { StaffCapability } from '@creativo/domains/team/primitives';
import type { AccessError } from '@creativo/domains/identity/errors';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { TeamError } from '@creativo/domains/team/errors';
import type { Barber, BarberLink } from '@creativo/domains/team/entities';
import type { BarberSchedule } from '@creativo/domains/scheduling/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
} from '@creativo/domains/contracts/ports';
import { OfferingEditSystem } from '@creativo/domains/catalog/systems';
import {
  RoleAssignmentSystem,
  StaffAccessSystem,
  TeamSystem,
} from '@creativo/domains/team/systems';
import {
  admitTeamCaller,
  readStaffCaller,
  type StaffCallerFacts,
  TEAM_SERVICES,
  type TeamAct,
  teamActor,
} from './team-caller.pipeline';

/**
 * `deleteDraftBarber` — «Изтрий»: a record that never went live, removed
 * with everything that names it (team onboarding D10). The caller gate
 * first, on the VERIFIED token (`admitTeamCaller`: any staff role). Then
 * ONE commit that reads `users/{caller}`, `settings/staffPermissions`,
 * `barbers/{id}`, its roster, its account lock
 * (`barbers/{id}/restricted/link`) and every service — then the account
 * the lock names — and asks `StaffAccessSystem.admit` (`TEAM_MANAGE` on
 * the shop, staff permissions P6) and `TeamSystem.removable`
 * (only a `DRAFT`; a record that has been live is `TEAM_NOT_DRAFT` — it
 * leaves through «Напускане», and its history stays).
 *
 * One plan, all or nothing:
 *
 * - the record removed beside its ONE `TEAM_BARBER_DELETED` row, credited
 *   to the caller (`TeamSystem.writesOf`);
 * - its roster removed, when it has one;
 * - its lock removed, and the linked account's `linkedBarberId` cleared
 *   when it still names this record — the account keeps its roles and
 *   reads as "barber, not linked" (the profile trigger audits that write);
 * - its offering dropped from every service that lists it
 *   (`OfferingEditSystem.plan` with no entries).
 *
 * The answer: `{ barberId }`. An id with no record is
 * `TEAM_BARBER_NOT_FOUND` — so is the second of two taps.
 */

/** The call as the wire decoded it, with the verified caller. */
export type DeleteDraftBarberCommand = TeamAct & {
  readonly barberId: BarberId;
};

export type DeleteDraftBarberPorts = CommitPorts & ClockPorts & HashPorts;

type Snapshot = StaffCallerFacts & {
  readonly barber: Barber | null;
  readonly schedule: BarberSchedule | null;
  readonly lock: BarberLink | null;
  /** The account the lock names — `null` with no lock, or no such account. */
  readonly linked: User | null;
  readonly services: readonly Service[];
};

/** What goes with the record: its roster, its lock and link, its offerings. */
function dependentWrites(
  barberId: BarberId,
  snapshot: Snapshot,
): Result<readonly WriteOp[], TeamError> {
  const writes: WriteOp[] = [];
  if (snapshot.schedule !== null) {
    writes.push(WriteOp.remove([Collections.BarberSchedules, barberId]));
  }
  if (snapshot.lock !== null)
    writes.push(WriteOp.remove(RoleAssignmentSystem.lockPathOf(barberId)));
  const linked = snapshot.linked;
  if (linked !== null && StaffLink.of(linked).linkedBarberId === barberId) {
    writes.push(
      WriteOp.update([Collections.Users, linked.id], { linkedBarberId: null }),
    );
  }
  const dropped = OfferingEditSystem.plan(snapshot.services, barberId, []);
  if (!dropped.ok) return dropped;
  for (const change of dropped.value) {
    writes.push(
      WriteOp.update([Collections.Services, change.serviceId], {
        offerings: change.offerings,
      }),
    );
  }
  return Result.ok(writes);
}

export const deleteDraftBarber =
  (ports: DeleteDraftBarberPorts) =>
  async (
    cmd: DeleteDraftBarberCommand,
  ): Promise<
    Result<TeamCall.Saved, TeamError | AccessError | RepositoryError>
  > => {
    const admitted = admitTeamCaller(cmd);
    if (!admitted.ok) return admitted;
    const callerUserId = admitted.value;
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    const committed = await ports.commit(
      async (tx): Promise<Snapshot> => {
        const [facts, barber, schedule, lock, services] = await Promise.all([
          readStaffCaller(tx, callerUserId),
          tx.get<Barber>([Collections.Barbers, cmd.barberId]),
          tx.get<BarberSchedule>([Collections.BarberSchedules, cmd.barberId]),
          tx.get<BarberLink>(RoleAssignmentSystem.lockPathOf(cmd.barberId)),
          tx.query<Service>(TEAM_SERVICES),
        ]);
        const linked =
          lock === null
            ? null
            : await tx.get<User>([Collections.Users, lock.linkedUserId]);
        return { ...facts, barber, schedule, lock, linked, services };
      },
      (
        snapshot,
      ): Result<
        { readonly writes: readonly WriteOp[] },
        TeamError | AccessError
      > => {
        const stored = StaffAccessSystem.admit({
          staffCapability: StaffCapability.TeamManage,
          staffTarget: StaffTarget.SHOP,
          caller: snapshot.caller,
          permissions: snapshot.permissions,
          nowUtcMs,
        });
        if (!stored.ok) return stored;
        if (snapshot.barber === null) {
          return Result.err(TeamError.barberNotFound(cmd.barberId));
        }
        const draft = TeamSystem.removable(snapshot.barber);
        if (!draft.ok) return draft;
        const dependents = dependentWrites(cmd.barberId, snapshot);
        if (!dependents.ok) return dependents;
        return Result.ok({
          writes: [
            ...TeamSystem.writesOf(
              {
                action: AuditAction.TeamBarberDeleted,
                before: draft.value,
                after: null,
                actor: teamActor(callerUserId, stored.value),
                nowUtcMs,
                operationId: cmd.operationId,
              },
              ports.hash,
            ),
            ...dependents.value,
          ],
        });
      },
    );
    return committed.ok ? Result.ok({ barberId: cmd.barberId }) : committed;
  };
