import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  DiscountSource,
  SeatOutcome,
  TillAction,
  TillCall,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  cents,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_NOW_UTC_MS as now,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  Combinability,
  CouponValue,
  VoucherCode,
} from '@creativo/domains/loyalty/components';
import {
  AppliedDiscountId,
  ClientOperationId,
  CouponGrantId,
  GiftVoucherId,
  OperationId,
  SeatId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { TillSystem } from './till.system';
import { StaffCapability } from '@creativo/domains/team/primitives';

const operator = UserId.of('desk');
const worked = seatFixture({
  outcome: SeatOutcome.worked(now),
  tipCents: cents(150),
});
const missed = seatFixture({
  seatId: SeatId.of('guest'),
  outcome: SeatOutcome.noShow(now),
});
const visit = appointmentFixture({
  seats: [worked, missed],
  lifecycle: BookingLifecycle.complete(now),
});
const offer = {
  ...TillSystem.price(visit)!,
  operationId: unwrapOk(ClientOperationId.parse('cash-012345678901')),
  previousId: null,
  tillAction: TillAction.Cash,
};

describe('external till reconciliation', () => {
  it('requires the refund grant for every reversal and keeps ordinary register operations separate', () => {
    for (const action of [
      TillAction.Refunded,
      TillAction.WrongVisit,
      TillAction.WrongTender,
    ])
      expect(TillSystem.capability(action)).toBe(StaffCapability.Refunds);
    for (const action of [
      TillAction.Check,
      TillAction.History,
      TillAction.Inspect,
      TillAction.Cash,
      TillAction.Card,
      TillAction.Close,
      TillAction.Move,
    ])
      expect(TillSystem.capability(action)).toBeNull();
  });
  it('credits principal only, keeps the full tip, and reverses the funded receipt even if credit is under review', () => {
    const funded = cents(200);
    const original = appointmentFixture({
      seats: [{ ...worked, priceCents: cents(1000) }],
      lifecycle: BookingLifecycle.complete(now),
    });
    const quoted = TillSystem.price(original, funded)!;
    expect(quoted).toMatchObject({
      depositCents: 200,
      balanceDueCents: 800,
      tipsCents: 150,
    });
    expect(TillSystem.amount(quoted)).toBe(950);
    expect(TillSystem.price(original, null)).toBeNull();
    expect(TillSystem.price(original, cents(1001))).toBeNull();
    const cmd = { ...offer, ...quoted };
    const mark = TillSystem.decide(original, null, cmd, operator, now, funded)!;
    expect(TillCall.entry({ ...mark, holderCustomerId: 'private' })).toBe(
      false,
    );
    expect(TillCall.entry({ ...mark, sessionId: 'private' })).toBe(false);
    expect(
      TillSystem.decide(original, null, cmd, operator, now, null),
    ).toBeNull();
    expect(
      TillSystem.decide(original, null, cmd, operator, now, cents(150)),
    ).toBeNull();
    expect(
      TillSystem.isReplay(mark, { ...cmd, depositCents: cents(0) }, operator),
    ).toBe(false);
    expect(
      TillSystem.totals(
        TillSystem.lines(
          [original],
          [mark],
          [TillSystem.credit(original, funded)],
        ),
      ),
    ).toMatchObject([{ depositCents: 200, cashCents: 950, tipsCents: 150 }]);
    const unknown = TillSystem.lines(
      [original],
      [mark],
      [TillSystem.credit(original, null)],
    );
    expect(unknown[0]).toMatchObject({
      price: null,
      changed: true,
      depositReview: true,
    });
    const undo = TillSystem.decide(
      original,
      mark,
      {
        ...cmd,
        tillAction: TillAction.WrongVisit,
        previousId: mark.operationId,
        operationId: unwrapOk(ClientOperationId.parse('deposit-undo-00000001')),
      },
      operator,
      now,
      null,
    )!;
    expect(undo).toMatchObject({
      balanceDueCents: 800,
      depositCents: 200,
      tipsCents: 150,
    });
    expect(TillSystem.movement(undo)).toBe(-950);
  });

  it('requires a current quote and refuses missing, duplicated or private credit fields', () => {
    const quote = TillSystem.credit(visit, cents(200));
    const inspect = {
      entries: [],
      credits: [quote],
      shift: null,
      closed: null,
    };
    expect(unwrapOk(TillCall.decode(inspect))).toEqual(inspect);
    for (const credits of [
      [quote, quote],
      [{ ...quote, sessionId: 'private' }],
      [{ ...quote, depositCents: -1 }],
    ]) {
      expect(TillCall.decode({ ...inspect, credits }).ok).toBe(false);
    }
    for (const credits of [
      [],
      [{ ...quote, visitRevision: visit.revision + 1 }],
      [TillSystem.credit(visit, null)],
    ]) {
      expect(TillSystem.lines([visit], [], credits)[0]).toMatchObject({
        price: null,
        depositReview: true,
      });
    }
  });

  it('refuses a stale visit even when the new amount is identical and a reversal keeps its provenance', () => {
    const mark = TillSystem.decide(visit, null, offer, operator, now)!;
    for (const changed of [
      { ...visit, revision: visit.revision + 1 },
      { ...visit, writeOperationId: OperationId.of('attendance-2') },
    ]) {
      expect(TillSystem.decide(changed, null, offer, operator, now)).toBeNull();
      expect(TillSystem.lines([changed], [mark]).at(0)?.changed).toBe(true);
      const correction = TillSystem.decide(
        changed,
        mark,
        {
          ...offer,
          previousId: mark.operationId,
          tillAction: TillAction.WrongVisit,
          operationId: unwrapOk(
            ClientOperationId.parse('correction-0123456789'),
          ),
        },
        operator,
        now,
      )!;
      expect(correction.visitRevision).toBe(visit.revision);
      expect(correction.visitWriteOperationId).toBe(visit.writeOperationId);
      expect(TillSystem.movement(correction)).toBe(-TillSystem.movement(mark));
    }
    expect(TillCall.accepts({ ...offer, visitRevision: -1 })).toBe(false);
    expect(
      TillCall.accepts({ ...offer, visitWriteOperationId: 'unsafe/path' }),
    ).toBe(false);
  });

  it('does not present a missed guest or one of two worked chairs as the whole bill', () => {
    const visible = new Set([worked.seatId]);
    expect(TillSystem.coversWork(visit, visible)).toBe(true);
    expect(TillSystem.coversWork(visit, new Set([missed.seatId]))).toBe(false);
    const group = {
      ...visit,
      seats: [worked, { ...worked, seatId: missed.seatId }],
    };
    expect(TillSystem.coversWork(group, visible)).toBe(false);
    expect(
      TillSystem.coversWork(group, new Set([worked.seatId, missed.seatId])),
    ).toBe(true);
  });

  it('requires an outcome, excludes a missed guest and counts a split visit once without mutating input', () => {
    const before = structuredClone(visit);
    expect(TillSystem.price(appointmentFixture())).toBeNull();
    expect(TillSystem.price({ ...visit, seats: [missed] })).toBeNull();
    expect(offer.balanceDueCents).toBe(worked.priceCents);
    const visits = TillSystem.visits([
      { appointments: [visit] },
      { appointments: [visit] },
    ]);
    expect(visits).toHaveLength(1);
    expect(TillSystem.totals(TillSystem.lines(visits, []))).toEqual([]);
    const mark = TillSystem.decide(visit, null, offer, operator, now)!;
    expect(mark).toEqual(TillSystem.decide(visit, null, offer, operator, now));
    expect(TillSystem.totals(TillSystem.lines(visits, [mark]))).toMatchObject([
      { cashCents: worked.priceCents + 150, tipsCents: 150, cardCents: 0 },
    ]);
    expect(visit).toEqual(before);
  });

  it('includes fully covered bills once with zero external tender, without a fictitious receipt', () => {
    const seat = seatFixture({ outcome: SeatOutcome.worked(now) });
    const covered = {
      ...visit,
      seats: [seat],
      voucherRedemptions: [
        {
          voucherId: GiftVoucherId.of('gift'),
          code: VoucherCode.of('GIFT2025'),
          amountCents: seat.priceCents,
          balanceAfterCents: cents(0),
          currency: seat.currency,
          appliedAtUtcMs: now,
          reversedAtUtcMs: null,
        },
      ],
    };
    const waived = {
      ...visit,
      seats: [seat],
      discounts: [
        {
          discountId: AppliedDiscountId.of('grant:free'),
          discountSource: DiscountSource.Grant,
          label: 'Complimentary service',
          discountGrantId: CouponGrantId.of('free'),
          appliedAtUtcMs: now,
          combinability: Combinability.Stackable,
          ...unwrapOk(CouponValue.percentOff(100)),
        },
      ],
    };
    const zero = { cashCents: 0, cardCents: 0, tipsCents: 0 };
    const totals = (item: typeof visit) =>
      TillSystem.totals(TillSystem.lines([item], []));
    expect(totals(covered)).toMatchObject([
      { ...zero, redeemedCents: seat.priceCents, discountCents: 0 },
    ]);
    expect(totals(waived)).toMatchObject([
      { ...zero, redeemedCents: 0, discountCents: seat.priceCents },
    ]);
    const cmd = { ...offer, ...TillSystem.price(covered)! };
    expect(TillSystem.decide(covered, null, cmd, operator, now)).toBeNull();
    expect(TillSystem.price({ ...covered, seats: [seat, missed] })).toBeNull();
    expect(TillSystem.price({ ...waived, seats: [seat, missed] })).toBeNull();
  });

  it('rejects a stale bill, duplicate mark and malformed amounts, and reverses the original after a change', () => {
    const mark = TillSystem.decide(visit, null, offer, operator, now)!;
    const revised = { ...visit, seats: [{ ...worked, tipCents: cents(250) }] };
    expect(TillSystem.decide(revised, null, offer, operator, now)).toBeNull();
    expect(TillSystem.lines([revised], [mark])[0]?.changed).toBe(true);
    expect(TillSystem.decide(visit, mark, offer, operator, now)).toBeNull();
    expect(TillCall.accepts({ ...offer, tipsCents: -1 })).toBe(false);
    expect(
      TillCall.decode({ entries: [{ ...mark, currency: 'bad' }] }).ok,
    ).toBe(false);
    expect(TillCall.accepts({ ...offer, tillAction: 'CHARGE' })).toBe(false);
    const undo = {
      ...offer,
      tillAction: TillAction.WrongTender,
      operationId: unwrapOk(ClientOperationId.parse('undo-012345678901')),
      previousId: mark.operationId,
    };
    const reversed = TillSystem.decide(revised, mark, undo, operator, now)!;
    expect(reversed.tipsCents).toBe(150);
    expect(TillSystem.totals(TillSystem.lines([revised], [reversed]))).toEqual(
      [],
    );
    expect(
      TillSystem.decide(revised, reversed, undo, operator, now),
    ).toBeNull();
  });
});
