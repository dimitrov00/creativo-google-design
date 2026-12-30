import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  CustomerId,
  LocalDate,
  Result,
} from '@creativo/domains/foundation/primitives';

export const TierAction = {
  Inspect: 'INSPECT',
  Schedule: 'SCHEDULE',
  Progress: 'PROGRESS',
} as const;

export type TierRulesCall =
  TierRulesCall.Inspect | TierRulesCall.Schedule | TierRulesCall.Progress;

function limits(row: CallAnswer): row is CallAnswer & TierRulesCall.Limits {
  const silver = CallAnswer.whole(row, 'silver', 1);
  const gold = CallAnswer.whole(row, 'gold', 1);
  const platinum = CallAnswer.whole(row, 'platinum', 1);
  return (
    silver !== null &&
    gold !== null &&
    platinum !== null &&
    silver < gold &&
    gold < platinum &&
    platinum <= 365
  );
}

function isRule(raw: unknown): raw is TierRulesCall.Rule {
  const row = CallAnswer.read(raw);
  return (
    !!row &&
    limits(row) &&
    CallAnswer.whole(row, 'version', 1) !== null &&
    LocalDate.is(row['effectiveFromLocalDate'])
  );
}

/** The thresholds are completed visits, independent of the points balance. */
export const TierRulesCall = {
  isRule,
  accepts(raw: unknown): raw is TierRulesCall {
    const row = CallAnswer.read(raw);
    if (!row) return false;
    const only = (...keys: string[]) =>
      Object.keys(row).every(
        (key) =>
          key === 'operationId' || key === 'tierAction' || keys.includes(key),
      );
    switch (row['tierAction']) {
      case TierAction.Inspect:
        return only();
      case TierAction.Progress:
        return only('customerId') && CustomerId.is(row['customerId']);
      case TierAction.Schedule:
        return (
          only(
            'baseVersion',
            'effectiveFromLocalDate',
            'silver',
            'gold',
            'platinum',
          ) &&
          limits(row) &&
          LocalDate.is(row['effectiveFromLocalDate']) &&
          CallAnswer.whole(row, 'baseVersion', 1) !== null
        );
      default:
        return false;
    }
  },
  decode(raw: unknown): Result<TierRulesCall.Answer, PipelineError> {
    const row = CallAnswer.read(raw);
    if (!row) return CallAnswer.unusable();
    const today = row['today'];
    const rules = row['rules'];
    const visits =
      row['visits'] === null ? null : CallAnswer.whole(row, 'visits', 0);
    if (
      !LocalDate.is(today) ||
      (visits === null && row['visits'] !== null) ||
      !Array.isArray(rules) ||
      !rules.length ||
      rules.length > 2 ||
      !rules.every(isRule) ||
      !rules[0] ||
      rules[0].effectiveFromLocalDate > today ||
      (rules[1] &&
        (rules[1].version !== rules[0].version + 1 ||
          rules[1].effectiveFromLocalDate <= today))
    )
      return CallAnswer.unusable();
    return Result.ok({ today, visits, rules });
  },
} as const;

export namespace TierRulesCall {
  export type Inspect = { readonly tierAction: typeof TierAction.Inspect };
  export type Progress = {
    readonly tierAction: typeof TierAction.Progress;
    readonly customerId: CustomerId;
  };
  export type Limits = {
    readonly silver: number;
    readonly gold: number;
    readonly platinum: number;
  };
  export type Rule = Limits & {
    readonly version: number;
    readonly effectiveFromLocalDate: LocalDate;
  };
  export type Schedule = Limits & {
    readonly tierAction: typeof TierAction.Schedule;
    readonly baseVersion: number;
    readonly effectiveFromLocalDate: LocalDate;
  };
  export type Answer = {
    readonly today: LocalDate;
    /** In force first, followed by tomorrow's revision when scheduled. */
    readonly rules: readonly Rule[];
    /** Only the progress request reads any client facts. */
    readonly visits: number | null;
  };
}
