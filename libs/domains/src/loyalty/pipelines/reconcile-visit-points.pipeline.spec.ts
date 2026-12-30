import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  SeatLabel,
  SeatOccupant,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import { memoryDefaultLocationPorts } from '@creativo/domains/catalog/testing';
import { FlagName } from '@creativo/domains/contracts/components';
import {
  Collections,
  QueryOp,
  VISIT_POINTS_DOC,
} from '@creativo/domains/contracts/entities';
import {
  RepositoryError,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import type { CommitPlan } from '@creativo/domains/contracts/ports';
import {
  bodyOf,
  contendedCommit,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  memoryFlagsPorts,
  memoryStore,
  memoryTxPorts,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  CustomerId,
  JournalEntryId,
  Result,
  SeatId,
} from '@creativo/domains/foundation/primitives';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import { customerFixture } from '@creativo/domains/identity/testing';
import {
  JournalEffect,
  JournalSource,
  LabelCode,
  Points,
} from '@creativo/domains/loyalty/components';
import { VisitPointsSystem } from '@creativo/domains/loyalty/systems';
import { reconcileVisitPoints } from './reconcile-visit-points.pipeline';

const NOW = FIXTURE_NOW_UTC_MS;
const ID = FIXTURE_IDS.appointment;
const SELF = FIXTURE_IDS.customer;
const OTHER = CustomerId.of('walk-in');
const POLICY = {
  version: 3,
  effectiveFrom: FIXTURE_TODAY,
  points: Points.of(11),
};
const ON = [FlagName.LoyaltyPoints];
const COMPLETE = BookingLifecycle.complete(NOW);
const WORKED = SeatOutcome.worked(NOW);
const VISIT = `appointments/${ID}`;
const accountPath = (id: CustomerId) => `loyaltyAccounts/${id}`;
const entryPath = (id: CustomerId, seq: number) =>
  `clientJournal/${JournalEntryId.forEntry(id, seq)}`;

function visit(self = true, other = true) {
  return appointmentFixture({
    lifecycle: COMPLETE,
    subjectCustomerIds: [SELF, OTHER],
    seats: [
      seatFixture({ outcome: self ? WORKED : SeatOutcome.noShow(NOW) }),
      seatFixture({
        seatId: SeatId.of('second'),
        outcome: self ? WORKED : SeatOutcome.noShow(NOW),
      }),
      ...(other
        ? [
            seatFixture({
              seatId: SeatId.of('other'),
              occupant: SeatOccupant.walkIn(OTHER, SeatLabel.of('Guest')),
              outcome: WORKED,
            }),
          ]
        : []),
    ],
  });
}

function rig() {
  const store = memoryStore([
    { path: [Collections.Appointments, ID], body: bodyOf(visit()) },
    {
      path: [Collections.Locations, FIXTURE_IDS.location],
      body: bodyOf(locationFixture()),
    },
    {
      path: [Collections.Customers, SELF],
      body: bodyOf(customerFixture({ id: SELF })),
    },
    {
      path: [Collections.Customers, OTHER],
      body: bodyOf(customerFixture({ id: OTHER, userId: null })),
    },
  ]);
  const tx = memoryTxPorts(store);
  const ports = {
    ...tx,
    ...memoryFlagsPorts(ON),
    ...memoryDefaultLocationPorts(FIXTURE_IDS.location),
  };
  return {
    store,
    tx,
    ports,
    run: () => reconcileVisitPoints(ports, POLICY)(ID),
  };
}

describe('reconcileVisitPoints — private rehearsal', () => {
  it('reads current server terms with the visit and waits for the effective shop day', async () => {
    const { ports, store } = rig();
    const dispatch = reconcileVisitPoints(ports);
    const path = [Collections.LoyaltyPolicies, VISIT_POINTS_DOC].join('/');
    expect(unwrapOk(await dispatch(ID)).written).toBe(0);
    store.set(path, { ...POLICY, effectiveFrom: '2026-02-31' });
    expect((await dispatch(ID)).ok).toBe(false);
    store.set(path, { ...POLICY, effectiveFrom: '2099-01-01' });
    expect(unwrapOk(await dispatch(ID)).written).toBe(0);
    store.set(path, POLICY);
    expect(unwrapOk(await dispatch(ID)).written).toBe(2);
    expect(unwrapOk(await dispatch(ID)).written).toBe(0);
    store.set(path, {
      ...POLICY,
      effectiveFrom: '2099-01-01',
      points: Points.of(50),
    });
    store.set(VISIT, bodyOf(visit(false, false)));
    expect(unwrapOk(await dispatch(ID)).written).toBe(2);
    expect(store.get(accountPath(SELF))).toMatchObject({ balance: 0 });
  });
  it('does no reads or writes while disabled or without a rate', async () => {
    const { ports, tx } = rig();
    const off = { ...ports, ...memoryFlagsPorts([]) };
    expect(unwrapOk(await reconcileVisitPoints(off, POLICY)(ID))).toEqual({
      written: 0,
    });
    expect(unwrapOk(await reconcileVisitPoints(ports, null)(ID))).toEqual({
      written: 0,
    });
    expect(tx.transactions).toEqual([]);
  });

  it('pays two people once, even on a transaction retry and duplicate delivery', async () => {
    const { store, tx, ports, run } = rig();
    const retry = contendedCommit(ports.commit);
    const commit = reconcileVisitPoints(
      { ...ports, commit: retry.commit },
      POLICY,
    );
    expect(unwrapOk(await commit(ID))).toEqual({ written: 2 });
    expect(retry.decisions).toHaveLength(2);
    expect(retry.decisions[0]).toEqual(retry.decisions[1]);
    expect(tx.plans[0]).toHaveLength(4);
    for (const id of [SELF, OTHER]) {
      expect(store.get(accountPath(id))).toMatchObject({
        balance: 11,
        lifetimeEarned: 11,
        lifetimeAdjusted: 0,
        seq: 1,
        version: 1,
      });
      const row = store.get(entryPath(id, 1));
      expect(row).toMatchObject({
        appointmentId: ID,
        customerId: id,
        pointsDelta: 11,
        balanceAfter: 11,
        localDate: FIXTURE_TODAY,
        labelCode: LabelCode.PointsRule,
        reverses: null,
        sourceRuleVersion: 3,
      });
      expect(JSON.stringify(row)).not.toContain('Guest');
    }
    const before = [...store];
    expect(unwrapOk(await run())).toEqual({ written: 0 });
    expect([...store]).toEqual(before);
    expect(tx.transactions[1]?.queries).toEqual([
      {
        collection: [Collections.ClientJournal],
        where: [{ field: 'appointmentId', op: QueryOp.Eq, value: ID }],
        orderBy: [],
        limit: VisitPointsSystem.HISTORY_LIMIT + 1,
      },
    ]);
  });

  it('reverses only the missed person and restores the original rate on re-completion', async () => {
    const { store, ports, run } = rig();
    unwrapOk(await run());
    const first = store.get(entryPath(SELF, 1));
    const otherBefore = store.get(accountPath(OTHER));
    // A separate redemption has already spent the points.
    store.set(accountPath(SELF), {
      ...store.get(accountPath(SELF)),
      balance: 0,
      lifetimeSpent: 11,
      seq: 2,
      version: 2,
    });
    store.set(VISIT, bodyOf(visit(false)));
    const newRate = reconcileVisitPoints(ports, {
      effectiveFrom: FIXTURE_TODAY,
      version: 4,
      points: Points.of(23),
    });
    expect(unwrapOk(await newRate(ID))).toEqual({ written: 1 });
    expect(unwrapOk(await newRate(ID))).toEqual({ written: 0 });
    expect(store.get(entryPath(SELF, 1))).toEqual(first);
    expect(store.get(entryPath(SELF, 3))).toMatchObject({
      reverses: JournalEntryId.forEntry(SELF, 1),
      pointsDelta: -11,
      balanceAfter: -11,
      labelCode: LabelCode.PointsReversed,
      sourceRuleVersion: 3,
    });
    expect(store.get(accountPath(SELF))).toMatchObject({
      balance: -11,
      lifetimeAdjusted: -11,
      lifetimeSpent: 11,
      lifetimeEarned: 11,
    });
    store.set(VISIT, bodyOf(visit()));
    expect(unwrapOk(await newRate(ID))).toEqual({ written: 1 });
    expect(unwrapOk(await run())).toEqual({ written: 0 });
    const restored = store.get(entryPath(SELF, 4));
    expect(restored).toMatchObject({
      reverses: null,
      pointsDelta: 11,
      balanceAfter: 0,
      sourceRuleVersion: 3,
    });
    expect(restored?.['idempotencyKey']).not.toBe(first?.['idempotencyKey']);
    expect(store.get(accountPath(OTHER))).toEqual(otherBefore);
  });

  it('finds a removed person from prior rows and compensates a deleted visit once', async () => {
    const { run, store } = rig();
    unwrapOk(await run());
    store.set(VISIT, bodyOf(visit(true, false)));
    expect(unwrapOk(await run())).toEqual({ written: 1 });
    expect(store.get(accountPath(OTHER))?.['balance']).toBe(0);
    store.delete(VISIT);
    expect(unwrapOk(await run())).toEqual({ written: 1 });
    expect(unwrapOk(await run())).toEqual({ written: 0 });
    expect(store.get(accountPath(SELF))?.['balance']).toBe(0);
  });

  it('never opens a loyalty account for a missing or erased record', async () => {
    const { run, store } = rig();
    store.delete(`customers/${SELF}`);
    store.set(
      `customers/${OTHER}`,
      bodyOf(
        customerFixture({
          id: OTHER,
          ...ErasureLifecycle.complete(ErasureLifecycle.begin(NOW), NOW),
        }),
      ),
    );
    expect(unwrapOk(await run())).toEqual({ written: 0 });
    expect(store.has(accountPath(SELF))).toBe(false);
    expect(store.has(accountPath(OTHER))).toBe(false);
  });

  it('leaves the entire party untouched if a journal create conflicts', async () => {
    const { run, store } = rig();
    store.set(entryPath(OTHER, 1), { appointmentId: null });
    const before = [...store];
    expect(unwrapErr(await run()).errorCode).toBe(
      RepositoryErrorCode.AlreadyExists,
    );
    expect([...store]).toEqual(before);
  });

  it('re-reads once after losing a create race and observes the winning grant', async () => {
    const { run, store, ports } = rig();
    let attempts = 0;
    const commit: CommitPlan = async (read, decide) => {
      attempts++;
      if (attempts === 1) {
        expect(unwrapOk(await run())).toEqual({ written: 2 });
        return Result.err(RepositoryError.alreadyExists(entryPath(SELF, 1)));
      }
      return ports.commit(read, decide);
    };
    const retry = reconcileVisitPoints({ ...ports, commit }, POLICY);
    expect(unwrapOk(await retry(ID))).toEqual({ written: 0 });
    expect(attempts).toBe(2);
    expect(store.get(accountPath(SELF))?.['balance']).toBe(11);
    expect(store.get(accountPath(OTHER))?.['balance']).toBe(11);
  });

  it('rejects malformed rows and account totals before writing a correction', async () => {
    const { run, store } = rig();
    unwrapOk(await run());
    store.set(VISIT, bodyOf(visit(false)));
    const row = store.get(entryPath(SELF, 1));
    const account = store.get(accountPath(SELF));
    store.set(entryPath(SELF, 1), { ...row, pointsDelta: '11' });
    expect(unwrapErr(await run()).reason).toBe('visitPointsEntry');
    store.set(entryPath(SELF, 1), { ...row });
    store.set(accountPath(SELF), { ...account, lifetimeSpent: '0' });
    expect(unwrapErr(await run()).reason).toBe('visitPointsAccount');
    expect(store.has(entryPath(SELF, 2))).toBe(false);
  });

  it('never stacks a second earning model on a previously paid visit', async () => {
    const { run, store } = rig();
    store.set(entryPath(SELF, 1), {
      appointmentId: ID,
      journalEffect: JournalEffect.Points,
      journalSource: JournalSource.Rule,
      sourceRuleId: 'rule-earn-per-euro',
      customerId: SELF,
      pointsDelta: 30,
      labelCode: LabelCode.PointsRule,
      labelParams: [],
    });
    const before = [...store];
    expect(unwrapErr(await run()).reason).toBe('visitPointsOtherRule');
    expect([...store]).toEqual(before);
  });

  it('refuses truncated history and a corrupted ledger without a partial payment', async () => {
    const { run, store } = rig();
    store.set(entryPath(SELF, 1), {
      appointmentId: ID,
      journalEffect: JournalEffect.Points,
      journalSource: JournalSource.Rule,
      sourceRuleId: 'worked-visit',
      seq: 1,
      sourceRuleVersion: 1,
      customerId: SELF,
      pointsDelta: -11,
      reverses: null,
    });
    expect(unwrapErr(await run()).errorCode).toBe(
      RepositoryErrorCode.Malformed,
    );
    for (let i = 1; i <= VisitPointsSystem.HISTORY_LIMIT; i++) {
      store.set(`clientJournal/other-${i}`, { appointmentId: ID });
    }
    expect(unwrapErr(await run()).reason).toBe('visitPointsHistoryLimit');
    expect(store.has(accountPath(SELF))).toBe(false);
    expect(store.has(accountPath(OTHER))).toBe(false);
  });
});
