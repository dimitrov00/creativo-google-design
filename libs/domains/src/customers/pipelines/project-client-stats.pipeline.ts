import {
  type CustomerId,
  Result,
  type TimeZone,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  type ClientMoneyStats,
  type ClientStats,
  ClientStatsOutcome,
  ClientStatsPolicy,
  StatsWriteDecision,
} from '@creativo/domains/customers/components';
import {
  type PolicyPass,
  PolicyPassStamp,
  PolicyPassVerdict,
} from '@creativo/domains/governance/components';
import type { ShopNow } from '@creativo/domains/foundation/components';
import type { WriteOp } from '@creativo/domains/contracts/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  CLIENT_MONEY_DOC,
  Collections,
  QueryOp,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type {
  ClientMoneyRecord,
  ClientStatsRecord,
} from '@creativo/domains/customers/entities';
import type {
  ClockPorts,
  CommitPorts,
  LogPorts,
  QuerySpec,
  ReadTx,
} from '@creativo/domains/contracts/ports';
import type {
  DefaultLocationPorts,
  LocationLoadPorts,
} from '@creativo/domains/catalog/ports';
import type { PolicyReadPorts } from '@creativo/domains/scheduling/ports';
import {
  type AttemptFailure,
  PolicyRecomputeJobSystem,
  TriggerAttemptSystem,
} from '@creativo/domains/governance/systems';
import {
  type ClientStatsPaths,
  ClientStatsSystem,
  type StoredClientStats,
} from '@creativo/domains/customers/statistics';
import { WorkBudgetSystem } from '@creativo/domains/contracts/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { readShopZone } from '@creativo/domains/scheduling/zone';

/**
 * `projectClientStats` — `clientStats/{customerId}` and its
 * `restricted/money` follow the appointments (R33, `recompute-client-stats.ts`,
 * `dispatch-client-projections.ts`, blueprint §4.1), keyed by the CLIENT
 * RECORD (D29). Each client is recomputed ON ITS OWN, in its own
 * transaction: the history query (`subjectCustomerIds array-contains`,
 * #19), the stored pair, then the pure decision — the policy-pass guard
 * (`judgePolicyPass`: a NEWER pass's stamp wins and nothing is written), the
 * projection clock (never earlier than the stored answer's), the stats and
 * the spend, and the revision guard (`ClientStatsSystem.planWrite`): two
 * `Set`s at one version, the stamp's restamp `Update` alone, or nothing.
 * State-based, so a redelivered event, a backfill and the trigger all
 * converge on the same bytes.
 *
 * One person's failure never costs the rest of the party their recompute:
 * each failure is collected and the attempt's verdict is the edge's to act
 * on (`attemptFailure`: transient when any one is — the redelivery that one
 * earns re-runs them all, state-based — `TriggerAttemptSystem.decisiveFailure`).
 * This file also holds the per-client recompute the policy pass and the
 * backfill walk with ({@link recomputeClients}).
 */

/** Which clients an appointment write can have moved — before ∪ after, decoded at the edge. */
export type ProjectClientStatsCommand = {
  readonly customerIds: readonly CustomerId[];
};

/** What recomputing a set of clients came to. */
export type ClientStatsProjection = {
  /** Clients whose answer changed and was written. */
  readonly written: number;
  /** One per client whose recompute failed — never one person's failure for another's. */
  readonly failures: readonly unknown[];
  /** The attempt's verdict over them (`decisiveFailure`); `null` when nothing failed. */
  readonly attemptFailure: AttemptFailure | null;
};

/**
 * The ports one client's recompute reads. The shop's clock the windows and
 * the next visit are judged on is the caller's: each walk resolves the
 * default location's zone ONCE (Law 7.2, F-4 — no stats record names a
 * shop) and hands it to every client's recompute.
 */
export type ClientStatsRecomputePorts = CommitPorts & ClockPorts;

export type ProjectClientStatsPorts = ClientStatsRecomputePorts &
  PolicyReadPorts &
  LocationLoadPorts &
  DefaultLocationPorts &
  LogPorts;

/** One client's read set: every appointment they have a seat on, and the stored pair. */
export type ClientStatsSnapshot = {
  readonly history: readonly Appointment[];
  readonly stats: ClientStatsRecord | null;
  readonly money: ClientMoneyRecord | null;
};

/** Where one client's pair lives. */
export function clientStatsPaths(customerId: CustomerId): ClientStatsPaths {
  return {
    stats: [Collections.ClientStats, customerId],
    money: [
      Collections.ClientStats,
      customerId,
      Subcollections.Restricted,
      CLIENT_MONEY_DOC,
    ],
  };
}

/** Every appointment a client record holds a seat on (#19 — the mirror needs no composite here). */
export function clientHistory(customerId: CustomerId): QuerySpec {
  return {
    collection: [Collections.Appointments],
    where: [
      {
        field: 'subjectCustomerIds',
        op: QueryOp.ArrayContains,
        value: customerId,
      },
    ],
    orderBy: [],
    // unbounded-ok: one client's whole history, on purpose: the projection rebuilds from source so it repairs itself (performance-cost-audit.md §8)
    limit: null,
  };
}

/** One client's read set, in one round trip of the transaction. */
export async function readClientStats(
  tx: ReadTx,
  customerId: CustomerId,
): Promise<ClientStatsSnapshot> {
  const paths = clientStatsPaths(customerId);
  const [history, stored] = await Promise.all([
    tx.query<Appointment>(clientHistory(customerId)),
    tx.getAll<ClientStatsRecord | ClientMoneyRecord>([
      paths.stats,
      paths.money,
    ]),
  ]);
  return {
    history,
    stats: (stored[0] ?? null) as ClientStatsRecord | null,
    money: (stored[1] ?? null) as ClientMoneyRecord | null,
  };
}

/** The stored pair as the revision guard compares it. */
function storedOf(snapshot: ClientStatsSnapshot): StoredClientStats {
  return {
    statsPresent: snapshot.stats !== null,
    moneyPresent: snapshot.money !== null,
    stats: snapshot.stats,
    money: snapshot.money,
    statsVersion: snapshot.stats === null ? null : snapshot.stats.version,
    moneyVersion: snapshot.money === null ? null : snapshot.money.version,
  };
}

/**
 * Both projections of one history at `now`: the statistics over every visit,
 * the spend over the visits with a bill (`ClientStatsSystem.billedHistory`).
 */
export function clientStatsOf(
  customerId: CustomerId,
  history: readonly Appointment[],
  policy: ClientStatsPolicy,
  now: ShopNow,
): { readonly stats: ClientStats; readonly money: ClientMoneyStats } {
  return {
    stats: ClientStatsSystem.stats(customerId, history, policy, now),
    money: ClientStatsSystem.money(
      customerId,
      ClientStatsSystem.billedHistory(history),
    ),
  };
}

/**
 * The pure decision of one client's recompute over its read set: the pass
 * guard, the projection clock, the answer, the revision guard. May run more
 * than once (the transaction retries on contention).
 */
export function decideClientStats(
  customerId: CustomerId,
  snapshot: ClientStatsSnapshot,
  policy: ClientStatsPolicy,
  pass: PolicyPass | null,
  clockUtcMs: UtcEpochMs,
  timeZone: TimeZone,
): {
  readonly outcome: ClientStatsOutcome;
  readonly writes: readonly WriteOp[];
} {
  // A newer pass has judged this client since this one loaded its policy:
  // its answer stands. Decided here, inside the transaction that would
  // write, so the store serialises the two passes' writes.
  const verdict = PolicyRecomputeJobSystem.judgePolicyPass(
    pass,
    snapshot.stats === null ? null : PolicyPassStamp.read(snapshot.stats),
  );
  if (verdict.policyPassVerdict === PolicyPassVerdict.Superseded) {
    return { outcome: ClientStatsOutcome.Superseded, writes: [] };
  }
  const nowUtcMs = ClientStatsSystem.projectionClock(
    clockUtcMs,
    snapshot.stats === null ? null : snapshot.stats.updatedAtUtcMs,
  );
  const { stats, money } = clientStatsOf(
    customerId,
    snapshot.history,
    policy,
    ZonedTimeSystem.shopNow(nowUtcMs, timeZone),
  );
  const plan = ClientStatsSystem.planWrite(
    {
      customerId,
      stored: storedOf(snapshot),
      stats,
      money,
      hasHistory: snapshot.history.length > 0,
      nowUtcMs,
      stamp: verdict.stamp,
      restamp: verdict.restamp,
    },
    clientStatsPaths(customerId),
  );
  return {
    outcome:
      plan.statsWriteDecision === StatsWriteDecision.Write
        ? ClientStatsOutcome.Written
        : ClientStatsOutcome.Unchanged,
    writes: plan.writes,
  };
}

/**
 * ONE client's recompute, in its own transaction — the policy and the shop's
 * zone are the caller's (read once per call, never per client), `pass` the
 * policy pass doing it (`null` for every other writer, which carries the
 * stored stamp forward). An infrastructure failure rejects.
 */
export async function recomputeClientStats(
  ports: ClientStatsRecomputePorts,
  policy: ClientStatsPolicy,
  customerId: CustomerId,
  pass: PolicyPass | null,
  timeZone: TimeZone,
): Promise<Result<ClientStatsOutcome, RepositoryError>> {
  const clockUtcMs = ports.nowUtcMs();
  const committed = await ports.commit(
    (tx) => readClientStats(tx, customerId),
    (
      snapshot,
    ): Result<
      {
        readonly outcome: ClientStatsOutcome;
        readonly writes: readonly WriteOp[];
      },
      never
    > =>
      Result.ok(
        decideClientStats(
          customerId,
          snapshot,
          policy,
          pass,
          clockUtcMs,
          timeZone,
        ),
      ),
  );
  return committed.ok ? Result.ok(committed.value.outcome) : committed;
}

/**
 * Recompute each of `customerIds` ON ITS OWN, `width` at a time (1 for the
 * people of one party, who share the appointment's rows and would only
 * contend), on the shop's clock `timeZone`, and report what was written and
 * what failed.
 */
export async function recomputeClients(
  ports: ClientStatsRecomputePorts,
  policy: ClientStatsPolicy,
  customerIds: readonly CustomerId[],
  pass: PolicyPass | null,
  width: number,
  timeZone: TimeZone,
): Promise<ClientStatsProjection> {
  const failures: unknown[] = [];
  let written = 0;
  const size = WorkBudgetSystem.chunkSize(width);
  for (let start = 0; start < customerIds.length; start += size) {
    const outcomes = await Promise.all(
      customerIds.slice(start, start + size).map(async (customerId) => {
        try {
          const outcome = await recomputeClientStats(
            ports,
            policy,
            customerId,
            pass,
            timeZone,
          );
          if (!outcome.ok) failures.push(outcome.error);
          return outcome.ok ? outcome.value : null;
        } catch (error) {
          failures.push(error);
          return null;
        }
      }),
    );
    for (const outcome of outcomes) {
      if (outcome === ClientStatsOutcome.Written) written += 1;
    }
  }
  return {
    written,
    failures,
    attemptFailure: TriggerAttemptSystem.decisiveFailure(failures),
  };
}

export const projectClientStats =
  (ports: ProjectClientStatsPorts) =>
  async (
    cmd: ProjectClientStatsCommand,
  ): Promise<Result<ClientStatsProjection, RepositoryError>> => {
    if (cmd.customerIds.length === 0) {
      return Result.ok({ written: 0, failures: [], attemptFailure: null });
    }
    // The policy and the shop's clock are every client's: read once,
    // outside every transaction — a stats record names no shop, so the clock
    // is the default location's (F-4); a zone that cannot be read is the
    // store failure the edge already answers (4A-2 (e)).
    const policy = await ports.loadPolicy();
    if (!policy.ok) return policy;
    const zone = await readShopZone(ports)(null);
    if (!zone.ok) return zone;
    return Result.ok(
      await recomputeClients(
        ports,
        ClientStatsPolicy.forBooking(policy.value),
        cmd.customerIds,
        null,
        1,
        zone.value,
      ),
    );
  };
