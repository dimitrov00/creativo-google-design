import { describe, expect, it } from 'vitest';
import {
  DepositCall,
  type DepositObservation,
  DepositProvider,
} from '@creativo/domains/booking/components';
import type { DepositProviderPorts } from '@creativo/domains/booking/ports';
import { appointmentFixture, cents } from '@creativo/domains/booking/testing';
import { Collections as C } from '@creativo/domains/contracts/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  bodyOf,
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  memoryStore,
  memoryTxPorts,
  sequentialIds,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  OperationId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import {
  manageDeposit,
  reconcileDepositEvent,
  reconcileVisitDeposit,
} from './manage-deposit.pipeline';

const visit = appointmentFixture();
const actor = { callerUserId: ids.client, callerRoles: [Role.Client] };
const admin = { callerUserId: UserId.of('admin'), callerRoles: [Role.Admin] };
const op = (n: number) =>
  unwrapOk(ClientOperationId.parse('deposit-test-call-' + n));
const { action: a, state: s } = DepositCall;
const start: DepositCall = {
  depositAction: a.Start,
  appointmentId: visit.id,
  revision: visit.revision,
  operationId: op(1),
  refundCents: null,
};

function setup() {
  const store = memoryStore([
    { path: [C.Appointments, visit.id], body: bodyOf(visit) },
    {
      path: [C.Users, ids.client],
      body: bodyOf(registeredUserFixture({ id: ids.client })),
    },
    {
      path: [C.Users, admin.callerUserId],
      body: bodyOf(
        registeredUserFixture({ id: admin.callerUserId, roles: [Role.Admin] }),
      ),
    },
  ]);
  let current: DepositObservation;
  const retries: (number | null)[] = [];
  let created = 0;
  const provider: DepositProviderPorts = {
    depositProvider: DepositProvider.StripeTest,
    createDepositCheckout: async (input) => {
      created++;
      current = {
        ...input,
        sessionId: OperationId.of('cs_test_one'),
        depositProvider: DepositProvider.StripeTest,
        providerState: s.Open,
        checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_example',
        paidCents: cents(0),
        refundedCents: cents(0),
        paidAtUtcMs: null,
      };
      return Result.ok(current);
    },
    readDepositCheckout: async () => Result.ok(current),
    simulateDeposit: async () => {
      throw new Error('test checkout cannot be simulated');
    },
    expireDepositCheckout: async () =>
      Result.err(RepositoryError.unavailable()),
    refundDeposit: async (_, amount, retry) => {
      retries.push(retry);
      if (retry !== null)
        current = {
          ...current,
          providerState: s.PartiallyRefunded,
          refundedCents: amount,
        };
      else if (current.providerState === s.Paid) {
        current = { ...current, providerState: s.RefundFailed };
        return Result.err(RepositoryError.unavailable());
      }
      return Result.ok(current);
    },
  };
  const ports = {
    ...memoryTxPorts(store, { nextId: sequentialIds('deposit-test-attempt') }),
    ...provider,
  };
  return {
    store,
    retries,
    run: manageDeposit(ports),
    event: reconcileDepositEvent(ports),
    sync: reconcileVisitDeposit(ports),
    created: () => created,
    current: () => current,
    pay: () => {
      current = {
        ...current,
        providerState: s.Paid,
        paidCents: current.amountCents,
        paidAtUtcMs: now,
        checkoutUrl: null,
      };
    },
  };
}

describe('deposit orchestration', () => {
  it('nominates only one session, keeps its URL out of storage and applies fresh provider facts once', async () => {
    const r = setup();
    expect((await r.run({ ...admin, input: start })).ok).toBe(false);
    expect(r.created()).toBe(0);
    const opened = unwrapOk(await r.run({ ...actor, input: start }));
    expect(opened.checkoutUrl).toContain('checkout.stripe.com');
    expect(unwrapOk(await r.run({ ...actor, input: start }))).toEqual(opened);
    expect(r.created()).toBe(1);
    expect(JSON.stringify([...r.store.values()])).not.toContain(
      'checkout.stripe.com',
    );
    expect(
      unwrapOk(
        await r.run({ ...admin, input: { ...start, depositAction: a.Read } }),
      ).checkoutUrl,
    ).toBeNull();
    const forged = {
      ...start,
      revision: opened.revision,
      operationId: op(2),
      depositAction: a.Pay,
    };
    expect((await r.run({ ...actor, input: forged })).ok).toBe(false);
    const attempt = r.current().attemptId;
    r.pay();
    expect((await r.event(attempt)).ok).toBe(true);
    const count = r.store.size;
    expect((await r.event(attempt)).ok).toBe(true);
    expect((await r.event(op(42))).ok).toBe(true);
    expect(unwrapOk(await r.sync(visit.id))).toMatchObject({
      depositState: s.Paid,
      paidCents: r.current().amountCents,
    });
    expect(r.store.size).toBe(count);
  });
  it('a lost failure remains a failed refund until an administrator explicitly retries', async () => {
    const r = setup();
    unwrapOk(await r.run({ ...actor, input: start }));
    r.pay();
    const paid = unwrapOk(await r.sync(visit.id));
    const input = {
      ...start,
      depositAction: a.Refund,
      refundCents: cents(50),
      operationId: op(2),
      revision: paid.revision,
    };
    // The front desk can record till reversals, never call a payment provider.
    const desk = UserId.of('desk');
    r.store.set(
      [C.Users, desk].join('/'),
      bodyOf(registeredUserFixture({ id: desk, roles: [Role.Receptionist] })),
    );
    expect(
      (
        await r.run({
          callerUserId: desk,
          callerRoles: [Role.Receptionist],
          input,
        })
      ).ok,
    ).toBe(false);
    expect(
      (await r.run({ callerUserId: desk, callerRoles: [Role.Admin], input }))
        .ok,
    ).toBe(false);
    expect(
      (await r.run({ ...admin, callerRoles: [Role.Receptionist], input })).ok,
    ).toBe(false);
    expect(r.retries).toEqual([]);
    expect((await r.run({ ...admin, input })).ok).toBe(false);
    const failed = unwrapOk(await r.sync(visit.id));
    expect(failed).toMatchObject({
      depositState: s.RefundFailed,
      refundedCents: 0,
    });
    expect(unwrapOk(await r.run({ ...admin, input })).depositState).toBe(
      s.RefundFailed,
    );
    expect(r.retries).toEqual([null, null]);
    const again = { ...input, revision: failed.revision, operationId: op(3) };
    expect(unwrapOk(await r.run({ ...admin, input: again }))).toMatchObject({
      depositState: s.PartiallyRefunded,
      refundedCents: 50,
    });
    expect(r.retries[2]).toBeGreaterThan(0);
  });
});
