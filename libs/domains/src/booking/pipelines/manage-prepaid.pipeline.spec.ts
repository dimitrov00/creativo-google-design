import { describe, expect, it } from 'vitest';
import {
  PrepaidAction as A,
  PrepaidProduct as P,
  PrepaidState,
  PrepaidCall,
  TillAction,
} from '@creativo/domains/booking/components';
import { PrepaidSystem } from '@creativo/domains/booking/systems';
import { StaffEditError } from '@creativo/domains/booking/errors';
import {
  appointmentFixture,
  cents,
  locationFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import { Collections as C } from '@creativo/domains/contracts/entities';
import {
  bodyOf,
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  FIXTURE_TODAY as today,
  memoryStore,
  memoryTxPorts,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  Currency,
  LocalDate,
  PrepaidReceiptId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import { Role } from '@creativo/domains/identity/components';
import {
  blockedUserFixture,
  customerFixture,
  provisionedUserFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { managePrepaid } from './manage-prepaid.pipeline';

const admin = UserId.of('desk');
const op = (id: number) =>
  unwrapOk(ClientOperationId.parse('operation-prepaid-000' + id));
const receipt = (r: string) => unwrapOk(PrepaidReceiptId.parse(r));
const sale: PrepaidCall.Sell = {
  prepaidAction: A.Sell,
  prepaidProduct: P.Package,
  prepaidLocationId: ids.location,
  prepaidServiceId: ids.service,
  prepaidUnits: 2,
  receipt: receipt('till-8742'),
  initialValueCents: cents(5600),
  currency: Currency.EUR,
  prepaidTender: TillAction.Cash,
  operationId: op(1),
  customerId: ids.customer,
  recordedExternally: true,
  expiresLocalDate: today,
};
const wallet: PrepaidCall.Wallet = {
  prepaidAction: A.Wallet,
  operationId: op(2),
  customerId: null,
  afterId: null,
  afterStamp: null,
};
const drawer = PrepaidSystem.drawer(ids.location).join('/');
const holder = registeredUserFixture({ id: ids.client });
const customer = customerFixture({ id: ids.customer, userId: holder.id });

function rig(role: Role = Role.Admin) {
  const store = memoryStore([
    {
      path: [C.Users, admin],
      body: bodyOf(registeredUserFixture({ id: admin, roles: [role] })),
    },
    { path: [C.Users, holder.id], body: bodyOf(holder) },
    { path: [C.Customers, customer.id], body: bodyOf(customer) },
    {
      path: [C.Appointments, ids.appointment],
      body: bodyOf(appointmentFixture()),
    },
    { path: [C.Services, ids.service], body: bodyOf(serviceFixture()) },
    { path: [C.Locations, ids.location], body: bodyOf(locationFixture()) },
  ]);
  let clock = now;
  const ports = memoryTxPorts(store, { nowUtcMs: () => clock });
  const execute = managePrepaid(ports);
  const run = (input: PrepaidCall, callerRoles: Role[] = [role]) =>
    execute({ input, callerUserId: admin, callerRoles });
  const self = () =>
    execute({
      input: wallet,
      callerUserId: ids.client,
      callerRoles: [Role.Client],
    });
  return {
    run,
    self,
    store,
    transactions: ports.transactions,
    plans: ports.plans,
    at: (value: typeof now) => {
      clock = value;
    },
  };
}
describe('managePrepaid', () => {
  it('opens an empty own wallet before the first customer record without a voucher query or writes', async () => {
    const { self, store, transactions, plans } = rig();
    store.delete(C.Customers + '/' + customer.id);
    const empty = { items: [], more: false };
    expect(await self()).toEqual(Result.ok(empty));
    expect(PrepaidCall.decode(empty)).toEqual(Result.ok(empty));
    expect(transactions[0]?.reads).toEqual([
      [C.Users, holder.id],
      [C.Customers, customer.id],
    ]);
    expect(transactions[0]?.queries).toEqual([]);
    expect(plans).toEqual([[]]);
    store.set(C.Customers + '/' + customer.id, bodyOf(customer));
    expect(await self()).toEqual(Result.ok(empty));
    expect(transactions[1]?.reads).toEqual(transactions[0]?.reads);
    expect(transactions[1]?.queries).toHaveLength(1);
  });

  it('keeps missing staff targets, invalid actors and broken account links forbidden', async () => {
    const { run, self, store, transactions, plans } = rig();
    const key = C.Customers + '/' + customer.id;
    const account = C.Users + '/' + holder.id;
    const forbidden = Result.err(StaffEditError.forbidden());
    store.delete(key);
    expect(await run({ ...wallet, customerId: customer.id })).toEqual(
      forbidden,
    );
    expect(await run(sale)).toEqual(forbidden);
    store.delete(account);
    expect(await self()).toEqual(forbidden);
    store.set(account, bodyOf(provisionedUserFixture({ id: holder.id })));
    expect(await self()).toEqual(forbidden);
    store.set(account, bodyOf(blockedUserFixture({ id: holder.id })));
    expect(await self()).toEqual(forbidden);
    store.set(account, bodyOf(holder));
    for (const userId of [admin, null]) {
      store.set(key, { ...bodyOf(customer), userId });
      expect(await self()).toEqual(forbidden);
    }
    expect(transactions.every((tx) => tx.queries.length === 0)).toBe(true);
    expect(plans).toEqual([]);
  });

  it('one external receipt increases the drawer once, hides the code from the desk, resolves it only for the served holder and refunds unused value once', async () => {
    const { run, self, store } = rig();
    const saved = unwrapOk(await run(sale));
    expect(PrepaidCall.decode(saved).ok).toBe(true);
    const item = saved.items[0]!;
    expect(item).toMatchObject({
      code: null,
      remainingVisits: 2,
      refundable: true,
    });
    expect(unwrapOk(await run(sale))).toEqual(saved);
    expect(unwrapOk(await run({ ...sale, operationId: op(3) }))).toEqual(saved);
    expect((await run({ ...sale, prepaidTender: TillAction.Card })).ok).toBe(
      false,
    );
    expect((await run({ ...sale, receipt: receipt('other') })).ok).toBe(false);
    expect(store.get(drawer)).toMatchObject({
      revision: 1,
      cashCents: 5600,
      cardCents: 0,
      redeemedCents: 0,
    });
    expect(
      [...store.keys()].filter((k) => k.startsWith(C.GiftVouchers + '/')),
    ).toHaveLength(0);
    expect(JSON.stringify([...store])).not.toContain(sale.receipt);
    const own = unwrapOk(await self()).items[0]!;
    expect(own.code).toMatch(/^PP-[A-F0-9]{20}$/);
    const verify: PrepaidCall.Resolve = {
      prepaidAction: A.Resolve,
      appointmentId: ids.appointment,
      operationId: op(4),
      code: own.code!,
      customerId: null,
    };
    expect(unwrapOk(await run(verify))).toEqual(saved);
    expect((await run(verify, [Role.Barber])).ok).toBe(false);
    expect(unwrapOk(await run({ ...wallet, customerId: customer.id }))).toEqual(
      saved,
    );
    const reverse: PrepaidCall.Refund = {
      prepaidAction: A.Refund,
      operationId: op(5),
      customerId: customer.id,
      voucherId: item.id,
      receipt: sale.receipt,
      recordedExternally: true,
      refundReceipt: receipt('rev-8742'),
    };
    expect((await run(reverse, [Role.Receptionist])).ok).toBe(false);
    expect((await run({ ...reverse, receipt: receipt('missing') })).ok).toBe(
      false,
    );
    expect((await run({ ...reverse, refundReceipt: sale.receipt })).ok).toBe(
      false,
    );
    const returned = unwrapOk(await run(reverse));
    expect(unwrapOk(await run(reverse))).toEqual(returned);
    expect(returned.items[0]).toMatchObject({
      code: null,
      prepaidState: PrepaidState.Refunded,
      refundable: false,
      balanceCents: 0,
    });
    expect(
      (
        await run({
          ...reverse,
          refundReceipt: receipt('another'),
          operationId: op(6),
        })
      ).ok,
    ).toBe(false);
    expect((await run(verify)).ok).toBe(false);
    expect(unwrapOk(await self()).items[0]?.code).toBeNull();
    expect(store.get(drawer)).toMatchObject({
      revision: 2,
      cashCents: 0,
      tipsCents: 0,
    });
  });
  it('expires only after the final shop wall day, refusing an already expired or mispriced sale', async () => {
    const { run, self, store, at } = rig();
    expect(
      (await run({ ...sale, expiresLocalDate: LocalDate.addDays(today, -1) }))
        .ok,
    ).toBe(false);
    expect((await run({ ...sale, initialValueCents: cents(5700) })).ok).toBe(
      false,
    );
    expect((await run({ ...sale, initialValueCents: cents(5601) })).ok).toBe(
      false,
    );
    expect(store.get(drawer)).toBeUndefined();
    unwrapOk(await run(sale));
    at(utcMs('2026-09-28T23:59:59.999+03:00'));
    const code = unwrapOk(await self()).items[0]!.code!;
    expect(code).toBeTruthy();
    at(utcMs('2026-09-29T00:00:00.000+03:00'));
    expect(unwrapOk(await self()).items[0]).toMatchObject({
      prepaidState: PrepaidState.Expired,
      code: null,
    });
    expect(
      (
        await run({
          prepaidAction: A.Resolve,
          appointmentId: ids.appointment,
          operationId: op(4),
          code,
          customerId: null,
        })
      ).ok,
    ).toBe(false);
  });
  it('rejects unauthorized writes, erased accounts and partial refunds without destroying the ledger', async () => {
    expect((await rig(Role.Barber).run(sale, [Role.Admin])).ok).toBe(false);
    expect((await rig(Role.Sysadmin).run(sale)).ok).toBe(false);
    const { run, self, store } = rig();
    const gift: PrepaidCall.Sell = {
      ...sale,
      prepaidProduct: P.Gift,
      prepaidUnits: null,
      prepaidServiceId: null,
      prepaidTender: TillAction.Card,
      expiresLocalDate: null,
    };
    const saved = unwrapOk(await run(gift)).items[0]!;
    const key = C.PrepaidVouchers + '/' + saved.id;
    const before = store.get(key)!;
    store.set(key, { ...before, balanceCents: cents(500) });
    const reverse: PrepaidCall.Refund = {
      prepaidAction: A.Refund,
      operationId: op(3),
      customerId: customer.id,
      voucherId: saved.id,
      receipt: sale.receipt,
      recordedExternally: true,
      refundReceipt: receipt('rev-8742'),
    };
    expect((await run(reverse)).ok).toBe(false);
    store.set(key, before);
    store.set(
      C.Users + '/' + holder.id,
      bodyOf(blockedUserFixture({ id: holder.id })),
    );
    expect((await self()).ok).toBe(false);
    store.set(C.Users + '/' + holder.id, bodyOf(holder));
    for (const status of [
      ErasureLifecycle.begin(now),
      ErasureLifecycle.complete(ErasureLifecycle.begin(now), now),
    ]) {
      store.set(C.Customers + '/' + customer.id, {
        ...bodyOf(customer),
        ...status,
      });
      expect((await self()).ok).toBe(false);
      expect((await run(reverse)).ok).toBe(false);
      expect((await run(gift)).ok).toBe(false);
    }
    expect(store.get(key)).toEqual(before);
    expect(store.get(drawer)).toMatchObject({
      revision: 1,
      cardCents: 5600,
      cashCents: 0,
    });
  });

  it('keeps unused package refunds owner-only even for a desk that can reverse till entries', async () => {
    const { run, store } = rig(Role.Receptionist);
    const item = unwrapOk(await run(sale)).items[0]!;
    const reverse: PrepaidCall.Refund = {
      prepaidAction: A.Refund,
      operationId: op(8),
      customerId: customer.id,
      voucherId: item.id,
      receipt: sale.receipt,
      recordedExternally: true,
      refundReceipt: receipt('desk-refund'),
    };
    expect((await run(reverse)).ok).toBe(false);
    expect((await run(reverse, [Role.Admin])).ok).toBe(false);
    expect(store.get(drawer)).toMatchObject({ revision: 1, cashCents: 5600 });
  });
});
