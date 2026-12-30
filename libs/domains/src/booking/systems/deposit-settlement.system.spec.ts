import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  DepositCall,
  type DepositObservation,
  DepositProvider,
} from '@creativo/domains/booking/components';
import type { DepositRecord } from '@creativo/domains/booking/entities';
import { appointmentFixture, cents } from '@creativo/domains/booking/testing';
import {
  FIXTURE_NOW_UTC_MS as now,
  FIXTURE_IDS as ids,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  Currency,
  OperationId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { DepositSystem } from './deposit.system';
import {
  type DepositContext,
  DepositSettlementSystem as S,
} from './deposit-settlement.system';

const { action: a, state: s } = DepositCall;
const visit = appointmentFixture();
const actor = { callerUserId: ids.client, callerRoles: [Role.Client] };
const admin = { callerUserId: UserId.of('admin'), callerRoles: [Role.Admin] };
const op = (n: number) =>
  unwrapOk(ClientOperationId.parse('deposit-unit-00000' + n));
const start: DepositCall = {
  depositAction: a.Start,
  appointmentId: visit.id,
  operationId: op(1),
  revision: visit.revision,
  refundCents: null,
};
const context: DepositContext = {
  appointmentId: visit.id,
  caller: registeredUserFixture({ id: ids.client }),
  provider: DepositProvider.Simulator,
  now,
  record: null,
  visit,
  till: null,
};
function opening() {
  const started = unwrapOk(S.prepare(context, actor, start, op(2))).dispatch!;
  const opened: DepositObservation = {
    ...started,
    sessionId: OperationId.of('sim_test'),
    checkoutUrl: null,
    providerState: s.Open,
  };
  return { started, opened };
}
function receipt(): DepositRecord {
  const { started, opened } = opening();
  return {
    ...started,
    sessionId: opened.sessionId,
    paidCents: started.amountCents,
    paidAtUtcMs: now,
    depositState: s.Paid,
    pendingAction: null,
    revision: 3,
  };
}

describe('deposit reservations and settlement', () => {
  it('reserves an immutable quote once and refuses a changed visit, actor or intent', () => {
    const copy = structuredClone(context);
    const plan = unwrapOk(S.prepare(context, actor, start, op(2)));
    expect(plan).toEqual(unwrapOk(S.prepare(context, actor, start, op(2))));
    expect(context).toEqual(copy);
    expect(plan.writes).toHaveLength(3);
    const reserved = { ...context, record: plan.dispatch };
    expect(
      unwrapOk(S.prepare(reserved, actor, start, op(3))).writes,
    ).toHaveLength(0);
    expect(
      S.prepare(reserved, actor, { ...start, depositAction: a.Pay }, null).ok,
    ).toBe(false);
    expect(
      S.prepare(
        { ...context, visit: { ...visit, revision: visit.revision + 1 } },
        actor,
        start,
        op(3),
      ).ok,
    ).toBe(false);
    expect(S.prepare(context, admin, start, op(3)).ok).toBe(false);
    expect(
      S.prepare({ ...reserved, caller: null }, actor, start, op(3)).ok,
    ).toBe(false);
    expect(
      S.prepare(
        { ...reserved, visit: { ...visit, ownerCustomerId: null } },
        actor,
        start,
        op(3),
      ).ok,
    ).toBe(false);
  });

  it('does not trust unbound, contradictory or stale payment observations', () => {
    const { opened, started } = opening();
    const c = { ...context, record: started };
    const plan = unwrapOk(S.settle(c, actor, started, opened));
    expect(plan.view).toMatchObject({
      depositState: s.Open,
      canAbandon: true,
      canStart: false,
    });
    expect(plan.writes).toHaveLength(2);
    expect(JSON.stringify(plan.writes)).not.toContain('checkoutUrl');
    for (const patch of [
      { attemptId: op(9) },
      { currency: Currency.USD },
      { depositProvider: DepositProvider.StripeTest },
      { providerState: s.Paid },
      { paidCents: cents(1) },
      { refundedCents: cents(1) },
      { amountCents: cents(10) },
      { providerState: s.Refunded },
    ])
      expect(S.settle(c, actor, started, { ...opened, ...patch }).ok).toBe(
        false,
      );
    const paid = receipt();
    const stale = unwrapOk(
      S.settle({ ...c, record: paid }, actor, started, opened),
    );
    expect(stale.writes).toHaveLength(0);
    expect(stale.dispatch).toEqual(paid);
    expect(S.settle({ ...c, record: paid }, actor, paid, opened).ok).toBe(
      false,
    );
  });

  it('releases credit on no-show, late payment or changed principal but blocks disputes and unconfirmed refunds', () => {
    const paid = receipt();
    expect(DepositSystem.credit(visit, paid)).toBe(paid.amountCents);
    const missed = appointmentFixture({
      lifecycle: BookingLifecycle.noShow(now),
    });
    for (const v of [
      missed,
      null,
      { ...visit, attachmentsClosed: true },
      { ...visit, utcEpochMs: now },
    ]) {
      const plan = unwrapOk(
        S.prepare({ ...context, visit: v, record: paid }, null, null, null),
      );
      expect(plan.dispatch).toMatchObject({
        pendingAction: a.Refund,
        refundTargetCents: paid.amountCents,
      });
      expect(DepositSystem.credit(visit, plan.dispatch)).toBeNull();
    }
    for (const depositState of [
      s.RefundPending,
      s.RefundFailed,
      s.Disputed,
      s.Pending,
    ]) {
      const record = { ...paid, depositState };
      const plan = unwrapOk(
        S.prepare({ ...context, visit: missed, record }, null, null, null),
      );
      expect(plan.writes).toHaveLength(0);
      expect(DepositSystem.credit(visit, record)).toBeNull();
    }
  });

  it('reports the current principal after a return even below the deposit minimum', () => {
    const paid = receipt();
    const record = {
      ...paid,
      depositState: s.Refunded,
      refundedCents: paid.amountCents,
    };
    for (const price of [0, 200]) {
      const current = {
        ...visit,
        seats: visit.seats.map((seat) => ({
          ...seat,
          priceCents: cents(price),
        })),
      };
      expect(DepositSystem.quote(current)).toBeNull();
      const plan = unwrapOk(
        S.prepare({ ...context, visit: current, record }, actor, null, null),
      );
      expect(plan.view).toMatchObject({ dueCents: price, canStart: false });
    }
  });

  it('requires explicit full confirmation for a failed mandatory return even with an unchanged visit revision', () => {
    const paid = receipt();
    const record = {
      ...paid,
      depositState: s.RefundFailed,
      refundedCents: cents(50),
    };
    const desk = {
      ...context,
      record,
      visit: appointmentFixture({ lifecycle: BookingLifecycle.noShow(now) }),
      caller: registeredUserFixture({
        id: admin.callerUserId,
        roles: [Role.Admin],
      }),
    };
    const view = unwrapOk(S.prepare(desk, admin, null, null)).view;
    expect(view).toMatchObject({
      fullRefundOnly: true,
      canRefund: true,
      refundableCents: paid.paidCents - 50,
    });
    const partial = {
      ...start,
      operationId: op(7),
      revision: view.revision,
      depositAction: a.Refund,
      refundCents: cents(50),
    };
    expect(S.prepare(desk, admin, partial, null).ok).toBe(false);
    const full = { ...partial, refundCents: view.refundableCents };
    expect(
      unwrapOk(S.prepare(desk, admin, full, null)).dispatch?.refundTargetCents,
    ).toBe(paid.paidCents);
  });

  it('a delayed event cannot dispatch a replacement checkout while it is being created', () => {
    const { started, opened } = opening();
    const record = {
      ...started,
      attemptId: op(8),
      revision: started.revision + 1,
    };
    const plan = unwrapOk(
      S.settle({ ...context, record }, null, started, opened),
    );
    expect(plan).toMatchObject({ dispatch: null, writes: [] });
    expect(S.settle({ ...context, record }, actor, started, opened).ok).toBe(
      false,
    );
  });

  it('limits refund actions to current administrators and the remaining captured amount', () => {
    const paid = receipt();
    const record = {
      ...paid,
      depositState: s.PartiallyRefunded,
      refundedCents: cents(50),
    };
    const request = {
      ...start,
      revision: record.revision + visit.revision,
      operationId: op(5),
      depositAction: a.Refund,
      refundCents: cents(10),
    };
    const c = { ...context, record };
    expect(S.prepare(c, actor, request, null).ok).toBe(false);
    const desk = {
      ...c,
      caller: registeredUserFixture({
        id: admin.callerUserId,
        roles: [Role.Admin],
      }),
    };
    expect(
      unwrapOk(S.prepare(desk, admin, request, null)).dispatch,
    ).toMatchObject({
      refundTargetCents: 60,
      pendingAction: a.Refund,
      requestedBy: admin.callerUserId,
    });
    expect(
      S.prepare(
        desk,
        admin,
        { ...request, refundCents: paid.amountCents },
        null,
      ).ok,
    ).toBe(false);
    expect(
      S.prepare(desk, { ...admin, callerRoles: [Role.Client] }, request, null)
        .ok,
    ).toBe(false);
  });
});
