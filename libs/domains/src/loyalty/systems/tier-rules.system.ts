import { Metric } from '@creativo/domains/analytics/components';
import { SeatSubject } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  type CustomerId,
  LocalDate,
  Result,
  TierRevisionId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  AccountLifecycle,
  Registration,
  Role,
  Roles,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import {
  TierAction,
  TierOverride,
  TierRulesCall,
} from '@creativo/domains/loyalty/components';
import type {
  LoyaltyAccount,
  TierDefinition,
  TierRevision,
} from '@creativo/domains/loyalty/entities';

export type TierCommand = TierRulesCall & {
  readonly callerUserId: UserId;
  readonly callerRoles: readonly Role[];
};

type Rule = TierRulesCall.Rule;
type Limits = TierRulesCall.Limits;
type TierPlan = TierRulesCall.Answer & { readonly writes: readonly WriteOp[] };
const STEPS = ['bronze', 'silver', 'gold', 'platinum'] as const;
const DAYS = 365;
const HISTORY_LIMIT = 500;

function same(a: Limits, b: Limits): boolean {
  return (
    a.silver === b.silver && a.gold === b.gold && a.platinum === b.platinum
  );
}

function ascending(
  tiers: readonly TierDefinition[],
): readonly TierDefinition[] {
  return [...tiers].sort((a, b) => a.rank - b.rank);
}

function baseRule(tiers: readonly TierDefinition[]): Rule | null {
  const sorted = ascending(tiers);
  const [bronze, silver, gold, platinum] = sorted;
  if (
    !bronze ||
    !silver ||
    !gold ||
    !platinum ||
    sorted.length !== STEPS.length ||
    bronze.qualifyAtLeast !== 0 ||
    !sorted.every(
      (t, i) =>
        t.id === STEPS[i] &&
        t.rank === i &&
        t.version === 1 &&
        t.qualifyMetric === Metric.VisitsCompleted &&
        t.qualifyWindowDays === DAYS &&
        t.effectiveFromLocalDate === bronze.effectiveFromLocalDate,
    )
  )
    return null;
  const rule = {
    version: bronze.version,
    effectiveFromLocalDate: bronze.effectiveFromLocalDate,
    silver: silver.qualifyAtLeast,
    gold: gold.qualifyAtLeast,
    platinum: platinum.qualifyAtLeast,
  };
  return TierRulesCall.isRule(rule) ? rule : null;
}

/** Never expose the author, publication instant or document key. */
function publicRule(row: TierRevision): Rule | null {
  if (
    !TierRulesCall.isRule(row) ||
    !UserId.is(row.publishedBy) ||
    !UtcEpochMs.is(row.publishedAtUtcMs) ||
    row.version < 2
  )
    return null;
  const { version, effectiveFromLocalDate, silver, gold, platinum } = row;
  return { version, effectiveFromLocalDate, silver, gold, platinum };
}

function refuse(code: PipelineErrorCode): Result<never, PipelineError> {
  return Result.err(PipelineError.bare(code));
}

function firstDay(today: LocalDate): LocalDate {
  return LocalDate.addDays(today, 1 - DAYS);
}

/** Count one completed appointment per served person across all chairs. */
function visits(
  customerId: CustomerId,
  history: readonly Appointment[],
  today: LocalDate,
): number {
  const from = firstDay(today);
  let count = 0;
  for (const visit of history) {
    if (
      visit.bookingStatus === BookingStatus.Completed &&
      visit.localDate >= from &&
      visit.localDate <= today &&
      visit.seats.some(
        (seat) =>
          seat.attendanceState === AttendanceState.Worked &&
          seat.seatSubject !== SeatSubject.Anonymous &&
          seat.subjectCustomerId === customerId,
      )
    )
      count++;
  }
  return count;
}

function rank(limits: Limits, count: number): number {
  return count >= limits.platinum
    ? 3
    : count >= limits.gold
      ? 2
      : count >= limits.silver
        ? 1
        : 0;
}

export const TierRulesSystem = {
  HISTORY_LIMIT,
  firstDay,
  visits,

  allowed(
    cmd: TierCommand,
    caller: User | null,
    customer: Customer | null,
    selfView: boolean,
    now: UtcEpochMs,
  ): boolean {
    if (
      !caller ||
      caller.id !== cmd.callerUserId ||
      !Registration.isRegistered(caller) ||
      AccountLifecycle.isBlockedAt(caller, now)
    )
      return false;
    if (cmd.tierAction !== TierAction.Progress)
      return (
        cmd.callerRoles.includes(Role.Admin) &&
        caller.roles.includes(Role.Admin)
      );
    return (
      !!customer &&
      customer.id === cmd.customerId &&
      customer.erasureStatus === ErasureStatus.None &&
      ((selfView && customer.userId === caller.id) ||
        (Roles.mayBook(caller.roles) && Roles.mayBook(cmd.callerRoles)))
    );
  },

  priorVersion(head: TierRevision | null, today: LocalDate): number | null {
    return head &&
      publicRule(head) &&
      head.version > 2 &&
      head.effectiveFromLocalDate > today
      ? head.version - 1
      : null;
  },

  /** A draft is valid only for the next shop day. The preview and commit share this rule. */
  proposal(
    active: Rule,
    today: LocalDate,
    draft: Limits,
  ): TierRulesCall.Schedule | null {
    const input = {
      tierAction: TierAction.Schedule,
      baseVersion: active.version,
      effectiveFromLocalDate: LocalDate.addDays(today, 1),
      silver: draft.silver,
      gold: draft.gold,
      platinum: draft.platinum,
    } as const;
    return TierRulesCall.accepts(input) && !same(active, draft) ? input : null;
  },

  preview(active: Rule, draft: Limits, count: number) {
    if (!Number.isSafeInteger(count) || count < 0 || count > HISTORY_LIMIT)
      return null;
    return {
      current: STEPS[rank(active, count)],
      proposed: STEPS[rank(draft, count)],
    };
  },

  decide(
    cmd: TierCommand,
    today: LocalDate,
    now: UtcEpochMs,
    tiers: readonly TierDefinition[],
    head: TierRevision | null,
    previous: TierRevision | null,
    history: readonly Appointment[],
  ): Result<TierPlan, PipelineError> {
    const base = baseRule(tiers);
    const latest = head ? publicRule(head) : base;
    if (
      !base ||
      !latest ||
      latest.effectiveFromLocalDate > LocalDate.addDays(today, 1) ||
      history.length > HISTORY_LIMIT
    )
      return refuse(PipelineErrorCode.Unavailable);
    const scheduled = latest.effectiveFromLocalDate > today;
    const active = !scheduled
      ? latest
      : latest.version === 2
        ? base
        : previous && publicRule(previous);
    if (
      !active ||
      active.effectiveFromLocalDate > today ||
      (scheduled && active.version + 1 !== latest.version)
    )
      return refuse(PipelineErrorCode.Unavailable);
    const rules = scheduled ? [active, latest] : [active];
    if (cmd.tierAction !== TierAction.Schedule)
      return Result.ok({
        today,
        rules,
        writes: [],
        visits:
          cmd.tierAction === TierAction.Progress
            ? visits(cmd.customerId, history, today)
            : null,
      });
    if (
      head &&
      head.publishedBy === cmd.callerUserId &&
      cmd.baseVersion + 1 === head.version &&
      cmd.effectiveFromLocalDate === head.effectiveFromLocalDate &&
      same(cmd, head)
    )
      return Result.ok({ today, rules, visits: null, writes: [] });
    const offer = TierRulesSystem.proposal(active, today, cmd);
    if (
      scheduled ||
      !offer ||
      cmd.baseVersion !== offer.baseVersion ||
      cmd.effectiveFromLocalDate !== offer.effectiveFromLocalDate
    )
      return refuse(PipelineErrorCode.CatalogChanged);
    const next = {
      version: active.version + 1,
      effectiveFromLocalDate: offer.effectiveFromLocalDate,
      silver: offer.silver,
      gold: offer.gold,
      platinum: offer.platinum,
    };
    const body = {
      ...next,
      publishedBy: cmd.callerUserId,
      publishedAtUtcMs: now,
    };
    return Result.ok({
      today,
      rules: [active, next],
      visits: null,
      writes: [
        WriteOp.create(
          [Collections.LoyaltyPolicies, TierRevisionId.revision(next.version)],
          body,
        ),
        WriteOp.set([Collections.LoyaltyPolicies, TierRevisionId.HEAD], body),
      ],
    });
  },

  /** A display projection only. Never persist an account calculated at read time. */
  standing(
    account: LoyaltyAccount,
    tiers: readonly TierDefinition[],
    result: TierRulesCall.Answer,
  ) {
    const rule = result.rules[0];
    const count = result.visits;
    if (!baseRule(tiers) || !rule || count === null) return null;
    const thresholds = [0, rule.silver, rule.gold, rule.platinum];
    const ladder = ascending(tiers).map((tier, i) => ({
      ...tier,
      qualifyAtLeast: thresholds[i] ?? 0,
      version: rule.version,
      effectiveFromLocalDate: rule.effectiveFromLocalDate,
    }));
    const overridden =
      account.tierOverrideSource !== null &&
      (account.tierOverrideUntil === null ||
        account.tierOverrideUntil >= result.today);
    const earned = ladder[rank(rule, count)];
    const current = overridden
      ? ladder.find((tier) => tier.id === account.tierOverrideTierId)
      : earned;
    if (!current || !earned) return null;
    const next = ladder[current.rank + 1];
    const projected: LoyaltyAccount = {
      ...account,
      ...(!overridden ? TierOverride.none() : {}),
      tierId: earned.id,
      tierDefinitionVersion: rule.version,
      tierQualifying: count,
      nextTierId: next?.id ?? null,
      tierRemaining: next ? Math.max(0, next.qualifyAtLeast - count) : null,
    };
    return { account: projected, tiers: ladder, current, next, overridden };
  },
} as const;
