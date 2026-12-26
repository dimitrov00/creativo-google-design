import { describe, expect, it } from 'vitest';
import {
  LabelCode,
  Points,
  PublicLabel,
} from '@creativo/domains/loyalty/components';
import { LedgerLine } from '@creativo/domains/customers/components';
import { WriteAction, WriteOp } from '@creativo/domains/contracts/components';
import type {
  LoyaltyAccount,
  TierDefinition,
} from '@creativo/domains/loyalty/entities';
import {
  AchievementRuleId,
  CorrelationId,
  JournalEventId,
  TierId,
} from '@creativo/domains/foundation/primitives';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
} from '@creativo/domains/contracts/testing';
import {
  loyaltyAccountFixtures,
  loyaltyCatalogFixture,
} from '@creativo/domains/loyalty/testing';
import { LedgerSystem } from '@creativo/domains/customers/systems';
import { type PointsAward, PointsAwardSystem } from './points-award.system';

const CLIENT = FIXTURE_IDS.customer;
const MOMENT = deepFreeze({
  nowUtcMs: FIXTURE_NOW_UTC_MS,
  localDate: FIXTURE_TODAY,
});
const AWARD: PointsAward = deepFreeze({
  points: Points.of(30),
  rule: { ruleId: AchievementRuleId.of('referral-inviter'), version: 1 },
  awardKey: 'referral:inv_000001:inviter',
  eventId: JournalEventId.of('referral:inv_000001'),
  correlationId: CorrelationId.of('referral:inv_000001'),
  label: PublicLabel.of(LabelCode.PointsReferral, []),
});
const TIERS: readonly TierDefinition[] = deepFreeze([
  ...loyaltyCatalogFixture().tiers,
]);

describe('PointsAwardSystem.open — a first account', () => {
  it('starts empty at the lowest tier, whatever order the tiers come in', () => {
    const ranked = [...TIERS].sort((a, b) => a.rank - b.rank);
    for (const tiers of [ranked, [...ranked].reverse()]) {
      expect(
        PointsAwardSystem.open(CLIENT, tiers, FIXTURE_NOW_UTC_MS),
      ).toMatchObject({
        id: CLIENT,
        customerId: CLIENT,
        balance: 0,
        lifetimeEarned: 0,
        seq: 0,
        version: 0,
        tierId: ranked[0]?.id,
        tierDefinitionVersion: ranked[0]?.version,
        tierQualifying: 0,
        nextTierId: ranked[1]?.id,
        tierRemaining: ranked[1]?.qualifyAtLeast,
        streaks: [],
        punchCards: [],
        records: [],
      });
    }
  });

  it('a shop with no tiers yet names none, and none after it', () => {
    expect(
      PointsAwardSystem.open(CLIENT, [], FIXTURE_NOW_UTC_MS),
    ).toMatchObject({
      tierId: TierId.of('none'),
      tierDefinitionVersion: 0,
      nextTierId: null,
      tierRemaining: null,
    });
  });
});

describe('PointsAwardSystem.award', () => {
  const georgi = loyaltyAccountFixtures.georgi.account;

  it('adds the points and folds the next row; nothing but the ledger fields moves', () => {
    const { account, entry } = PointsAwardSystem.award(georgi, AWARD, MOMENT);
    expect(account).toEqual({
      ...georgi,
      balance: georgi.balance + 30,
      lifetimeEarned: georgi.lifetimeEarned + 30,
      seq: georgi.seq + 1,
      version: georgi.version + 1,
      updatedAtUtcMs: FIXTURE_NOW_UTC_MS,
    });
    expect(account.balance).toBe(
      account.lifetimeEarned + account.lifetimeAdjusted - account.lifetimeSpent,
    );
    expect(entry).toMatchObject({
      customerId: georgi.customerId,
      seq: georgi.seq + 1,
      utcEpochMs: FIXTURE_NOW_UTC_MS,
      localDate: FIXTURE_TODAY,
      balanceAfter: account.balance,
      appointmentId: null,
      reverses: null,
      idempotencyKey: 'referral:inv_000001:inviter',
      labelCode: 'points.referral',
      labelParams: [],
    });
    expect(entry.id.endsWith(String(entry.seq).padStart(6, '0'))).toBe(true);
  });

  it('reads as a referral on the staff ledger', () => {
    const { entry } = PointsAwardSystem.award(georgi, AWARD, MOMENT);
    expect(LedgerSystem.lineOf({ delta: 30 }, entry).ledgerLine).toBe(
      LedgerLine.Referral,
    );
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const account = deepFreeze({ ...georgi }) as LoyaltyAccount;
    expect(PointsAwardSystem.award(account, AWARD, MOMENT)).toEqual(
      PointsAwardSystem.award(account, AWARD, MOMENT),
    );
  });
});

describe('PointsAwardSystem.writesOf', () => {
  const opened = PointsAwardSystem.open(CLIENT, TIERS, FIXTURE_NOW_UTC_MS);
  const awarded = PointsAwardSystem.award(opened, AWARD, MOMENT);

  it('creates the row and the whole first account', () => {
    const writes = PointsAwardSystem.writesOf(awarded, true);
    expect(writes.map((write) => [write.writeAction, write.path])).toEqual([
      [WriteAction.Create, ['clientJournal', awarded.entry.id]],
      [WriteAction.Create, ['loyaltyAccounts', CLIENT]],
    ]);
    expect(writes[1]).toMatchObject({
      body: { customerId: CLIENT, balance: 30, seq: 1 },
    });
    // The id is the document's name, never a field of it (Law 5).
    for (const write of writes) {
      expect(write).not.toHaveProperty('body.id');
    }
  });

  it('moves only the ledger fields of an account that was there', () => {
    const [, account] = PointsAwardSystem.writesOf(awarded, false);
    expect(account).toEqual(
      WriteOp.update(['loyaltyAccounts', CLIENT], {
        balance: 30,
        lifetimeEarned: 30,
        seq: 1,
        version: 1,
        updatedAtUtcMs: FIXTURE_NOW_UTC_MS,
      }),
    );
  });
});
