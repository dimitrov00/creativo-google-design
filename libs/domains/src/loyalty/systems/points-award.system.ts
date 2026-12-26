import { Actor, SystemSource } from '@creativo/domains/identity/components';
import {
  JournalEffectRecord,
  JournalSourceRecord,
  JournalVisibility,
  type Points,
  PointsExpiry,
  type PublicLabel,
  type RuleRef,
  TierOverride,
  type TierStanding,
} from '@creativo/domains/loyalty/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  JournalEntry,
  LoyaltyAccount,
  TierDefinition,
} from '@creativo/domains/loyalty/entities';
import {
  type CorrelationId,
  type CustomerId,
  type JournalEventId,
  JournalEntryId,
  type LocalDate,
  TierId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/*
 * POINTS ADDED TO A CLIENT, as the ledger records them: one append-only
 * journal row and the account that folds it, always written together. The
 * arithmetic is `LoyaltyAccountMeta`'s own (`balance` = earned + adjusted −
 * spent; `seq` the last row folded in). It only ever adds: a spend, a
 * correction and an expiry have their own rules and are not built yet.
 */

/** What is being paid, and why. */
export type PointsAward = {
  readonly points: Points;
  /** The rule that paid, cited by the row. */
  readonly rule: RuleRef;
  /** The rule's once-key, also the row's idempotency key. */
  readonly awardKey: string;
  /** The fact that fired it. */
  readonly eventId: JournalEventId;
  readonly correlationId: CorrelationId;
  /** The client-visible words: a copy key and non-personal parameters. */
  readonly label: PublicLabel;
};

/** When it is paid: the instant and its shop day, from one reading. */
export type AwardMoment = {
  readonly nowUtcMs: UtcEpochMs;
  readonly localDate: LocalDate;
};

/** The row and the account once the row is folded in. */
export type PointsAwarded = {
  readonly entry: JournalEntry;
  readonly account: LoyaltyAccount;
};

/** The tier an account names where the shop has published none: no reader finds it, so none is drawn. */
const NO_TIER: TierId = TierId.of('none');

/** The tiers' starting place, by rank: no visit counted yet. */
function entryStanding(
  tiers: readonly TierDefinition[],
  nowUtcMs: UtcEpochMs,
): TierStanding {
  let first: TierDefinition | null = null;
  let second: TierDefinition | null = null;
  for (let i = 0; i < tiers.length; i++) {
    const tier = tiers[i] as TierDefinition;
    if (first === null || tier.rank < first.rank) {
      second = first;
      first = tier;
    } else if (second === null || tier.rank < second.rank) {
      second = tier;
    }
  }
  return {
    tierId: first === null ? NO_TIER : first.id,
    tierDefinitionVersion: first === null ? 0 : first.version,
    tierSinceUtcMs: nowUtcMs,
    tierQualifying: 0,
    nextTierId: second === null ? null : second.id,
    tierRemaining: second === null ? null : second.qualifyAtLeast,
  };
}

export const PointsAwardSystem = {
  /**
   * A client's empty account, for the first points they ever get. It starts
   * at the entry tier with no visit counted: tiers follow visits, which this
   * system does not read.
   */
  open(
    customerId: CustomerId,
    tiers: readonly TierDefinition[],
    nowUtcMs: UtcEpochMs,
  ): LoyaltyAccount {
    return {
      id: customerId,
      customerId,
      balance: 0,
      lifetimeEarned: 0,
      lifetimeAdjusted: 0,
      lifetimeSpent: 0,
      streaks: [],
      punchCards: [],
      records: [],
      seq: 0,
      version: 0,
      updatedAtUtcMs: nowUtcMs,
      ...entryStanding(tiers, nowUtcMs),
      ...TierOverride.none(),
      ...PointsExpiry.none(),
    };
  },

  /** One award folded into `account`: the next journal row and the account after it. */
  award(
    account: LoyaltyAccount,
    award: PointsAward,
    moment: AwardMoment,
  ): PointsAwarded {
    const seq = account.seq + 1;
    const balance = account.balance + award.points;
    return {
      entry: {
        id: JournalEntryId.forEntry(account.customerId, seq),
        customerId: account.customerId,
        seq,
        utcEpochMs: moment.nowUtcMs,
        localDate: moment.localDate,
        reverses: null,
        correlationId: award.correlationId,
        idempotencyKey: award.awardKey,
        journalVisibility: JournalVisibility.Client,
        labelCode: award.label.labelCode,
        labelParams: award.label.labelParams,
        balanceAfter: balance,
        appointmentId: null,
        ...Actor.system(SystemSource.LoyaltyEngine),
        ...JournalSourceRecord.rule(award.rule, award.awardKey, award.eventId),
        ...JournalEffectRecord.points(award.points),
      },
      account: {
        ...account,
        balance,
        lifetimeEarned: account.lifetimeEarned + award.points,
        seq,
        version: account.version + 1,
        updatedAtUtcMs: moment.nowUtcMs,
      },
    };
  },

  /**
   * The two writes of an award, in one plan: the row's `Create` (its `seq`
   * is taken once only) and the account — its whole body when `opened` here,
   * else the five fields the award moved.
   */
  writesOf(awarded: PointsAwarded, opened: boolean): readonly WriteOp[] {
    const { id: entryId, ...entryBody } = awarded.entry;
    const { id: accountId, ...accountBody } = awarded.account;
    const accountPath = [Collections.LoyaltyAccounts, accountId];
    return [
      WriteOp.create([Collections.ClientJournal, entryId], entryBody),
      opened
        ? WriteOp.create(accountPath, accountBody)
        : WriteOp.update(accountPath, {
            balance: accountBody.balance,
            lifetimeEarned: accountBody.lifetimeEarned,
            seq: accountBody.seq,
            version: accountBody.version,
            updatedAtUtcMs: accountBody.updatedAtUtcMs,
          }),
    ];
  },
} as const;
