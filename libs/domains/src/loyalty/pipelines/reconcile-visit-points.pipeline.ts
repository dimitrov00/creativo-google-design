import type { Appointment } from '@creativo/domains/booking/entities';
import type { DefaultLocationPorts } from '@creativo/domains/catalog/ports';
import { FlagName, type WriteOp } from '@creativo/domains/contracts/components';
import {
  Collections,
  QueryOp,
  VISIT_POINTS_DOC,
} from '@creativo/domains/contracts/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  FlagsPorts,
  ReadTx,
} from '@creativo/domains/contracts/ports';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  type AppointmentId,
  type LocationId,
  Result,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import type {
  JournalEntry,
  LoyaltyAccount,
  TierDefinition,
} from '@creativo/domains/loyalty/entities';
import {
  type VisitPointsChange,
  type VisitPointsPolicy,
  VisitPointsSystem,
} from '@creativo/domains/loyalty/systems';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';

export type ReconcileVisitPointsPorts = CommitPorts &
  ClockPorts &
  FlagsPorts &
  DefaultLocationPorts;

type Snapshot = {
  readonly changes: readonly VisitPointsChange[];
  readonly clients: readonly (Customer | null)[];
  readonly accounts: readonly (LoyaltyAccount | null)[];
  readonly tiers: readonly TierDefinition[];
  readonly location: ShopLocation | null;
};

async function read(
  tx: ReadTx,
  appointmentId: AppointmentId,
  fallback: LocationId,
  configured: VisitPointsPolicy | undefined,
): Promise<Result<Snapshot, RepositoryError>> {
  const policy =
    configured ??
    (await tx.get<VisitPointsPolicy>([
      Collections.LoyaltyPolicies,
      VISIT_POINTS_DOC,
    ]));
  if (!policy) {
    return Result.ok({
      changes: [],
      clients: [],
      accounts: [],
      tiers: [],
      location: null,
    });
  }
  // A single-field index on appointmentId is sufficient. Include a sentinel
  // row to distinguish an exact fit from a partial history.
  const [appointment, history] = await Promise.all([
    tx.get<Appointment>([Collections.Appointments, appointmentId]),
    tx.query<JournalEntry>({
      collection: [Collections.ClientJournal],
      where: [{ field: 'appointmentId', op: QueryOp.Eq, value: appointmentId }],
      orderBy: [],
      limit: VisitPointsSystem.HISTORY_LIMIT + 1,
    }),
  ]);
  const result = VisitPointsSystem.changes(
    appointmentId,
    appointment,
    history,
    policy,
  );
  if (!result.ok) return result;
  const changes = result.value;
  if (changes.length === 0) {
    return Result.ok({
      changes,
      clients: [],
      accounts: [],
      tiers: [],
      location: null,
    });
  }
  const [clients, accounts, location] = await Promise.all([
    tx.getAll<Customer>(
      changes.map(({ customerId }) => [Collections.Customers, customerId]),
    ),
    tx.getAll<LoyaltyAccount>(
      changes.map(({ customerId }) => [
        Collections.LoyaltyAccounts,
        customerId,
      ]),
    ),
    tx.get<ShopLocation>([
      Collections.Locations,
      appointment?.locationId ?? fallback,
    ]),
  ]);
  const tiers = accounts.includes(null)
    ? await tx.query<TierDefinition>({
        collection: [Collections.TierDefinitions],
        where: [],
        orderBy: [],
        limit: 20,
      })
    : [];
  return Result.ok({ changes, clients, accounts, location, tiers });
}

type Reconciled = { readonly written: number };
type Decision = Reconciled & { readonly writes: readonly WriteOp[] };

/** Appointment-trigger entry point. No public call or default rate. An
 * absent setting is off. Test callers may supply fixed terms or force off.
 * Events name a visit only. Re-read state on every transaction retry and apply
 * the entire party's compensations and awards together.
 */
export const reconcileVisitPoints =
  (
    ports: ReconcileVisitPointsPorts,
    policy: VisitPointsPolicy | null | undefined = undefined,
  ) =>
  async (
    appointmentId: AppointmentId,
  ): Promise<Result<Reconciled, RepositoryError>> => {
    if (policy === null || !ports.flagOn(FlagName.LoyaltyPoints)) {
      return Result.ok({ written: 0 });
    }
    const nowUtcMs = ports.nowUtcMs();
    const attempt = () =>
      ports.commit(
        (tx) => read(tx, appointmentId, ports.defaultLocationId, policy),
        (answer): Result<Decision, RepositoryError> => {
          if (!answer.ok) return answer;
          const { changes, location, clients, accounts, tiers } = answer.value;
          const writes: WriteOp[] = [];
          let written = 0;
          if (changes.length === 0) return Result.ok({ written, writes });
          const zone = location
            ? ZonedTimeSystem.checkZone(location.timeZone)
            : null;
          if (!zone?.ok) {
            return Result.err(
              RepositoryError.malformed(Collections.Locations, 'timeZone'),
            );
          }
          const { localDate } = ZonedTimeSystem.shopNow(nowUtcMs, zone.value);
          const moment = { nowUtcMs, localDate };
          for (const [index, change] of changes.entries()) {
            const plan = VisitPointsSystem.writes(
              change,
              clients[index] ?? null,
              accounts[index] ?? null,
              tiers,
              moment,
            );
            if (!plan.ok) return plan;
            if (plan.value.length === 0) continue;
            writes.push(...plan.value);
            written++;
          }
          return Result.ok({ written, writes });
        },
      );
    // A racing first grant can surface as ALREADY_EXISTS instead of an SDK
    // transaction retry. Re-read once so a winner is observed as a no-op,
    // while a persistent unrelated journal conflict is still a failure.
    const result = await attempt();
    return !result.ok && RepositoryError.isAlreadyExists(result.error)
      ? attempt()
      : result;
  };
