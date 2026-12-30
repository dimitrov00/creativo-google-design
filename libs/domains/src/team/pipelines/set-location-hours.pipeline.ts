import { BookingLifecycle } from '@creativo/domains/booking/components';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  WriteOp,
  WriteProvenance,
} from '@creativo/domains/contracts/components';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
} from '@creativo/domains/contracts/ports';
import {
  LocationClosureId,
  type OperationId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  AuditSystem,
  GovernedChangeSystem,
} from '@creativo/domains/governance/audit';
import { GovernanceError } from '@creativo/domains/governance/errors';
import {
  Actor,
  Registration,
  type Role,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import type {
  LocationClosure,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import { LocationHoursCall } from '@creativo/domains/team/components';
import {
  LocationHoursEditSystem,
  StaffPermissionsEditSystem,
} from '@creativo/domains/team/systems';
import { admitPermissionsCaller } from './set-staff-permissions.pipeline';

export type SetLocationHoursCommand = LocationHoursCall & {
  readonly adminUserId: UserId | null;
  readonly adminRoles: readonly Role[];
  readonly operationId: OperationId;
};

type Decision = LocationHoursCall.Answer & {
  readonly writes: readonly WriteOp[];
};

/** A preview and a save take the same transactional snapshot. The shop
 * stamp also invalidates capacity projections for a holiday-only change. */
export const setLocationHours =
  (ports: CommitPorts & ClockPorts & HashPorts) =>
  async (cmd: SetLocationHoursCommand) => {
    const admitted = admitPermissionsCaller(cmd.adminUserId, cmd.adminRoles);
    if (!admitted.ok) return admitted;
    const request = LocationHoursCall.read(cmd);
    if (!request)
      return Result.err(GovernanceError.permissionsInvalid('locationHours'));
    const adminUserId = admitted.value;
    const locationId = request.locationId;
    const path = [Collections.Locations, locationId];
    const now = ports.nowUtcMs();
    const committed = await ports.commit(
      async (tx) => {
        const [caller, shop] = await Promise.all([
          tx.get<User>([Collections.Users, adminUserId]),
          tx.get<ShopLocation>(path),
        ]);
        const owner = StaffPermissionsEditSystem.admit(
          adminUserId,
          caller,
          now,
        );
        if (!owner.ok) return owner;
        if (!Registration.isRegistered(owner.value)) {
          return Result.err(GovernanceError.permissionsForbidden(adminUserId));
        }
        if (!shop)
          return Result.err(GovernanceError.permissionsInvalid('locationId'));
        const today = ZonedTimeSystem.shopNow(now, shop.timeZone).localDate;
        const where = [
          { field: 'locationId', op: QueryOp.Eq, value: locationId },
          { field: 'localDate', op: QueryOp.Gte, value: today },
        ];
        const [closures, visits] = await Promise.all([
          tx.query<LocationClosure>({
            collection: [Collections.LocationClosures],
            where,
            orderBy: [],
            limit: LocationHoursEditSystem.MAX_CHANGES + 1,
          }),
          tx.query<Appointment>({
            collection: [Collections.Appointments],
            where: [
              ...where,
              {
                field: 'bookingStatus',
                op: QueryOp.In,
                value: BookingLifecycle.LIVE_STATUSES,
              },
            ],
            orderBy: [],
            limit: LocationHoursEditSystem.MAX_VISITS + 1,
          }),
        ]);
        const offers =
          request.sharedResources.length || shop.sharedResources.length
            ? await tx.query<WaitlistRequest>({
                collection: [Collections.WaitlistRequests],
                where: [
                  {
                    field: 'offerLocationId',
                    op: QueryOp.Eq,
                    value: locationId,
                  },
                ],
                orderBy: [],
                limit: LocationHoursEditSystem.MAX_VISITS + 1,
              })
            : [];
        const ids = [
          ...new Set(
            request.sharedResources.flatMap((resource) => resource.serviceIds),
          ),
        ];
        const services = ids.length
          ? await tx.getAll<Service>(
              ids.map((id) => [Collections.Services, id]),
            )
          : [];
        return Result.ok({
          shop,
          owner: owner.value,
          closures,
          visits,
          offers,
          services: services.filter((s) => s !== null),
        });
      },
      (snapshot): Result<Decision, GovernanceError> => {
        if (!snapshot.ok) return snapshot;
        const { shop, owner, closures, visits } = snapshot.value;
        const review = LocationHoursEditSystem.plan(
          adminUserId,
          shop,
          closures,
          visits,
          request,
          now,
          snapshot.value.services,
          snapshot.value.offers,
        );
        if (!review.ok) return review;
        const { fields, affected, fingerprint, toClose, toReopen } =
          review.value;
        const writes: WriteOp[] = [];
        if (review.value.stale || fields.length === 0) {
          return Result.ok({
            stale: review.value.stale,
            reviewDigest: null,
            affected: [],
            writes,
          });
        }
        if (review.value.conflicts.length) {
          // A new capacity conflict invalidates a prior preview. A successful
          // close can also list visits, so never report this as a fresh save.
          return Result.ok({
            stale: request.reviewDigest !== null,
            reviewDigest: null,
            affected: review.value.conflicts,
            writes,
          });
        }
        const digest = ports.hash(fingerprint);
        if (!request.reviewDigest) {
          return Result.ok({
            stale: false,
            reviewDigest: digest,
            affected,
            writes,
          });
        }
        if (digest !== request.reviewDigest) {
          return Result.ok({
            stale: true,
            reviewDigest: null,
            affected: [],
            writes,
          });
        }

        const stamp = WriteProvenance.of(cmd.operationId);
        writes.push(
          WriteOp.update(path, {
            openingHours: request.openingHours,
            ...stamp,
            ...(review.value.resourcesChanged
              ? {
                  sharedResources: request.sharedResources,
                  resourceRevision: request.expectedResourceRevision + 1,
                }
              : {}),
          }),
          ...review.value.resourceWrites,
        );
        for (const localDate of toClose) {
          const body: Omit<LocationClosure, 'id'> = {
            locationId,
            localDate,
            ...stamp,
            utcEpochMs: ZonedTimeSystem.startOfLocalDay(
              localDate,
              shop.timeZone,
            ),
          };
          writes.push(
            WriteOp.create(
              [
                Collections.LocationClosures,
                LocationClosureId.forDay(locationId, localDate),
              ],
              body,
            ),
          );
        }
        for (const day of toReopen) {
          writes.push(
            WriteOp.remove([
              Collections.LocationClosures,
              LocationClosureId.forDay(locationId, day),
            ]),
          );
        }
        const row = GovernedChangeSystem.locationEdit(
          locationId,
          fields,
          Actor.forCaller(adminUserId, owner.roles),
          now,
          cmd.operationId,
        );
        writes.push(...AuditSystem.createsOf([row], ports.hash));
        return Result.ok({
          stale: false,
          reviewDigest: null,
          affected,
          writes,
        });
      },
    );
    if (!committed.ok) return committed;
    const { stale, reviewDigest, affected } = committed.value;
    return Result.ok({ stale, reviewDigest, affected });
  };
